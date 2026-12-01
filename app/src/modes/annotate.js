// Annotate mode: a drawing layer over the same slide. Gaze picks the object,
// speech gives the action ("circle this", "make this blue", "put that there").
// Owner: Achmatylla Nassimi.
import { renderSlide, deck } from '../core/slides.js';
import { resolveTarget, pointingTime, targetAt, radiusFor } from '../core/fusion.js';
import { on } from '../core/events.js';
import { cancel, hasPending, getSnapshot, onLifecycle } from '../core/strip.js';
import { settings } from '../ui/settings.js';

const COLOURS = ['blue', 'red', 'green'];
const SOURCE_WORDS = ['that', 'this'];
const DEST_WORDS = ['there', 'here'];
const TWO_LOOKS_MS = 300;     // "that" and "there" must be this far apart to count as two looks

const history = [];           // { slide, label, undo() }, newest last
let move = null;              // { slide, source } while a text block waits for its destination
let lastGaze = null;

const isPoint = el => el.dataset.target.startsWith('point-');
const pointIndex = target => Number(target.slice('point-'.length));

function noTarget(ctx) {
  if (!settings.gaze) ctx.show('Gaze pointing is off. Turn it on in settings.', 'No target');
  else ctx.show('No object under your gaze. Look at a chart or a text block.', 'No target');
  return false;
}

// Validate captured primitive IDs against the current slide immediately before mutation.
function targetGuard(ctx, slide, ids) {
  const annotations = ctx.state.annotations;
  const labels = new Map(ids.map(id => [id, [...ctx.stage.querySelectorAll('[data-target]')].find(el => el.dataset.target === id)?.dataset.label]));
  return () => {
    if (ctx.state.mode !== 'annotate' || ctx.state.slide !== slide || ctx.state.annotations !== annotations) throw new Error('The original slide is no longer active.');
    for (const id of ids) {
      const live = [...ctx.stage.querySelectorAll('[data-target]')].filter(el => el.dataset.target === id);
      if (live.length !== 1 || labels.get(id) == null || live[0].dataset.label !== labels.get(id)) throw new Error('The selected object changed. Select it again.');
    }
  };
}

// ---- marks: circle, highlight, colour
function mark(type) {
  return (m, ctx) => {
    const el = resolveTarget(ctx.stage, ctx.lastWords, SOURCE_WORDS);
    if (!el) return noTarget(ctx);
    const { annotations } = ctx.state, slide = ctx.state.slide, target = el.dataset.target;
    if (annotations.some(a => a.slide === slide && a.target === target && a.type === type)) {
      ctx.show(`${el.dataset.label} already has that.`, 'No change');
      return false;
    }
    const label = `“${m[0]}” → ${el.dataset.label}`;
    const validate = targetGuard(ctx, slide, [target]);
    return {
      label, pageId: `slide:${slide}`, targetId: target, validate,
      apply() {
        validate();
        // a new colour replaces the old one on the same object
        const replaced = COLOURS.includes(type) ? annotations.filter(a => a.slide === slide && a.target === target && COLOURS.includes(a.type)) : [];
        replaced.forEach(a => annotations.splice(annotations.indexOf(a), 1));
        const added = { slide, target, type };
        annotations.push(added);
        history.push({ slide, label, undo() { annotations.splice(annotations.indexOf(added), 1); annotations.push(...replaced); } });
      },
    };
  };
}

// ---- "put that there": move a text block to the place of another one
function order(state) {
  state.pointOrder ??= {};
  return state.pointOrder[state.slide] || deck[state.slide].points.map((_, i) => i);
}

function place(ctx, source, dest) {
  const { state } = ctx, slide = state.slide;
  const before = order(state), next = [...before];
  const s = pointIndex(source), to = next.indexOf(pointIndex(dest));
  next.splice(next.indexOf(s), 1);
  next.splice(to, 0, s);
  const label = `Move "${deck[slide].points[s]}" to position ${to + 1}`;
  const targetValid = targetGuard(ctx, slide, [source, dest]);
  const validate = () => {
    targetValid();
    if (JSON.stringify(order(state)) !== JSON.stringify(before)) throw new Error('Text order changed. Repeat the move.');
  };
  return {
    label, pageId: `slide:${slide}`, targetId: source, validate,
    apply() {
      validate();
      state.pointOrder[slide] = next;
      history.push({ slide, label, undo() { state.pointOrder[slide] = before; } });
    },
  };
}

