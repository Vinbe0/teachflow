// Speech input through the Web Speech API. Owner: Adiyar Malik-Aidar.
// Word times are first-observed transcript times, not acoustic word boundaries.
import { emit } from '../core/events.js';
import { normalise, recognitionConfidence } from '../core/commands.js';

export const MAX_RESTARTS = 3;
export const SESSION_TIMEOUT_MS = 10000;
const IDLE_SESSION_MS = 3000;
let session = null;
let sequence = 0;
let requested = false;
let paused = false;
let restarts = 0;
let retryTimer = null;
let lastError = null;
let state = 'idle';
const controlsWhilePaused = new Set(['start listening', 'resume listening', 'stop listening', 'cancel']);
const messages = {
  'not-allowed': 'Microphone permission denied. Allow access in browser settings, then start again.',
  'service-not-allowed': 'Speech recognition is blocked by the browser or service. Type commands instead.',
  'audio-capture': 'No usable microphone was found. Check the microphone, then start again.',
  network: 'Speech recognition network failure.',
  'no-speech': 'No speech was detected.',
  aborted: 'Speech recognition was interrupted. Start again when ready.',
  'language-not-supported': 'The speech service does not support English (en-US). Type commands instead.',
  'restart-limit': 'Speech recognition stopped after 3 automatic retries. Start again or type commands.',
  timeout: 'The speech service did not respond. Use the browser microphone control if it remains active.',
};

export function supported() {
  return typeof (window.SpeechRecognition || window.webkitSpeechRecognition) === 'function';
}

export function getStatus() {
  return { state, requested, paused, active: !!session?.started,
    sessionId: session?.id ?? null, restarts, error: lastError };
}

function publish(next, extra = {}) {
  state = next;
  emit('tracking', { source: 'speech', ok: next === 'listening', ...getStatus(), ...extra });
}

function clearRetry() {
  if (retryTimer !== null) clearTimeout(retryTimer);
  retryTimer = null;
}

function clearWatchdog(current) {
  if (current?.watchdog != null) clearTimeout(current.watchdog);
}

function shutdown(current) {
  current.closed = true; // suppress buffered results before asking the browser to stop
  current.words.clear();
  clearWatchdog(current);
  try {
    if (typeof current.rec.abort === 'function') current.rec.abort();
    else current.rec.stop();
  } catch {
    // Keep the session until end; never claim that the microphone has stopped.
  }
  if (session !== current) return; // some recognisers dispatch end synchronously
  current.watchdog = setTimeout(() => {
    if (session !== current) return;
    requested = false;
    lastError = 'timeout';
    publish('error', { message: messages.timeout });
  }, SESSION_TIMEOUT_MS);
}

function retry() {
  if (!requested) return;
  if (restarts >= MAX_RESTARTS) {
    requested = false;
    const previousError = lastError;
    lastError = 'restart-limit';
    publish('error', { message: previousError === 'network'
      ? 'The browser’s speech service could not connect. Try Chrome or Edge, or check your VPN connection. You can also type commands.'
      : messages[lastError] });
    return;
  }
  const retryIn = 250 * 2 ** restarts++;
  publish('restarting', { retryIn, message: lastError ? messages[lastError] : null });
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (requested) begin();
  }, retryIn);
}

function renew() {
  if (!requested) return;
  publish('renewing');
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (requested) begin();
  }, 250);
}

