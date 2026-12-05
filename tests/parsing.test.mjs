import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, loadModule } from './helpers/app.mjs';
import { fakeRecognition, result } from './helpers/speech.mjs';

async function speaker() {
  const fake = fakeRecognition();
  const app = await createApp({ SpeechRecognition: fake.Recognition });
  app.type('whiteboard mode');
  app.ns('input/speech.js').start();
  const rec = fake.instances[0]; rec.begin();
  let index = 0;
  const entries = [];
  return { ...app, fake, rec,
    say(text, confidence = 0.95) { entries.push(result(text, confidence)); rec.result(entries, index++); },
    get board() { return app.state.board; },
  };
}

const parser = await loadModule('core/commands.js');

test('spoken mode names switch directly even with low confidence', async () => {
  const fake = fakeRecognition();
  const app = await createApp({ SpeechRecognition: fake.Recognition });
  app.ids.micBtn.onclick();
  const rec = fake.instances[0]; rec.begin();
  rec.result([result('annotate mode', .2)]);
  assert.equal(app.document.body.dataset.mode, 'annotate');
  assert.equal(app.ns('core/strip.js').hasSuggestion(), false);
  rec.result([result('annotate mode', .2), result('whiteboard', .2)], 1);
  assert.equal(app.document.body.dataset.mode, 'whiteboard');
});
for (const [raw, expected] of [
  [' YES...!? ', 'yes'],
  ['draw 2.5 by -3.25.', 'draw 2.5 by -3.25'],
  ['graph y = -.5*x^2 + 0.25', 'graph y = -.5*x^2 + 0.25'],
  ['graph y = 2*.5 + 1/.25 - x^.5', 'graph y = 2*.5 + 1/.25 - x^.5'],
  ['graph y = −2.5x² + .5', 'graph y = -2.5x² + .5'],
  ['graph y = (x+1)! / 2', 'graph y = (x+1)! / 2'],
  ['draw a right triangle with sides three four five', 'draw a right triangle with sides 3 4 5'],
  ['twenty-one and forty two', '21 and 42'],
  ['one hundred and twenty three', '123'],
  ['two thousand three hundred and six', '2306'],
  ['one million two hundred thousand and five', '1200005'],
  ['minus three point zero five', '-3.05'],
  ['negative zero point five', '-0.5'],
  ['point five plus negative 2.75', '0.5 plus -2.75'],
  ['x minus two plus three squared', 'x -2 plus 3 squared'],
  ['three, four, five.', '3 4 5'],
]) {
  test(`normalization preserves numerical meaning: ${raw}`, () => {
    assert.equal(parser.normalise(raw), expected);
    assert.equal(parser.normalise(expected), expected); // stable across a confirmed command
  });
}

test('invalid text and unavailable/invalid confidence values have explicit safe representations', () => {
  assert.equal(parser.normalise(null), '');
  assert.equal(parser.normalise({}), '');
  for (const value of [undefined, null, NaN, Infinity, -0.01, 1.01, '0.4', true]) {
    assert.equal(parser.recognitionConfidence(value), null);
  }
  for (const value of [0, 0.3, 0.65, 1]) assert.equal(parser.recognitionConfidence(value), value);
});

for (const value of [0.65, 0.99, undefined, null, NaN, Infinity, -1, 2, '0.1']) {
  test(`high/missing/invalid recognition confidence ${String(value)} preserves exact command execution`, async () => {
    const a = await speaker();
    const entry = result('draw a right triangle with sides 3 4 5');
    entry[0].confidence = value; // explicitly retain missing/invalid values in the API double
    a.rec.result([entry]);
    assert.equal(a.ns('core/strip.js').hasPending(), true);
    a.clock.advance(5000); assert.equal(a.board.shapes.length, 1);
  });
}

