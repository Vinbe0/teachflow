// Gaze estimation with WebGazer.js plus the nine-point calibration.
// Owner: Achmatylla Nassimi.
// Emits: gaze { x, y } (viewport pixels, about 30 per second) and tracking { source: 'gaze', ok }.
//
// How it runs:
//  - Until the eyes are calibrated the mouse pointer stands in for gaze (gaze { simulated: true }).
//  - "calibrate gaze" (or calibrate() from the settings drawer) loads WebGazer, starts it on the
//    camera stream the app already opened (#camera) and shows the nine-point screen.
//  - WebGazer keeps the calibration in the browser; we remember in localStorage that this
//    laptop is calibrated, so next time eye tracking starts as soon as the camera is on.
import { emit, on } from '../core/events.js';
import { register } from '../core/commands.js';
import { show } from '../core/strip.js';
import { settings } from '../ui/settings.js';
import * as calibration from '../ui/calibration.js';

const WEBGAZER = 'https://cdn.jsdelivr.net/npm/webgazer@3.5.3/dist';
const KEY = 'teachflow-gaze';
const EMIT_MS = 33;           // about 30 gaze events per second
const SMOOTH_MS = 250;        // samples are averaged over this window
const JUMP_PX = 200;          // a sample this far from the window's median is a tracker jump
const LOST_MS = 600;          // no eyes for this long -> tracking lost
const SAMPLES_PER_DOT = 12;   // each one from a new camera frame
const ROUGH_PX = 250;         // a measured error above this is worth a second calibration

let source = 'mouse';         // 'mouse' | 'eyes'
let tracker = null;           // window.webgazer once it runs
let starting = null;
let trackerStream = null;
let lastSeen = 0, lastEmit = 0, trackingOk = null;
let frames = 0;               // camera frames WebGazer has processed
let probe = null;             // raw predictions collected during the accuracy check
let error = null;             // measured error of the current calibration, in pixels

const sleep = ms => new Promise(r => setTimeout(r, ms));
const camera = () => document.getElementById('camera');
const median = values => { const s = [...values].sort((a, b) => a - b); return s[s.length >> 1]; };

// Moving average over the last `windowMs`. Samples far from the window's median are left
// out, so one wild prediction does not drag the point away, while a real eye movement
// (where most of the window has moved) still comes through at once.
export function createSmoother(windowMs = SMOOTH_MS, jumpPx = JUMP_PX) {
  let samples = [];
  return {
    push(x, y, t = performance.now()) {
      samples.push({ x, y, t });
      samples = samples.filter(s => t - s.t <= windowMs);
      const mx = median(samples.map(s => s.x)), my = median(samples.map(s => s.y));
      const kept = samples.filter(s => Math.hypot(s.x - mx, s.y - my) <= jumpPx);
      return { x: kept.reduce((a, s) => a + s.x, 0) / kept.length, y: kept.reduce((a, s) => a + s.y, 0) / kept.length };
    },
    reset() { samples = []; },
  };
}
const smoother = createSmoother();

// ---- saved calibration (per laptop)
function saved() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    // predictions are in window pixels, so a calibration for a very different window size is no use
    const fits = s && Math.abs(s.w - innerWidth) < innerWidth * 0.15 && Math.abs(s.h - innerHeight) < innerHeight * 0.15;
    return fits ? s : null;
  } catch { return null; }
}
function save(on) {
  try {
    if (on) localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), w: innerWidth, h: innerHeight, error }));
    else localStorage.removeItem(KEY);
  } catch { /* private window */ }
}

// ---- WebGazer
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.append(s);
  });
}

function setTracking(ok) {
  if (ok === trackingOk) return;
  trackingOk = ok;
  emit('tracking', { source: 'gaze', ok });
}

// Called by WebGazer on every frame; `data` is null when it sees no eyes (or has no calibration yet).
function onPrediction(data) {
  const now = performance.now();
  frames++;
  if (data) { lastSeen = now; probe?.push({ x: data.x, y: data.y }); }
  if (source !== 'eyes') return;
  if (!data) { if (now - lastSeen > LOST_MS) setTracking(false); return; }
  setTracking(true);
  const x = Math.min(innerWidth, Math.max(0, data.x)), y = Math.min(innerHeight, Math.max(0, data.y));
  const point = smoother.push(x, y, now);
  if (!settings.gaze || now - lastEmit < EMIT_MS) return;
  lastEmit = now;
  emit('gaze', error == null ? point : { ...point, error });   // fusion widens its snap radius by the measured error
}

function startTracker() {
  const stream = camera()?.srcObject;
  if (!stream) return Promise.reject(new Error('camera is off'));
  if (tracker && trackerStream === stream) return Promise.resolve(tracker);
  if (starting && trackerStream !== stream) return starting.catch(() => {}).then(startTracker);
  trackerStream = stream;
  starting ??= (async () => {
    if (!window.webgazer) await loadScript(`${WEBGAZER}/webgazer.js`);
    if (camera()?.srcObject !== stream) throw new Error('camera changed');
    const wg = window.webgazer;
    Object.assign(wg.params, {
      faceMeshSolutionPath: `${WEBGAZER}/mediapipe/face_mesh`,
      showVideoPreview: false, showVideo: false, showFaceOverlay: false, showFaceFeedbackBox: false, showGazeDot: false,
    });
    wg.setStaticVideo(stream);          // use the stream the app already has instead of opening the camera again
    wg.setGazeListener(onPrediction);
    wg.begin();
    for (let i = 0; i < 150 && camera()?.srcObject === stream && !wg.isReady(); i++) await sleep(100);
    if (camera()?.srcObject !== stream || !wg.isReady()) {
      wg.end();
      wg.removeMouseEventListeners();
      throw new Error('WebGazer did not start on the current camera');
    }
    wg.removeMouseEventListeners();     // we train it only on the calibration dots, not on every mouse move
    tracker = wg;
    return wg;
  })().finally(() => { starting = null; });
  return starting;
}

