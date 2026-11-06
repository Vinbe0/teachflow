// Annotate mode: a drawing layer over the same slide. Gaze picks the object,
// speech gives the action ("circle this", "make this blue").
// Owner: Achmatylla Nassimi.
// TODO(Achmatylla): "put that there" (move a text block), undo per annotation,
// collapse the rail and the command strip while this mode is active.
import { renderSlide } from '../core/slides.js';
import { resolveTarget } from '../core/fusion.js';

function mark(type) {
  return (m, ctx) => {
    const el = resolveTarget(ctx.stage, ctx.lastWords);
    if (!el) { ctx.show('No object under your gaze. Look at a chart or a text block.', 'No target'); return false; }
    return { label: `${type[0].toUpperCase() + type.slice(1)} → ${el.dataset.label}`, apply: () => ctx.annotate(el.dataset.target, type) };
  };
}

export default {
  id: 'annotate',
  label: 'Annotate',
  render: state => renderSlide(state),
  commands: [
    { phrase: 'circle this', example: 'circle this', edits: true, run: mark('circle') },
    { phrase: 'highlight this', example: 'highlight this', edits: true, run: mark('highlight') },
    { phrase: /^make (this|that) (blue|red|green)$/, example: 'make this blue', edits: true, run: (m, ctx) => mark(m[2])(m, ctx) },
  ],
};
