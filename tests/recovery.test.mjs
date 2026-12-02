import test from 'node:test';
import assert from 'node:assert/strict';
import { recoveryFixture } from './helpers/recovery.mjs';
import { createApp } from './helpers/app.mjs';

const plain = value => JSON.parse(JSON.stringify(value));

test('correct speech can select the wrong object while exposing command, target and trial identities', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech();
  const s = a.recovery.getState();
  assert.equal(s.recognition.normalized, 'circle this'); assert.equal(s.recognition.confidence, .99);
  assert.equal(s.suggestion, null); assert.equal(s.action.targetId, 'a'); assert.equal(s.action.pageId, 'recovery:slide-1');
  assert.equal(s.action.trialId, s.trial.trialId); assert.equal(s.trial.wrongTargetId, 'a');
  assert.match(s.message, /Recognized.*circle this.*A: Demand.*5 seconds to cancel/);
  assert.ok(a.objects.every(o => !o.circled));
});

test('pending target stays frozen when a later gaze sample selects the adjacent object', async () => {
  const a = await recoveryFixture(); a.recovery.sample({ x: 100, y: 80, t: a.clock.now(), simulated: true }); a.speech();
  const id = a.recovery.getState().action.commandId;
  a.recovery.sample({ x: 300, y: 80, t: a.clock.now(), simulated: true });
  const s = a.recovery.getState();
  assert.equal(s.selection.id, 'b'); assert.equal(s.action.targetId, 'a'); assert.equal(s.action.commandId, id);
  a.clock.advance(5000); assert.equal(a.objects[0].circled, true); assert.equal(a.objects[1].circled, false);
});

test('cancel at 4999 ms leaves the wrong object unchanged even if a queued callback runs later', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); const before = JSON.stringify(a.objects);
  const queued = a.clock.callbacks.at(-1); a.clock.advance(4999); a.recovery.cancel(); queued(); a.clock.advance(10000);
  assert.equal(JSON.stringify(a.objects), before); assert.equal(a.applications, 0);
  assert.equal(a.recovery.getState().action.status, 'cancelled'); assert.equal(a.recovery.getState().selection.kind, 'unavailable');
});

test('deliberate reselection followed by the corrected command completes recovery with exactly-once application', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech();
  a.clock.advance(200); a.recovery.submit('CANCEL!'); a.clock.advance(300); a.recovery.select('b'); a.speech();
  const corrected = a.recovery.getState().action.commandId, queued = a.clock.callbacks.at(-1);
  a.clock.advance(5000); queued(); a.clock.advance(5000);
  assert.equal(a.objects[0].circled, false); assert.equal(a.objects[0].revision, 0); assert.equal(a.objects[1].circled, true); assert.equal(a.applications, 1);
  const s = a.recovery.getState(); assert.equal(s.trial.outcome, 'success'); assert.equal(s.trial.correctedCommandId, corrected);
  assert.equal(s.trial.wrongCommandId === corrected, false);
});

test('telemetry uses injected monotonic timestamps and defines cancellation, reselection and total recovery intervals', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech();
  a.clock.advance(250); a.recovery.cancel(); a.clock.advance(400); a.recovery.select('b'); a.speech(); a.clock.advance(5000);
  const report = a.recovery.exportRecord(), row = report.currentTrial;
  // Artificial fake-clock values verify arithmetic only. These are not usability data.
  assert.equal(row.cancellationMs, 250); assert.equal(row.reselectionMs, 400); assert.equal(row.totalRecoveryMs, 5650);
  assert.equal(row.recoveryPath, 'cancel'); assert.equal(row.inputModality, 'speech'); assert.equal(row.selectionModality, 'direct-selection');
  assert.equal(report.clock, 'performance.now()');
  for (const event of ['recovery-wrong-preview', 'recovery-cancelled', 'recovery-reselected', 'recovery-complete']) {
    const entry = report.events.find(e => e.event === event); assert.ok(entry); assert.equal(entry.trialId, row.trialId); assert.equal(entry.pageId, 'recovery:slide-1');
  }
  assert.ok(report.events.every((e, i, list) => i === 0 || e.t >= list[i - 1].t));
  report.currentTrial.outcome = 'invented'; report.events[0].event = 'invented';
  assert.equal(a.recovery.exportRecord().currentTrial.outcome, 'success'); assert.notEqual(a.recovery.getTelemetry()[0].event, 'invented');
});

