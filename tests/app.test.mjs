import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, loadModule } from './helpers/app.mjs';

test('confirmation normalization is shared with command matching and preserves decimals', async () => {
  const commands = await loadModule('core/commands.js');
  for (const value of ['yes', ' YES. ', 'yes!', 'yes?', ' yes, ']) assert.equal(commands.confirmation(value), true);
  for (const value of ['no', ' NO. ', 'no!']) assert.equal(commands.confirmation(value), false);
  assert.equal(commands.confirmation('yesterday'), null);
  assert.equal(commands.confirmation(null), null);
  assert.equal(commands.normalise('Draw 2.5 by -3.25!'), 'draw 2.5 by -3.25');
});

test('all four modes still open through the existing command form', async () => {
  const app = await createApp();
  for (const mode of ['whiteboard', 'annotate', 'quiz', 'present']) {
    app.type(`${mode} mode`);
    assert.equal(app.state.mode, mode);
    assert.ok(app.ids.stage.innerHTML.length > 0);
  }
});

test('whiteboard edits commit with stable figure identity and populated pages are reused', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  const page = app.state.board;
  app.type('graph y equals x squared');
  app.clock.advance(5000);
  assert.equal(page.shapes.length, 1);
  assert.ok(page.shapes[0].id);
  assert.equal(app.ids.chip.textContent, 'Committed');
  app.type('back to slides');
  app.type('whiteboard mode');
  assert.equal(app.state.board, page);
  assert.equal(app.state.boards.length, 1);
  assert.equal(app.state.board.shapes.length, 1);
});

test('typed cancel prevents drawing and reports cancellation', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  app.type('graph y equals x squared');
  app.clock.advance(4999);
  app.type('cancel');
  app.clock.advance(10000);
  assert.equal(app.state.board.shapes.length, 0);
  assert.equal(app.ids.chip.textContent, 'Cancelled');
  assert.equal(app.ns('core/strip.js').getSnapshot().status, 'cancelled');
});

test('second typed edit is rejected visibly and leaves the first pending', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  app.type('graph y equals x squared');
  app.type('draw a right triangle with sides 3 4 5');
  assert.match(app.ids.chip.textContent, /finish or cancel/);
  assert.equal(app.state.board.shapes.length, 0);
  app.clock.advance(5000);
  assert.equal(app.state.board.shapes.length, 1);
  assert.equal(app.state.board.shapes[0].kind, 'parabola');
});

test('mode change cancels queued drawing before navigation to another board', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  const original = app.state.board;
  app.type('graph y equals x squared');
  app.type('back to slides');
  app.type('next slide');
  app.type('whiteboard mode');
  app.clock.advance(5000);
  assert.equal(original.shapes.length, 0);
  assert.equal(app.state.board.shapes.length, 0);
});

test('whiteboard action independently refuses a different or removed board', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  const board = app.ns('modes/whiteboard.js').default;
  const action = board.commands[0].run(null, { state: app.state });
  assert.equal(action.pageId, `board:${app.state.board.id}`);
  assert.match(action.targetId, /^figure-/);
  app.state.board = { id: 999, shapes: [] };
  assert.throws(() => action.apply(), /original board page/);
  assert.equal(app.state.boards[0].shapes.length, 0);
  assert.equal(app.state.board.shapes.length, 0);
});

test('stale suggestions are cleared on mode changes and cannot consume Quiz answers', async () => {
  const app = await createApp();
  app.type('nex slide');
  assert.equal(app.ns('core/strip.js').hasSuggestion(), true);
  app.type('quiz mode');
  app.type('start question');
  app.type('yes');
  assert.equal(app.ns('modes/quiz.js').quiz.yes, 1);
  assert.equal(app.ns('core/strip.js').hasSuggestion(), false);
});

test('another command in the same mode clears an old suggestion', async () => {
  const app = await createApp();
  app.type('quiz mode');
  app.type('show result');
  assert.equal(app.ns('core/strip.js').hasSuggestion(), true);
  app.type('start question');
  app.key('y');
  assert.equal(app.ns('modes/quiz.js').quiz.yes, 1);
});

