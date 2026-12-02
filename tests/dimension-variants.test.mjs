import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, loadModule } from './helpers/app.mjs';
import { fakeRecognition, result } from './helpers/speech.mjs';

// These speech inputs are controlled recognition results, not microphone trials.
async function setup(source = 'speech') {
  const fake = fakeRecognition();
  const app = await createApp({ SpeechRecognition: fake.Recognition });
  app.type('whiteboard mode');
  let recognition;
  if (source === 'speech') {
    app.ns('input/speech.js').start();
    recognition = fake.instances[0]; recognition.begin();
  }
  const entries = [];
  return { ...app, board: app.state.board, strip: app.ns('core/strip.js'),
    send(text, confidence = 0.95) {
      if (source === 'typed') return app.type(text);
      const index = entries.length;
      entries.push(result(text, confidence)); recognition.result(entries, index);
    },
  };
}

function assertRectangle(app, width, height) {
  assert.equal(app.board.shapes.length, 1);
  const geometry = app.board.shapes[0].geometry;
  assert.deepEqual([geometry.type, geometry.width, geometry.height], ['rectangle', width, height]);
  const polygon = app.ids.stage.innerHTML.match(/<polygon[^>]*points="([^"]+)"/);
  assert.ok(polygon, 'a rectangle is rendered in SVG');
  const points = polygon[1].split(' ').map(point => point.split(',').map(Number));
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const ratio = distance(points[0], points[1]) / distance(points[1], points[2]);
  assert.ok(Math.abs(ratio - width / height) < 1e-5, 'SVG proportions match the dimensions');
  assert.equal(app.board.history.length, 1);
}

for (const source of ['typed', 'speech']) {
  for (const dimensions of ['4 by 3', '4 x 3', '4x3', '4 × 3', '4 times 3', 'four by three', 'four x three', 'four times three']) {
    test(`${source} rectangle dimensions: ${dimensions}`, async () => {
      const app = await setup(source);
      app.send(`Draw a rectangle ${dimensions}.`);
      assert.equal(app.strip.hasPending(), true);
      assert.equal(app.strip.hasSuggestion(), false);
      app.clock.advance(4999); assert.equal(app.board.shapes.length, 0);
      app.clock.advance(1); assertRectangle(app, 4, 3);
      app.clock.advance(5000); assertRectangle(app, 4, 3); // exactly once
      assert.equal(app.strip.getSnapshot().status, 'committed');
    });
  }
}

for (const [dimensions, width, height] of [
  ['4.5 x 3.25', 4.5, 3.25], ['4.5x3.25', 4.5, 3.25], ['4.5 × 3.25', 4.5, 3.25],
  ['4.5 times 3.25', 4.5, 3.25], ['four point five by three point two five', 4.5, 3.25],
  ['four point five times three point two five', 4.5, 3.25], ['4x.5', 4, .5], ['.5×.25', .5, .25],
  ['0.01x1', .01, 1], ['1000×10', 1000, 10],
]) {
  test(`recognized decimal/boundary rectangle: ${dimensions}`, async () => {
    const app = await setup(); app.send(`Draw a rectangle ${dimensions}.`);
    app.clock.advance(5000); assertRectangle(app, width, height);
  });
}

test('all rectangle separators retain size limits, signs and aspect-ratio validation', async () => {
  for (const separator of [' by ', ' x ', 'x', ' × ', ' times ']) {
    for (const [width, height] of [['0', '3'], ['-4', '3'], ['4', '-3'], ['.001', '3'], ['1001', '3'], ['1000', '.01']]) {
      const app = await setup();
      app.send('draw a circle with radius 2'); app.clock.advance(5000);
      const before = JSON.stringify(app.board);
      app.send(`draw a rectangle ${width}${separator}${height}`);
      assert.equal(app.strip.hasPending(), false);
      assert.equal(app.ids.chip.textContent, 'Failed');
      app.clock.advance(5000);
      assert.equal(JSON.stringify(app.board), before, `${width}${separator}${height}`);
    }
  }
});

