// Voice Whiteboard. Owner: Adiyar Malik-Aidar.
// Page navigation reuses this state; lesson export remains a separate integration. No gaze selection here.
import { parsePolynomial } from '../core/commands.js';

const COLOURS = { indigo: '#6965db', red: '#e03131', blue: '#1971c2', green: '#2b8a3e', orange: '#b35c00', purple: '#862e9c', black: '#1b1b1f' };
const NUMBER = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
const MAX_HISTORY = 100;
const MIN_ZOOM = 0.5, MAX_ZOOM = 2;
const POLYGONS = { triangle: 3, square: 4, pentagon: 5, hexagon: 6, heptagon: 7, octagon: 8 };
let seq = 0, figureSeq = 0;
const clone = value => JSON.parse(JSON.stringify(value));
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export const formatNumber = value => Number(Number(value).toPrecision(6)).toString();
const px = value => Number(value.toFixed(5));

function board(state) {
  // Retain an explicitly selected sibling board; entering a mode must not retarget it.
  let page = state.boards.includes(state.board) && state.board.after === state.slide ? state.board : null;
  page ??= state.boards.findLast(item => item.after === state.slide);
  if (!page) {
    do { seq++; } while (state.boards.some(item => item.id === seq));
    page = { id: seq, after: state.slide, shapes: [], history: [], revision: 0 };
    state.boards.push(page);
  }
  page.history ??= [];
  page.revision ??= 0;
  state.board = page;
  return page;
}

function currentPage(ctx) {
  const { state } = ctx;
  const page = state.board;
  if (state.mode !== 'whiteboard' || !page || !state.boards.includes(page) || page.after !== state.slide) {
    throw new Error('No valid board page is open.');
  }
  return page;
}

// Prepared edits freeze page, revision and target before the shared cancel window.
function action(ctx, label, targetId, check, apply) {
  const page = currentPage(ctx), slide = ctx.state.slide, revision = page.revision;
  const validate = () => {
    if (ctx.state.mode !== 'whiteboard' || ctx.state.slide !== slide || ctx.state.board !== page ||
        !ctx.state.boards.includes(page) || page.after !== slide) throw new Error('The original board page is no longer active.');
    if (page.revision !== revision) throw new Error('The board changed. Repeat the command on the current figure.');
    check?.();
  };
  return { label, pageId: `board:${page.id}`, targetId, validate,
    apply() { validate(); apply(page); page.revision++; } };
}

function remember(page, entry) {
  page.history.push(entry);
  if (page.history.length > MAX_HISTORY) page.history.shift();
}

function size(raw, name) {
  if (!new RegExp(`^${NUMBER}$`).test(String(raw))) throw new Error(`${name} must be a number.`);
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0.01 || value > 1000) throw new Error(`${name} must be between 0.01 and 1000 units.`);
  return value;
}

function aspect(width, height) {
  if (Math.max(width, height) / Math.min(width, height) > 100) throw new Error('Use dimensions with an aspect ratio at most 100:1 so the figure remains readable.');
}

function add(ctx, kind, geometry, label) {
  const page = currentPage(ctx);
  do { figureSeq++; } while (ctx.state.boards.some(item => item.shapes.some(figure => figure.id === `figure-${figureSeq}`)));
  const figure = { id: `figure-${figureSeq}`, kind, geometry, color: 'indigo', zoom: 1, labels: {} };
  return action(ctx, label, figure.id, null, () => {
    page.shapes.push(figure);
    remember(page, { type: 'add', figureId: figure.id, label, after: clone(figure) });
  });
}

function graph(ctx, coefficients) {
  const geometry = { type: 'polynomial', ...coefficients };
  return add(ctx, coefficients.a ? 'parabola' : 'linear', geometry, `Graph ${equation(geometry)}`);
}

function triangle(ctx, values) {
  const sides = values.map((value, i) => size(value, `Side ${i + 1}`)).sort((a, b) => a - b);
  const [a, b, c] = sides;
  if (Math.abs(a * a + b * b - c * c) > 1e-8 * c * c) throw new Error('These sides do not form a right triangle: a² + b² must equal c².');
  aspect(a, b);
  return add(ctx, 'triangle', { type: 'right-triangle', legs: [a, b], hypotenuse: Math.hypot(a, b) }, `Right triangle ${sides.map(formatNumber).join('-')}`);
}

