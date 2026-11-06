// Gaze estimation with WebGazer.js plus the nine-point calibration.
// Owner: Achmatylla Nassimi.
// Emits: gaze { x, y } (viewport pixels, about 30 per second) and tracking { source: 'gaze', ok }.
//
// TODO(Achmatylla):
//  - load WebGazer.js and start it on the shared webcam
//  - nine-point calibration screen: look at a dot, say "next", record the sample
//  - smooth the samples (moving average over ~150 ms) before emitting
//  - save calibration per laptop in localStorage, offer "recalibrate" in settings
// Until then the mouse pointer stands in for gaze.
import { emit } from '../core/events.js';

export function start() {
  // the mouse stands in for gaze; like a real tracker it reports ~10 times a second even when still
  let pos = null;
  window.addEventListener('mousemove', e => { pos = { x: e.clientX, y: e.clientY }; });
  setInterval(() => { if (pos) emit('gaze', { ...pos, simulated: true }); }, 100);
}