test('selecting the intended object before cancellation does not count as deliberate recovery reselection', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); a.recovery.select('b'); a.recovery.cancel();
  assert.equal(a.recovery.getState().trial.reselectedAt, null);
  assert.equal(a.speech(), false, 'cancellation clears the old selection');
  a.clock.advance(100); a.recovery.select('b'); assert.equal(a.recovery.getState().trial.reselectedAt, a.clock.now());
});

test('a second edit cannot prepare, replace, shorten or commit the pending wrong action', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); const first = a.recovery.getState().action;
  a.clock.advance(1000); a.recovery.select('b'); a.speech();
  assert.equal(a.preparations, 1); assert.equal(a.applications, 0);
  assert.equal(a.recovery.getState().action.commandId, first.commandId);
  a.clock.advance(3999); assert.equal(a.applications, 0); a.clock.advance(1); assert.equal(a.applications, 1);
  assert.equal(a.objects[0].circled, true); assert.equal(a.objects[1].circled, false);
});

for (const sample of [null, { x: 100, y: 80, t: 4499 }, { x: 100, y: 80, t: 5001 }, { x: NaN, y: 80, t: 5000 }, { x: 100, y: Infinity, t: 5000 }, { x: 100, y: 80 }]) {
  test(`missing, stale, future or invalid gaze fails safely: ${JSON.stringify(sample)}`, async () => {
    const a = await recoveryFixture(); a.recovery.sample(sample); a.speech(); a.clock.advance(5000);
    assert.equal(a.recovery.getState().pending, false); assert.equal(a.applications, 0); assert.equal(a.preparations, 0);
    assert.match(a.recovery.getState().message, /No recent gaze/);
  });
}

test('fresh gaze at the age boundary can select a target and remains frozen after the sample ages', async () => {
  const a = await recoveryFixture(); a.recovery.sample({ x: 100, y: 80, t: 4500, simulated: true }); a.speech();
  assert.equal(a.recovery.getState().pending, true); a.clock.advance(5000); assert.equal(a.objects[0].circled, true);
});

for (const point of [{ x: 212, y: 80 }, { x: 210, y: 80 }]) {
  test(`adjacent-object gap ${point.x} is rejected as ambiguous rather than resolved by array order`, async () => {
    const a = await recoveryFixture(); a.recovery.sample({ ...point, t: a.clock.now(), simulated: true }); a.speech();
    assert.equal(a.recovery.getState().selection.kind, 'ambiguous'); assert.equal(a.preparations, 0);
    assert.match(a.recovery.getState().message, /ambiguous/);
    a.recovery.select('a'); assert.equal(a.speech(), true, 'explicit choice resolves ambiguity');
  });
}

test('overlapping targets and duplicate target identities are rejected', async () => {
  const a = await recoveryFixture(); a.objects[1].box = a.objects[0].box;
  a.recovery.sample({ x: 100, y: 80, t: 5000 }); assert.equal(a.speech(), false);
  a.objects[1].id = 'a'; assert.equal(a.recovery.select('a'), false); assert.equal(a.preparations, 0);
});

test('out-of-range gaze and malformed boxes cannot select an arbitrary target', async () => {
  const a = await recoveryFixture(); a.recovery.sample({ x: -500, y: 80, t: 5000 }); assert.equal(a.speech(), false);
  a.objects[0].box.right = -1; a.objects[1].enabled = false;
  a.recovery.sample({ x: 100, y: 80, t: 5000 }); assert.equal(a.speech(), false); assert.equal(a.preparations, 0);
});

for (const change of ['remove', 'revision', 'label', 'disabled']) {
  test(`target ${change} before commitment fails without mutation`, async () => {
    const a = await recoveryFixture(); a.recovery.select('a'); a.speech();
    if (change === 'remove') a.objects.shift();
    if (change === 'revision') a.objects[0].revision++;
    if (change === 'label') a.objects[0].label = 'Changed identity label';
    if (change === 'disabled') a.objects[0].enabled = false;
    a.clock.advance(5000); assert.equal(a.recovery.getState().action.status, 'failed'); assert.equal(a.applications, 0);
    assert.ok(a.objects.every(o => !o.circled));
  });
}

for (const failure of ['prepare', 'validate', 'apply']) {
  test(`failed ${failure} is reported without a successful recovery`, async () => {
    const a = await recoveryFixture(); a.fail(failure); a.recovery.select('a'); a.speech(); a.clock.advance(5000);
    assert.equal(a.recovery.getState().action.status, 'failed'); assert.equal(a.applications, 0); assert.equal(a.recovery.getState().trial.outcome, null);
  });
}