test('Quiz displays the tally while collecting typed and keyboard answers', async () => {
  const app = await createApp();
  app.type('quiz mode');
  app.type('start question');
  app.key('y');
  assert.match(app.ids.stage.innerHTML, /Yes 1<\/p><div class="bar yes"[^>]*><i style="width:100%"/);
  app.clock.advance(1200);
  app.type('no');
  assert.match(app.ids.stage.innerHTML, /No 1<\/p><div class="bar no"[^>]*><i style="width:50%"/);
  app.type('show results');
  assert.match(app.ids.stage.innerHTML, /Results/);
});

test('Quiz accepts the first answer immediately after starting the next question', async () => {
  const app = await createApp();
  app.type('quiz mode');
  app.type('start question');
  app.type('yes');
  app.type('start question');
  app.key('n');
  assert.equal(app.ns('modes/quiz.js').quiz.no, 1);
});

test('cancel clears a suggestion even when there is no pending edit', async () => {
  const app = await createApp();
  app.type('nex slide');
  app.type('cancel');
  assert.equal(app.ns('core/strip.js').hasSuggestion(), false);
  assert.equal(app.ids.chip.textContent, 'Cancelled');
});

test('suggestion API normalizes punctuation and consumes an answer exactly once', async () => {
  const app = await createApp();
  const strip = app.ns('core/strip.js');
  let count = 0;
  strip.askSuggestion('next slide', () => count++);
  assert.equal(strip.answerSuggestion('YES!'), true);
  assert.equal(strip.answerSuggestion(true), false);
  assert.equal(count, 1);
  strip.askSuggestion('next slide', () => count++);
  assert.equal(strip.answerSuggestion('no.'), true);
  assert.equal(count, 1);
});

test('interim speech preserves pending action and suggestion feedback', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  app.type('graph y equals x squared');
  const heard = app.ids.heard.textContent;
  const chip = app.ids.chip.textContent;
  app.ns('core/events.js').emit('speech:interim', { text: 'irrelevant teaching speech' });
  assert.equal(app.ids.heard.textContent, heard);
  assert.equal(app.ids.chip.textContent, chip);
  assert.equal(app.ids.cancelBar.hidden, false);
  app.type('cancel');
  app.type('back to slides');
  app.type('nex slide');
  app.ns('core/events.js').emit('speech:interim', { text: 'yes' });
  assert.equal(app.ids.suggest.hidden, false);
  assert.match(app.ids.heard.textContent, /Did you mean/);
});

test('existing simulated open palm, head and arrow inputs remain available', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  app.type('graph y equals x squared');
  app.key('p');
  app.clock.advance(5000);
  assert.equal(app.state.board.shapes.length, 0);
  app.type('present mode');
  const slide = app.state.slide;
  app.key('ArrowRight');
  assert.equal(app.state.slide, slide + 1);
  app.key('ArrowLeft');
  assert.equal(app.state.slide, slide);
  app.type('quiz mode');
  app.type('start question');
  app.key('y');
  assert.equal(app.ns('modes/quiz.js').quiz.yes, 1);
});

test('mouse-gaze annotation is cancelled on mode change before slide navigation', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  app.type('annotate mode');
  app.setTargets([{
    dataset: { target: 'chart', label: 'chart' },
    getBoundingClientRect: () => ({ left: 50, top: 50, right: 150, bottom: 150 }),
    classList: { toggle() {} },
  }]);
  app.mouse(100, 100);
  app.clock.advance(100);
  assert.equal(app.ns('core/events.js').recent('gaze')[0].simulated, true);
  app.type('circle this');
  assert.equal(app.ns('core/strip.js').hasPending(), true);
  app.type('present mode');
  app.type('next slide');
  app.clock.advance(5000);
  assert.equal(app.state.annotations.length, 0);
});