function startMove(m, ctx) {
  if (ctx.state.lesson) { ctx.show('You can mark PDF regions. Moving text is available on the sample lesson.', 'Move unavailable'); return false; }
  const words = ctx.lastWords;
  const src = resolveTarget(ctx.stage, words, SOURCE_WORDS);
  if (!src) return noTarget(ctx);
  if (!isPoint(src)) { ctx.show('Only text blocks can be moved. Look at one of the points.', 'Choose source'); return false; }
  // Spoken: "that" and "there" carry two different gaze moments, so one sentence is enough.
  const gap = pointingTime(words, DEST_WORDS) - pointingTime(words, SOURCE_WORDS);
  const dst = gap >= TWO_LOOKS_MS ? resolveTarget(ctx.stage, words, DEST_WORDS) : null;
  if (dst && isPoint(dst) && dst !== src) { move = null; return place(ctx, src.dataset.target, dst.dataset.target); }
  // Typed, or both words landed on the same block: ask for the destination as a second step.
  move = { slide: ctx.state.slide, source: src.dataset.target };
  paint();
  ctx.show(`Moving "${src.dataset.label}". Look at where it should go and say "there".`, 'Choose destination');
  return false;
}

function finishMove(m, ctx) {
  if (!move || move.slide !== ctx.state.slide) { move = null; ctx.show('Look at a text block and say "put that there" first.', 'Nothing to move'); return false; }
  const dst = resolveTarget(ctx.stage, ctx.lastWords, DEST_WORDS);
  if (!dst) return noTarget(ctx);
  if (!isPoint(dst) || dst.dataset.target === move.source) { ctx.show('Look at a different text block and say "there".', 'Choose destination'); return false; }
  const out = place(ctx, move.source, dst.dataset.target);
  move = null;
  return out;
}

// ---- undo
function undo(m, ctx) {
  if (cancel()) return null;                                   // a command still in its cancel window
  if (move) { move = null; paint(); return 'Move cancelled.'; }
  const i = history.findLastIndex(h => h.slide === ctx.state.slide);
  if (i < 0) return 'Nothing to undo on this slide.';
  const [last] = history.splice(i, 1);
  last.undo();
  ctx.render();
  return `Undone: ${last.label}`;
}

function go(delta) {
  return (m, ctx) => { move = null; return ctx.go(delta); };
}

// ---- feedback: outline the object the gaze is on, so the teacher sees what "this" will hit
function paint() {
  if (document.body.dataset.mode !== 'annotate') return;
  const stage = document.getElementById('stage');
  const hit = settings.gaze && lastGaze ? targetAt(stage, lastGaze.x, lastGaze.y, radiusFor(lastGaze)) : null;
  const pending = hasPending() ? getSnapshot() : null;
  stage.querySelectorAll('[data-target]').forEach(el => {
    el.classList.toggle('pending-target', pending?.mode === 'annotate' && pending.targetId === el.dataset.target);
    el.classList.toggle('gaze-target', el === hit);
    el.classList.toggle('move-source', el.dataset.target === move?.source);
  });
}
on('gaze', e => { lastGaze = e; paint(); });
on('mode', () => { move = null; });
onLifecycle(() => paint());

export default {
  id: 'annotate',
  label: 'Annotate',
  resetLesson() { history.length = 0; move = null; },
  cancelMove() {
    if (!move) return false;
    move = null;
    paint();
    return true;
  },
  render: state => renderSlide(state),
  commands: [
    { phrase: /^circle (this|that)$/, example: 'circle this', edits: true, run: mark('circle') },
    { phrase: /^highlight (this|that)$/, example: 'highlight this', edits: true, run: mark('highlight') },
    { phrase: /^make (this|that) (blue|red|green)$/, example: 'make this blue', edits: true, run: (m, ctx) => mark(m[2])(m, ctx) },
    { phrase: /^(put|move) (that|this) (there|here)$/, example: 'put that there', edits: true, run: startMove },
    { phrase: /^((put|move) it )?(there|here)$/, edits: true, run: finishMove },
    { phrase: /^undo( that)?$/, example: 'undo', run: undo },
    { phrase: 'next slide', run: go(1) },
    { phrase: /^(go back|previous slide)$/, run: go(-1) },
  ],
};