function regular(ctx, count, length) {
  if (!Number.isInteger(count) || count < 3 || count > 8) throw new Error('Regular polygons support 3 to 8 sides.');
  const side = size(length, 'Side length');
  return add(ctx, 'polygon', { type: 'regular-polygon', sides: count, side }, `Regular ${count}-sided polygon, side ${formatNumber(side)}`);
}

function lastFigure(ctx) {
  const figure = currentPage(ctx).shapes.at(-1);
  if (!figure) throw new Error('The board is empty. Draw a figure first.');
  return figure;
}

function update(ctx, label, figure, changes) {
  const original = JSON.stringify(figure);
  const before = { color: figure.color ?? 'indigo', zoom: figure.zoom ?? 1, labels: clone(figure.labels ?? {}) };
  const after = { ...before, ...changes };
  return action(ctx, label, figure.id, () => {
    if (currentPage(ctx).shapes.at(-1) !== figure || JSON.stringify(figure) !== original) throw new Error('The original last figure changed. Repeat the command.');
  }, page => {
    Object.assign(figure, clone(after));
    remember(page, { type: 'update', figureId: figure.id, label, before, after: clone(figure) });
  });
}

function labelFigure(ctx, label) {
  const figure = lastFigure(ctx), geometry = geometryOf(figure);
  if (label === 'vertex' && (geometry.type !== 'polynomial' || !geometry.a)) throw new Error('The last figure has no quadratic vertex. Graph a quadratic first.');
  if (label === 'hypotenuse' && geometry.type !== 'right-triangle') throw new Error('The last figure has no hypotenuse. Draw a right triangle first.');
  if (figure.labels?.[label]) { ctx.show(`The last figure already has a ${label} label.`, 'Already labelled'); return false; }
  return update(ctx, `Label the ${label}`, figure, { labels: { ...figure.labels, [label]: true } });
}

function colour(ctx, name) {
  const figure = lastFigure(ctx);
  if (!COLOURS[name]) throw new Error(`Supported colours: ${Object.keys(COLOURS).join(', ')}.`);
  if ((figure.color ?? 'indigo') === name) { ctx.show(`The last figure is already ${name}.`, 'Unchanged'); return false; }
  return update(ctx, `Make last figure ${name}`, figure, { color: name });
}

function zoom(ctx, direction) {
  const figure = lastFigure(ctx), previous = figure.zoom ?? 1;
  const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((previous * (direction === 'in' ? 1.25 : 0.8)).toFixed(6))));
  if (next === previous) { ctx.show(`Zoom limit: ${Math.round(next * 100)}%.`, 'Zoom limit'); return false; }
  return update(ctx, `Zoom last figure to ${Math.round(next * 100)}%`, figure, { zoom: next });
}

function undo(ctx) {
  const page = currentPage(ctx), entry = page.history.at(-1);
  if (!entry) { ctx.show('Nothing to undo on this board page.', 'Nothing to undo'); return false; }
  const figure = page.shapes.find(item => item.id === entry.figureId);
  return action(ctx, `Undo: ${entry.label}`, entry.figureId, () => {
    if (page.history.at(-1) !== entry || !figure || !page.shapes.includes(figure) || JSON.stringify(figure) !== JSON.stringify(entry.after)) {
      throw new Error('The previous action changed externally and cannot be safely undone.');
    }
  }, () => {
    if (entry.type === 'add') page.shapes.splice(page.shapes.indexOf(figure), 1);
    else Object.assign(figure, clone(entry.before));
    page.history.pop();
  });
}

// Read legacy Phase 1 figures without rewriting or discarding their stored state.
function geometryOf(figure) {
  return figure.geometry ?? (figure.kind === 'triangle'
    ? { type: 'right-triangle', legs: [3, 4], hypotenuse: 5 }
    : { type: 'polynomial', a: 1, b: 0, c: 0 });
}

export function equation({ a, b, c }) {
  const parts = [];
  for (const [value, suffix] of [[a, 'x²'], [b, 'x'], [c, '']]) {
    if (!value) continue;
    const magnitude = Math.abs(value);
    const term = `${suffix && magnitude === 1 ? '' : formatNumber(magnitude)}${suffix}`;
    parts.push(`${parts.length ? (value < 0 ? ' − ' : ' + ') : (value < 0 ? '−' : '')}${term}`);
  }
  return `y = ${parts.join('') || '0'}`;
}

