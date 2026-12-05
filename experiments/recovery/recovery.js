// Controlled fixture UI. Owner: Adiyar Malik-Aidar. No production mode registration.
import { createRecovery } from '../../app/src/core/recovery.js';
import { CANCEL_MS } from '../../app/src/core/lifecycle.js';
import * as speech from '../../app/src/input/speech.js';
import { on } from '../../app/src/core/events.js';

const $ = id => document.getElementById(id);
const objects = [{ id: 'object-a', label: 'A · Demand rises', element: $('objectA'), circled: false, revision: 0 },
  { id: 'object-b', label: 'B · Supply rises', element: $('objectB'), circled: false, revision: 0 }];
const text = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
let lastPending = null, replaySequence = 0, pointer = null, onSlide = true;
function targets() {
  return onSlide ? objects.map(object => ({ id: object.id, label: object.label, revision: object.revision, box: object.element.getBoundingClientRect() })) : [];
}
const recovery = createRecovery({ getTargets: targets,
  prepare(id) {
    const object = objects.find(item => item.id === id), revision = object.revision;
    if (object.circled) throw new Error('That object is already circled. Undo or reset the trial.');
    return {
      validate: () => !object.circled && object.revision === revision,
      apply() { object.circled = true; object.revision++; },
      undo() {
        if (!object.circled || object.revision !== revision + 1) return false;
        object.circled = false; object.revision++;
      },
    };
  }, onChange: render,
});
function render(state) {
  for (const object of objects) {
    object.element.classList.toggle('selected', state.selection.id === object.id);
    object.element.classList.toggle('pending', state.pending && state.action.targetId === object.id);
    object.element.classList.toggle('circled', object.circled);
    object.element.setAttribute('aria-pressed', String(state.selection.id === object.id));
    object.element.querySelector('.mark-state').textContent = object.circled ? 'Circled · committed' : 'Unchanged';
  }
  text('goal', state.trial ? `Intended: ${objects.find(object => object.id === state.trial.intendedTargetId).label}` : onSlide ? 'Start a trial. Choose the intended object above.' : 'Trial stopped. Return and start a trial.');
  text('recognized', state.recognition ? `Recognized command: “${state.recognition.text}” · ${state.recognition.source}${state.recognition.confidence == null ? ' · confidence unavailable' : ` · confidence ${state.recognition.confidence}`}` : 'Recognized command: none');
  text('target', state.selection.kind === 'selected' ? `Current choice: ${state.selection.label} · ${state.selection.source}` : `Current choice: ${state.selection.reason}`);
  text('frozen', state.pending ? `Frozen pending target: ${state.action.label} · ${state.action.commandId}` : 'Frozen pending target: none');
  text('status', state.message);
  $('confirmation').hidden = !state.suggestion;
  $('countdown').hidden = !state.pending;
  if (state.pending && state.action.commandId !== lastPending) {
    const bar = $('countdown').firstElementChild;
    bar.style.transition = 'none'; bar.style.width = '100%';
    requestAnimationFrame(() => { if (!recovery.getState().pending) return; bar.style.transition = `width ${CANCEL_MS}ms linear`; bar.style.width = '0%'; });
    lastPending = state.action.commandId;
  }
  const trial = state.trial;
  text('metrics', trial ? JSON.stringify({ runKind: trial.runKind, participantId: trial.participantId, trialNumber: trial.trialNumber,
    wrongTarget: trial.wrongTargetId, intendedTarget: trial.intendedTargetId, outcome: trial.outcome,
    cancellationMs: trial.cancellationMs, reselectionMs: trial.reselectionMs, totalRecoveryMs: trial.totalRecoveryMs, undoMs: trial.undoMs }, null, 2) : 'No current trial. Download to retain earlier local records.');
}
$('trialForm').onsubmit = event => {
  event.preventDefault();
  try {
    // Abort the old context before resetting the disposable fixture state.
    recovery.navigate('recovery:reset');
    onSlide = true; $('objects').hidden = false; $('return').hidden = true;
    objects.forEach(object => { object.circled = false; object.revision++; });
    recovery.navigate('recovery:slide-1');
    recovery.start({ participantId: $('participant').value, trialNumber: Number($('trialNumber').value), intendedTargetId: $('intended').value, runKind: $('runKind').value });
  } catch (error) { text('status', error.message); }
};
objects.forEach(object => object.element.onclick = () => recovery.select(object.id));
$('replay').onclick = () => recovery.submit('circle this', { source: 'simulated-speech', confidence: 1, sessionId: 'transcript-replay', resultId: `replay-${++replaySequence}` });
$('cancel').onclick = () => recovery.cancel();
$('undo').onclick = () => recovery.undo();
$('yes').onclick = () => recovery.submit('yes');
$('no').onclick = () => recovery.submit('no');
$('commandForm').onsubmit = event => { event.preventDefault(); recovery.submit($('command').value); $('command').value = ''; };
window.addEventListener('keydown', event => {
  if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) && event.key.toLowerCase() === 'p') { event.preventDefault(); recovery.cancel(); }
});
$('objects').onpointermove = event => { pointer = { x: event.clientX, y: event.clientY }; };
$('objects').onpointerleave = () => { pointer = null; if ($('pointerGaze').checked) recovery.sample(null); };
setInterval(() => {
  if ($('pointerGaze').checked && pointer) recovery.sample({ ...pointer, t: performance.now(), simulated: true });
}, 100);
$('pointerGaze').onchange = () => { pointer = null; recovery.sample(null); };
$('leave').onclick = () => {
  recovery.navigate('recovery:away'); onSlide = false; $('objects').hidden = true; $('return').hidden = false;
};
$('return').onclick = () => { onSlide = true; $('objects').hidden = false; $('return').hidden = true; recovery.navigate('recovery:slide-1'); };
$('mic').onclick = () => { const status = speech.getStatus(); if (status.requested || status.active) speech.stop(); else speech.start(); };
on('speech:final', event => recovery.submit(event.text, { source: 'speech', confidence: event.confidence, sessionId: event.sessionId, resultId: event.resultId }));
on('tracking', event => {
  if (event.source !== 'speech') return;
  text('micState', `Microphone: ${event.state}${event.message ? ` · ${event.message}` : ''}`);
  text('mic', event.requested || event.active ? 'Stop microphone' : 'Start microphone');
});
window.addEventListener('pagehide', () => speech.stop());
$('download').onclick = () => {
  const blob = new Blob([JSON.stringify(recovery.exportRecord(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob), anchor = document.createElement('a');
  anchor.href = url; anchor.download = 'teachflow-recovery-record.json'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
render(recovery.getState());
