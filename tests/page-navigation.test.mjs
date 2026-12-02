import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './helpers/app.mjs';
import { fakeRecognition, result } from './helpers/speech.mjs';

const serialise = value => JSON.stringify(value);
const active = app => app.pageButtons().filter(button => button.getAttribute('aria-current') === 'page').map(button => button.dataset.pageId);
async function setup(options) {
  const app = await createApp(options);
  app.type('whiteboard mode');
  return { ...app, state: app.state, nav: app.ns('core/page-navigation.js'), strip: app.ns('core/strip.js'),
    commit(text) { app.type(text); app.clock.advance(5000); },
  };
}
function sibling(a, id, after) {
  const board = { id, after, shapes: [], history: [], revision: 0 };
  a.state.boards.push(board);
  return board;
}

test('initial page strip lists accessible slide buttons and highlights the initial slide', async () => {
  const a = await createApp();
  assert.deepEqual(a.pageButtons().map(b => b.textContent), ['Slide 1', 'Slide 2', 'Slide 3']);
  assert.deepEqual(active(a), ['slide:1']);
  for (const b of a.pageButtons()) {
    assert.equal(b.getAttribute('type'), 'button');
    assert.match(b.getAttribute('aria-label'), /^Slide \d: .+/);
  }
  a.type('go to board page');
  assert.match(a.ids.heard.textContent, /No board pages exist/);
  assert.deepEqual(a.pageButtons().map(b => b.textContent), ['Slide 1', 'Slide 2', 'Slide 3']);
});

test('lesson order places every board immediately after its associated slide, independently of creation order', async () => {
  const a = await setup(); // Board 1 after Slide 2
  a.type('back to slides'); a.type('next slide'); a.type('whiteboard mode'); // Board 2 after Slide 3
  a.type('back to slides'); a.type('go back'); a.type('go back'); a.type('whiteboard mode'); // Board 3 after Slide 1
  sibling(a, 4, 1);
  a.type('present mode');
  assert.deepEqual(Array.from(a.nav.lessonPages(a.state), page => page.id), ['slide:0', 'board:3', 'slide:1', 'board:1', 'board:4', 'slide:2', 'board:2']);
  assert.deepEqual(a.pageButtons().map(b => b.dataset.pageId), ['slide:0', 'board:3', 'slide:1', 'board:1', 'board:4', 'slide:2', 'board:2']);
});

test('page descriptions retain board references and identities without mutating the model', async () => {
  const a = await setup(); a.commit('draw a circle with radius 2');
  const before = serialise(a.state), board = a.state.board;
  const pages = a.nav.lessonPages(a.state), descriptor = pages.find(page => page.kind === 'board');
  assert.equal(descriptor.id, `board:${board.id}`); assert.equal(descriptor.board, board);
  assert.match(descriptor.description, /after slide 2, 1 figure$/);
  assert.equal(serialise(a.state), before);
  assert.equal(a.nav.activePageId(a.state), descriptor.id);
  assert.equal(a.nav.lessonPages(a.state).find(page => page.kind === 'board').id, descriptor.id);
});

test('numbered board commands address displayed stable IDs, not lesson-order positions', async () => {
  const a = await setup(), first = a.state.board;
  a.clickPage('slide:0'); a.type('whiteboard mode'); const second = a.state.board;
  assert.deepEqual(a.pageButtons().map(b => b.dataset.pageId), ['slide:0', 'board:2', 'slide:1', 'board:1', 'slide:2']);
  a.type('go to board page one.'); assert.equal(a.state.board, first); assert.equal(a.state.slide, 1);
  a.type('go to board page 2'); assert.equal(a.state.board, second); assert.equal(a.state.slide, 0);
  assert.equal(a.state.boards.length, 2);
});

test('bare board command retains the current explicitly selected sibling board', async () => {
  const a = await setup(), first = a.state.board;
  sibling(a, 2, 1); a.type('present mode'); a.type('go to board page 1');
  a.type('go to board page');
  assert.equal(a.state.board, first); assert.deepEqual(active(a), ['board:1']);
  a.type('present mode'); a.type('whiteboard mode');
  assert.equal(a.state.board, first, 'mode entry preserves the explicitly selected sibling');
});

