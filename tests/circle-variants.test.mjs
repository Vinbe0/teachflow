import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './helpers/app.mjs';
import { fakeRecognition, result } from './helpers/speech.mjs';

// Controlled recognition results exercise the application; no microphone is used.
async function speaker() {
  const fake = fakeRecognition();
  const app = await createApp({ SpeechRecognition: fake.Recognition });
  app.type('whiteboard mode');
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

function assertCircle(app, radius) {
  assert.equal(app.board.shapes.length, 1);
  assert.equal(app.board.shapes[0].geometry.type, 'circle');
  assert.equal(app.board.shapes[0].geometry.radius, radius);
  const svg = app.ids.stage.innerHTML;
  const renderedRadius = Number(svg.match(/<circle class="shape"[^>]* r="([^"]+)"/)?.[1]);
  const scale = Number(svg.match(/data-unit-scale="([^"]+)"/)?.[1]);
  assert.ok(Math.abs(renderedRadius - radius * scale) < 1e-5, 'SVG circle uses the requested radius');
  assert.equal(app.board.history.length, 1);
}

for (const source of ['typed', 'speech']) {
  for (const [transcript, radius] of [
    ['draw a circle with radios two', 2],
    ['Draw a circle with radios 2.', 2],
    ['Draw a circle with radios two point five.', 2.5],
  ]) {
    test(`${source} observed circle alias: ${transcript}`, async () => {
      const app = await speaker();
      if (source === 'typed') app.type(transcript); else app.say(transcript);
      assert.equal(app.strip.hasPending(), true);
      assert.equal(app.strip.hasSuggestion(), false);
      app.clock.advance(4999); assert.equal(app.board.shapes.length, 0);
      app.clock.advance(1); assertCircle(app, radius);
      app.clock.advance(5000); assertCircle(app, radius); // exactly once
    });
  }
}

test('low-confidence radios command requires confirmation before the cancellation window', async () => {
  const app = await speaker();
  app.say('draw a circle with radios two', .2);
  assert.equal(app.strip.hasPending(), false);
  assert.equal(app.strip.hasSuggestion(), true);
  assert.match(app.ids.heard.textContent, /Did you mean/);
  const record = app.strip.getTelemetry().find(event => event.event === 'suggestion-shown');
  assert.equal(record.reason, 'recognition-confidence');
  assert.equal(record.recognitionConfidence, .2);
  assert.equal(record.textSimilarity, null);
  app.clock.advance(5000); assert.equal(app.board.shapes.length, 0);
  app.say('YES!'); assert.equal(app.strip.hasPending(), true);
  app.clock.advance(4999); assert.equal(app.board.shapes.length, 0);
  app.clock.advance(1); assertCircle(app, 2);
});

test('no and cancel dismiss the alias suggestion without later execution', async () => {
  for (const answer of ['NO!', 'Cancel!']) {
    const app = await speaker(); app.say('draw a circle with radios two', .2);
    assert.equal(app.strip.hasSuggestion(), true);
    app.say(answer);
    assert.equal(app.strip.hasSuggestion(), false);
    assert.equal(app.strip.hasPending(), false);
    app.clock.advance(5000);
    assert.equal(app.board.shapes.length, 0); assert.equal(app.board.history.length, 0);
  }
});

test('confirmed alias command remains cancellable before commitment', async () => {
  const app = await speaker(); app.say('draw a circle with radios two', .2); app.say('yes');
  assert.equal(app.strip.hasPending(), true);
  app.clock.advance(4999); app.say('cancel', 0); app.clock.advance(5000);
  assert.equal(app.strip.getSnapshot().status, 'cancelled');
  assert.equal(app.board.shapes.length, 0); assert.equal(app.board.history.length, 0);
});

test('ordinary speech mentioning radius, radios or an embedded command stays quiet in every mode', async () => {
  const app = await speaker(), parser = app.ns('core/commands.js');
  for (const mode of ['whiteboard', 'present', 'annotate', 'quiz']) {
    app.type(`${mode} mode`);
    const feedback = app.ids.heard.textContent;
    for (const confidence of [.95, .2]) {
      for (const text of [
        'the radios are on the table',
        'the circle has a radius of two units',
        'we use radios to communicate',
        'a circle with radios two',
        'we can draw a circle with radios two',
        'do not draw a circle with radios two',
      ]) {
        assert.equal(parser.normalise(text).includes('radios'), text.includes('radios'), 'no global word replacement');
        assert.equal(parser.plan(mode, text, { source: 'speech', confidence }).kind, 'ignore');
        app.say(text, confidence); app.clock.advance(5000);
        assert.equal(app.ids.heard.textContent, feedback, text);
        assert.equal(app.strip.hasSuggestion(), false);
        assert.equal(app.strip.hasPending(), false);
        assert.equal(app.board.shapes.length, 0); assert.equal(app.board.history.length, 0);
      }
    }
  }
  assert.equal(app.ns('modes/quiz.js').quiz.yes, 0);
  assert.equal(app.ns('modes/quiz.js').quiz.no, 0);
});

test('circle alias preserves numerical validation and rejects unverified keyword guesses', async () => {
  for (const command of [
    'draw a circle with radios zero', 'draw a circle with radios negative two',
    'draw a circle with radios .001', 'draw a circle with radios 1001',
    'draw a circle with radios two apples', 'draw a circle with radios Infinity',
    'draw a circle with radio two', 'draw a circle with radious two',
  ]) {
    const app = await speaker(), before = JSON.stringify(app.board);
    app.say(command); app.clock.advance(5000);
    assert.equal(app.strip.hasPending(), false);
    assert.equal(app.strip.hasSuggestion(), false);
    assert.equal(app.ids.chip.textContent, 'Failed');
    assert.equal(JSON.stringify(app.board), before, command);
  }
});
