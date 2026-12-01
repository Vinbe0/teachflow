// Pending edit lifecycle. Owner: Adiyar Malik-Aidar.
// Pure controller: no DOM, recogniser, mode, or shared-event dependencies.
export const CANCEL_MS = 1500;
const MAX_RECORDS = 1000;

export function createLifecycle({
  now = () => performance.now(),
  schedule = (fn, ms) => setTimeout(fn, ms),
  unschedule = timer => clearTimeout(timer),
  onChange = () => {},
} = {}) {
  let sequence = 0;
  let context = { mode: null, pageId: null };
  let revision = 0;
  let pending = null;
  let snapshot = Object.freeze({ status: 'idle', commandId: null });
  const records = [];

  function record(event, details = {}) {
    const entry = Object.freeze({ ...details, event, t: now() });
    records.push(entry);
    if (records.length > MAX_RECORDS) records.shift();
    return entry;
  }

  function identity(label, options) {
    return {
      commandId: `command-${++sequence}`,
      mode: options.mode ?? context.mode,
      pageId: options.pageId ?? context.pageId,
      targetId: options.targetId ?? null,
      trialId: options.trialId ?? null,
      source: options.source ?? null,
      label,
    };
  }

  function transition(status, action, details = {}) {
    snapshot = Object.freeze({ ...action, ...details, status });
    record(status, snapshot);
    onChange(snapshot);
  }

  function cancel(reason = 'user') {
    if (!pending) return false;
    const action = pending;
    pending = null; // invalidate even a callback already queued by the browser
    unschedule(action.timer);
    transition('cancelled', action.identity, { reason });
    return true;
  }

  function fail(label, error, options = {}) {
    const action = identity(label, options);
    const reason = error instanceof Error ? error.message : String(error || 'Action failed');
    if (pending || snapshot.status === 'committing') {
      record('failed', { ...action, reason });
      return false;
    }
    transition('failed', action, { reason });
    return false;
  }

  function reject(label = 'Another edit') {
    record('rejected', { ...identity(label, {}), reason: 'busy', pendingCommandId: snapshot.commandId });
    return false;
  }

  function defer(label, run, options = {}) {
    if (pending || snapshot.status === 'committing') return reject(label);
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      return fail('Invalid action', 'Edit options must be an object.');
    }
    options = { ...options }; // later caller mutation must not replace validation hooks
    if (typeof label !== 'string' || !label.trim() || typeof run !== 'function' ||
        (options.isCurrent != null && typeof options.isCurrent !== 'function') ||
        (options.validate != null && typeof options.validate !== 'function') ||
        run.constructor.name === 'AsyncFunction') {
      return fail('Invalid action', 'An edit needs a label and a synchronous callback.');
    }
    const action = { identity: identity(label, options), revision, timer: null };
    pending = action;
    const previewRequestedAt = now();
    transition('pending', action.identity, { previewRequestedAt, deadline: previewRequestedAt + CANCEL_MS });
    action.timer = schedule(() => {
      if (pending !== action) return;
      try {
        const current = !options.isCurrent || options.isCurrent();
        if (pending !== action) return;
        if (action.revision !== revision || !current) {
          cancel('context-changed');
          return;
        }
        const valid = !options.validate || options.validate();
        if (pending !== action) return;
        if (valid === false) throw new Error('The action is no longer valid.');
        pending = null;
        transition('committing', action.identity);
        const result = run();
        if (result === false) throw new Error('The action could not be applied.');
        if (result && typeof result.then === 'function') throw new Error('Asynchronous edits are not supported.');
        transition('committed', action.identity);
      } catch (error) {
        pending = null;
        transition('failed', action.identity, { reason: error instanceof Error ? error.message : String(error) });
      }
    }, CANCEL_MS);
    return true;
  }

  function setContext(next) {
    const value = { mode: next.mode ?? null, pageId: next.pageId ?? null };
    if (value.mode === context.mode && value.pageId === context.pageId) return false;
    context = value;
    revision++;
    cancel('context-changed');
    record('context-changed', context);
    return true;
  }

  return {
    defer, cancel, fail, reject, setContext, record,
    hasPending: () => pending !== null || snapshot.status === 'committing',
    getSnapshot: () => ({ ...snapshot }),
    getContext: () => ({ ...context }),
    getTelemetry: () => records.map(entry => ({ ...entry })),
    clearTelemetry: () => { records.length = 0; },
  };
}