export function cameraStopped() {
  if (calibration.isOpen()) calibration.close();
  tracker?.removeMouseEventListeners();
  tracker?.end();
  tracker = null;
  setTracking(false);
  useEyes(false);
}

function useEyes(on) {
  source = on ? 'eyes' : 'mouse';
  smoother.reset();
  lastSeen = performance.now();
  if (!on) trackingOk = null;
}

// Resolves when WebGazer has processed another camera frame (or after 250 ms).
async function nextFrame() {
  const seen = frames, until = performance.now() + 250;
  while (frames === seen && performance.now() < until) await sleep(15);
}

// Look at one calibration dot: feed WebGazer samples at the dot's position, each from a
// new camera frame so they are not copies of the same picture of the eyes.
// WebGazer stores what it learned only on click events, so the samples are sent as clicks.
// Resolves to false when no eyes were seen.
async function recordDot(x, y) {
  for (let i = 0; i < SAMPLES_PER_DOT; i++) {
    await nextFrame();
    if (!calibration.isOpen()) return false;
    document.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y }));
  }
  await sleep(200);
  return performance.now() - lastSeen < 500;
}

// Accuracy check: the teacher looks at a dot that was not used for training; returns how
// far (in pixels) the predictions were from it, or null when there were too few.
async function checkDot(x, y) {
  tracker.removeMouseEventListeners();
  await sleep(800);                       // time for the eyes to arrive
  probe = [];
  await sleep(900);
  const got = probe; probe = null;
  if (!calibration.isOpen() || !got || got.length < 5) return null;
  return Math.hypot(median(got.map(p => p.x)) - x, median(got.map(p => p.y)) - y);
}

// Opens the nine-point calibration. Also the entry point for a "recalibrate gaze" button.
export async function calibrate() {
  if (calibration.isOpen()) return;
  if (!settings.gaze) return show('Gaze pointing is off. Turn it on in settings first.', 'Gaze off');
  if (!camera()?.srcObject) return show('Turn the camera on first, then say "calibrate gaze".', 'Camera off');
  show('Starting the eye tracker…', 'Gaze');
  let wg;
  try { wg = await startTracker(); }
  catch (err) {
    console.warn('gaze:', err);
    return show('The eye tracker could not start. The mouse pointer still stands in for gaze.', 'Unavailable');
  }
  useEyes(false);
  error = null;
  save(false);
  await wg.clearData();
  if (tracker !== wg || !camera()?.srcObject) return;
  wg.resume();
  wg.addMouseEventListeners();
  show('Look at each dot and say "next".', 'Calibrating');
  calibration.open({
    record: recordDot,
    check: checkDot,
    done(finished, measured) {
      wg.removeMouseEventListeners();
      probe = null;
      if (!finished) return show('Calibration stopped. The mouse pointer stands in for gaze.', 'Gaze');
      error = measured;
      save(true);
      useEyes(true);
      const off = error == null ? '' : ` It is about ${Math.round(error)} px off.`;
      if (error > ROUGH_PX) show(`Gaze calibrated, but roughly.${off} Keep your head still, face a light, and say "calibrate gaze" to try again.`, 'Gaze');
      else show(`Gaze calibrated.${off} Look at an object and say "circle this".`, 'Gaze');
    },
  });
}

// ---- commands (spoken or typed)
register('global', [
  { phrase: /^(re)?calibrate( my)? gaze$/, example: 'calibrate gaze', run: () => { calibrate(); return null; } },
  { phrase: /^next$/, run: () => (calibration.isOpen() ? (calibration.next(), null) : 'Say "next slide" to change the slide.') },
  { phrase: /^(stop|skip) calibration$/, run: () => (calibration.isOpen() ? (calibration.close(), null) : 'No calibration is running.') },
]);

on('gaze:recalibrate', () => calibrate());   // the button in the settings drawer

export function start() {
  // the mouse stands in for gaze; like a real tracker it reports ~10 times a second even when still
  let pos = null;
  window.addEventListener('mousemove', e => { pos = { x: e.clientX, y: e.clientY }; });
  setInterval(() => {
    if (tracker) {
      if (settings.gaze && (source === 'eyes' || calibration.isOpen())) tracker.resume();
      else tracker.pause();
    }
    if (source === 'mouse' && pos && settings.gaze) emit('gaze', { ...pos, simulated: true });
  }, 100);

  // when the camera comes on: use the eyes if this laptop is already calibrated, otherwise say how to calibrate
  camera()?.addEventListener('loadeddata', async () => {
    if (!settings.gaze || calibration.isOpen()) return;
    const s = saved();
    if (!s) return show('Camera on. Say "calibrate gaze" to point with your eyes; until then the mouse stands in.', 'Gaze');
    try { await startTracker(); error = s.error ?? null; useEyes(true); show('Camera on. Eye tracking uses your saved calibration.', 'Gaze'); }
    catch (err) { console.warn('gaze:', err); }
  });
}
