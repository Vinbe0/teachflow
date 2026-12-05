// Head gestures for Quiz. Owner: Ademi Orynbek.
import { emit } from '../core/events.js';
import { createHeadGestureClassifier, faceAngles } from './head-gestures.js';
import { settings } from '../ui/settings.js';

// gesture sensitivity 1-5 from the settings drawer; 3 keeps the default thresholds
const SCALES = [1.5, 1.25, 1, 0.8, 0.65];
const scale = () => SCALES[settings.sensitivity - 1] ?? 1;

const FRAME_INTERVAL_MS = 42, MAX_FRAME_EDGE = 640, FACE_LOST_MS = 450;
let keyboardOn = false;
let session;

export function installKeyboard() {
  if (keyboardOn) return;
  keyboardOn = true;
  window.addEventListener('keydown', event => {
    const active = document.activeElement;
    if (event.repeat || ['INPUT', 'TEXTAREA', 'SELECT'].includes(active?.tagName) || active?.isContentEditable) return;
    const key = event.key.toLowerCase();
    if (key === 'y' || key === 'n') emit('head', { name: key === 'y' ? 'nod' : 'shake', simulated: true });
  });
}

export function stop() {
  if (!session) return;
  const current = session;
  session = undefined;
  if (current.frame !== undefined) cancelAnimationFrame(current.frame);
  current.worker.terminate();
}

export function start(video, getRound) {
  if (!video || session?.video === video) return;
  stop();
  const fail = error => {
    stop();
    emit('tracking', { source: 'face', ok: false, error });
  };
  try {
    const worker = new Worker(new URL('./face-tracker.worker.js', import.meta.url));
    const current = { video, worker };
    session = current;
    let classify = createHeadGestureClassifier(scale), round;
    let lastVideoTime = -1, lastFrame = -Infinity, lastFace = -Infinity, tracking;
    const report = ok => {
      if (tracking === ok) return;
      tracking = ok;
      emit('tracking', { source: 'face', ok });
    };
    const capture = new OffscreenCanvas(1, 1);
    const context = capture.getContext('2d', { alpha: false });
    if (!context) throw new Error('Cannot create the face-tracking capture canvas');
    worker.onmessage = ({ data }) => {
      if (session !== current) return;
      if (data.type === 'error') {
        fail(new Error(data.message));
        return;
      }
      if (data.type === 'result') {
        const angles = faceAngles(data.pose);
        if (angles) {
          lastFace = data.timestamp;
          report(true);
        } else if (data.timestamp - lastFace > FACE_LOST_MS) report(false);
        const nextRound = getRound();
        if (round !== nextRound) {
          classify = createHeadGestureClassifier(scale);
          round = nextRound;
        }
        const name = round == null ? undefined : classify(angles, data.timestamp);
        if (name) emit('head', { name });
      } else if (data.type === 'ready') report(false);
      if (session === current) current.frame = requestAnimationFrame(captureFrame);
    };
    worker.onerror = event => {
      if (session === current) fail(new Error(event.message || 'Face tracker worker failed'));
    };
    worker.postMessage({ type: 'start' });

    function captureFrame(now) {
      if (session !== current) return;
      if (video.readyState < 2 || !video.videoWidth || !video.videoHeight ||
          video.currentTime === lastVideoTime || now - lastFrame < FRAME_INTERVAL_MS) {
        current.frame = requestAnimationFrame(captureFrame);
        return;
      }
      lastVideoTime = video.currentTime;
      lastFrame = now;
      let frame;
      try {
        const scale = Math.min(1, MAX_FRAME_EDGE / Math.max(video.videoWidth, video.videoHeight));
        const width = Math.round(video.videoWidth * scale), height = Math.round(video.videoHeight * scale);
        if (capture.width !== width || capture.height !== height) {
          capture.width = width;
          capture.height = height;
        }
        context.drawImage(video, 0, 0, width, height);
        frame = capture.transferToImageBitmap();
        worker.postMessage({ type: 'frame', frame, timestamp: now }, [frame]);
        frame = null;
      } catch (error) {
        fail(error);
      } finally {
        frame?.close();
      }
    }
  } catch (error) {
    fail(error);
  }
}