export function shapePoints(geometry) {
  if (geometry.type === 'rectangle') return [[0, 0], [geometry.width, 0], [geometry.width, geometry.height], [0, geometry.height]];
  if (geometry.type === 'right-triangle') return [[0, 0], [geometry.legs[1], 0], [0, geometry.legs[0]]];
  if (geometry.type === 'segment') return [[0, 0], [geometry.length, 0]];
  if (geometry.type === 'regular-polygon') {
    const radius = geometry.side / (2 * Math.sin(Math.PI / geometry.sides));
    return Array.from({ length: geometry.sides }, (_, i) => {
      const angle = -Math.PI / 2 + Math.PI / geometry.sides + i * 2 * Math.PI / geometry.sides;
      return [radius * Math.cos(angle), radius * Math.sin(angle)];
    });
  }
  return [[-geometry.radius, -geometry.radius], [geometry.radius, geometry.radius]];
}

export function shapeTransform(geometry, zoom = 1) {
  const points = shapePoints(geometry), xs = points.map(point => point[0]), ys = points.map(point => point[1]);
  const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys);
  const scale = Math.min(Math.max(40, 80 / Math.max(width, height)), 260 / (width || 1), 180 / (height || 1)) * zoom;
  return { scale, ox: 180 - (Math.min(...xs) + width / 2) * scale, oy: 160 + (Math.min(...ys) + height / 2) * scale };
}

export const evaluatePolynomial = ({ a, b, c }, x) => (a * x + b) * x + c;
export const vertexOf = ({ a, b, c }) => a ? { x: -b / (2 * a), y: c - b * b / (4 * a) } : null;

export function graphViewport(geometry, zoom = 1) {
  const vertex = vertexOf(geometry);
  let xMin = Math.min(-5, (vertex?.x ?? 0) - 2), xMax = Math.max(5, (vertex?.x ?? 0) + 2);
  const values = [0, evaluatePolynomial(geometry, xMin), evaluatePolynomial(geometry, xMax)];
  if (vertex) values.push(vertex.y);
  let yMin = Math.min(...values), yMax = Math.max(...values);
  const padding = Math.max(1, (yMax - yMin) * 0.1);
  yMin -= padding; yMax += padding;
  const focus = vertex || { x: 0, y: geometry.c };
  xMin = focus.x + (xMin - focus.x) / zoom; xMax = focus.x + (xMax - focus.x) / zoom;
  yMin = focus.y + (yMin - focus.y) / zoom; yMax = focus.y + (yMax - focus.y) / zoom;
  return { xMin, xMax, yMin, yMax, left: 58, top: 54, width: 260, height: 204 };
}

export function graphToSVG(view, x, y) {
  return { x: view.left + (x - view.xMin) * view.width / (view.xMax - view.xMin),
    y: view.top + (view.yMax - y) * view.height / (view.yMax - view.yMin) };
}

function ticks(min, max) {
  const rough = (max - min) / 4, power = 10 ** Math.floor(Math.log10(rough)), ratio = rough / power;
  const step = (ratio <= 1 ? 1 : ratio <= 2 ? 2 : ratio <= 5 ? 5 : 10) * power;
  const result = [];
  for (let i = Math.ceil(min / step); i <= Math.floor(max / step) && result.length < 10; i++) result.push(i * step || 0);
  return result;
}

const text = (x, y, content, extra = '') => `<text x="${px(x)}" y="${px(y)}" style="font-size:13px;fill:#1b1b1f" ${extra}>${escape(content)}</text>`;
const line = (x1, y1, x2, y2, extra = '') => `<line x1="${px(x1)}" y1="${px(y1)}" x2="${px(x2)}" y2="${px(y2)}" ${extra}/>`;

