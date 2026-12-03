// Command feedback and suggestion adapter. Owner: Adiyar Malik-Aidar.
// Existing show/defer/cancel/suggestion interfaces remain supported.
import { on } from './events.js';
import { confirmation, normalise } from './commands.js';
import { CANCEL_MS, createLifecycle } from './lifecycle.js';

const $ = id => document.getElementById(id);
$('heard').setAttribute('role', 'status');
$('heard').setAttribute('aria-live', 'polite');
$('heard').setAttribute('aria-atomic', 'true');
let suggestion = null;
let suggestionSequence = 0;
let silentCancellation = false;
const lifecycleListeners = new Set();

function write(heard, chip) {
  $('heard').textContent = heard;
  $('chip').textContent = chip;
  $('chip').hidden = !chip;
  $('suggest').hidden = true;
}

function feedback(action) {
  const bar = $('cancelBar');
  bar.hidden = action.status !== 'pending';
  if (action.status === 'pending') {
    write(action.label, 'Pending — say "cancel" or show an open palm');
    bar.firstElementChild.style.transition = 'none';
    bar.firstElementChild.style.width = '100%';
    requestAnimationFrame(() => {
      if (lifecycle.getSnapshot().commandId !== action.commandId || !lifecycle.hasPending()) return;
      bar.firstElementChild.style.transition = `width ${CANCEL_MS}ms linear`;
      bar.firstElementChild.style.width = '0%';
    });
  } else if (action.status === 'cancelled') {
    if (!silentCancellation) write(action.reason === 'context-changed' ? 'Cancelled because the page or mode changed.' : 'Cancelled.', 'Cancelled');
  } else if (action.status === 'committed') {
    write(action.label, 'Committed');
  } else if (action.status === 'failed') {
    write(`${action.label} failed: ${action.reason}`, 'Failed');
  }
}

const lifecycle = createLifecycle({ onChange(action) {
  feedback(action);
  for (const listener of lifecycleListeners) {
    try { listener(Object.freeze({ ...action })); }
    catch { lifecycle.record('observer-failed', { commandId: action.commandId }); }
  }
} });

// Read-only lifecycle notifications for owner-reviewed target previews.
// Observers cannot replace the action; an observer failure must not execute it.
export function onLifecycle(listener) {
  if (typeof listener !== 'function') throw new TypeError('A lifecycle listener must be a function.');
  lifecycleListeners.add(listener);
  return () => lifecycleListeners.delete(listener);
}

export function show(heard, chip) {
  // Interim transcripts and incidental status messages must not hide a decision.
  if (lifecycle.hasPending() || suggestion) return false;
  write(heard, chip);
  return true;
}

export function defer(label, run, options = {}) {
  if (lifecycle.hasPending()) return rejectPending(label);
  dismissSuggestion('new-edit');
  return lifecycle.defer(label, run, options);
}

export function rejectPending(label) {
  lifecycle.reject(label);
  write(lifecycle.getSnapshot().label, 'Pending — finish or cancel this edit before another');
  return false;
}

export function dismissSuggestion(reason = 'dismissed') {
  if (!suggestion) return false;
  lifecycle.record('suggestion-dismissed', { ...suggestion.identity, reason });
  suggestion = null;
  $('suggest').hidden = true;
  return true;
}

export function cancel(silent = false) {
  const dismissed = dismissSuggestion('cancelled');
  let cancelled;
  silentCancellation = silent;
  try { cancelled = lifecycle.cancel(); }
  finally { silentCancellation = false; }
  if (dismissed && !cancelled && !silent) write('Cancelled.', 'Cancelled');
  return dismissed || cancelled;
}

export function setContext(context) {
  if (!lifecycle.setContext(context)) return false;
  const dismissed = dismissSuggestion('context-changed');
  if (dismissed) write('Suggestion dismissed because the page or mode changed.', 'Dismissed');
  return true;
}

