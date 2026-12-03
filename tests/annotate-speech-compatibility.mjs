// Supplemental checks against pinned unmerged Annotate source, never merged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnnotateApp } from './helpers/annotate-branch.mjs';
import { fakeRecognition, result } from './helpers/speech.mjs';

async function setup() {
  const fake = fakeRecognition();
  const app = await createAnnotateApp({ SpeechRecognition: fake.Recognition });
  app.ns('input/speech.js').start();
  const rec = fake.instances[0]; rec.begin();
  return { ...app, rec };
}

test('low-confidence Annotate confirmation retains original pointing-word timing when gaze changes', async () => {
  const a = await setup(); a.lookAt(0);
  a.rec.result([result('circle this', 0.2)]);
  assert.equal(a.ns('core/strip.js').hasSuggestion(), true);
  a.lookAt(1); a.ids.suggestYes.onclick();
  a.clock.advance(1500);
  assert.equal(a.state.annotations.length, 1);
  assert.equal(a.state.annotations[0].target, 'point-0');
});

test('confirmed speech annotations retain Phase 1 cancellation and pending-edit protection', async () => {
  const a = await setup(); a.lookAt(0);
  a.rec.result([result('circle this', 0.2)]); a.type('yes!');
  a.rec.result([result('circle this', 0.2), result('make this blue', 0.2)], 1);
  assert.equal(a.ns('core/strip.js').hasSuggestion(), false);
  a.rec.result([result('circle this', 0.2), result('make this blue', 0.2), result('cancel', 0)], 2);
  a.clock.advance(1500);
  assert.equal(a.state.annotations.length, 0);
  assert.equal(a.ns('core/strip.js').getSnapshot().status, 'cancelled');
});

test('changed multi-final speech results navigate through the unmerged mode without replay', async () => {
  const a = await setup();
  a.rec.result([result('next slide'), result('go back')]);
  assert.equal(a.state.slide, 1);
  a.rec.result([result('next slide'), result('go back')]);
  assert.equal(a.state.slide, 1);
  assert.equal(a.ns('core/strip.js').hasPending(), false);
});