test('bare board command prefers the latest board associated with the current slide', async () => {
  const a = await setup(); const latest = sibling(a, 2, 1); sibling(a, 3, 0);
  a.type('present mode'); a.type('go to board page');
  assert.equal(a.state.board, latest); assert.equal(a.state.slide, 1);
});

test('bare board fallback opens the latest created board, even when it is earlier in lesson order', async () => {
  const a = await setup(); const latest = sibling(a, 2, 0);
  a.clickPage('slide:2'); a.type('go to board page');
  assert.equal(a.state.board, latest); assert.equal(a.state.slide, 0);
  assert.equal(a.state.boards.length, 2);
});

for (const value of ['0', '-1', '1.5', 'banana', '9007199254740992']) {
  test(`invalid board selection ${value} gives feedback without changing page or board state`, async () => {
    const a = await setup(); a.type('present mode'); const before = serialise(a.state);
    a.type(`go to board page ${value}`);
    assert.equal(serialise(a.state), before);
    assert.equal(a.ids.chip.textContent, 'Invalid page');
    assert.match(a.ids.heard.textContent, /positive whole Board ID/);
    assert.equal(a.strip.hasPending(), false);
  });
}

test('missing board ID reports unavailable and cannot create a page', async () => {
  const a = await setup(), before = serialise(a.state);
  a.type('go to board page 99');
  assert.equal(serialise(a.state), before); assert.equal(a.ids.chip.textContent, 'Unavailable');
});

test('direct board selection synchronizes mode, originating slide, heading and active highlight', async () => {
  const a = await setup(), board = a.state.board;
  a.clickPage('slide:2'); a.type('quiz mode'); a.clickPage(`board:${board.id}`);
  assert.equal(a.state.mode, 'whiteboard'); assert.equal(a.state.slide, board.after); assert.equal(a.state.board, board);
  assert.deepEqual(active(a), [`board:${board.id}`]);
  assert.ok(a.ids.stage.innerHTML.includes(`Board ${board.id} after slide ${board.after + 1}`));
  a.type('back to slides');
  assert.equal(a.state.mode, 'present'); assert.equal(a.state.slide, board.after);
  assert.deepEqual(active(a), [`slide:${board.after}`]);
});

for (const mode of ['present', 'annotate', 'quiz', 'whiteboard']) {
  test(`page-strip selection remains available in ${mode} mode`, async () => {
    const a = await setup(); a.type(`${mode} mode`);
    assert.deepEqual(active(a), [mode === 'whiteboard' ? 'board:1' : 'slide:1']);
    a.clickPage('slide:0');
    assert.equal(a.state.mode, 'present'); assert.equal(a.state.slide, 0); assert.deepEqual(active(a), ['slide:0']);
    a.clickPage('board:1'); assert.equal(a.state.mode, 'whiteboard'); assert.equal(a.state.slide, 1);
  });
}

test('reopening populated boards preserves figure references, labels, colours, zoom, revision and undo history', async () => {
  const a = await setup(); a.commit('graph y=x^2-4x+3'); a.commit('label the vertex'); a.commit('make it red'); a.commit('zoom out');
  const board = a.state.board, figure = board.shapes[0], history = board.history, before = serialise(board);
  a.clickPage('slide:0'); a.type('whiteboard mode'); a.commit('draw a rectangle 4 by 3'); const other = a.state.board;
  for (let i = 0; i < 3; i++) {
    a.clickPage('board:1'); assert.equal(a.state.board, board); assert.equal(board.shapes[0], figure); assert.equal(board.history, history);
    assert.equal(serialise(board), before); assert.match(a.ids.stage.innerHTML, /Vertex \(2, -1\)/);
    a.type('back to slides'); a.type('whiteboard mode'); assert.equal(a.state.board, board);
    a.type('go to board page 2'); assert.equal(a.state.board, other);
  }
  assert.equal(a.state.boards.length, 2);
  a.type('go to board page 1'); a.commit('undo');
  assert.equal(figure.zoom, 1); assert.equal(figure.color, 'red'); assert.equal(figure.labels.vertex, true);
  assert.equal(other.shapes.length, 1); assert.equal(other.history.length, 1);
});

