// Settings drawer: switch each input on or off, saved per laptop.
// Owner: Ademi Orynbek.
// TODO(Ademi): gesture sensitivity and gaze dwell sliders, quiz panel width,
// large command-strip text, "recalibrate gaze" button, teacher profiles.

const KEY = 'teachflow-settings';
export const settings = Object.assign({ speech: true, hands: true, head: true, gaze: true }, load());

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private window */ }
}

const rows = [['speech', 'Voice commands'], ['hands', 'Hand gestures'], ['head', 'Head gestures (quiz)'], ['gaze', 'Gaze pointing']];

export function open(onChange) {
  const drawer = document.getElementById('drawer');
  drawer.innerHTML = `<h2>Settings</h2>${rows.map(([k, label]) => `<label class="row"><span>${label}</span><input type="checkbox" data-k="${k}" ${settings[k] ? 'checked' : ''}></label>`).join('')}<button class="btn primary" id="closeDrawer">Back to lesson</button>`;
  drawer.hidden = false;
  drawer.onchange = e => { const k = e.target.dataset.k; if (!k) return; settings[k] = e.target.checked; save(); onChange?.(k, settings[k]); };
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