test('malformed rectangle dimensions never execute or create undo records', async () => {
  for (const dimensions of ['4x', '4xx3', '4x3x2', '4 ** 3', '4xNaN', '4×Infinity', '4 x three apples', '4x(3+1)', '4e2x3']) {
    const app = await setup(), before = JSON.stringify(app.board);
    app.send(`draw a rectangle ${dimensions}`); app.clock.advance(5000);
    assert.equal(app.strip.hasPending(), false);
    assert.equal(JSON.stringify(app.board), before, dimensions);
  }
});

test('recognized rectangle variants preserve confidence confirmation, cancellation and pending protection', async () => {
  const app = await setup();
  app.send('Draw a rectangle 4 x 3.', 0.2);
  assert.equal(app.strip.hasSuggestion(), true);
  assert.equal(app.strip.hasPending(), false);
  app.send('YES!'); assert.equal(app.strip.hasPending(), true);
  app.clock.advance(4999); app.send('Cancel!', 0);
  app.clock.advance(5000);
  assert.equal(app.board.shapes.length, 0); assert.equal(app.board.history.length, 0);
  app.send('Draw a rectangle 4x3');
  const pending = app.strip.getSnapshot().commandId;
  app.send('Draw a rectangle 8 times 6');
  assert.equal(app.strip.getSnapshot().commandId, pending);
  app.clock.advance(5000); assertRectangle(app, 4, 3);
});

test('realistic recognized circle, triangle, line and polygon numbers keep their existing meaning', async () => {
  const app = await setup();
  for (const [command, expected] of [
    ['Draw a circle with radius zero point five.', { type: 'circle', radius: .5 }],
    ['Draw a right triangle with sides 0.3, 0.4, 0.5.', { type: 'right-triangle', legs: [.3, .4], hypotenuse: .5 }],
    ['Draw a line with length two point five.', { type: 'segment', length: 2.5 }],
    ['Draw a regular polygon with five sides of length point five.', { type: 'regular-polygon', sides: 5, side: .5 }],
  ]) {
    app.send(command); app.clock.advance(5000);
    assert.deepEqual(JSON.parse(JSON.stringify(app.board.shapes.at(-1).geometry)), expected);
  }
});

for (const [command, expected] of [
  ['Graph y equals two times x plus one.', [0, 2, 1]],
  ['Graph y = 2×x + 1.', [0, 2, 1]],
  ['Graph y = -2.5×x²+.5', [-2.5, 0, .5]],
  ['Graph y equals negative zero point five times x squared plus point two five.', [-.5, 0, .25]],
]) {
  test(`recognized graph multiplication preserves x and coefficients: ${command}`, async () => {
    const app = await setup(); app.send(command); app.clock.advance(5000);
    assert.equal(app.board.shapes.length, 1);
    const { a, b, c } = app.board.shapes[0].geometry;
    assert.deepEqual([a, b, c], expected);
    const svg = app.ids.stage.innerHTML;
    assert.ok(svg.includes(`data-a="${a}" data-b="${b}" data-c="${c}"`));
  });
}

test('multiplication variations cannot bypass the restricted graph grammar or coefficient validation', async () => {
  for (const expression of ['x×x', '2×(x+1)', 'x×.5', '2×.5x', '.001×x', '1001×x', 'x^3']) {
    const app = await setup(), before = JSON.stringify(app.board);
    app.send(`graph y = ${expression}`); app.clock.advance(5000);
    assert.equal(JSON.stringify(app.board), before, expression);
  }
});

test('compact dimension decimals survive normalization without treating graph x as a separator', async () => {
  const parser = await loadModule('core/commands.js');
  for (const text of ['draw a rectangle 4x.5', 'draw a rectangle .5×.25', 'draw a rectangle 4x-.5', 'graph y = -2.5x² + .5']) {
    assert.equal(parser.normalise(text), text);
    assert.equal(parser.normalise(parser.normalise(text)), text);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(parser.parsePolynomial('2x + 1'))), { a: 0, b: 2, c: 1 });
});