test('explicit sibling selection keeps independent undo histories across modes and page navigation', async () => {
  const a = await setup(), first = a.state.board;
  a.commit('draw a circle with radius 2'); const second = sibling(a, 2, 1);
  a.type('go to board page 2'); a.commit('draw a rectangle 4 by 3');
  a.type('go to board page 1'); a.type('quiz mode'); a.type('whiteboard mode');
  assert.equal(a.state.board, first); a.commit('undo');
  assert.equal(first.shapes.length, 0); assert.equal(second.shapes.length, 1); assert.equal(second.history.length, 1);
});

test('same-mode navigation reopens a legacy populated board through the existing initialization interface', async () => {
  const a = await setup();
  const legacy = { id: 2, after: 0, shapes: [{ id: 'legacy-circle', kind: 'circle', geometry: { type: 'circle', radius: 2 }, color: 'indigo', zoom: 1, labels: {} }] };
  a.state.boards.push(legacy); const figure = legacy.shapes[0];
  a.type('go to board page 2');
  assert.equal(a.state.board, legacy); assert.equal(legacy.shapes[0], figure);
  assert.ok(Array.isArray(legacy.history)); assert.equal(legacy.revision, 0);
  a.commit('make it red'); assert.equal(figure.color, 'red'); assert.equal(legacy.revision, 1);
  a.commit('undo'); assert.equal(figure.color, 'indigo'); assert.equal(legacy.shapes[0], figure);
});

for (const command of ['draw a rectangle 4 by 3', 'make it red', 'zoom out', 'undo', 'label the hypotenuse']) {
  test(`page navigation cancels ${command} at 4999 ms with no late or return-trip mutation`, async () => {
    const a = await setup(); a.commit('draw a right triangle with sides 3 4 5');
    const first = a.state.board, second = sibling(a, 2, 0), before = serialise(a.state.boards);
    a.type(command); const identity = a.strip.getSnapshot(); a.clock.advance(4999);
    a.type('go to board page 2');
    assert.equal(a.strip.getSnapshot().status, 'cancelled'); assert.equal(a.strip.getSnapshot().commandId, identity.commandId);
    assert.match(a.ids.heard.textContent, /Pending edit cancelled/);
    a.type('go to board page 1'); a.clock.advance(5000);
    assert.equal(serialise(a.state.boards), before); assert.equal(a.state.board, first); assert.equal(second.shapes.length, 0);
    assert.equal(a.strip.hasPending(), false);
  });
}

test('direct slide selection cancels a pending edit and retains cancellation feedback', async () => {
  const a = await setup(), board = a.state.board;
  a.type('draw a circle with radius 2'); a.clickPage('slide:2'); a.clock.advance(5000);
  assert.equal(board.shapes.length, 0); assert.equal(a.strip.getSnapshot().status, 'cancelled');
  assert.match(a.ids.heard.textContent, /Slide 3.*Pending edit cancelled/);
});

test('selecting the current board is a no-op and does not cancel or reset the pending deadline', async () => {
  const a = await setup(); a.type('draw a circle with radius 2'); const id = a.strip.getSnapshot().commandId;
  a.clock.advance(1000); a.clickPage('board:1'); a.type('go to board page');
  assert.equal(a.strip.getSnapshot().commandId, id); assert.equal(a.strip.hasPending(), true);
  a.clock.advance(3999); assert.equal(a.state.board.shapes.length, 0);
  a.clock.advance(1); assert.equal(a.state.board.shapes.length, 1);
  a.clock.advance(5000); assert.equal(a.state.board.shapes.length, 1);
});

test('invalid page selection preserves an existing pending edit and its original target', async () => {
  const a = await setup(); a.type('draw a circle with radius 2'); const id = a.strip.getSnapshot().commandId;
  a.type('go to board page 99'); assert.equal(a.strip.getSnapshot().commandId, id);
  assert.equal(a.strip.hasPending(), true); a.clock.advance(5000);
  assert.equal(a.state.board.shapes.length, 1);
});

test('direct page selection clears a stale suggestion so it cannot consume a Quiz answer', async () => {
  const a = await setup(); a.type('graph y equals x square'); assert.equal(a.strip.hasSuggestion(), true);
  a.clickPage('slide:2'); assert.equal(a.strip.hasSuggestion(), false);
  a.type('quiz mode'); a.type('start question'); a.type('yes');
  assert.equal(a.ns('modes/quiz.js').quiz.yes, 1); assert.equal(a.state.board.shapes.length, 0);
});

