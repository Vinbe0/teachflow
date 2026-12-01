import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, loadModule } from './helpers/app.mjs';
import { fakeRecognition, result } from './helpers/speech.mjs';

// Speech cases supply controlled ASR results, not real microphone input.
async function setup() {
  const fake = fakeRecognition();
  const app = await createApp({ SpeechRecognition: fake.Recognition });
  app.type('whiteboard mode');
  app.type('draw a circle with radius 2'); app.clock.advance(1500);
  app.ns('input/speech.js').start();
  const recognition = fake.instances[0]; recognition.begin();
  const entries = [];
  return { ...app, board: app.state.board, strip: app.ns('core/strip.js'),
    say(text, confidence = .95) {
      const index = entries.length;
      entries.push(result(text, confidence)); recognition.result(entries, index);
    },
  };
}

const malformed = [
  'graph y equals two three',
  'graph y equals x!',
  'graph y equals 2×x!',
  'graph y = x!',
];
for (const source of ['typed', 'speech']) {
  for (const command of malformed) {
    test(`${source} rejects malformed mathematics without changing figures or undo: ${command}`, async () => {
      const app = await setup(), before = JSON.stringify(app.board);
      if (source === 'typed') app.type(command); else app.say(command);
      assert.equal(app.strip.hasPending(), false);
      assert.equal(app.strip.hasSuggestion(), false);
      assert.equal(app.ids.chip.textContent, 'Failed');
      app.clock.advance(5000);
      assert.equal(JSON.stringify(app.board), before, 'geometry, history and revision stay unchanged');
    });
  }
}

const parser = await loadModule('core/commands.js');
test('restricted polynomial grammar rejects separate numerical tokens and unsupported factorials', () => {
  for (const expression of ['2 3', 'two three', '2 .5', '2, 3', '2 3x', 'x^1 2', 'x !', '2×x!', '2 times x!']) {
    assert.throws(() => parser.parsePolynomial(expression), undefined, expression);
  }
});

test('supported spaced notation and compound spoken numbers retain their coefficients', () => {
  for (const [expression, expected] of [
    ['- 2.5 * x ^ 2 + .5 * x - .25', [-2.5, .5, -.25]],
    ['negative two point five times x squared plus three x minus point five', [-2.5, 3, -.5]],
    ['one hundred and twenty three x minus point five', [0, 123, -.5]],
    ['twenty-one x plus one', [0, 21, 1]],
    ['2×x + 1', [0, 2, 1]],
    ['x squared', [1, 0, 0]],
  ]) {
    const { a, b, c } = parser.parsePolynomial(expression);
    assert.deepEqual([a, b, c], expected, expression);
  }
});

test('confirming a low-confidence malformed expression cannot create an action or undo record', async () => {
  for (const command of malformed) {
    const app = await setup(), before = JSON.stringify(app.board);
    app.say(command, .2);
    assert.equal(app.strip.hasSuggestion(), true);
    assert.equal(app.strip.hasPending(), false);
    app.say('YES!');
    assert.equal(app.strip.hasSuggestion(), false);
    assert.equal(app.strip.hasPending(), false);
    assert.equal(app.ids.chip.textContent, 'Failed');
    app.clock.advance(5000); assert.equal(JSON.stringify(app.board), before, command);
  }
});

test('mathematical factorials survive command normalization while ordinary command punctuation still works', () => {
  for (const text of ['graph y equals x!', 'graph y equals 2×x!', 'graph y = x!']) {
    assert.equal(parser.normalise(text), text);
    assert.equal(parser.normalise(parser.normalise(text)), text);
  }
  for (const [text, expected] of [
    ['YES!', 'yes'], ['Cancel!', 'cancel'],
    ['draw a circle with radios two!', 'draw a circle with radios 2'],
    ['draw a rectangle 4x.5!', 'draw a rectangle 4x.5'],
  ]) assert.equal(parser.normalise(text), expected);
});
