// Controlled recovery protocol adapter. Owner: Adiyar Malik-Aidar.
// The isolated walkthrough supplies its own target/action fixture. This is not Annotate.
import { CANCEL_MS, createLifecycle } from './lifecycle.js';
import { normalise, confirmation, recognitionConfidence, LOW_CONFIDENCE } from './commands.js';

export const GAZE_MAX_AGE_MS = 500;
export const AMBIGUITY_MARGIN_PX = 8;
const copy = value => JSON.parse(JSON.stringify(value));
const unique = (targets, id) => {
  const matches = targets.filter(target => target.id === id && target.enabled !== false);
  return matches.length === 1 ? matches[0] : null;
};

// Deliberate direct selection is separate from noisy gaze. A tie is never a guess.
export function gazeSelection(sample, targets, now, { maxAge = GAZE_MAX_AGE_MS, radius = 120, margin = AMBIGUITY_MARGIN_PX } = {}) {
  if (!sample || ![sample.x, sample.y, sample.t, now].every(Number.isFinite) || sample.t > now || now - sample.t > maxAge) {
    return { kind: 'unavailable', reason: 'No recent gaze sample. Look again or select an object explicitly.' };
  }
  const ranked = targets.filter(target => target.enabled !== false).map(target => {
    const b = target.box;
    if (!b || ![b.left, b.top, b.right, b.bottom].every(Number.isFinite) || b.right <= b.left || b.bottom <= b.top) return null;
    return { target, distance: Math.hypot(Math.max(b.left - sample.x, 0, sample.x - b.right), Math.max(b.top - sample.y, 0, sample.y - b.bottom)) };
  }).filter(item => item && item.distance <= radius).sort((a, b) => a.distance - b.distance);
  if (!ranked.length) return { kind: 'unavailable', reason: 'No nearby slide object. Look again or select an object explicitly.' };
  if (!unique(targets, ranked[0].target.id) || (ranked[1] && ranked[1].distance - ranked[0].distance <= margin)) {
    return { kind: 'ambiguous', reason: 'Adjacent objects are ambiguous. Select A or B deliberately.' };
  }
  return { kind: 'selected', target: ranked[0].target, source: sample.simulated ? 'simulated-gaze' : 'gaze' };
}

