import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, loadModule } from './helpers/app.mjs';
import { fakeRecognition, result } from './helpers/speech.mjs';

async function setup() {
  const app = await createApp(); app.type('whiteboard mode');
  return { ...app, board: app.state.board, model: app.ns('modes/whiteboard.js'), strip: app.ns('core/strip.js'),
    commit(text) { app.type(text); app.clock.advance(5000); },
    get last() { return app.state.board.shapes.at(-1); },
    get svg() { return app.ids.stage.innerHTML; },
  };
}

test('a graph is visible immediately and can be cancelled before it joins the board', async () => {
  const app = await setup();
  app.type('graph y equals x squared');
  assert.match(app.svg, /data-graph="parabola"/);
  assert.equal(app.board.shapes.length, 0);
  assert.equal(app.strip.hasPending(), true);
  app.type('cancel');
  assert.doesNotMatch(app.svg, /data-graph=/);
  app.clock.advance(5000);
  assert.equal(app.board.shapes.length, 0);
  app.type('graph y equals 2x plus 1');
  assert.match(app.svg, /data-graph="linear"/);
  app.clock.advance(5000);
  assert.equal(app.board.shapes.length, 1);
  assert.equal([...app.svg.matchAll(/data-graph=/g)].length, 1);
});

test('equations on one board share a coordinate plane and a matching sidebar', async () => {
  const app = await setup();
  app.commit('graph y equals x squared');
  app.type('graph y equals 2x plus 1');
  assert.equal([...app.svg.matchAll(/data-axis="x"/g)].length, 1);
  assert.equal([...app.svg.matchAll(/data-graph=/g)].length, 2);
  assert.match(app.svg, /aria-label="Equations"[\s\S]*y = x².*y = 2x \+ 1.*Pending/);
  app.clock.advance(5000);
  assert.notEqual(app.board.shapes[0].color, app.board.shapes[1].color);
  assert.doesNotMatch(app.svg, /<small>Pending/);
});
const plain = value => JSON.parse(JSON.stringify(value));
const close = (actual, expected, tolerance = 1e-5) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);
function attributes(markup) {
  return Object.fromEntries([...markup.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
}
function points(markup) {
  const source = markup.match(/<polygon[^>]*points="([^"]+)"/)?.[1];
  assert.ok(source, 'the SVG has a polygon');
  return source.split(' ').map(point => point.split(',').map(Number));
}
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('cursor-anchored zoom and pinch preserve the same world point', async () => {
  const app = await setup();
  const { planeBounds, movePlane } = app.ns('modes/graph-plane.js');
  const camera = { x: 3, y: -2, scale: 40 };
  const from = { x: 290, y: 75 }, to = { x: 360, y: 110 };
  const before = planeBounds(camera, 640, 300);
  const after = planeBounds(movePlane(camera, 1.8, from, to, 640, 300), 640, 300);
  close(before.xMin + from.x / before.scale, after.xMin + to.x / after.scale);
  close(before.yMax - from.y / before.scale, after.yMax - to.y / after.scale);
});

test('point selection finds the nearby curve in screen space and ignores empty space', async () => {
  const app = await setup();
  const { planeBounds, nearestCurve } = app.ns('modes/graph-plane.js');
  const view = planeBounds({ x: 0, y: 0, scale: 50 }, 640, 300);
  const curves = [{ id: 'line', a: 0, b: 100, c: 0 }, { id: 'parabola', a: 1, b: 0, c: 0 }];
  const selected = nearestCurve(view, curves, { x: 329, y: 50 }, 12);
  assert.equal(selected.id, 'line');
  close(selected.y, 100 * selected.x);
  const parabola = nearestCurve(view, curves, { x: 370, y: 100 }, 12);
  assert.equal(parabola.id, 'parabola');
  close(parabola.x, 1);
  assert.equal(nearestCurve(view, curves, { x: 600, y: 140 }, 12), undefined);
});

for (const [command, radius] of [
  ['draw a circle with radius 2', 2], ['draw a circle with radius .5', 0.5],
  ['draw a circle with radius zero point zero one', 0.01], ['draw a circle with radius one thousand', 1000],
]) test(`circle numerical radius and actual SVG: ${command}`, async () => {
  const a = await setup(); a.commit(command);
  assert.equal(a.last.geometry.radius, radius);
  const circle = attributes(a.svg.match(/<circle class="shape"[^>]+>/)[0]);
  const scale = Number(a.svg.match(/data-unit-scale="([^"]+)"/)[1]);
  close(Number(circle.r), radius * scale);
  assert.ok(Number(circle.r) >= 35 && Number(circle.r) <= 100, 'auto-fit remains visible');
  assert.equal(a.last.id, a.strip.getSnapshot().targetId);
});

for (const radius of ['0', '-2', '1001', '.001', 'NaN', 'Infinity', '0x10', 'two apples']) {
  test(`invalid circle radius ${radius} leaves board and history unchanged`, async () => {
    const a = await setup(), before = JSON.stringify(a.board);
    a.type(`draw a circle with radius ${radius}`); a.clock.advance(5000);
    assert.equal(JSON.stringify(a.board), before);
    assert.equal(a.strip.hasPending(), false);
    assert.equal(a.ids.chip.textContent, 'Failed');
  });
}

for (const [command, width, height] of [
  ['draw a rectangle 4 by 3', 4, 3], ['draw a rectangle one point five by two point five', 1.5, 2.5],
  ['draw a rectangle with width .1 and height .2', .1, .2], ['draw a rectangle 1000 by 10', 1000, 10],
]) test(`rectangle renders true width/height proportions: ${command}`, async () => {
  const a = await setup(); a.commit(command);
  assert.deepEqual(plain(a.last.geometry), { type: 'rectangle', width, height });
  const p = points(a.svg);
  close(distance(p[0], p[1]) / distance(p[1], p[2]), width / height);
});

for (const command of ['draw a rectangle 0 by 3', 'draw a rectangle 4 by -3', 'draw a rectangle 1001 by 3', 'draw a rectangle 1000 by .01', 'draw a rectangle four']) {
  test(`invalid rectangle is rejected: ${command}`, async () => {
    const a = await setup(); a.commit(command);
    assert.equal(a.board.shapes.length, 0); assert.equal(a.board.history.length, 0);
    assert.equal(a.ids.chip.textContent, 'Failed');
  });
}

for (const [command, sides] of [
  ['draw a right triangle with sides 3, 4, 5', [3, 4, 5]],
  ['draw a right triangle with sides five twelve thirteen', [5, 12, 13]],
  ['draw a right triangle with sides .5 .3 .4', [.3, .4, .5]],
  ['draw a right triangle with sides six and eight and ten', [6, 8, 10]],
]) test(`right triangle renders the specified Pythagorean proportions: ${command}`, async () => {
  const a = await setup(); a.commit(command);
  const p = points(a.svg), lengths = [distance(p[0], p[1]), distance(p[1], p[2]), distance(p[2], p[0])].sort((a, b) => a - b);
  close(lengths[0] / lengths[2], sides[0] / sides[2]);
  close(lengths[1] / lengths[2], sides[1] / sides[2]);
  close(lengths[0] ** 2 + lengths[1] ** 2, lengths[2] ** 2, 0.01);
  close(a.last.geometry.hypotenuse, sides[2]);
});

for (const sides of ['1 2 3', '3 4 6', '2 2 2', '-3 4 5', '0 4 4', '.001 .001 .001', 'three four']) {
  test(`invalid right triangle ${sides} cannot create a figure or undo record`, async () => {
    const a = await setup(), before = JSON.stringify(a.board);
    a.commit(`draw a right triangle with sides ${sides}`);
    assert.equal(JSON.stringify(a.board), before); assert.equal(a.ids.chip.textContent, 'Failed');
  });
}

test('basic line is a scaled segment with the requested length', async () => {
  const a = await setup(); a.commit('draw a line with length two point five');
  const line = attributes(a.svg.match(/<line[^>]+class="shape"[^>]*>/)[0]);
  const scale = Number(a.svg.match(/data-unit-scale="([^"]+)"/)[1]);
  close(Math.hypot(Number(line.x2) - Number(line.x1), Number(line.y2) - Number(line.y1)), 2.5 * scale);
  a.commit('draw a line'); assert.equal(a.last.geometry.length, 4);
  a.commit('draw a line with length -3'); assert.equal(a.board.shapes.length, 2);
});

for (const [command, n, side] of [
  ['draw a triangle with side 2', 3, 2], ['draw a square with side three', 4, 3],
  ['draw a regular pentagon with side length 2.5', 5, 2.5], ['draw a hexagon', 6, 3],
  ['draw a heptagon with side 1', 7, 1], ['draw a regular polygon with eight sides of length .5', 8, .5],
]) test(`regular polygon is closed with mathematically equal sides: ${command}`, async () => {
  const a = await setup(); a.commit(command);
  const p = points(a.svg); assert.equal(p.length, n);
  const scale = Number(a.svg.match(/data-unit-scale="([^"]+)"/)[1]);
  for (let i = 0; i < n; i++) close(distance(p[i], p[(i + 1) % n]), side * scale, 2e-5);
  assert.equal(a.last.geometry.sides, n);
});

for (const command of ['draw a regular polygon with 2 sides', 'draw a regular polygon with 9 sides', 'draw a regular polygon with 3.5 sides', 'draw a square with side -2']) {
  test(`invalid polygon rejected: ${command}`, async () => {
    const a = await setup(); a.commit(command);
    assert.equal(a.board.shapes.length, 0); assert.equal(a.board.history.length, 0);
    assert.equal(a.ids.chip.textContent, 'Failed');
  });
}

const parser = await loadModule('core/commands.js');
for (const [expression, expected] of [
  ['2x plus 1', [0, 2, 1]], ['negative 2x plus 3', [0, -2, 3]], ['-0.5*x - .25', [0, -.5, -.25]],
  ['x squared', [1, 0, 0]], ['-2.5*x^2 + 1.5*x - .25', [-2.5, 1.5, -.25]],
  ['negative two point five x squared plus three x minus one', [-2.5, 3, -1]],
  ['3 + x² - 2x', [1, -2, 3]], ['0x² + 2x + 1', [0, 2, 1]], ['x-x', [0, 0, 0]], ['-3', [0, 0, -3]],
]) test(`restricted coefficient grammar: ${expression}`, () => {
  assert.deepEqual(plain(parser.parsePolynomial(expression)), { a: expected[0], b: expected[1], c: expected[2] });
});

for (const expression of ['x^3', 'x**2', '1/x', 'sin(x)', 'x*x', 'x;alert(1)', '(x+1)^2', 'Math.random()', 'Infinity', 'NaN', 'x--2', 'x+', '2e3*x', '1001x', '.001x', '1000x+1000x', '']) {
  test(`restricted grammar rejects unsupported expression ${expression || '(empty)'}`, () => {
    assert.throws(() => parser.parsePolynomial(expression));
  });
}

for (const [command, coefficients] of [
  ['graph y equals 2x plus 1', [0, 2, 1]], ['graph y equals negative 2x plus 3', [0, -2, 3]],
  ['graph y=-.5*x+.25', [0, -.5, .25]], ['graph y=x²', [1, 0, 0]],
  ['graph y = -2.5*x^2 + 1.5*x - .25', [-2.5, 1.5, -.25]],
  ['graph y equals negative two x squared plus three x minus one', [-2, 3, -1]],
]) test(`graph SVG contains the actual coefficients and exact polynomial curve: ${command}`, async () => {
  const a = await setup(); a.commit(command);
  const geometry = a.last.geometry;
  assert.deepEqual([geometry.a, geometry.b, geometry.c], coefficients);
  const path = attributes(a.svg.match(/<path class="shape" data-graph[^>]+>/)[0]);
  assert.equal(Number(path['data-a']), coefficients[0]);
  assert.equal(Number(path['data-b']), coefficients[1]);
  assert.equal(Number(path['data-c']), coefficients[2]);
  const values = path.d.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const view = a.model.graphViewport(geometry);
  const inverse = (x, y) => ({ x: view.xMin + (x - view.left) * (view.xMax - view.xMin) / view.width,
    y: view.yMax - (y - view.top) * (view.yMax - view.yMin) / view.height });
  for (const t of [0, .25, .5, .75, 1]) {
    const x = coefficients[0] ? (1-t)**2*values[0] + 2*(1-t)*t*values[2] + t*t*values[4] : values[0] + t*(values[2]-values[0]);
    const y = coefficients[0] ? (1-t)**2*values[1] + 2*(1-t)*t*values[3] + t*t*values[5] : values[1] + t*(values[3]-values[1]);
    const data = inverse(x, y);
    close(data.y, (coefficients[0]*data.x + coefficients[1])*data.x + coefficients[2], 2e-5);
  }
  const clip = path['clip-path'].match(/url\(#([^)]+)\)/)[1];
  assert.ok(a.svg.includes(`<clipPath id="${clip}"><rect x="${view.left}" y="${view.top}" width="${view.width}" height="${view.height}"`));
});

test('graph transformation maps both corners and the origin consistently; labels match tick coordinates', async () => {
  const a = await setup(); a.commit('graph y equals 2x plus 1');
  const view = a.model.graphViewport(a.last.geometry);
  assert.deepEqual(plain(a.model.graphToSVG(view, view.xMin, view.yMax)), { x: view.left, y: view.top });
  assert.deepEqual(plain(a.model.graphToSVG(view, view.xMax, view.yMin)), { x: view.left + view.width, y: view.top + view.height });
  const origin = a.model.graphToSVG(view, 0, 0);
  const unit = a.model.graphToSVG(view, 1, 1);
  close(unit.x - origin.x, origin.y - unit.y);
  const xAxis = attributes(a.svg.match(/<line[^>]+data-axis="x"[^>]*>/)[0]);
  const yAxis = attributes(a.svg.match(/<line[^>]+data-axis="y"[^>]*>/)[0]);
  close(Number(xAxis.y1), origin.y); close(Number(yAxis.x1), origin.x);
  for (const value of [-6, -4, -2, 0, 2, 4, 6]) assert.ok(a.svg.includes(`>${value}</text>`));
});

test('graph bounds contain a translated vertex and origin for upward/downward curves and large supported coefficients', async () => {
  const a = await setup();
  for (const geometry of [{ a: 1, b: -20, c: 3 }, { a: -2, b: 3, c: -4 }, { a: .01, b: 1000, c: 1000 }]) {
    const view = a.model.graphViewport(geometry), vertex = a.model.vertexOf(geometry);
    assert.ok(view.xMin <= vertex.x && vertex.x <= view.xMax);
    assert.ok(view.yMin <= vertex.y && vertex.y <= view.yMax);
    assert.ok(view.xMin < 0 && view.xMax > 0 && view.yMin < 0 && view.yMax > 0);
    const point = a.model.graphToSVG(view, vertex.x, vertex.y);
    assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
  }
});

test('vertex label marks the computed translated minimum and undo restores unlabelled state', async () => {
  const a = await setup(); a.commit('graph y=x^2-4x+3'); const figure = a.last;
  a.commit('label the vertex');
  assert.equal(a.last, figure); assert.equal(figure.labels.vertex, true);
  assert.ok(a.svg.includes('Vertex (2, -1)'));
  const marker = attributes(a.svg.match(/<circle[^>]+data-label="vertex"[^>]*>/)[0]);
  const expected = a.model.graphToSVG(a.model.graphViewport(figure.geometry), 2, -1);
  close(Number(marker.cx), expected.x); close(Number(marker.cy), expected.y);
  a.commit('undo'); assert.equal(figure.labels.vertex, undefined);
  assert.ok(!a.svg.includes('data-label="vertex"'));
});

test('hypotenuse label uses the actual longest side, and cancellation leaves labels/history untouched', async () => {
  const a = await setup(); a.commit('draw a right triangle with sides 5 12 13');
  const before = JSON.stringify(a.board);
  a.type('label the hypotenuse'); a.clock.advance(4999); a.type('cancel'); a.clock.advance(5000);
  assert.equal(JSON.stringify(a.board), before);
  a.commit('label the hypotenuse'); assert.ok(a.svg.includes('Hypotenuse 13'));
  const count = a.board.history.length; a.commit('label the hypotenuse'); assert.equal(a.board.history.length, count);
});

for (const command of ['label the vertex', 'label the hypotenuse', 'make it red', 'zoom in', 'zoom out']) {
  test(`empty-board follow-up cannot create or mutate a figure: ${command}`, async () => {
    const a = await setup(), before = JSON.stringify(a.board); a.commit(command);
    assert.equal(JSON.stringify(a.board), before); assert.match(a.ids.heard.textContent, /empty/);
  });
}

test('labels apply only to the last figure and never silently search earlier compatible figures', async () => {
  const a = await setup(); a.commit('graph y=x²'); a.commit('draw a circle with radius 2');
  const before = JSON.stringify(a.board);
  a.commit('label the vertex'); a.commit('label the hypotenuse');
  assert.equal(JSON.stringify(a.board), before);
  assert.equal(a.ids.chip.textContent, 'Failed');
});

test('colour change updates actual SVG stroke, captures figure identity, and undo restores it', async () => {
  const a = await setup(); a.commit('draw a rectangle 4 by 3'); const figure = a.last;
  const id = figure.id; a.type('make it red');
  assert.equal(a.strip.getSnapshot().targetId, id); assert.equal(figure.color, 'indigo');
  a.clock.advance(5000); assert.equal(figure.color, 'red');
  assert.ok(a.svg.includes('stroke:#e03131'));
  a.commit('undo'); assert.equal(a.last, figure); assert.equal(figure.id, id); assert.equal(figure.color, 'indigo');
  assert.ok(a.svg.includes('stroke:#6965db'));
});

test('unsupported and unchanged colours do not add history or alter geometry', async () => {
  const a = await setup(); a.commit('draw a circle with radius 2'); const before = JSON.stringify(a.board);
  a.commit('make it cyan'); assert.equal(JSON.stringify(a.board), before);
  assert.match(a.ids.heard.textContent, /Supported colours/);
  a.commit('make it indigo'); assert.equal(JSON.stringify(a.board), before);
});

test('shape zoom changes only the last figure display scale, preserves dimensions and is undoable', async () => {
  const a = await setup(); a.commit('draw a circle with radius 2'); const first = a.last;
  a.commit('draw a rectangle 4 by 3'); const figure = a.last;
  const before = plain(figure.geometry), scale = a.model.shapeTransform(figure.geometry).scale;
  a.commit('zoom out'); assert.equal(figure.zoom, .8); assert.equal(first.zoom, 1);
  assert.deepEqual(plain(figure.geometry), before);
  close(a.model.shapeTransform(figure.geometry, figure.zoom).scale, scale * .8);
  assert.ok(a.svg.includes(`data-unit-scale="${scale * .8}"`));
  a.commit('undo'); assert.equal(figure.zoom, 1);
  a.commit('zoom in'); assert.equal(figure.zoom, 1.25);
});

test('graph zoom transforms the data viewport, retains coefficients and keeps the vertex in view', async () => {
  const a = await setup(); a.commit('graph y=x^2-4x+3'); const figure = a.last;
  const old = a.model.graphViewport(figure.geometry), geometry = plain(figure.geometry);
  a.commit('zoom in'); const next = a.model.graphViewport(figure.geometry, figure.zoom);
  close(next.xMax - next.xMin, (old.xMax - old.xMin) / 1.25);
  close(next.yMax - next.yMin, (old.yMax - old.yMin) / 1.25);
  assert.deepEqual(plain(figure.geometry), geometry);
  const vertex = a.model.vertexOf(figure.geometry);
  assert.ok(next.xMin < vertex.x && vertex.x < next.xMax && next.yMin < vertex.y && vertex.y < next.yMax);
  const path = attributes(a.svg.match(/<path class="shape" data-graph[^>]+>/)[0]);
  close(Number(path['data-x-min']), next.xMin);
});

test('zoom limits are bounded and do not add a no-op undo entry', async () => {
  const a = await setup(); a.commit('draw a circle with radius 2');
  for (let i = 0; i < 8; i++) a.commit('zoom in');
  assert.equal(a.last.zoom, 2); let count = a.board.history.length;
  a.commit('zoom in'); assert.equal(a.board.history.length, count); assert.equal(a.ids.chip.textContent, 'Zoom limit');
  for (let i = 0; i < 12; i++) a.commit('zoom out');
  assert.equal(a.last.zoom, .5); count = a.board.history.length;
  a.commit('zoom out'); assert.equal(a.board.history.length, count);
});

test('undo restores a sequence of label, colour, zoom and creation with stable figure and board identity', async () => {
  const a = await setup(); const page = a.board;
  a.commit('draw a right triangle with sides 3 4 5'); const figure = a.last, id = figure.id;
  a.commit('label the hypotenuse'); a.commit('make it red'); a.commit('zoom out');
  a.commit('undo'); assert.equal(figure.zoom, 1);
  a.commit('undo'); assert.equal(figure.color, 'indigo');
  a.commit('undo'); assert.deepEqual(plain(figure.labels), {});
  assert.equal(a.last, figure); assert.equal(figure.id, id); assert.equal(a.state.board, page);
  a.commit('undo'); assert.equal(page.shapes.length, 0); assert.equal(page.history.length, 0);
  a.commit('undo'); assert.equal(a.ids.chip.textContent, 'Nothing to undo');
});

test('undo cancellation does not pop history, remove a figure, or execute later', async () => {
  const a = await setup(); a.commit('draw a circle with radius 2'); const before = JSON.stringify(a.board);
  a.type('undo'); a.clock.advance(4999); a.key('p'); a.clock.advance(5000);
  assert.equal(JSON.stringify(a.board), before);
});

test('new commands cannot commit, replace or retarget a pending Whiteboard follow-up', async () => {
  const a = await setup(); a.commit('draw a circle with radius 2');
  a.type('make it red'); const pending = a.strip.getSnapshot();
  a.type('draw a rectangle 4 by 3'); a.type('undo'); a.type('zoom out');
  assert.equal(a.strip.getSnapshot().commandId, pending.commandId);
  a.clock.advance(5000); assert.equal(a.board.shapes.length, 1); assert.equal(a.last.color, 'red');
  assert.equal(a.last.zoom, 1); assert.equal(a.board.history.length, 2);
});

test('late target changes fail before modifying either figure', async () => {
  const a = await setup(); a.commit('draw a circle with radius 2'); const first = a.last;
  a.type('make it red');
  a.board.shapes.push({ id: 'foreign', kind: 'circle', geometry: { type: 'circle', radius: 3 }, color: 'blue', zoom: 1, labels: {} });
  a.clock.advance(5000);
  assert.equal(first.color, 'indigo'); assert.equal(a.last.color, 'blue');
  assert.equal(a.ids.chip.textContent, 'Failed');
});

test('externally changed figure state invalidates a pending update or undo', async () => {
  const a = await setup(); a.commit('draw a circle with radius 2'); a.type('make it red');
  a.last.geometry.radius = 3; a.clock.advance(5000);
  assert.equal(a.last.color, 'indigo'); assert.equal(a.ids.chip.textContent, 'Failed');
  a.commit('undo'); assert.equal(a.board.shapes.length, 1); assert.equal(a.ids.chip.textContent, 'Failed');
});

for (const pending of ['draw a rectangle 4 by 3', 'make it red', 'zoom out', 'undo', 'label the hypotenuse']) {
  test(`mode/slide navigation cancels pending ${pending} and preserves populated board state`, async () => {
    const a = await setup(); a.commit('draw a right triangle with sides 3 4 5'); const page = a.board;
    const before = JSON.stringify(page); a.type(pending);
    a.type('present mode'); a.type('next slide'); a.type('whiteboard mode'); const other = a.state.board;
    a.clock.advance(5000); assert.equal(JSON.stringify(page), before); assert.equal(other.shapes.length, 0);
    a.type('present mode'); a.type('go back'); a.type('whiteboard mode');
    assert.equal(a.state.board, page); assert.equal(a.state.board.id, page.id);
    assert.equal(a.state.board.shapes[0].id, page.shapes[0].id);
  });
}

test('undo histories belong to individual board pages and survive mode changes', async () => {
  const a = await setup(); a.commit('draw a circle with radius 2'); const first = a.state.board;
  a.type('present mode'); a.type('go back'); a.type('whiteboard mode'); a.commit('draw a rectangle 4 by 3'); const second = a.state.board;
  a.commit('undo'); assert.equal(second.shapes.length, 0); assert.equal(first.shapes.length, 1);
  a.type('present mode'); a.type('next slide'); a.type('whiteboard mode'); a.commit('undo');
  assert.equal(first.shapes.length, 0); assert.notEqual(first.id, second.id);
});

test('legacy populated Phase 1 figures render without data loss or duplicate pages', async () => {
  const a = await setup(); a.board.shapes.push({ id: 'legacy', kind: 'triangle' });
  const original = JSON.stringify(a.board.shapes);
  a.type('present mode'); a.type('whiteboard mode');
  assert.equal(JSON.stringify(a.board.shapes), original); assert.equal(a.state.boards.length, 1);
  assert.equal(points(a.svg).length, 3);
});

test('clipping IDs are unique across figures and page state; figure markup is accessible', async () => {
  const a = await setup(); a.commit('graph y=x²'); a.commit('graph y=2x+1'); a.commit('draw a circle with radius 2');
  const ids = [...a.svg.matchAll(/<clipPath id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, 2);
  assert.equal(new Set(ids).size, 2);
  assert.equal(a.ids.heard.attributes.role, 'status'); assert.equal(a.ids.heard.attributes['aria-live'], 'polite');
  assert.ok(a.svg.includes('role="group" aria-label=')); assert.ok(a.svg.includes('<title>'));
});

test('polynomial parser does not evaluate JavaScript and rejected commands cannot mutate the board', async () => {
  const a = await setup();
  for (const command of ['graph y=x^3', 'graph y=1/x', 'graph y=(x+1)^2', 'graph y=sin(x)', 'graph y=alert(1)', 'draw a circle with radius <script>']) {
    a.commit(command); assert.equal(a.board.shapes.length, 0, command); assert.equal(a.board.history.length, 0);
  }
});

test('new shapes and follow-ups retain Phase 2 low-confidence confirmation and speech cancellation', async () => {
  const fake = fakeRecognition(), a = await createApp({ SpeechRecognition: fake.Recognition });
  a.type('whiteboard mode'); a.ns('input/speech.js').start(); const rec = fake.instances[0]; rec.begin();
  rec.result([result('draw a circle with radius two point five', .2)]);
  assert.equal(a.ns('core/strip.js').hasSuggestion(), true); assert.equal(a.state.board.shapes.length, 0);
  a.type('yes!'); a.clock.advance(5000); const figure = a.state.board.shapes[0]; assert.equal(figure.geometry.radius, 2.5);
  rec.result([result('draw a circle with radius two point five', .2), result('make it red', .2)], 1);
  a.type('yes'); a.clock.advance(4999);
  rec.result([result('draw a circle with radius two point five', .2), result('make it red', .2), result('cancel', 0)], 2);
  a.clock.advance(5000); assert.equal(figure.color, 'indigo');
});

test('history is bounded to 100 committed actions and ignores cancelled/failed attempts', async () => {
  const a = await setup(); a.commit('draw a circle with radius 2');
  for (let i = 0; i < 102; i++) a.commit(i % 2 ? 'make it blue' : 'make it red');
  assert.equal(a.board.history.length, 100);
  a.type('zoom out'); a.type('cancel'); a.clock.advance(5000);
  a.commit('make it cyan'); assert.equal(a.board.history.length, 100);
});

test('explicit unsupported spoken graph intent gives feedback, while ordinary teaching speech stays quiet', async () => {
  const a = await setup(), events = a.ns('core/events.js');
  events.emit('speech:final', { text: 'graph y equals sin(x)', confidence: .95 });
  assert.equal(a.ids.chip.textContent, 'Failed');
  assert.match(a.ids.heard.textContent, /Unsupported expression/);
  const heard = a.ids.heard.textContent;
  events.emit('speech:final', { text: 'the graph illustrates a general principle', confidence: .95 });
  assert.equal(a.ids.heard.textContent, heard);
  assert.equal(a.board.shapes.length, 0);
});

test('graph fallback preserves close-pattern suggestions without running a failed command', async () => {
  const a = await setup(); a.type('graph y equals x square');
  assert.equal(a.strip.hasSuggestion(), true); assert.match(a.ids.heard.textContent, /Did you mean/);
  assert.equal(a.strip.hasPending(), false); assert.equal(a.board.history.length, 0);
});

test('the plot and geometry image have linked accessible descriptions', async () => {
  const a = await setup(); a.commit('draw a circle with radius 2'); a.commit('graph y=x^2-4x+3'); a.commit('label the vertex');
  const images = [...a.svg.matchAll(/<svg[^>]+>/g)].map(match => attributes(match[0]));
  assert.equal(images.length, 2);
  const descriptions = new Map([...a.svg.matchAll(/<desc id="([^"]+)">([^<]+)<\/desc>/g)].map(match => match.slice(1)));
  assert.match(descriptions.get(images[0]['aria-describedby'].split(' ')[0]), /vertex labelled \(2, -1\)/);
  assert.match(descriptions.get(images[1]['aria-describedby']), /Radius 2/);
});