test('low-confidence exact edit needs explicit confirmation before its unchanged 5000 ms window', async () => {
  const a = await speaker();
  a.say('draw a right triangle with sides three four five.', 0.2);
  const strip = a.ns('core/strip.js');
  assert.equal(strip.hasPending(), false);
  assert.equal(strip.hasSuggestion(), true);
  assert.match(a.ids.heard.textContent, /Did you mean/);
  const record = strip.getTelemetry().find(e => e.event === 'suggestion-shown');
  assert.equal(record.reason, 'recognition-confidence');
  assert.equal(record.recognitionConfidence, 0.2);
  assert.equal(record.textSimilarity, null);
  assert.equal(record.resultId, 'speech-1:0');
  a.clock.advance(5000); assert.equal(a.board.shapes.length, 0);
  a.say('YES!', 0.95);
  assert.equal(strip.hasPending(), true);
  a.clock.advance(4999); assert.equal(a.board.shapes.length, 0);
  a.clock.advance(1); assert.equal(a.board.shapes.length, 1);
  a.clock.advance(5000); assert.equal(a.board.shapes.length, 1);
});

test('zero confidence is low; a low-confidence yes/no cannot accept or replace an existing suggestion', async () => {
  const a = await speaker();
  a.say('graph y equals x squared', 0);
  const strip = a.ns('core/strip.js');
  a.say('yes.', 0.1);
  assert.equal(strip.hasSuggestion(), true);
  assert.equal(strip.hasPending(), false);
  assert.match(a.ids.heard.textContent, /repeat yes\/no clearly/);
  assert.equal(strip.getTelemetry().filter(e => e.event === 'suggestion-shown').length, 1);
  a.ids.suggestYes.onclick();
  assert.equal(strip.hasPending(), true);
  a.clock.advance(5000); assert.equal(a.board.shapes.length, 1);
});

test('no and cancel dismiss low-confidence commands, with no later execution', async () => {
  const a = await speaker();
  a.say('graph y equals x squared', 0.3); a.say('NO!', 1);
  assert.equal(a.ns('core/strip.js').hasSuggestion(), false);
  a.say('graph y equals x squared', 0.3); a.say('cancel.', 0);
  a.clock.advance(10000);
  assert.equal(a.board.shapes.length, 0);
  assert.equal(a.ns('core/strip.js').hasSuggestion(), false);
});

test('text-similarity suggestions remain distinct from ASR confidence and typed commands need no confidence', async () => {
  const a = await speaker();
  a.type('graph y equals x square');
  const shown = a.ns('core/strip.js').getTelemetry().find(e => e.event === 'suggestion-shown');
  assert.equal(shown.reason, 'text-similarity');
  assert.equal(shown.recognitionConfidence, null);
  assert.ok(shown.textSimilarity > 0 && shown.textSimilarity < 1);
  a.type('yes.'); a.clock.advance(5000);
  assert.equal(a.board.shapes.length, 1);
});

test('ordinary teaching speech and unrelated short Quiz speech are rejected quietly', async () => {
  const a = await speaker();
  const heard = a.ids.heard.textContent;
  a.rec.result([result('the derivative describes the rate of change', 0.95, false)]);
  a.say('the derivative describes the rate of change');
  assert.equal(a.ids.heard.textContent, heard);
  assert.equal(a.ns('core/strip.js').hasSuggestion(), false);
  a.type('quiz mode'); a.type('start question');
  const feedback = a.ids.heard.textContent;
  a.say('we'); a.say('so'); a.say('yes we can'); a.say('yess'); a.say('yep');
  assert.equal(a.ns('modes/quiz.js').quiz.yes, 0);
  assert.equal(a.ns('core/strip.js').hasSuggestion(), false);
  assert.equal(a.ids.heard.textContent, feedback);
});

test('low-confidence Quiz votes require a repeat and never consume the next valid vote', async () => {
  const a = await speaker();
  a.say('graph y equals x squared', 0.2);
  a.type('quiz mode'); a.type('start question');
  a.say('YES!', 0.1);
  assert.equal(a.ns('core/strip.js').hasSuggestion(), false);
  assert.equal(a.ns('modes/quiz.js').quiz.yes, 0);
  assert.equal(a.ids.chip.textContent, 'Repeat answer');
  a.say('yes.', 0.9);
  assert.equal(a.ns('modes/quiz.js').quiz.yes, 1);
  a.clock.advance(1200); a.say('no!', 0.95);
  assert.equal(a.ns('modes/quiz.js').quiz.no, 1);
});

