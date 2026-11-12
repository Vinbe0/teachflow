// Voice Whiteboard: a board page inserted after the current slide; shapes and
// graphs are drawn from spoken descriptions.
// Owner: Adiyar Malik-Aidar.
// TODO(Adiyar): rectangle and circle with sizes, "label the vertex", "make it red",
// "zoom out", "go to board page", export the board page with the lesson.

let seq = 0;

function board(state) {
  let b = state.boards.findLast(x => x.after === state.slide);   // come back to the page already drawn for this slide
  if (!b) { b = { id: ++seq, after: state.slide, shapes: [] }; state.boards.push(b); }
  state.board = b;
  return b;
}

function svgShape(s, i) {
  const x = 40;   // every shape is drawn in its own 250 x 270 cell, three per row
  let g = '';
  if (s.kind === 'triangle') g = `<polygon points="${x},40 ${x},220 ${x + 160},220" class="shape"/><text x="${x - 18}" y="135">3</text><text x="${x + 75}" y="245">4</text><text x="${x + 95}" y="120">5</text>`;
  if (s.kind === 'parabola') g = `<line x1="${x}" y1="220" x2="${x + 200}" y2="220" class="axis"/><line x1="${x + 100}" y1="30" x2="${x + 100}" y2="240" class="axis"/><path d="M${x + 15} 40 Q${x + 100} 400 ${x + 185} 40" class="shape"/><text x="${x + 150}" y="30">y = x²</text>`;
  return `<g transform="translate(${(i % 3) * 250} ${Math.floor(i / 3) * 270})">${g}</g>`;
}

export default {
  id: 'whiteboard',
  label: 'Board',
  enter: state => board(state),
  render: state => `<article class="board"><p class="kicker">Board page after slide ${state.slide + 1}</p><svg viewBox="0 0 760 ${270 * Math.max(1, Math.ceil((state.board?.shapes.length || 0) / 3))}" role="img" aria-label="Board">${(state.board?.shapes || []).map(svgShape).join('')}</svg></article>`,
  commands: [
    { phrase: /^graph y (equals|=) x (squared|²|\^2)$/, example: 'graph y equals x squared', edits: true, run: (m, ctx) => ({ label: 'Graph y = x²', apply: () => ctx.state.board.shapes.push({ kind: 'parabola' }) }) },
    { phrase: /^draw a right triangle with sides 3 4 5$/, example: 'draw a right triangle with sides 3 4 5', edits: true, run: (m, ctx) => ({ label: 'Right triangle 3-4-5', apply: () => ctx.state.board.shapes.push({ kind: 'triangle' }) }) },
    { phrase: 'back to slides', example: 'back to slides', run: (m, ctx) => ctx.setMode('present') },
  ],
};
