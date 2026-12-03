// Supplemental suite: requires the pinned unmerged branch object, never merges it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnnotateApp } from './helpers/annotate-branch.mjs';

test('branch modules initialize against the current shell and all four modes open', async () => {
  const app = await createAnnotateApp();
  for (const mode of ['present', 'whiteboard', 'quiz', 'annotate']) {
    app.type(`${mode} mode`);
    assert.equal(app.state.mode, mode);
    assert.ok(app.ids.stage.innerHTML.length > 0);
  }
});

test('snapped annotation retains its selected object when gaze moves before commitment', async () => {
  const app = await createAnnotateApp();
  app.lookAt(0);
  app.type('circle this');
  app.lookAt(1);
  app.clock.advance(900);
  assert.equal(app.state.annotations.length, 1);
  assert.equal(app.state.annotations[0].target, 'point-0');
});

test('branch recolouring and committed annotation undo remain compatible', async () => {
  const app = await createAnnotateApp();
  app.lookAt(0);
  app.type('make this red');
  app.clock.advance(1500);
  app.type('make this blue');
  app.clock.advance(1500);
  assert.equal(app.state.annotations.length, 1);
  assert.equal(app.state.annotations[0].type, 'blue');
  app.type('undo');
  assert.equal(app.state.annotations.length, 1);
  assert.equal(app.state.annotations[0].type, 'red');
});

test('same-mode branch navigation cancels the pending edit', async () => {
  const app = await createAnnotateApp();
  app.lookAt(0);
  app.type('circle this');
  app.type('next slide');
  app.type('go back');
  app.clock.advance(1500);
  assert.equal(app.state.annotations.length, 0);
  assert.equal(app.ns('core/strip.js').getSnapshot().status, 'cancelled');
});

test('a second branch edit is rejected without implicitly committing the first', async () => {
  const app = await createAnnotateApp();
  app.lookAt(0);
  app.type('circle this');
  app.type('make this blue');
  assert.equal(app.state.annotations.length, 0);
  app.clock.advance(1500);
  assert.equal(app.state.annotations.length, 1);
  assert.equal(app.state.annotations[0].type, 'circle');
});

test('two-step text movement and undo work after an explicit destination', async () => {
  const app = await createAnnotateApp();
  app.lookAt(0);
  app.type('put that there');
  assert.match(app.ids.heard.textContent, /Moving/);
  app.lookAt(1);
  app.type('there');
  app.clock.advance(1500);
  assert.deepEqual([...app.state.pointOrder[1]], [1, 0, 2]);
  app.type('undo');
  assert.deepEqual([...app.state.pointOrder[1]], [0, 1, 2]);
});

test('gaze disabled and calibration without a camera fail with useful feedback', async () => {
  const app = await createAnnotateApp();
  app.lookAt(0);
  app.ns('ui/settings.js').settings.gaze = false;
  app.type('circle this');
  assert.equal(app.state.annotations.length, 0);
  assert.match(app.ids.heard.textContent, /Gaze pointing is off/);
  app.ns('ui/settings.js').settings.gaze = true;
  app.type('calibrate gaze');
  assert.match(app.ids.heard.textContent, /Turn the camera on first/);
});

test('legacy Annotate action metadata remains explicitly unknown in telemetry', async () => {
  const app = await createAnnotateApp();
  app.lookAt(0);
  app.type('circle this');
  assert.equal(app.ns('core/strip.js').getSnapshot().targetId, null);
  assert.equal(app.ns('core/strip.js').getSnapshot().pageId, 'slide:1');
});

test('required recovery behavior: cancel must discard a two-step move source', async () => {
  const app = await createAnnotateApp();
  const before = [...(app.state.pointOrder?.[1] || [0, 1, 2])];
  app.lookAt(0);
  app.type('put that there');
  app.type('cancel');
  app.lookAt(1);
  app.type('there');
  app.clock.advance(1500);
  assert.equal(app.ns('core/strip.js').hasPending(), false);
  assert.deepEqual([...(app.state.pointOrder?.[1] || [0, 1, 2])], before,
    'A cancelled move must not change text order');
});