test('navigation cancels a pending edit, aborts the trial and does not revive work after returning', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); a.clock.advance(300);
  a.recovery.navigate('recovery:away'); a.recovery.navigate('recovery:slide-1'); a.clock.advance(5000);
  assert.equal(a.applications, 0); assert.equal(a.recovery.getState().trial, null);
  assert.equal(a.recovery.exportRecord().previousTrials[0].outcome, 'aborted-navigation');
  assert.equal(a.recovery.getState().action.status, 'cancelled');
});

test('same-page navigation does not reset the pending deadline', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); a.clock.advance(1000);
  assert.equal(a.recovery.navigate('recovery:slide-1'), false); a.clock.advance(4000); assert.equal(a.applications, 1);
});

test('resetting a trial invalidates prior timers and suggestions without losing earlier records', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); const id = a.recovery.getState().trial.trialId;
  a.recovery.start({ intendedTargetId: 'a', participantId: 'P02', trialNumber: 2 }); a.clock.advance(5000);
  assert.equal(a.applications, 0); assert.notEqual(a.recovery.getState().trial.trialId, id);
  assert.equal(a.recovery.exportRecord().previousTrials[0].outcome, 'aborted');
});

test('low-confidence confirmation freezes the original target and punctuation is normalized', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.recovery.submit('Circle this!', { source: 'speech', confidence: .2 });
  assert.equal(a.recovery.getState().pending, false); assert.ok(a.recovery.getState().suggestion);
  a.clock.advance(1000); a.recovery.select('b'); a.recovery.submit('YES!');
  assert.equal(a.recovery.getState().action.targetId, 'a'); assert.equal(a.recovery.getState().pending, true);
  a.recovery.submit('Cancel.'); a.clock.advance(5000); assert.equal(a.applications, 0);
});

test('a low-confidence yes cannot accept a prompt; cancel and no dismiss it safely', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.recovery.submit('circle this', { source: 'speech', confidence: 0 });
  a.recovery.submit('yes', { source: 'speech', confidence: .2 }); assert.ok(a.recovery.getState().suggestion);
  a.recovery.submit('NO?'); assert.equal(a.recovery.getState().suggestion, null); assert.equal(a.applications, 0);
  a.recovery.select('a'); a.recovery.submit('circle this', { source: 'speech', confidence: .2 }); a.recovery.cancel();
  assert.equal(a.recovery.getState().suggestion, null); assert.equal(a.recovery.submit('yes'), false);
});

for (const confidence of [undefined, null, NaN, -1, 2, .99]) {
  test(`missing, invalid or high recognition confidence does not invent a low-confidence result: ${confidence}`, async () => {
    const a = await recoveryFixture(); a.recovery.select('a'); a.recovery.submit('circle this', { source: 'speech', confidence });
    assert.equal(a.recovery.getState().pending, true); assert.equal(a.recovery.getState().suggestion, null);
  });
}

test('ordinary speech is quietly ignored and typed commands retain their explicit path', async () => {
  const a = await recoveryFixture(), before = a.recovery.getState().message;
  a.recovery.submit('today we discuss supply and demand', { source: 'speech', confidence: 1 }); assert.equal(a.recovery.getState().message, before);
  a.recovery.select('b'); a.recovery.submit('CIRCLE THIS.'); a.clock.advance(5000);
  assert.equal(a.objects[1].circled, true); assert.equal(a.recovery.getState().trial.outcome, 'practice-only');
  assert.equal(a.recovery.getState().trial.totalRecoveryMs, null);
});

test('post-commit undo can recover the wrong object before deliberate corrected execution', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); a.clock.advance(5000);
  a.clock.advance(200); assert.equal(a.recovery.undo(), true); assert.equal(a.objects[0].circled, false);
  a.clock.advance(300); a.recovery.select('b'); a.speech(); a.clock.advance(5000);
  const row = a.recovery.getState().trial;
  assert.equal(row.outcome, 'success'); assert.equal(row.recoveryPath, 'undo'); assert.equal(row.cancellationMs, null);
  assert.equal(row.undoMs, 5200); assert.equal(row.reselectionMs, 300); assert.equal(row.totalRecoveryMs, 10500);
  assert.equal(a.objects[1].circled, true); assert.equal(a.objects[0].circled, false);
});

test('undo cannot implicitly commit a pending edit or undo an externally changed object', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); assert.equal(a.recovery.undo(), false); assert.equal(a.applications, 0);
  a.clock.advance(5000); a.objects[0].revision++; assert.equal(a.recovery.undo(), false); assert.equal(a.objects[0].circled, true);
});

