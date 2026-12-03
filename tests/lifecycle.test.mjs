import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeClock, loadModule } from './helpers/app.mjs';

const { createLifecycle, CANCEL_MS } = await loadModule('core/lifecycle.js');
function setup() {
  const clock = fakeClock();
  const states = [];
  const controller = createLifecycle({ ...clock, onChange: value => states.push(value.status) });
  return { clock, controller, states };
}

test('successful action keeps the 5000 ms window and executes exactly once', () => {
  const { clock, controller, states } = setup();
  let count = 0;
  assert.equal(CANCEL_MS, 5000);
  assert.equal(controller.getSnapshot().status, 'idle');
  controller.defer('Draw', () => count++);
  clock.advance(4999);
  assert.equal(count, 0);
  clock.advance(1);
  clock.advance(10000);
  clock.callbacks[0](); // simulate an accidentally repeated queued callback
  assert.equal(count, 1);
  assert.deepEqual(states, ['pending', 'committing', 'committed']);
});

test('cancellation at 4999 ms invalidates even an already queued callback', () => {
  const { clock, controller } = setup();
  let count = 0;
  controller.defer('Draw', () => count++);
  clock.advance(4999);
  assert.equal(controller.cancel(), true);
  assert.equal(controller.cancel(), false);
  clock.callbacks[0]();
  clock.advance(10000);
  assert.equal(count, 0);
  assert.equal(controller.getSnapshot().status, 'cancelled');
});

test('a second action neither replaces nor commits the first or resets its deadline', () => {
  const { clock, controller } = setup();
  const applied = [];
  controller.defer('A', () => applied.push('A'));
  const identity = controller.getSnapshot().commandId;
  clock.advance(1000);
  assert.equal(controller.defer('B', () => applied.push('B')), false);
  assert.equal(controller.getSnapshot().commandId, identity);
  assert.deepEqual(applied, []);
  clock.advance(4000);
  assert.deepEqual(applied, ['A']);
  assert.equal(controller.getTelemetry().filter(e => e.event === 'rejected').length, 1);
});

test('changing page then returning still cancels the old action', () => {
  const { clock, controller } = setup();
  let count = 0;
  controller.setContext({ mode: 'annotate', pageId: 'slide:1' });
  controller.defer('Circle', () => count++);
  controller.setContext({ mode: 'annotate', pageId: 'slide:2' });
  controller.setContext({ mode: 'annotate', pageId: 'slide:1' });
  clock.advance(5000);
  assert.equal(count, 0);
  assert.equal(controller.getSnapshot().reason, 'context-changed');
});

test('same-context renders do not reset or cancel a pending action', () => {
  const { clock, controller } = setup();
  controller.setContext({ mode: 'whiteboard', pageId: 'board:7' });
  let count = 0;
  controller.defer('Draw', () => count++);
  clock.advance(1000);
  assert.equal(controller.setContext({ mode: 'whiteboard', pageId: 'board:7' }), false);
  clock.advance(4000);
  assert.equal(count, 1);
});

test('a late context guard prevents mutation without a context event', () => {
  const { clock, controller } = setup();
  let active = true, count = 0;
  controller.defer('Draw', () => count++, { isCurrent: () => active });
  active = false;
  clock.advance(5000);
  assert.equal(count, 0);
  assert.equal(controller.getSnapshot().status, 'cancelled');
});

test('invalid actions and failed validation never run', () => {
  const { clock, controller } = setup();
  assert.equal(controller.defer('Invalid', null), false);
  assert.equal(controller.getSnapshot().status, 'failed');
  let count = 0;
  controller.defer('Invalid target', () => count++, { validate: () => false });
  clock.advance(5000);
  assert.equal(count, 0);
  assert.equal(controller.getSnapshot().status, 'failed');
});

test('throwing callbacks fail once and do not block the next action', () => {
  const { clock, controller } = setup();
  let count = 0;
  controller.defer('Broken', () => { throw new Error('Object removed'); });
  clock.advance(5000);
  assert.equal(controller.getSnapshot().status, 'failed');
  assert.match(controller.getSnapshot().reason, /Object removed/);
  controller.defer('Retry', () => count++);
  clock.advance(5000);
  assert.equal(count, 1);
});