export function askSuggestion(phrase, onYes, details = {}) {
  if (lifecycle.hasPending()) return rejectPending(phrase);
  dismissSuggestion('replaced');
  if (typeof phrase !== 'string' || !phrase.trim() || typeof onYes !== 'function') {
    return lifecycle.fail('Invalid suggestion', 'A suggestion needs a phrase and a confirmation callback.');
  }
  const identity = { suggestionId: `suggestion-${++suggestionSequence}`, ...lifecycle.getContext(), phrase,
    reason: details.reason ?? 'text-similarity', recognitionConfidence: details.recognitionConfidence ?? null,
    textSimilarity: details.textSimilarity ?? null, sessionId: details.sessionId ?? null, resultId: details.resultId ?? null };
  suggestion = { identity, onYes };
  lifecycle.record('suggestion-shown', identity);
  $('heard').textContent = `Did you mean "${phrase}"?`;
  $('chip').hidden = true;
  $('suggest').hidden = false;
  return true;
}

export function remindSuggestion() {
  if (!suggestion) return false;
  $('heard').textContent = `Did you mean "${suggestion.identity.phrase}"? Please repeat yes/no clearly, or use the buttons.`;
  return true;
}

export function answerSuggestion(answer) {
  const yes = typeof answer === 'boolean' ? answer : confirmation(answer);
  if (yes === null || !suggestion) return false;
  const current = suggestion;
  suggestion = null;
  $('suggest').hidden = true;
  lifecycle.record('suggestion-answered', { ...current.identity, accepted: yes });
  if (!yes) write('Suggestion dismissed.', 'Dismissed');
  else {
    try { current.onYes(current.identity.phrase); }
    catch (error) { lifecycle.fail('Suggested command', error); }
  }
  return true;
}

export const hasSuggestion = () => !!suggestion;
export const hasPending = () => lifecycle.hasPending();
export const getSnapshot = () => lifecycle.getSnapshot();
export const getTelemetry = () => lifecycle.getTelemetry();
export const clearTelemetry = () => lifecycle.clearTelemetry();
export const fail = (label, error, options) => lifecycle.fail(label, error, options);

// Existing events only. The shell render supplies page identity; mode cancels early.
on('mode', e => setContext({ mode: e.mode, pageId: null }));
on('command', e => {
  if (normalise(e.text) !== 'cancel') dismissSuggestion('another-command');
});

// Additive fields on the existing speech tracking event; see the Phase 2 contract.
// The microphone button remains informative even while pending feedback is protected.
on('tracking', e => {
  if (e.source !== 'speech' || !e.state) return;
  const button = $('micBtn');
  const running = e.requested || e.active;
  button.textContent = running ? 'Stop mic' : 'Mic';
  button.setAttribute('aria-label', running ? 'Stop microphone' : 'Start listening');
  button.setAttribute('aria-pressed', String(!!running));
  button.title = e.state === 'paused' ? 'Processing paused; microphone remains on. Say resume listening, or click to stop the microphone.' :
    e.state === 'error' ? (e.message || 'Speech error; type commands or try again.') : `Speech: ${e.state}`;
  if (['stopping', 'stopped', 'error', 'unavailable', 'paused', 'restarting'].includes(e.state)) dismissSuggestion(`speech-${e.state}`);
  const feedback = {
    idle: ['Microphone off.', 'Mic off'],
    starting: ['Starting microphone… waiting for the speech service.', 'Starting'],
    listening: ['Listening for commands.', 'Listening'],
    paused: ['Command processing paused; microphone is still on. Say "resume listening", or use "stop listening" to shut it down.', 'Paused — mic on'],
    stopping: ['Stopping microphone…', 'Stopping'],
    stopped: ['Microphone stopped. Use the Mic button or type "start listening" to start again.', 'Mic off'],
    restarting: [`Speech session ended. Retrying (${e.restarts}/3)…`, 'Reconnecting'],
    unavailable: ['Speech recognition is unavailable. Type commands instead.', 'Unavailable'],
    error: ['Speech recognition failed. Start again or type commands.', 'Speech error'],
  }[e.state];
  if (feedback) show(e.message || feedback[0], feedback[1]);
});
