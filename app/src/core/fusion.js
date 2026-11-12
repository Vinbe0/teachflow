// Gaze + speech fusion: for a pointing word ("this", "that", "there") take the
// gaze around the moment the word was spoken and snap it to the nearest large
// object on the slide ([data-target] elements).
// Owner: Achmatylla Nassimi.
import { nearest, recent } from './events.js';
import { settings } from '../ui/settings.js';

const POINTING = ['this', 'that', 'there', 'here'];

// Tuning values. Speech word times are the moment the recogniser first reported
// the word, which is a little after it was spoken, so we look at the gaze just
// before that time instead of exactly at it.
export const SNAP_PX = 120;   // how far outside an object the gaze may land and still count
const SNAP_MAX_PX = 300;      // upper limit when the eye tracker reports that it is less accurate
const LATENCY_MS = 150;       // recogniser delay we step back over
const WINDOW_MS = 300;        // length of the gaze window we take the median of

export function pointingTime(words = [], pointing = POINTING) {
  const w = words.find(x => pointing.includes(x.word.toLowerCase().replace(/[^a-z]/g, '')));
  return w ? w.t : null;
}

// Index of the box closest to the point, or -1 when none is within `radius`.
// A point inside a box has distance 0. Boxes are { left, top, right, bottom }.
export function snap(point, boxes, radius = SNAP_PX) {
  let best = -1, bestDist = Infinity;
  boxes.forEach((b, i) => {
    const dx = Math.max(b.left - point.x, 0, point.x - b.right);
    const dy = Math.max(b.top - point.y, 0, point.y - b.bottom);
    const dist = Math.hypot(dx, dy);
    if (dist <= radius && dist < bestDist) { best = i; bestDist = dist; }
  });
  return best;
}

// Snap radius for a gaze sample. The eye tracker measures its own error after calibration
// (gaze { error }); a less accurate tracker gets a wider radius, up to SNAP_MAX_PX.
export function radiusFor(sample) {
  return sample?.error ? Math.min(SNAP_MAX_PX, Math.max(SNAP_PX, sample.error * 1.25)) : SNAP_PX;
}

// The [data-target] element inside `root` at, or closest to, a viewport point.
export function targetAt(root, x, y, radius = SNAP_PX) {
  const els = [...root.querySelectorAll('[data-target]')];
  const i = snap({ x, y }, els.map(el => el.getBoundingClientRect()), radius);
  return i < 0 ? null : els[i];
}

const median = values => {
  const s = [...values].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

// Where the user was looking when a word reported at time t was spoken.
// The median of a short window ignores single jumps of the tracker.
export function gazeAt(t) {
  const from = t - LATENCY_MS - WINDOW_MS, to = t - LATENCY_MS;
  const samples = recent('gaze', performance.now() - from).filter(e => e.t <= to);
  if (samples.length) return { x: median(samples.map(e => e.x)), y: median(samples.map(e => e.y)), error: samples.at(-1).error };
  return nearest('gaze', t) || recent('gaze', 1000).at(-1) || null;
}

// Returns the [data-target] element the user was looking at, or null.
// `pointing` limits which words count, e.g. ['there', 'here'] for a destination.
export function resolveTarget(root, words, pointing = POINTING) {
  if (!settings.gaze) return null;
  const sample = gazeAt(pointingTime(words, pointing) ?? performance.now());
  return sample ? targetAt(root, sample.x, sample.y, radiusFor(sample)) : null;
}
