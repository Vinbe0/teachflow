// Nine-point gaze calibration screen: look at the dot, say "next" (or press Space,
// or click the dot). The screen only shows the dots and reports when the teacher
// moves on; input/gaze.js does the recording.
// Owner: Achmatylla Nassimi.

// dot positions as fractions of the window, row by row
const SPOTS = [0.08, 0.5, 0.92].flatMap(y => [0.08, 0.5, 0.92].map(x => [x, y]));
// after the nine points: four places in between, used only to measure how accurate the result is
const CHECKS = [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]];

let overlay = null;
let session = null;           // { record, done, index, busy }

export const isOpen = () => !!session;

// record(x, y) -> Promise<boolean> (false = no eyes seen)
// check(x, y)  -> Promise<number|null>, the error in pixels at that point (optional)
// done(finished, error) when the screen closes; error is the average of the checks, or null
export function open({ record, check, done }) {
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
  session = { record, check, done, index: 0, busy: false };
  overlay.hidden = false;
  window.addEventListener('keydown', onKey, true);
  showDot();
}

function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;   // leave browser shortcuts alone
  e.stopPropagation();                              // arrows, P, Y, N must not act on the lesson behind this screen
  if (e.key === 'Escape') close();
  else if (e.key === ' ' || e.key === 'Enter') next();
  else return;
  e.preventDefault();
}

function place([x, y], hint, busy = false) {
  const dot = overlay.querySelector('#calDot');
  dot.style.left = `${x * 100}%`;
  dot.style.top = `${y * 100}%`;
  dot.classList.toggle('busy', busy);
  overlay.querySelector('#calHint').textContent = hint;
  const box = dot.getBoundingClientRect();
  return [box.left + box.width / 2, box.top + box.height / 2];
}

function showDot(hint) {
  place(SPOTS[session.index], hint || `Point ${session.index + 1} of ${SPOTS.length}. Keep your head still, look at the dot and say "next", or press Space.`);
}

// No "next" needed here: the dot visits each place by itself while the teacher follows it.
async function runChecks(s) {
  const errors = [];
  for (let i = 0; i < CHECKS.length; i++) {
    const [x, y] = place(CHECKS[i], `Checking accuracy, ${i + 1} of ${CHECKS.length}. Just keep looking at the dot.`, true);
    const err = await s.check(x, y);
    if (session !== s) return;                  // closed while checking
    if (err != null) errors.push(err);
  }
  close(true, errors.length ? errors.reduce((a, b) => a + b, 0) / errors.length : null);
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
  else if (s.check) { s.busy = true; runChecks(s); }
  else close(true);
}

export function close(finished = false, error = null) {
  const s = session;
  if (!s) return;
  session = null;
  overlay.hidden = true;
  window.removeEventListener('keydown', onKey, true);
  s.done(finished, error);
}
