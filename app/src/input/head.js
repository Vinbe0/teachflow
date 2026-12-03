// Head gestures for quiz answers: nod = yes, shake = no.
// Owner: Ademi Orynbek.
// Emits: head { name: 'nod' | 'shake' } and tracking { source: 'face', ok }.
// Keys "y" and "n" still simulate a nod and a shake.
import { emit, on } from '../core/events.js';
import { settings } from '../ui/settings.js';

const VERSION = '0.10.14';
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODELS = [ // tried in order
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  'https://huggingface.co/litert-community/MediaPipe-FaceLandmarker/resolve/main/face_landmarker.task',
];

const NOSE_TIP = 1;          // Face Landmarker mesh index
// movement needed, as a fraction of frame height (nod) or width (shake), for sensitivity 1 to 5
const THRESHOLDS = [0.035, 0.027, 0.02, 0.015, 0.011];
const threshold = () => THRESHOLDS[settings.sensitivity - 1] ?? 0.02;
const WINDOW_MS = 1200;      // both direction changes must fall inside this
const COOLDOWN_MS = 1000;    // one head movement = one gesture
const DOMINANCE = 1.2;       // the winning axis must move this much more than the other
const MAX_JUMP = 0.15;       // a bigger step between frames means a different face or a glitch
const LOST_MS = 500;         // no face for this long = tracking lost
const SPEAKING_MS = 1500;    // stay quiet this long after the last interim speech result
const AFTER_SPEECH_MS = 600; // and this long after the final one

// Counts direction changes on one axis, ignoring reversals smaller than the threshold.
function axis() {
  const THRESHOLD = threshold();
  let dir = 0, min = null, max = null, ext = 0, changes = [];
  return {
    push(v, t) {
      changes = changes.filter(c => t - c <= WINDOW_MS);
      if (dir === 0) {
        min = min === null ? v : Math.min(min, v);
        max = max === null ? v : Math.max(max, v);
        if (v - min >= THRESHOLD) { dir = 1; ext = v; }
        else if (max - v >= THRESHOLD) { dir = -1; ext = v; }
      } else if ((v - ext) * dir > 0) {
        ext = v;
      } else if ((ext - v) * dir >= THRESHOLD) {
        dir = -dir; ext = v; changes.push(t);
      }
      return changes.length >= 2;
    },
  };
}

// Detector: feed it nose positions (0..1), get 'nod', 'shake' or null.
export function createDetector() {
  let x, y, points, last = null, blockedUntil = 0;
  function reset() { x = axis(); y = axis(); points = []; last = null; }
  reset();
  return {
    reset,
    push(p, t, aspect = 4 / 3) {
      if (t < blockedUntil) return null;
      if (last && (t - last.t > LOST_MS || Math.hypot(p.x - last.x, p.y - last.y) > MAX_JUMP)) reset();
      last = { x: p.x, y: p.y, t };
      points = points.filter(q => t - q.t <= WINDOW_MS);
      points.push(last);
      const shook = x.push(p.x, t);
      const nodded = y.push(p.y, t);
      if (!shook && !nodded) return null;
      const range = k => Math.max(...points.map(q => q[k])) - Math.min(...points.map(q => q[k]));
      const wide = range('x') * aspect, tall = range('y'); // both in frame heights
      let name = null;
      if (nodded && tall > wide * DOMINANCE) name = 'nod';
      else if (shook && wide > tall * DOMINANCE) name = 'shake';
      if (name) { reset(); blockedUntil = t + COOLDOWN_MS; }
      return name;
    },
  };
}
// Head gestures for Quiz. Owner: Ademi Orynbek.
import { emit } from '../core/events.js';
import { createHeadGestureClassifier, faceAngles } from './head-gestures.js';

const FRAME_INTERVAL_MS = 42, MAX_FRAME_EDGE = 640, FACE_LOST_MS = 450;
let keyboardOn = false;
let video = null;
let running = false;
let quietUntil = 0;

function startKeyboard() {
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
  // Ignore head movement while a command is being spoken.
  on('speech:interim', () => { quietUntil = performance.now() + SPEAKING_MS; });
  on('speech:final', () => { quietUntil = performance.now() + AFTER_SPEECH_MS; });
}

// A status line under the camera picture, so problems are visible without the console.
let label = null;
function status(text) {
  if (!label) {
    label = document.createElement('p');
    label.id = 'faceStatus';
    label.className = 'muted';
    video.after(label);
  }
  if (label.textContent !== text) label.textContent = text;
}

async function loadLandmarker() {
  status('Face tracking: loading library…');
  const mod = await import(`${CDN}/vision_bundle.mjs`);
  const { FaceLandmarker, FilesetResolver } = mod.FaceLandmarker ? mod : mod.default;
  const files = await FilesetResolver.forVisionTasks(`${CDN}/wasm`);
  status('Face tracking: loading model…');
  let failure;
  for (const modelAssetPath of MODELS) {
    try {
      return await FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numFaces: 1,
      });
    } catch (err) { failure = err; console.warn('Could not load model from', modelAssetPath, err); }
  }
  throw failure;
}

function track(landmarker) {
  const detector = createDetector();
  let ok = null, seenAt = performance.now(), frameTime = -1, last = '', lastAt = -Infinity, error = '';
  status('Face tracking: waiting for video…');
  const report = value => {
    if (value === ok) return;
    ok = value;
    emit('tracking', { source: 'face', ok });
  };
  function frame() {
    const now = performance.now();
    if (video.readyState >= 2 && video.videoWidth && video.currentTime !== frameTime) {
      frameTime = video.currentTime;
      let face;
      try { face = landmarker.detectForVideo(video, now).faceLandmarks?.[0]; error = ''; }
      catch (err) {
        if (!error) console.warn('Face tracking failed on a frame', err);
        error = String(err?.message || err);
      }
      if (face) {
        seenAt = now; report(true);
        if (now < quietUntil) detector.reset();
        else {
          const name = detector.push(face[NOSE_TIP], now, video.videoWidth / video.videoHeight);
          if (name) { last = name; lastAt = now; emit('head', { name }); }
        }
        status(now < quietUntil ? 'Face found. Paused while speech is heard.'
          : now - lastAt < 2000 ? `Face found. Detected: ${last}.`
          : 'Face found. Nod or shake twice.');
      }
    }
    if (now - seenAt > LOST_MS) {
      report(false); detector.reset();
      status(error ? `Face tracking error: ${error}` : 'No face found.');
    }
    requestAnimationFrame(frame);
  }
  frame();
}

// start(null) turns on the keyboard stand-in; start(videoElement) also starts the camera recogniser.
export function start(source) {
  startKeyboard();
  if (!source) return;
  video = source; // a new camera stream on the same element is picked up automatically
  if (running) return;
  running = true;
  loadLandmarker().then(track).catch(err => {
    running = false; // pressing the camera button again retries
    console.error('Could not start face tracking', err);
    status(`Face tracking failed to start: ${err?.message || err}`);
    emit('tracking', { source: 'face', ok: false });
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
    let classify = createHeadGestureClassifier(), round;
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
          classify = createHeadGestureClassifier();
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