test('pending actions resist low-confidence second edits, interims and recognition failures', async () => {
  const a = await speaker();
  a.say('graph y equals x squared');
  const strip = a.ns('core/strip.js'); const id = strip.getSnapshot().commandId;
  a.say('draw a right triangle with sides 3 4 5', 0.2);
  assert.equal(strip.hasSuggestion(), false);
  assert.equal(strip.getSnapshot().commandId, id);
  const feedback = a.ids.heard.textContent;
  a.ns('core/events.js').emit('speech:interim', { text: 'graph y equals x squared' });
  a.rec.error('network');
  assert.equal(a.ids.heard.textContent, feedback);
  assert.equal(strip.getSnapshot().commandId, id);
  a.clock.advance(5000); assert.equal(a.board.shapes.length, 1);
});

test('speech cancellation after confirmation prevents pending execution even at the timer boundary', async () => {
  const a = await speaker();
  a.say('graph y equals x squared', 0.3); a.type('yes');
  a.clock.advance(4999); a.say('CANCEL!', 0);
  a.clock.advance(10000); assert.equal(a.board.shapes.length, 0);
  assert.equal(a.ns('core/strip.js').getSnapshot().status, 'cancelled');
});

test('spoken numbers and compact graph math execute existing shapes; unsupported expressions do not draw', async () => {
  const a = await speaker();
  a.say('draw a right triangle with sides three and four and five');
  a.clock.advance(5000); assert.equal(a.board.shapes[0].kind, 'triangle');
  a.type('graph y=x^2'); a.clock.advance(5000);
  assert.equal(a.board.shapes[1].kind, 'parabola');
  a.type('graph y = -2.5*x^2 + .5');
  a.clock.advance(5000); assert.equal(a.board.shapes.length, 3); // Phase 3 now supports coefficients
  a.type('graph y = x^3');
  a.clock.advance(5000); assert.equal(a.board.shapes.length, 3);
});

test('context, stopping, pausing and errors clear stale speech suggestions', async () => {
  for (const change of ['context', 'stop', 'pause', 'error']) {
    const a = await speaker(); const speech = a.ns('input/speech.js');
    a.say('graph y equals x squared', 0.2);
    if (change === 'context') a.type('present mode');
    if (change === 'stop') speech.stop();
    if (change === 'pause') speech.pause();
    if (change === 'error') a.rec.error('not-allowed');
    assert.equal(a.ns('core/strip.js').hasSuggestion(), false, change);
    a.type('yes'); a.clock.advance(5000);
    assert.equal(a.board.shapes.length, 0, change);
  }
});

test('mic toggling and speech setting shutdown preserve typed and keyboard simulations', async () => {
  const a = await speaker();
  a.ids.micBtn.onclick(); assert.equal(a.rec.aborts, 1); a.rec.end();
  a.ids.micBtn.onclick(); const newer = a.fake.instances[1]; newer.begin();
  a.ids.settingsBtn.onclick();
  a.ids.drawer.onchange({ target: { dataset: { k: 'speech' }, checked: false } });
  assert.equal(newer.aborts, 1); newer.end();
  a.type('start listening'); assert.equal(a.ids.chip.textContent, 'Disabled');
  a.type('graph y equals x squared'); a.key('p');
  a.clock.advance(5000); assert.equal(a.board.shapes.length, 0);
});

test('confirmed commands retain original word times for later gaze integration', async () => {
  const a = await speaker(); const seen = [];
  a.ns('core/commands.js').register('whiteboard', [{ phrase: 'inspect this', edits: true,
    run: (m, ctx) => { seen.push(ctx.lastWords); return { label: 'Inspect', targetId: 'frozen-A', apply() {} }; } }]);
  a.say('inspect this', 0.2); a.clock.advance(300);
  a.say('yes', 1);
  assert.equal(seen.length, 1);
  assert.deepEqual(Array.from(seen[0], w => w.t), [5000, 5000]);
  assert.equal(a.ns('core/strip.js').getSnapshot().targetId, 'frozen-A');
});