function graphMarkup(figure, geometry, clip) {
  const view = graphViewport(geometry, figure.zoom ?? 1), point = (x, y) => graphToSVG(view, x, y);
  const origin = point(0, 0);
  let svg = `<defs><clipPath id="${clip}"><rect x="${view.left}" y="${view.top}" width="${view.width}" height="${view.height}"/></clipPath></defs>`;
  svg += `<rect x="${view.left}" y="${view.top}" width="${view.width}" height="${view.height}" fill="#fff" stroke="#b8b8b8"/>`;
  for (const x of ticks(view.xMin, view.xMax)) {
    const p = point(x, 0);
    svg += line(p.x, view.top, p.x, view.top + view.height, 'stroke="#ececf4"');
    svg += text(p.x, view.top + view.height + 17, formatNumber(x), 'text-anchor="middle"');
  }
  for (const y of ticks(view.yMin, view.yMax)) {
    const p = point(0, y);
    svg += line(view.left, p.y, view.left + view.width, p.y, 'stroke="#ececf4"');
    svg += text(view.left - 8, p.y + 4, formatNumber(y), 'text-anchor="end"');
  }
  if (origin.y >= view.top && origin.y <= view.top + view.height) svg += line(view.left, origin.y, view.left + view.width, origin.y, 'class="axis" data-axis="x"');
  if (origin.x >= view.left && origin.x <= view.left + view.width) svg += line(origin.x, view.top, origin.x, view.top + view.height, 'class="axis" data-axis="y"');
  svg += text(view.left + view.width + 12, view.top + view.height + 2, 'x');
  svg += text(view.left - 2, view.top - 10, 'y');
  const start = point(view.xMin, evaluatePolynomial(geometry, view.xMin));
  const end = point(view.xMax, evaluatePolynomial(geometry, view.xMax));
  const middle = point((view.xMin + view.xMax) / 2,
    evaluatePolynomial(geometry, view.xMin) + (2 * geometry.a * view.xMin + geometry.b) * (view.xMax - view.xMin) / 2);
  const d = `M ${px(start.x)} ${px(start.y)} ${geometry.a ? `Q ${px(middle.x)} ${px(middle.y)}` : 'L'} ${px(end.x)} ${px(end.y)}`;
  svg += `<path class="shape" data-graph="${figure.kind}" data-a="${geometry.a}" data-b="${geometry.b}" data-c="${geometry.c}" data-x-min="${view.xMin}" data-x-max="${view.xMax}" data-y-min="${view.yMin}" data-y-max="${view.yMax}" d="${d}" clip-path="url(#${clip})" style="fill:none;stroke:${COLOURS[figure.color] || COLOURS.indigo};stroke-width:3"/>`;
  if (figure.labels?.vertex) {
    const vertex = vertexOf(geometry), p = point(vertex.x, vertex.y);
    svg += `<circle cx="${px(p.x)}" cy="${px(p.y)}" r="4" fill="#1b1b1f" data-label="vertex"/>`;
    svg += text(180, 300, `Vertex (${formatNumber(vertex.x)}, ${formatNumber(vertex.y)})`, 'text-anchor="middle"');
  } else svg += text(180, 300, 'Axes use the tick values shown.', 'text-anchor="middle"');
  return svg;
}

function shapeMarkup(figure, geometry, clip) {
  const transform = shapeTransform(geometry, figure.zoom ?? 1);
  const point = ([x, y]) => [px(transform.ox + x * transform.scale), px(transform.oy - y * transform.scale)];
  const points = shapePoints(geometry).map(point), color = COLOURS[figure.color] || COLOURS.indigo;
  const style = `stroke:${color};fill:${color}22;stroke-width:3`;
  let content = '';
  if (geometry.type === 'circle') {
    const centre = point([0, 0]);
    content = `<circle class="shape" data-radius="${geometry.radius}" cx="${centre[0]}" cy="${centre[1]}" r="${px(geometry.radius * transform.scale)}" style="${style}"/>`;
    content += line(...centre, centre[0] + geometry.radius * transform.scale, centre[1], `stroke="${color}" stroke-dasharray="4 3"`);
  } else if (geometry.type === 'segment') content = line(...points[0], ...points[1], `class="shape" style="${style};fill:none"`);
  else {
    content = `<polygon class="shape" points="${points.map(p => p.join(',')).join(' ')}" style="${style}"/>`;
    if (geometry.type === 'right-triangle') {
      const [a, b, c] = points;
      content += `<path d="M ${a[0] + 10} ${a[1]} v -10 h -10" fill="none" stroke="#1b1b1f"/>`;
      content += text((a[0] + b[0]) / 2, a[1] + 18, formatNumber(geometry.legs[1]), 'text-anchor="middle"');
      content += text(a[0] - 8, (a[1] + c[1]) / 2, formatNumber(geometry.legs[0]), 'text-anchor="end"');
      content += text((b[0] + c[0]) / 2 + 9, (b[1] + c[1]) / 2 - 9,
        figure.labels?.hypotenuse ? `Hypotenuse ${formatNumber(geometry.hypotenuse)}` : formatNumber(geometry.hypotenuse));
    }
  }
  return `<defs><clipPath id="${clip}"><rect x="20" y="48" width="320" height="220"/></clipPath></defs><g data-unit-scale="${transform.scale}" clip-path="url(#${clip})">${content}</g>` +
    text(180, 290, dimensions(geometry), 'text-anchor="middle"') + text(180, 309, `Individual figure scale · ${Math.round((figure.zoom ?? 1) * 100)}% view`, 'text-anchor="middle"');
}

