// Settings drawer: switch each input on or off, saved per laptop.
// Owner: Ademi Orynbek.
// Other modules read: sensitivityScale() (head and hand gestures) and settings.gazeDwell (ms).
// TODO(Ademi): teacher profiles.

const KEY = 'teachflow-settings';
export const settings = Object.assign({
  speech: true, hands: true, head: true, gaze: true,
  sensitivity: 3,   // 1 = needs big movements, 5 = reacts to small ones
  gazeDwell: 800,   // ms the gaze must rest on a target
  quizWidth: null,  // px; null keeps the width from the stylesheet
  largeStrip: false,
}, load());

// What gesture thresholds are multiplied by, for sensitivity 1 to 5.
const SCALES = [1.5, 1.25, 1, 0.8, 0.65];
export const sensitivityScale = () => SCALES[settings.sensitivity - 1] ?? 1;

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private window */ }
}

const rows = [['speech', 'Voice commands'], ['hands', 'Hand gestures'], ['head', 'Head gestures (quiz)'], ['gaze', 'Gaze pointing'], ['largeStrip', 'Large command-strip text']];

// key, label, min, max, step, value shown while unset, unit
const sliders = [
  ['sensitivity', 'Gesture sensitivity', 1, 5, 1, 3, ''],
  ['gazeDwell', 'Gaze dwell time', 300, 2000, 100, 800, ' ms'],
  ['quizWidth', 'Quiz panel width', 200, 520, 20, 300, ' px'],
];

const CSS = `
body.large-strip .strip-text, body.large-strip .strip-text * { font-size: 1.5rem; }
@media (min-width: 900px) {
  body.custom-quiz-width .with-panel { display: grid; grid-template-columns: minmax(0, 1fr) var(--quiz-width); }
  body.custom-quiz-width .with-panel .quiz-panel { width: auto; min-width: 0; max-width: none; }
}`;

// Puts the visual settings on the page. Runs at start-up and after every change.
function apply() {
  document.body.classList.toggle('large-strip', !!settings.largeStrip);
  document.body.classList.toggle('custom-quiz-width', !!settings.quizWidth);
  if (settings.quizWidth) document.body.style.setProperty('--quiz-width', `${settings.quizWidth}px`);
}

if (typeof document !== 'undefined') { // not there when tests import this file in Node
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  apply();
}

export function open(onChange) {
  const drawer = document.getElementById('drawer');
  const toggles = rows.map(([k, label]) => `<label class="row"><span>${label}</span><input type="checkbox" data-k="${k}" ${settings[k] ? 'checked' : ''}></label>`);
  const ranges = sliders.map(([k, label, min, max, step, unset, unit]) => {
    const value = settings[k] ?? unset;
    return `<label class="row"><span>${label}: <output data-out="${k}">${value}${unit}</output></span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
  });
  drawer.innerHTML = `<h2>Settings</h2>${toggles.join('')}${ranges.join('')}<button class="btn" id="recalibrate">Recalibrate gaze</button> <button class="btn primary" id="closeDrawer">Back to lesson</button>`;
  drawer.hidden = false;
  drawer.onchange = null;
  drawer.oninput = e => {
    const k = e.target.dataset.k;
    if (!k) return;
    const slider = sliders.find(s => s[0] === k);
    settings[k] = slider ? Number(e.target.value) : e.target.checked;
    if (slider) drawer.querySelector(`[data-out="${k}"]`).textContent = `${settings[k]}${slider[6]}`;
    save(); apply(); onChange?.(k, settings[k]);
  };
  document.getElementById('recalibrate').onclick = async () => {
    close();
    // loaded on demand because gaze.js itself imports this file
    const { calibrate } = await import('../input/gaze.js');
    calibrate();
  };
  document.getElementById('closeDrawer').onclick = close;
  window.addEventListener('keydown', onKey);
}

function onKey(e) {
  if (e.key === 'Escape') close();
}

export function close() {
  window.removeEventListener('keydown', onKey);
  document.getElementById('drawer').hidden = true;
}