test('low-confidence board navigation awaits normalized confirmation and does not create boards', async () => {
  const fake = fakeRecognition(), a = await setup({ SpeechRecognition: fake.Recognition });
  a.type('present mode'); a.ns('input/speech.js').start(); const rec = fake.instances[0]; rec.begin();
  rec.result([result('go to board page one', .2)]);
  assert.equal(a.state.mode, 'present'); assert.equal(a.strip.hasSuggestion(), true);
  a.type('YES!'); assert.equal(a.state.mode, 'whiteboard'); assert.equal(a.state.board.id, 1);
  a.type('present mode'); rec.result([result('go to board page one', .2), result('go to board page one', .2)], 1);
  assert.equal(a.strip.hasSuggestion(), true); a.type('cancel'); a.clock.advance(5000);
  assert.equal(a.state.mode, 'present'); assert.equal(a.state.boards.length, 1);
});

test('second pending edit remains rejected after a same-page navigation no-op', async () => {
  const a = await setup(); a.type('draw a circle with radius 2'); const id = a.strip.getSnapshot().commandId;
  a.clickPage('board:1'); a.type('draw a rectangle 4 by 3');
  assert.equal(a.strip.getSnapshot().commandId, id); a.clock.advance(5000);
  assert.equal(a.state.board.shapes.length, 1); assert.equal(a.state.board.shapes[0].kind, 'circle');
});

test('page button focus survives re-rendering and active highlighting follows speech navigation', async () => {
  const a = await setup(); a.clickPage('slide:0');
  assert.equal(a.document.activeElement.dataset.pageId, 'slide:0');
  assert.ok(a.pageButtons().includes(a.document.activeElement), 'focus belongs to a current native button');
  a.type('annotate mode'); assert.equal(a.document.activeElement.dataset.pageId, 'slide:0');
  a.type('go to board page 1'); assert.deepEqual(active(a), ['board:1']);
});

test('stale, malformed, duplicate and orphaned page identities cannot navigate', async () => {
  const a = await setup(), nav = a.nav;
  const ctx = { state: a.state, show: a.strip.show, render() { throw new Error('Must not render'); }, setMode() { throw new Error('Must not change mode'); } };
  const before = serialise(a.state);
  for (const id of ['board:99', 'slide:-1', 'slide:3', 'slide:01', null]) assert.equal(nav.navigatePage(id, ctx), null);
  assert.equal(serialise(a.state), before);
  sibling(a, 1, 0); assert.equal(nav.navigatePage('board:1', ctx), null);
  sibling(a, 3, 99); assert.equal(nav.navigatePage('board:3', ctx), null);
  assert.equal(a.state.mode, 'whiteboard'); assert.equal(a.state.slide, 1);
});

test('click delegation ignores controls outside the strip and non-button content', async () => {
  const a = await setup(), before = serialise(a.state);
  a.ids.pageStrip.onclick({ target: { closest: () => null } });
  a.ids.pageStrip.onclick({ target: { closest: () => ({ dataset: { pageId: 'slide:0' } }) } });
  assert.equal(serialise(a.state), before);
});

test('lesson text is escaped in accessible button descriptions', async () => {
  const a = await setup(), deck = a.ns('core/slides.js').deck;
  deck[0].title = '<img src=x onerror="alert(1)"> & lesson';
  a.type('present mode');
  assert.ok(!a.ids.pageStrip.innerHTML.includes('<img'));
  assert.match(a.pageButtons()[0].getAttribute('aria-label'), /<img src=x/);
});

test('existing Present next/previous slide interfaces do not traverse or create boards', async () => {
  const a = await setup(); a.type('present mode');
  a.type('next slide'); assert.equal(a.state.mode, 'present'); assert.equal(a.state.slide, 2);
  a.type('go back'); assert.equal(a.state.mode, 'present'); assert.equal(a.state.slide, 1);
  assert.equal(a.state.boards.length, 1); assert.deepEqual(active(a), ['slide:1']);
});
