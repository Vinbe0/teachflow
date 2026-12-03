// End-to-end recovery checks against the integrated Annotate module.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnnotateApp } from './helpers/annotate-branch.mjs';
import { fakeRecognition, result } from './helpers/speech.mjs';

const setup = options => createAnnotateApp(options);

test('a raised palm can cancel while a webcam swipe is suppressed during a pending edit', async () => {
  const app = await setup();
  app.lookAt(0);
  app.document.activeElement = app.ids.commandInput;
  app.ids.commandInput.tagName = 'INPUT';
  app.type('circle this');
  app.clock.advance(4300);
  const strip = app.ns('core/strip.js');
  const { emit } = app.ns('core/events.js');
  emit('gesture', { name: 'swipe-left' });
  assert.equal(app.state.slide, 1);
  app.clock.advance(699);
  assert.equal(strip.hasPending(), true);
  app.key('p');
  assert.equal(strip.hasPending(), true);
  emit('gesture', { name: 'open-palm' });
  app.clock.advance(1);
  assert.equal(strip.getSnapshot().status, 'cancelled');
  assert.equal(app.state.annotations.length, 0);
  emit('gesture', { name: 'swipe-left' });
  assert.equal(app.state.slide, 2);
});

test('correct speech exposes frozen target/page identities and recognized command before application', async () => {
  const fake = fakeRecognition(), a = await setup({ SpeechRecognition: fake.Recognition }); a.lookAt(0);
  a.ns('input/speech.js').start(); fake.instances[0].begin(); fake.instances[0].result([result('circle this', .99)]);
  const strip = a.ns('core/strip.js'); assert.equal(strip.getSnapshot().targetId, 'point-0'); assert.equal(strip.getSnapshot().pageId, 'slide:1');
  assert.match(a.ids.heard.textContent, /circle this.*point-0/); assert.equal(a.targets[0].hasClass('pending-target'), true);
  a.lookAt(1); assert.equal(a.targets[0].hasClass('pending-target'), true); assert.equal(a.targets[1].hasClass('gaze-target'), true);
});

test('cancellation discards a two-step source and a later destination cannot mutate order', async () => {
  const a = await setup(); a.lookAt(0); a.type('put that there'); a.type('CANCEL!'); a.lookAt(1); a.type('there'); a.clock.advance(5000);
  assert.deepEqual([...(a.state.pointOrder?.[1] || [0, 1, 2])], [0, 1, 2]); assert.equal(a.ns('core/strip.js').hasPending(), false);
});

test('wrong-target cancellation, deliberate reselection, corrected mark and existing undo work', async () => {
  const a = await setup(); a.lookAt(0); a.type('circle this'); a.type('cancel');
  assert.equal(a.targets[0].hasClass('pending-target'), false); assert.equal(a.state.annotations.length, 0);
  a.lookAt(1); a.type('circle this'); a.clock.advance(5000);
  assert.equal(a.state.annotations.length, 1); assert.equal(a.state.annotations[0].target, 'point-1');
  a.type('undo'); assert.equal(a.state.annotations.length, 0);
});

test('removed target fails before changing annotations', async () => {
  const a = await setup(); a.lookAt(0); a.type('circle this'); a.setTargets([a.targets[1], a.targets[2]]); a.clock.advance(5000);
  assert.equal(a.state.annotations.length, 0); assert.equal(a.ns('core/strip.js').getSnapshot().status, 'failed');
});

test('second edit remains rejected and direct navigation cancels the first', async () => {
  const a = await setup(); a.lookAt(0); a.type('circle this'); a.lookAt(1); a.type('make this blue');
  assert.equal(a.ns('core/strip.js').getSnapshot().targetId, 'point-0'); assert.equal(a.state.annotations.length, 0);
  a.clickPage('slide:2'); a.clock.advance(5000); assert.equal(a.state.annotations.length, 0);
});
