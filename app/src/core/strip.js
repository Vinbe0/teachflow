// Command strip at the bottom of the stage: shows what was heard, the command
// that will run, the 1.5 s cancel window and "Did you mean ...?".
// Owner: Adiyar Malik-Aidar (on-screen feedback).

const CANCEL_MS = 1500;
let pending = null;
let suggestion = null;
const $ = id => document.getElementById(id);

export function show(heard, chip) {
  $('heard').textContent = heard;
  $('chip').textContent = chip;
  $('chip').hidden = !chip;
  $('suggest').hidden = true;
}

export function defer(label, run) {
  if (pending) { const first = pending; cancel(true); first.run(); }   // a new edit confirms the one still waiting
  const bar = $('cancelBar');
  bar.hidden = false;
  bar.firstElementChild.style.transition = 'none';
  bar.firstElementChild.style.width = '100%';
  requestAnimationFrame(() => {
    bar.firstElementChild.style.transition = `width ${CANCEL_MS}ms linear`;
    bar.firstElementChild.style.width = '0%';
  });
  const timer = setTimeout(() => { pending = null; bar.hidden = true; run(); show(label, 'Done'); }, CANCEL_MS);
  pending = { timer, run };
  show(label, 'Say "cancel" or show an open palm');
}

export function cancel(silent = false) {
  if (!pending) return false;
  clearTimeout(pending.timer); pending = null;
  $('cancelBar').hidden = true;
  if (!silent) show('Cancelled.', 'Cancelled');
  return true;
}

export function askSuggestion(phrase, onYes) {
  suggestion = { phrase, onYes };
  $('heard').textContent = `Did you mean "${phrase}"?`;
  $('chip').hidden = true;
  $('suggest').hidden = false;
}

export function answerSuggestion(yes) {
  const s = suggestion; suggestion = null;
  $('suggest').hidden = true;
  if (!s) return false;
  if (yes) s.onYes(s.phrase); else show('Suggestion dismissed.', 'Dismissed');
  return true;
}

export const hasSuggestion = () => !!suggestion;
