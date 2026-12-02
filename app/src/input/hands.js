// Hand gestures from the webcam. Keep arrow keys and P available for demos.
// Owner: Nurassyl Mauletkali.
import { emit } from '../core/events.js';
import { createHandGestureClassifier } from './hand-gestures.js';

const FRAME_INTERVAL_MS = 33;
const KEY_GESTURES = new Map([
  ['ArrowRight', 'swipe-left'],
  ['ArrowLeft', 'swipe-right'],
  ['p', 'open-palm'],
]);

let keyboardOn = false;
let session = null;
let frameObserver;

export function observeFrames(observer) {
  frameObserver = observer;
}

export function resetGestureHistory() {
  if (!session) return false;
  session.classify = createHandGestureClassifier();
  session.ignoreBefore = performance.now();
  return true;
}

export function installKeyboard() {
  if (keyboardOn) return;
  keyboardOn = true;
  window.addEventListener('keydown', event => {
    const active = document.activeElement;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(active?.tagName) || active?.isContentEditable) return;
    const name = KEY_GESTURES.get(event.key) ?? KEY_GESTURES.get(event.key.toLowerCase());
    if (name && !event.repeat) emit('gesture', { name, simulated: true });
  });
}

export function stop() {
  if (!session) return;
  const current = session;
  session = null;
  if (current.frame !== undefined) cancelAnimationFrame(current.frame);
  current.worker?.terminate();
  if (current.tracking) emit('tracking', { source: 'hands', ok: false });
}

export function start(video) {
  installKeyboard();
  if (!video || session?.video === video) return;
  stop();
  const current = { video, classify: createHandGestureClassifier(), ignoreBefore: -Infinity };
  session = current;
  track(current);
}

function track(current) {
  const { video } = current;
  let lastVideoTime = -1;
  let lastFrame = -Infinity;
  let capture;
  let captureContext;
  try {
    capture = new OffscreenCanvas(1, 1);
    captureContext = capture.getContext('2d', { alpha: false });
    if (!captureContext) throw new Error('Cannot create the hand-tracking capture canvas');
    const worker = new Worker(new URL('./hand-tracker.worker.js', import.meta.url));
    current.worker = worker;
    worker.onmessage = ({ data }) => {
      if (session !== current) return;
      if (data.type === 'error') {
        unavailable(current, new Error(data.message));
        return;
      }
      if (data.type === 'result') {
        const tracking = Boolean(data.points);
        if (current.tracking !== tracking) emit('tracking', { source: 'hands', ok: tracking });
        current.tracking = tracking;
        if (data.timestamp >= current.ignoreBefore) {
          const name = current.classify(data.points, data.timestamp, data.shape);
          if (name) emit('gesture', { name });
          frameObserver?.({ timestamp: data.timestamp, points: data.points ?? null,
            shape: data.shape ?? null, gesture: name, settling: current.classify.isSettling() });
        }
      }
      // A frame is scheduled only when the worker is ready for another one.
      if (session === current) current.frame = requestAnimationFrame(processFrame);
    };
    worker.onerror = event => unavailable(current, new Error(event.message || 'Hand tracker worker failed'));
    worker.postMessage({ type: 'start' });
  } catch (error) {
    unavailable(current, error);
  }

  function processFrame(now) {
    if (session !== current) return;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight ||
        video.currentTime === lastVideoTime || now - lastFrame < FRAME_INTERVAL_MS) {
      current.frame = requestAnimationFrame(processFrame);
      return;
    }
    lastVideoTime = video.currentTime;
    lastFrame = now;
    let frame;
    try {
      if (capture.width !== video.videoWidth || capture.height !== video.videoHeight) {
        capture.width = video.videoWidth;
        capture.height = video.videoHeight;
      }
      captureContext.drawImage(video, 0, 0);
      frame = capture.transferToImageBitmap();
      current.worker.postMessage({ type: 'frame', frame, timestamp: now }, [frame]);
      frame = null;
    } catch (error) {
      unavailable(current, error);
    } finally {
      frame?.close();
    }
  }
}

function unavailable(current, error) {
  if (session !== current) return;
  stop();
  emit('tracking', { source: 'hands', ok: false, error });
}
