// Head gestures for quiz answers: nod = yes, shake = no.
// Owner: Ademi Orynbek.
// Emits: head { name: 'nod' | 'shake' } and tracking { source: 'face', ok }.
//
// TODO(Ademi):
//  - load MediaPipe Face Landmarker and track the nose tip on the shared video stream
//  - nod: two vertical direction changes of > 3 % of frame height within 1 s
//  - shake: the same horizontally
//  - ignore movement while the teacher is speaking a command, so a nod is not counted twice
//  - emit tracking { ok: false } when no face is found, so the camera bubble can turn amber
// Until then: keys "y" and "n" simulate a nod and a shake.
import { emit } from '../core/events.js';

let keyboardOn = false;

export function start(video) {
  if (keyboardOn) return; // TODO: start the real recogniser on `video` here
  keyboardOn = true;
  window.addEventListener('keydown', e => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'y') emit('head', { name: 'nod', simulated: true });
    if (e.key === 'n') emit('head', { name: 'shake', simulated: true });
  });
}