test('telemetry uses the injected monotonic clock and immutable identities', () => {
  const { clock, controller } = setup();
  const metadata = { mode: 'annotate', pageId: 'slide:1', targetId: 'diagram-A', source: 'speech' };
  controller.defer('Colour A', () => {}, metadata);
  const pending = controller.getSnapshot();
  metadata.targetId = 'diagram-B';
  clock.advance(350);
  controller.cancel();
  const records = controller.getTelemetry();
  assert.equal(records[1].t - records[0].t, 350);
  assert.equal(records[1].targetId, 'diagram-A');
  assert.equal(records[1].commandId, pending.commandId);
  records[0].targetId = 'changed externally';
  assert.equal(controller.getTelemetry()[0].targetId, 'diagram-A');
  assert.equal(controller.defer('Retry B', () => {}), true);
  assert.notEqual(controller.getSnapshot().commandId, pending.commandId);
  controller.clearTelemetry();
  assert.equal(controller.getTelemetry().length, 0);
});

test('telemetry is bounded to 1000 entries', () => {
  const { controller } = setup();
  for (let i = 0; i < 1200; i++) controller.record('trial-marker', { trial: i });
  assert.equal(controller.getTelemetry().length, 1000);
  assert.equal(controller.getTelemetry()[0].trial, 200);
});

test('malformed options and declared async actions fail before invocation', () => {
  const { clock, controller } = setup();
  let count = 0;
  assert.equal(controller.defer('Bad options', () => count++, null), false);
  assert.equal(controller.defer('Async edit', async () => count++), false);
  clock.advance(5000);
  assert.equal(count, 0);
  assert.equal(controller.getSnapshot().status, 'failed');
});

test('throwing validation prevents mutation and records failure', () => {
  const { clock, controller } = setup();
  let count = 0;
  controller.defer('Draw', () => count++, { validate: () => { throw new Error('Missing target'); } });
  clock.advance(5000);
  assert.equal(count, 0);
  assert.equal(controller.getSnapshot().status, 'failed');
  assert.match(controller.getSnapshot().reason, /Missing target/);
});

test('cancellation during validation is terminal and does not execute the action', () => {
  const { clock, controller } = setup();
  let count = 0;
  controller.defer('Draw', () => count++, { validate: () => { controller.cancel(); return false; } });
  clock.advance(5000);
  assert.equal(count, 0);
  assert.equal(controller.getSnapshot().status, 'cancelled');
});

test('an old cancelled callback cannot execute a newer pending action', () => {
  const { clock, controller } = setup();
  const applied = [];
  controller.defer('A', () => applied.push('A'));
  controller.cancel();
  controller.defer('B', () => applied.push('B'));
  clock.callbacks[0]();
  assert.deepEqual(applied, []);
  clock.advance(5000);
  assert.deepEqual(applied, ['B']);
});

test('an unrelated failure cannot erase a pending command', () => {
  const { clock, controller } = setup();
  let count = 0;
  controller.defer('A', () => count++);
  const id = controller.getSnapshot().commandId;
  controller.fail('Unrelated action', 'Invalid input');
  assert.equal(controller.getSnapshot().commandId, id);
  assert.equal(controller.hasPending(), true);
  clock.advance(5000);
  assert.equal(count, 1);
});

test('cancelling after commitment reports no pending work and does not roll back', () => {
  const { clock, controller } = setup();
  let count = 0;
  controller.defer('A', () => count++);
  clock.advance(5000);
  assert.equal(controller.cancel(), false);
  assert.equal(controller.getSnapshot().status, 'committed');
  assert.equal(count, 1);
});

test('a simulated adjacent-object recovery trace preserves A and commits intended B', () => {
  const { clock, controller } = setup();
  const objects = { A: 'unchanged', B: 'unchanged' };
  controller.setContext({ mode: 'annotate', pageId: 'slide:1' });
  const metadata = { source: 'speech', trialId: 'controlled-test-1' };
  controller.defer('Make A blue', () => { objects.A = 'blue'; }, { ...metadata, targetId: 'A' });
  const firstId = controller.getSnapshot().commandId;
  clock.advance(300);
  controller.cancel();
  clock.advance(100);
  controller.defer('Make B blue', () => { objects.B = 'blue'; }, { ...metadata, targetId: 'B' });
  clock.advance(5000);
  assert.deepEqual(objects, { A: 'unchanged', B: 'blue' });
  const cancelled = controller.getTelemetry().find(e => e.event === 'cancelled');
  const committed = controller.getTelemetry().find(e => e.event === 'committed');
  assert.equal(cancelled.commandId, firstId);
  assert.notEqual(committed.commandId, firstId);
  assert.equal(cancelled.trialId, committed.trialId);
  assert.equal(cancelled.targetId, 'A');
  assert.equal(committed.targetId, 'B');
});
