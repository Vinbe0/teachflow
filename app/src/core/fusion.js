// Gaze + speech fusion: for a pointing word ("this", "that", "there") take the
// gaze sample closest to the moment the word was spoken and snap it to the
// nearest large object on the slide ([data-target] elements).
// Owner: Achmatylla Nassimi.
import { nearest, recent } from './events.js';

const POINTING = ['this', 'that', 'there', 'here'];

export function pointingTime(words = []) {
  const w = words.find(x => POINTING.includes(x.word.toLowerCase()));
  return w ? w.t : null;
}

// Returns the [data-target] element the user was looking at, or null.
export function resolveTarget(root, words) {
  const t = pointingTime(words) ?? performance.now();
  const sample = nearest('gaze', t) || recent('gaze', 1000).at(-1);
  if (!sample) return null;
  const hit = document.elementFromPoint(sample.x, sample.y)?.closest('[data-target]');
  if (hit && root.contains(hit)) return hit;
  // TODO(Achmatylla): snap to the closest target within ~120 px instead of requiring a direct hit.
  return null;
}