test('failed action feedback is visible and accepts a later retry', async () => {
  const app = await createApp();
  const strip = app.ns('core/strip.js');
  strip.defer('Colour missing object', () => { throw new Error('Object removed'); });
  app.clock.advance(5000);
  assert.equal(app.ids.chip.textContent, 'Failed');
  assert.match(app.ids.heard.textContent, /Object removed/);
  strip.defer('Retry', () => {});
  app.clock.advance(5000);
  assert.equal(app.ids.chip.textContent, 'Committed');
});

test('suggestion buttons and simulated nod confirm only a current suggestion', async () => {
  const app = await createApp();
  app.type('nex slide');
  app.ids.suggestNo.onclick();
  assert.equal(app.ns('core/strip.js').hasSuggestion(), false);
  app.type('nex slide');
  app.key('y');
  assert.match(app.ids.heard.textContent, /Slide 3/);
});

test('invalid suggestions fail safely and failed confirmation callbacks are reported', async () => {
  const app = await createApp();
  const strip = app.ns('core/strip.js');
  assert.equal(strip.askSuggestion('', null), false);
  assert.equal(strip.hasSuggestion(), false);
  assert.equal(app.ids.chip.textContent, 'Failed');
  strip.askSuggestion('next slide', () => { throw new Error('Command unavailable'); });
  strip.answerSuggestion(true);
  assert.equal(strip.hasSuggestion(), false);
  assert.equal(app.ids.chip.textContent, 'Failed');
});

test('typed confirmation punctuation reaches the shell before Quiz routing', async () => {
  const app = await createApp();
  app.type('nex slide');
  app.type('YES.');
  assert.equal(app.ns('core/strip.js').hasSuggestion(), false);
  assert.match(app.ids.heard.textContent, /Slide 3/);
  app.type('go bak');
  app.type('NO!');
  assert.equal(app.ns('core/strip.js').hasSuggestion(), false);
  assert.equal(app.ids.chip.textContent, 'Dismissed');
});

test('punctuated speech confirmation works after interim speech without enabling a microphone', async () => {
  const app = await createApp();
  app.type('nex slide');
  app.ns('core/events.js').emit('speech:interim', { text: 'yes' });
  app.ns('core/events.js').emit('speech:final', { text: 'Yes.', words: [] });
  assert.equal(app.ns('core/strip.js').hasSuggestion(), false);
  assert.match(app.ids.heard.textContent, /Slide 3/);
});

test('shell telemetry carries the whiteboard page, target, source and stable command ID', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  app.type('graph y equals x squared');
  const strip = app.ns('core/strip.js');
  const pending = strip.getSnapshot();
  assert.equal(pending.pageId, `board:${app.state.board.id}`);
  assert.match(pending.targetId, /^figure-/);
  assert.equal(pending.source, 'typed');
  app.clock.advance(5000);
  const committed = strip.getTelemetry().find(e => e.event === 'committed');
  assert.equal(committed.commandId, pending.commandId);
  assert.equal(committed.targetId, app.state.board.shapes[0].id);
  assert.equal(committed.t - pending.previewRequestedAt, 5000);
});

test('same-mode navigation cancels an annotation before application, including a return trip', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  app.type('annotate mode');
  // Exercise the public registration interface used by the unmerged Annotate branch.
  app.ns('core/commands.js').register('annotate', [
    { phrase: 'next slide', run: (m, ctx) => ctx.go(1) },
    { phrase: 'go back', run: (m, ctx) => ctx.go(-1) },
  ]);
  app.setTargets([{
    dataset: { target: 'chart', label: 'chart' },
    getBoundingClientRect: () => ({ left: 50, top: 50, right: 150, bottom: 150 }),
    classList: { toggle() {} },
  }]);
  app.ns('core/events.js').emit('gaze', { x: 100, y: 100 });
  app.type('circle this');
  app.type('next slide');
  app.type('go back');
  app.clock.advance(5000);
  assert.equal(app.state.annotations.length, 0);
  assert.equal(app.ns('core/strip.js').getSnapshot().status, 'cancelled');
});