function dimensions(geometry) {
  if (geometry.type === 'circle') return `Radius ${formatNumber(geometry.radius)}`;
  if (geometry.type === 'rectangle') return `${formatNumber(geometry.width)} × ${formatNumber(geometry.height)}`;
  if (geometry.type === 'right-triangle') return `Right triangle ${geometry.legs.map(formatNumber).join(', ')}, ${formatNumber(geometry.hypotenuse)}`;
  if (geometry.type === 'regular-polygon') return `${geometry.sides} equal sides of ${formatNumber(geometry.side)}`;
  if (geometry.type === 'segment') return `Length ${formatNumber(geometry.length)}`;
  return equation(geometry);
}

function figureDescription(figure) {
  const geometry = geometryOf(figure);
  let description = `${dimensions(geometry)}, ${figure.color || 'indigo'}, zoom ${Math.round((figure.zoom ?? 1) * 100)}%`;
  if (figure.labels?.vertex) {
    const vertex = vertexOf(geometry);
    description += `, vertex labelled (${formatNumber(vertex.x)}, ${formatNumber(vertex.y)})`;
  }
  if (figure.labels?.hypotenuse) description += `, hypotenuse labelled ${formatNumber(geometry.hypotenuse)}`;
  return description;
}

function figureMarkup(figure, i, pageId) {
  const geometry = geometryOf(figure), column = i % 2, row = Math.floor(i / 2);
  const clip = `board-${pageId}-${figure.id}-clip`.replace(/[^a-zA-Z0-9_-]/g, '-');
  const description = figureDescription(figure);
  return `<g transform="translate(${20 + column * 380} ${12 + row * 340})" data-figure-id="${escape(figure.id)}" data-kind="${escape(figure.kind)}" data-zoom="${figure.zoom ?? 1}" role="group" aria-label="${escape(description)}"><title>${escape(description)}</title><rect width="360" height="328" rx="8" fill="#ffffffee" stroke="#ececf4"/>${text(16, 27, geometry.type === 'polynomial' ? equation(geometry) : `${i + 1}. ${figure.kind}`)}${geometry.type === 'polynomial' ? graphMarkup(figure, geometry, clip) : shapeMarkup(figure, geometry, clip)}</g>`;
}

