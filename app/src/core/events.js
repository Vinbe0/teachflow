// Shared, time-stamped event log. Every input module writes here and every
// consumer reads from here, so modules never call each other directly.
// Owner: shared (changes need a review from all four members).
//
// Event types used in the app (payloads are plain objects):
//   speech:interim  { text }
//   speech:final    { text, words: [{ word, t }] }   t = performance.now() at that word
//   gesture         { name: 'swipe-left' | 'swipe-right' | 'open-palm' | 'pinch' }
//   head            { name: 'nod' | 'shake' }
//   gaze            { x, y }                          viewport pixels
//   tracking        { source: 'hands' | 'face' | 'gaze', ok: boolean }
//   mode            { mode }
//   command         { text, source, ok }

const listeners = new Map();
const log = [];
const MAX = 2000;

export function emit(type, payload = {}) {
  const event = { type, t: performance.now(), ...payload };
  log.push(event);
  if (log.length > MAX) log.shift();
  for (const fn of listeners.get(type) || []) fn(event);
  for (const fn of listeners.get('*') || []) fn(event);
  return event;
}

export function on(type, fn) {
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(fn);
  return () => listeners.get(type).delete(fn);
}

// The event of a given type closest in time to t (used by gaze + speech fusion).
export function nearest(type, t, maxGapMs = 400) {
  let best = null;
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (e.type !== type) continue;
    const gap = Math.abs(e.t - t);
    if (gap <= maxGapMs && (!best || gap < Math.abs(best.t - t))) best = e;
    if (e.t < t - maxGapMs) break;
  }
  return best;
}

export function recent(type, ms = 2000) {
  const now = performance.now();
  return log.filter(e => e.type === type && now - e.t <= ms);
}