function begin() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const current = { id: `speech-${++sequence}`, rec: null, started: false,
    closed: false, finalized: new Set(), ignored: new Set(), words: new Map(), watchdog: null,
    renewal: false };
  session = current;
  publish('starting');
  try {
    const rec = current.rec = new SR();
    rec.lang = 'en-US';
    rec.continuous = false;
    rec.interimResults = true;
    rec.onstart = () => {
      if (session !== current || current.closed || !requested) return;
      clearWatchdog(current);
      current.started = true;
      current.startedAt = performance.now();
      lastError = null;
      publish(paused ? 'paused' : 'listening');
    };
    rec.onresult = e => {
      if (session !== current || current.closed || !requested || !current.started) return;
      const results = e.results;
      const first = e.resultIndex;
      if (!results || !Number.isInteger(first) || first < 0 || first > results.length) return;
      for (const index of current.words.keys()) if (index >= results.length) current.words.delete(index);
      for (const index of current.ignored) if (index >= results.length) current.ignored.delete(index);
      for (let i = first; i < results.length; i++) {
        if (session !== current || current.closed || !requested) break; // a final may stop listening
        const result = results[i];
        if (!result || current.finalized.has(i)) continue;
        const text = typeof result[0]?.transcript === 'string' ? result[0].transcript.trim() : '';
        const tokens = text ? text.split(/\s+/) : [];
        const previous = current.words.get(i) || [];
        let prefix = 0;
        while (prefix < tokens.length && previous[prefix]?.word === tokens[prefix]) prefix++;
        const words = tokens.map((word, j) => ({ word, t: j < prefix ? previous[j].t : performance.now() }));
        current.words.set(i, words);
        if (result.isFinal) {
          current.finalized.add(i); // identity deduplication; repeated text at a NEW index is valid
          current.words.delete(i);
        }
        const control = controlsWhilePaused.has(normalise(text));
        if (paused && !control) current.ignored.add(i);
        if (!text || (paused && (!result.isFinal || !control)) || (current.ignored.has(i) && !control)) continue;
        const identity = { sessionId: current.id, resultId: `${current.id}:${i}`, resultIndex: i };
        if (result.isFinal) {
          emit('speech:final', { ...identity, text, words,
            confidence: recognitionConfidence(result[0]?.confidence) });
          if (requested && session === current && !current.closed) {
            current.renewal = true;
            restarts = 0;
          }
        } else emit('speech:interim', { ...identity, text });
      }
    };
    rec.onnomatch = () => {
      if (session === current && !current.closed && requested && !paused) {
        publish('listening', { message: 'No clear speech command was recognised. Repeat or type a command.' });
      }
    };
    rec.onerror = e => {
      if (session !== current || current.closed || !requested) return;
      lastError = typeof e.error === 'string' ? e.error : 'unknown';
      if (lastError === 'no-speech') {
        current.renewal = true;
        lastError = null;
        restarts = 0;
        shutdown(current);
        return;
      }
      const recoverable = lastError === 'network';
      if (!recoverable) requested = false;
      publish('error', { message: messages[lastError] || 'Speech recognition failed. Start again or type commands.' });
      shutdown(current); // restart only after end, never while the old service is active
    };
    rec.onend = () => {
      if (session !== current) return;
      clearWatchdog(current);
      session = null;
      current.words.clear();
      const idle = current.started && !current.closed && !lastError &&
        performance.now() - current.startedAt >= IDLE_SESSION_MS;
      if (requested && (current.renewal || idle) && !lastError) {
        restarts = 0;
        renew();
      }
      else if (requested) retry();
      else publish(lastError ? 'error' : 'stopped', { message: lastError ? messages[lastError] : null });
    };
    rec.start();
    if (session === current && !current.started && !current.closed) {
      current.watchdog = setTimeout(() => {
        if (session !== current || current.started || current.closed) return;
        requested = false;
        lastError = 'timeout';
        publish('error', { message: messages.timeout });
        shutdown(current);
      }, SESSION_TIMEOUT_MS);
    }
  } catch (error) {
    clearWatchdog(current);
    session = null;
    requested = false;
    lastError = error?.name === 'NotAllowedError' ? 'not-allowed' : 'start-failed';
    publish('error', { message: messages[lastError] || 'Speech recognition could not start. Start again or type commands.' });
  }
}

export function start() {
  if (!supported()) {
    requested = false;
    publish('unavailable', { message: 'This browser has no speech recognition. Type commands or use a supported browser.' });
    return false;
  }
  if (requested) {
    if (paused) return resume();
    publish(state); // idempotent; do not create a second recogniser or reset retry limits
    return false;
  }
  if (session) { // wait for shutdown; do not start a competing microphone session
    publish(state, { message: 'Wait for the microphone to stop, then start again.' });
    return false;
  }
  clearRetry();
  requested = true;
  paused = false;
  restarts = 0;
  lastError = null;
  begin();
  return requested;
}

export function stop() {
  const hadSession = requested || !!session;
  requested = false;
  paused = false;
  lastError = null;
  clearRetry();
  if (session) {
    publish('stopping');
    shutdown(session);
  } else publish('stopped');
  return hadSession;
}

export function pause() {
  if (!requested || !session?.started || session.closed) {
    publish(state, { message: 'No active microphone to pause. Use start listening first.' });
    return false;
  }
  paused = true;
  for (const index of session.words.keys()) session.ignored.add(index);
  session.words.clear();
  publish('paused');
  return true;
}

export function resume() {
  if (!requested) return start();
  paused = false;
  session?.words.clear();
  publish(session?.started && !session.closed ? 'listening' : state);
  return true;
}

// Do not keep restarting recognition when this document leaves the browser.
window.addEventListener('pagehide', () => stop());