export default {
  id: 'whiteboard', label: 'Board', enter: state => board(state),
  render: state => {
    const page = state.board, shapes = page?.shapes || [];
    const descriptionId = `board-${page?.id ?? 'empty'}-description`;
    const description = shapes.length ? shapes.map((figure, i) => `${i + 1}: ${figureDescription(figure)}`).join('; ') : 'The board is empty. Draw a figure first.';
    return `<article class="board" style="height:auto;min-height:100%"><p class="kicker">Board ${page?.id} after slide ${state.slide + 1} · ${shapes.length} figure${shapes.length === 1 ? '' : 's'}</p><p style="font-size:13px;margin:8px 0">Follow-ups change the last figure. Say “undo” to restore the previous action.</p><svg viewBox="0 0 780 ${Math.max(352, Math.ceil(shapes.length / 2) * 340 + 12)}" style="min-width:640px" role="img" aria-label="Board with ${shapes.length} figure${shapes.length === 1 ? '' : 's'}" aria-describedby="${descriptionId}"><desc id="${descriptionId}">${escape(description)}</desc>${shapes.map((figure, i) => figureMarkup(figure, i, page.id)).join('')}${!shapes.length ? text(24, 65, 'Draw a circle with radius 2, or graph y equals x squared.') : ''}</svg></article>`;
  },
  commands: [
    // Keep the original first handler interface used by the Phase 1 guard tests.
    { phrase: /^graph y\s*(equals|=)\s*x\s*(squared|²|\^\s*2)$/, example: 'graph y equals x squared', edits: true, run: (m, ctx) => graph(ctx, { a: 1, b: 0, c: 0 }) },
    // Verified ASR alias stays inside the explicit circle command, not ordinary speech.
    { phrase: new RegExp(`^draw a circle with (?:radius|radios) (${NUMBER})$`), example: 'draw a circle with radius 2', edits: true, run: (m, ctx) => { const radius = size(m[1], 'Radius'); return add(ctx, 'circle', { type: 'circle', radius }, `Circle with radius ${formatNumber(radius)}`); } },
    // Recognisers also emit x, × or times for dimensions; keep graph x unchanged.
    { phrase: new RegExp(`^draw a rectangle (?:with width )?(${NUMBER})(?: (?:by|times|and height) |\\s*[x×]\\s*)(${NUMBER})$`), example: 'draw a rectangle 4 by 3', edits: true, run: (m, ctx) => { const width = size(m[1], 'Width'), height = size(m[2], 'Height'); aspect(width, height); return add(ctx, 'rectangle', { type: 'rectangle', width, height }, `Rectangle ${formatNumber(width)} by ${formatNumber(height)}`); } },
    { phrase: new RegExp(`^draw a right triangle with sides (${NUMBER})(?: and)? (${NUMBER})(?: and)? (${NUMBER})$`), example: 'draw a right triangle with sides 3 4 5', edits: true, run: (m, ctx) => triangle(ctx, m.slice(1)) },
    { phrase: /^graph y\s*(?:equals|=)\s*((?:[0-9x\s.+*×/()^²³-]|squared|cubed|plus|minus|negative|times)+)$/, example: 'graph y equals 2x plus 1', edits: true, run: (m, ctx) => graph(ctx, parsePolynomial(m[1])) },
    { phrase: new RegExp(`^draw a line(?: with length (${NUMBER}))?$`), example: 'draw a line with length 4', edits: true, run: (m, ctx) => { const length = size(m[1] ?? '4', 'Length'); return add(ctx, 'line', { type: 'segment', length }, `Line segment of length ${formatNumber(length)}`); } },
    { phrase: new RegExp(`^draw a (?:regular )?(triangle|square|pentagon|hexagon|heptagon|octagon)(?: with side(?: length)? (${NUMBER}))?$`), example: 'draw a regular pentagon with side 2', edits: true, run: (m, ctx) => regular(ctx, POLYGONS[m[1]], m[2] ?? '3') },
    { phrase: new RegExp(`^draw a regular polygon with (${NUMBER}) sides(?: of length (${NUMBER}))?$`), example: 'draw a regular polygon with 5 sides of length 2', edits: true, run: (m, ctx) => regular(ctx, Number(m[1]), m[2] ?? '3') },
    { phrase: /^label the (vertex|hypotenuse)$/, example: 'label the vertex', edits: true, run: (m, ctx) => labelFigure(ctx, m[1]) },
    { phrase: /^make it ([a-z]+)$/, example: 'make it red', edits: true, run: (m, ctx) => colour(ctx, m[1]) },
    { phrase: /^zoom (in|out)$/, example: 'zoom out', edits: true, run: (m, ctx) => zoom(ctx, m[1]) },
    { phrase: 'undo', example: 'undo', edits: true, run: (m, ctx) => undo(ctx) },
    { phrase: 'back to slides', example: 'back to slides', run: (m, ctx) => ctx.setMode('present') },
    { phrase: /^graph y\s*(?:equals|=)\s*.*$/, fallback: true, edits: true, run: () => { throw new Error('Unsupported expression. Use y = ax² + bx + c or y = mx + b with numeric coefficients.'); } },
    { phrase: /^draw (?:a |an )?(circle|rectangle|right triangle|line|regular polygon|triangle|square|pentagon|hexagon|heptagon|octagon)\b.*$/, edits: true, run: () => { throw new Error('Unsupported dimensions. Try “draw a circle with radius 2”, “draw a rectangle 4 by 3”, or “draw a regular polygon with 5 sides of length 2”.'); } },
  ],
};