test('correcting without cancelling or undoing the wrong action is not counted as recovery success', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); a.clock.advance(5000); a.recovery.select('b'); a.speech(); a.clock.advance(5000);
  assert.equal(a.recovery.getState().trial.outcome, 'failure'); assert.equal(a.recovery.getState().trial.totalRecoveryMs, null);
});

test('trial setup validates anonymous IDs, target identity, run labels and numbers', async () => {
  const a = await recoveryFixture();
  for (const options of [{ intendedTargetId: 'missing' }, { intendedTargetId: 'b', participantId: 'someone@example.com' }, { intendedTargetId: 'b', trialNumber: 0 }, { intendedTargetId: 'b', runKind: 'invented' }]) {
    assert.throws(() => a.recovery.start(options));
  }
  assert.equal(a.recovery.getState().trial.trialId, 'recovery-1');
});

test('new strip lifecycle observer receives immutable identities and can unsubscribe', async () => {
  const app = await createApp(); app.type('whiteboard mode'); const strip = app.ns('core/strip.js'), events = [];
  const off = strip.onLifecycle(event => { events.push(event); assert.ok(Object.isFrozen(event)); });
  app.type('draw a circle with radius 2'); app.type('cancel');
  assert.deepEqual(events.map(e => e.status), ['pending', 'cancelled']); assert.equal(events[0].targetId, events[1].targetId);
  off(); app.type('draw a circle with radius 2'); app.clock.advance(5000); assert.equal(events.length, 2);
});

test('a failed preview observer cannot prevent cancellation or cause an action to execute', async () => {
  const app = await createApp(); app.type('whiteboard mode'); const strip = app.ns('core/strip.js');
  strip.onLifecycle(() => { throw new Error('Preview unavailable'); });
  app.type('draw a circle with radius 2'); app.type('cancel'); app.clock.advance(5000);
  assert.equal(app.state.board.shapes.length, 0); assert.equal(strip.getSnapshot().status, 'cancelled');
  assert.ok(strip.getTelemetry().some(e => e.event === 'observer-failed'));
});

test('ordinary teaching speech does not silently discard a current confirmation prompt', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.recovery.submit('circle this', { source: 'speech', confidence: .2 });
  const before = a.recovery.getState().message;
  a.recovery.submit('now consider demand', { source: 'speech', confidence: .99 });
  assert.ok(a.recovery.getState().suggestion); assert.equal(a.recovery.getState().message, before);
  a.recovery.submit('yes'); assert.equal(a.recovery.getState().pending, true);
});

test('low-confidence speech undo requires confirmation and cannot undo a later history entry', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); a.clock.advance(5000);
  a.recovery.submit('undo', { source: 'speech', confidence: .1 }); assert.ok(a.recovery.getState().suggestion); assert.equal(a.objects[0].circled, true);
  a.recovery.submit('YES!'); assert.equal(a.objects[0].circled, false); assert.equal(a.recovery.getState().suggestion, null);
  a.recovery.select('b'); a.recovery.submit('circle this'); a.clock.advance(5000); assert.equal(a.objects[1].circled, true);
});

test('a successful local commit retains a valid current choice while external revisions still invalidate it', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); a.clock.advance(5000);
  assert.equal(a.recovery.getState().selection.kind, 'selected'); assert.equal(a.recovery.getState().selection.id, 'a');
  a.objects[0].revision++; assert.equal(a.recovery.getState().selection.kind, 'unavailable');
});

test('an earlier cancellation cannot hide a later wrong-object commit in recovery outcomes', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); a.recovery.cancel();
  a.recovery.select('a'); a.speech(); a.clock.advance(5000);
  a.recovery.select('b'); a.speech(); a.clock.advance(5000);
  assert.equal(a.objects[0].circled, true);
  assert.equal(a.recovery.getState().trial.outcome, 'failure');
  assert.equal(a.recovery.getState().trial.totalRecoveryMs, null);
});

test('undoing a later wrong commit restores eligibility for a real recovered outcome', async () => {
  const a = await recoveryFixture(); a.recovery.select('a'); a.speech(); a.recovery.cancel();
  a.recovery.select('a'); a.speech(); a.clock.advance(5000); a.recovery.undo();
  a.recovery.select('b'); a.speech(); a.clock.advance(5000);
  assert.equal(a.objects[0].circled, false); assert.equal(a.objects[1].circled, true);
  assert.equal(a.recovery.getState().trial.outcome, 'success');
});