export function createRecovery({ getTargets, prepare, now = () => performance.now(), schedule, unschedule, onChange = () => {} }) {
  let pageId = 'recovery:slide-1', trial = null, sequence = 0, selected = null, gaze = null;
  let suggestion = null, history = [], recognition = null, message = 'Start a controlled trial.', completed = [];
  const unrecoveredWrongCommits = new Set();
  const lifecycle = createLifecycle({ now, schedule, unschedule, onChange: transition });
  const record = (event, details = {}) => lifecycle.record(event, { trialId: trial?.trialId ?? null, pageId, ...details });
  const notify = () => onChange(getState());
  const live = id => unique(getTargets(), id);
  const snapshotTarget = target => Object.freeze({ id: target.id, label: target.label, revision: target.revision ?? 0, pageId });
  const valid = target => {
    const current = live(target.id);
    return pageId === target.pageId && current && current.label === target.label && (current.revision ?? 0) === target.revision;
  };
  function choice() {
    if (selected) return valid(selected) ? { kind: 'selected', target: selected, source: 'direct-selection' } : { kind: 'unavailable', reason: 'Selected object changed. Select it again.' };
    return gazeSelection(gaze, getTargets(), now());
  }
  function observeSelection(value) {
    if (!trial || trial.outcome || value.kind !== 'selected') return;
    const id = value.target.id;
    if (trial.lastSelectedId !== id) record('recovery-selection', { targetId: id, inputModality: value.source });
    trial.lastSelectedId = id;
    if ((trial.cancelledAt != null || trial.undoneAt != null) && id === trial.intendedTargetId && trial.reselectedAt == null) {
      trial.reselectedAt = now();
      record('recovery-reselected', { targetId: id, wrongCommandId: trial.wrongCommandId });
    }
  }
  function transition(action) {
    if (!trial) return;
    if (action.status === 'pending' && action.targetId !== trial.intendedTargetId && trial.wrongPreviewAt == null) {
      trial.wrongPreviewAt = action.previewRequestedAt;
      trial.wrongCommandId = action.commandId;
      trial.wrongTargetId = action.targetId;
      record('recovery-wrong-preview', { commandId: action.commandId, targetId: action.targetId, intendedTargetId: trial.intendedTargetId });
    }
    if (action.status === 'cancelled' && action.commandId === trial.wrongCommandId && action.reason === 'user' && trial.cancelledAt == null) {
      trial.cancelledAt = now();
      record('recovery-cancelled', { commandId: action.commandId, targetId: action.targetId });
    }
    if (action.status === 'committed') {
      // A legitimate edit changes revision without invalidating its current direct choice.
      if (selected?.id === action.targetId && live(action.targetId)) selected = snapshotTarget(live(action.targetId));
      record('recovery-action-committed', { commandId: action.commandId, targetId: action.targetId });
      if (action.targetId !== trial.intendedTargetId) unrecoveredWrongCommits.add(action.commandId);
      if (action.targetId === trial.intendedTargetId) {
        const recovered = trial.wrongPreviewAt != null && trial.reselectedAt != null &&
          (trial.cancelledAt != null || trial.undoneAt != null) && unrecoveredWrongCommits.size === 0;
        trial.correctedAt = now();
        trial.outcome = recovered ? 'success' : trial.wrongPreviewAt == null ? 'practice-only' : 'failure';
        trial.correctedCommandId = action.commandId;
        record('recovery-complete', { ...summary(), commandId: action.commandId, targetId: action.targetId });
      }
    }
    message = action.status === 'pending' ? `Recognized “${recognition?.text}” → ${action.label}. You have ${CANCEL_MS / 1000} seconds to cancel.` :
      action.status === 'cancelled' ? 'Cancelled. The pending object was not changed. Select the intended object again.' :
      action.status === 'committed' ? `Committed to ${action.label}.${trial.outcome === 'success' ? ' Recovery complete.' : ' Undo is available.'}` :
      action.status === 'failed' ? `Failed: ${action.reason}` : message;
    notify();
  }
  function summary() {
    if (!trial) return null;
    const base = trial.cancelledAt ?? trial.undoneAt;
    return { ...copy(trial), recoveryPath: trial.cancelledAt != null ? 'cancel' : trial.undoneAt != null ? 'undo' : null,
      cancellationMs: trial.cancelledAt != null ? trial.cancelledAt - trial.wrongPreviewAt : null,
      undoMs: trial.undoneAt != null ? trial.undoneAt - trial.wrongPreviewAt : null,
      reselectionMs: trial.reselectedAt != null && base != null ? trial.reselectedAt - base : null,
      totalRecoveryMs: trial.outcome === 'success' ? trial.correctedAt - trial.wrongPreviewAt : null };
  }
  function getState() {
    const current = choice(), action = lifecycle.getSnapshot();
    return { pageId, trial: summary(), selection: current.kind === 'selected' ? { kind: current.kind, id: current.target.id, label: current.target.label, source: current.source } : current,
      action, pending: lifecycle.hasPending(), suggestion: suggestion ? { text: suggestion.recognition.text, target: { ...suggestion.target } } : null,
      recognition: recognition && { ...recognition }, message };
  }
  function close(outcome) {
    if (trial && !trial.outcome) { trial.outcome = outcome; record('recovery-ended', { outcome }); }
    if (trial) { completed.push(summary()); if (completed.length > 50) completed.shift(); }
  }
  function start({ participantId = 'DEMO', trialNumber = 1, intendedTargetId, runKind = 'simulation' } = {}) {
    if (!live(intendedTargetId) || !Number.isSafeInteger(trialNumber) || trialNumber < 1 || !['simulation', 'practice', 'participant'].includes(runKind) ||
        typeof participantId !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(participantId)) throw new Error('Use a valid target, anonymous participant ID and positive trial number.');
    lifecycle.cancel('trial-reset'); close('aborted');
    selected = gaze = suggestion = recognition = null; history = [];
    unrecoveredWrongCommits.clear();
    trial = { trialId: `recovery-${++sequence}`, participantId, trialNumber, runKind, intendedTargetId, startedAt: now(), wrongPreviewAt: null, wrongCommandId: null,
      wrongTargetId: null, cancelledAt: null, undoneAt: null, reselectedAt: null, correctedAt: null, correctedCommandId: null, outcome: null, lastSelectedId: null };
    lifecycle.setContext({ mode: 'recovery', pageId });
    record('recovery-started', { participantId, trialNumber, runKind, intendedTargetId });
    message = `Trial started. Intended object: ${live(intendedTargetId).label}. Select the wrong object, then say “circle this”.`;
    notify();
  }
  function select(id) {
    if (!trial || trial.outcome) return false;
    const target = live(id);
    if (!target) { message = 'Object unavailable. Choose an existing object.'; notify(); return false; }
    selected = snapshotTarget(target); gaze = null;
    observeSelection(choice()); notify(); return true;
  }
  function sample(value) {
    if (!trial || trial.outcome) return false;
    selected = null; gaze = value && { ...value };
    observeSelection(choice()); notify(); return true;
  }
  function execute(target) {
    if (!valid(target)) { message = 'Target unavailable or changed. Select it again.'; record('recovery-invalid-target', { targetId: target.id }); notify(); return false; }
    let out;
    try {
      out = prepare(target.id);
      if (!out || typeof out.apply !== 'function' || out.apply.constructor.name === 'AsyncFunction') throw new Error('A synchronous action is required.');
    } catch (error) { lifecycle.fail('Circle', error, { targetId: target.id, trialId: trial.trialId }); return false; }
    const validate = () => {
      if (!valid(target)) throw new Error('The captured target is no longer valid.');
      if (out.validate?.() === false) throw new Error('The action is no longer valid.');
    };
    return lifecycle.defer(target.label, () => {
      validate(); const applied = out.apply();
      if (applied === false || (applied && typeof applied.then === 'function')) return applied;
      history.push({ pageId, targetId: target.id, commandId: lifecycle.getSnapshot().commandId, undo: out.undo });
    }, { mode: 'recovery', pageId, targetId: target.id, trialId: trial.trialId, source: recognition.source,
      validate, isCurrent: () => pageId === target.pageId });
  }
  function cancel() {
    const proposed = !!suggestion; suggestion = null;
    const cancelled = lifecycle.cancel();
    selected = gaze = null;
    if (proposed) { record('recovery-confirmation-dismissed'); message = 'Confirmation cancelled. No object was changed.'; }
    else if (!cancelled) message = 'Nothing pending to cancel. Use undo for a committed action.';
    notify(); return cancelled || proposed;
  }
  function undo() {
    if (lifecycle.hasPending()) { lifecycle.reject('Undo'); message = 'Finish or cancel the pending edit before undo.'; notify(); return false; }
    suggestion = null;
    const entry = history.at(-1);
    if (!entry || entry.pageId !== pageId || typeof entry.undo !== 'function') { message = 'Nothing supported to undo on this page.'; notify(); return false; }
    try {
      if (entry.undo() === false) throw new Error('The committed object changed; undo is unavailable.');
      unrecoveredWrongCommits.delete(entry.commandId);
      history.pop(); record('recovery-undo', { commandId: entry.commandId, targetId: entry.targetId });
      if (entry.commandId === trial?.wrongCommandId && trial.undoneAt == null) trial.undoneAt = now();
      selected = gaze = null; message = 'Committed action undone. Select the intended object again.'; notify(); return true;
    } catch (error) { message = `Undo failed: ${error.message}`; record('recovery-undo-failed', { targetId: entry.targetId }); notify(); return false; }
  }
  function submit(text, { source = 'typed', confidence = null, sessionId = null, resultId = null } = {}) {
    const normalized = normalise(text);
    if (normalized === 'cancel') return cancel();
    if (!trial || trial.outcome) { message = 'Start a new trial first.'; notify(); return false; }
    const asr = recognitionConfidence(confidence), low = ['speech', 'simulated-speech'].includes(source) && asr !== null && asr < LOW_CONFIDENCE;
    if (suggestion && confirmation(text) !== null) {
      if (low) { message = 'Please confirm clearly or use the confirmation buttons.'; notify(); return false; }
      const prior = suggestion; suggestion = null;
      if (!confirmation(text)) { message = 'Confirmation dismissed. No object was changed.'; notify(); return false; }
      recognition = prior.recognition;
      if (prior.kind === 'undo') {
        if (history.at(-1)?.commandId !== prior.commandId) { message = 'Undo selection changed. Repeat undo.'; notify(); return false; }
        return undo();
      }
      return execute(prior.target);
    }
    if (!['circle this', 'undo'].includes(normalized)) {
      if (source === 'typed') { suggestion = null; message = 'Use “circle this”, “cancel” or “undo”.'; notify(); }
      return false;
    }
    suggestion = null;
    if (normalized === 'undo') {
      if (low && !lifecycle.hasPending() && history.length) {
        const entry = history.at(-1), target = live(entry.targetId);
        if (target) {
          recognition = { text, normalized, source, confidence: asr, sessionId, resultId };
          suggestion = { kind: 'undo', commandId: entry.commandId, target: snapshotTarget(target), recognition };
          message = `Did you mean “undo” → ${target.label}?`; notify(); return false;
        }
      }
      return undo();
    }
    if (lifecycle.hasPending()) { lifecycle.reject(text); message = 'Pending target is frozen. Finish or cancel this edit before another command.'; notify(); return false; }
    const value = choice();
    if (value.kind !== 'selected') { message = value.reason; record('recovery-selection-rejected', { reason: value.kind }); notify(); return false; }
    recognition = { text, normalized, source, confidence: asr, sessionId, resultId };
    trial.inputModality ??= source;
    trial.selectionModality ??= value.source;
    record('recovery-recognized', { ...recognition, targetId: value.target.id });
    const target = snapshotTarget(value.target);
    if (low) { suggestion = { target, recognition }; message = `Did you mean “${text}” → ${target.label}?`; notify(); return false; }
    return execute(target);
  }
  function navigate(nextPageId) {
    if (typeof nextPageId !== 'string' || !nextPageId) throw new Error('A page identity is required.');
    if (nextPageId === pageId) return false;
    lifecycle.cancel('context-changed'); close('aborted-navigation'); trial = null;
    pageId = nextPageId; selected = gaze = suggestion = null; history = [];
    lifecycle.setContext({ mode: 'recovery', pageId }); message = 'Page changed. Pending work and trial stopped.'; notify(); return true;
  }
  return { start, select, sample, submit, cancel, undo, navigate, getState,
    getTelemetry: lifecycle.getTelemetry,
    exportRecord: () => ({ schemaVersion: 1, clock: 'performance.now()', timeUnit: 'ms', timingOrigin: 'pending-preview-request (not physical paint)',
      currentTrial: summary(), previousTrials: copy(completed), events: lifecycle.getTelemetry() }),
  };
}