test('late shell context guard rejects state changes that did not render', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  app.type('graph y equals x squared');
  const page = app.state.board;
  app.state.board = { id: 999, after: app.state.slide, shapes: [] };
  app.state.boards.push(app.state.board);
  app.clock.advance(5000);
  assert.equal(page.shapes.length, 0);
  assert.equal(app.ns('core/strip.js').getSnapshot().status, 'cancelled');
});

test('second edit handlers cannot run preparation side effects while another edit is pending', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  let prepared = 0;
  app.ns('core/commands.js').register('whiteboard', [{
    phrase: 'another edit', edits: true,
    run: () => { prepared++; return { label: 'Another', apply() {} }; },
  }]);
  app.type('graph y equals x squared');
  app.type('another edit');
  assert.equal(prepared, 0);
  app.clock.advance(5000);
  assert.equal(app.state.board.shapes.length, 1);
});

test('throwing command preparation and malformed actions fail through the shell', async () => {
  const app = await createApp();
  app.ns('core/commands.js').register('present', [
    { phrase: 'broken command', run: () => { throw new Error('Target unavailable'); } },
    { phrase: 'invalid callback', edits: true, run: () => ({ label: 'Invalid', apply: 42 }) },
  ]);
  assert.doesNotThrow(() => app.type('broken command'));
  assert.equal(app.ids.chip.textContent, 'Failed');
  assert.match(app.ids.heard.textContent, /Target unavailable/);
  app.type('invalid callback');
  assert.equal(app.ids.chip.textContent, 'Failed');
  assert.equal(app.ns('core/strip.js').hasPending(), false);
});

test('an action declaring another page fails without changing either page', async () => {
  const app = await createApp();
  let applied = 0;
  app.ns('core/commands.js').register('present', [{
    phrase: 'wrong page', edits: true,
    run: () => ({ label: 'Wrong page', pageId: 'slide:999', apply: () => applied++ }),
  }]);
  app.type('wrong page');
  app.clock.advance(5000);
  assert.equal(applied, 0);
  assert.equal(app.ids.chip.textContent, 'Failed');
});

test('removed board validation fails before drawing rather than claiming commitment', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  const page = app.state.board;
  app.type('graph y equals x squared');
  app.state.boards = [];
  app.clock.advance(5000);
  assert.equal(page.shapes.length, 0);
  assert.equal(app.ids.chip.textContent, 'Failed');
});

test('an apply callback returning false is failed and never reported committed', async () => {
  const app = await createApp();
  app.ns('core/commands.js').register('present', [{
    phrase: 'cannot apply', edits: true,
    run: () => ({ label: 'Cannot apply', apply: () => false }),
  }]);
  app.type('cannot apply');
  app.clock.advance(5000);
  assert.equal(app.ids.chip.textContent, 'Failed');
  assert.equal(app.ns('core/strip.js').getTelemetry().some(e => e.event === 'committed'), false);
});

test('declared asynchronous actions are rejected before their bodies execute', async () => {
  const app = await createApp();
  let applied = 0;
  app.ns('core/commands.js').register('present', [{
    phrase: 'async edit', edits: true,
    run: () => ({ label: 'Async edit', apply: async () => { applied++; } }),
  }]);
  app.type('async edit');
  app.clock.advance(5000);
  assert.equal(applied, 0);
  assert.equal(app.ids.chip.textContent, 'Failed');
});

test('silent cancellation retains its legacy UI behavior and still invalidates the action', async () => {
  const app = await createApp();
  const strip = app.ns('core/strip.js');
  let count = 0;
  strip.defer('Draw', () => count++);
  const before = app.ids.heard.textContent;
  assert.equal(strip.cancel(true), true);
  assert.equal(app.ids.heard.textContent, before);
  assert.equal(app.ids.cancelBar.hidden, true);
  app.clock.advance(5000);
  assert.equal(count, 0);
  assert.equal(strip.getSnapshot().status, 'cancelled');
});

test('keyboard simulation still ignores keys typed into the command field', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  app.type('graph y equals x squared');
  app.document.activeElement = { tagName: 'INPUT' };
  app.key('p');
  app.clock.advance(5000);
  assert.equal(app.state.board.shapes.length, 1);
});
