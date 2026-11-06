// Hand gestures from the webcam: swipe left/right, open palm, pinch.
// Owner: Achmatylla Nassimi.
// Emits: gesture { name } and tracking { source: 'hands', ok }.
//
// TODO(Achmatylla):
//  - load MediaPipe Hand Landmarker (@mediapipe/tasks-vision) and run it on the shared video stream
//  - swipe: wrist x moves > 25 % of frame width within 400 ms
//  - open palm: all five fingers extended for 600 ms (used for cancel)
//  - pinch: thumb tip and index tip closer than 5 % of frame width (optional confirm)
//  - add a sensitivity value read from settings
// Until then the keyboard simulates gestures so the rest of the app can be tested.
import { emit } from '../core/events.js';

let keyboardOn = false;

export function start(video) {
  // TODO(Achmatylla): real recogniser here, using `video`
  if (keyboardOn) return; // TODO: start the real recogniser on `video` here
  keyboardOn = true;
  window.addEventListener('keydown', e => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'ArrowRight') emit('gesture', { name: 'swipe-left', simulated: true });   // swipe left = next
    if (e.key === 'ArrowLeft') emit('gesture', { name: 'swipe-right', simulated: true });   // swipe right = back
    if (e.key === 'p') emit('gesture', { name: 'open-palm', simulated: true });
  });
}
