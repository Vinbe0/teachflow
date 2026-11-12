// Nine-point gaze calibration screen: look at the dot, say "next" (or press Space,
// or click the dot). The screen only shows the dots and reports when the teacher
// moves on; input/gaze.js does the recording.
// Owner: Achmatylla Nassimi.

// dot positions as fractions of the window, row by row
const SPOTS = [0.08, 0.5, 0.92].flatMap(y => [0.08, 0.5, 0.92].map(x => [x, y]));

let overlay = null;
let session = null;           // { record, done, index, busy }

export const isOpen = () => !!session;

// record(x, y) -> Promise<boolean> (false = no eyes seen); done(finished) when the screen closes
export function open({ record, done }) {
  if (session) return;
  if (!overlay) {
    overlay = document.createElement('section');
    overlay.className = 'calibration';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Gaze calibration');
    overlay.innerHTML = `<div class="cal-text"><h2>Calibrate gaze</h2><p id="calHint" aria-live="polite"></p><button class="btn" id="calSkip">Skip (Esc)</button></div><button class="cal-dot" id="calDot" aria-label="Calibration dot"></button>`;
    document.body.append(overlay);
    overlay.querySelector('#calDot').onclick = next;
    overlay.querySelector('#calSkip').onclick = () => close();
  }
  session = { record, done, index: 0, busy: false };
  overlay.hidden = false;
  window.addEventListener('keydown', onKey, true);
  showDot();
}

function onKey(e) {
  if (e.key === 'Escape') close();
  else if (e.key === ' ' || e.key === 'Enter') next();
  else return;
  e.preventDefault();
  e.stopPropagation();
}

function showDot(hint) {
  const [x, y] = SPOTS[session.index], dot = overlay.querySelector('#calDot');
  dot.style.left = `${x * 100}%`;
  dot.style.top = `${y * 100}%`;
  dot.classList.remove('busy');
  overlay.querySelector('#calHint').textContent = hint || `Point ${session.index + 1} of ${SPOTS.length}. Look at the dot and say "next", or press Space.`;
}

// Record the current dot, then move to the next one (or finish).
export async function next() {
  const s = session;
  if (!s || s.busy) return;
  s.busy = true;
  const dot = overlay.querySelector('#calDot'), box = dot.getBoundingClientRect();
  dot.classList.add('busy');
  const seen = await s.record(box.left + box.width / 2, box.top + box.height / 2);
  if (session !== s) return;                    // closed while recording
  s.busy = false;
  if (!seen) return showDot('I cannot see your eyes. Face the camera, look at the dot and say "next" again.');
  s.index++;
  if (s.index < SPOTS.length) showDot();
  else close(true);
}

export function close(finished = false) {
  const s = session;
  if (!s) return;
  session = null;
  overlay.hidden = true;
  window.removeEventListener('keydown', onKey, true);
  s.done(finished);
}
