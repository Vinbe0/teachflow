// Quiz mode: a panel next to the slide; students answer with a nod, a head
// shake or by saying yes / no. Redundant answers (nod + "yes") count once.
// Owner: Ademi Orynbek.
// TODO(Ademi): count a small group (several faces), "show results" as a bar chart,
// save results with the lesson, panel width from settings.
import { renderSlide } from '../core/slides.js';

export const quiz = { open: false, collecting: false, yes: 0, no: 0, shown: false, lastVote: 0 };

export function vote(answer, ctx) {
  if (!quiz.collecting) { ctx.show('Say "start question" first.', 'Not collecting'); return; }
  if (performance.now() - quiz.lastVote < 1200) return; // nod + "yes" together = one answer
  quiz.lastVote = performance.now();
  quiz[answer]++;
  ctx.show(`${answer === 'yes' ? 'Yes' : 'No'} counted.`, 'Counted');
  ctx.render();
}

function panel() {
  const total = quiz.yes + quiz.no || 1;
  const bar = (n, cls) => `<div class="bar ${cls}"><i style="width:${quiz.shown ? Math.round(n / total * 100) : 0}%"></i></div>`;
  return `<aside class="quiz-panel">
    <h2>Quick question</h2>
    <p class="muted">${quiz.collecting ? 'Collecting answers: nod or say yes, shake or say no.' : 'Say "start question" to begin.'}</p>
    <p>Yes ${quiz.shown ? quiz.yes : ''}</p>${bar(quiz.yes, 'yes')}
    <p>No ${quiz.shown ? quiz.no : ''}</p>${bar(quiz.no, 'no')}
  </aside>`;
}

export default {
  id: 'quiz',
  label: 'Quiz',
  render: state => `<div class="with-panel">${renderSlide(state)}${panel()}</div>`,
  commands: [
    { phrase: 'start question', example: 'start question', run: (m, ctx) => { Object.assign(quiz, { collecting: true, yes: 0, no: 0, shown: false }); ctx.render(); return 'Collecting answers.'; } },
    { phrase: 'show results', example: 'show results', run: (m, ctx) => { quiz.collecting = false; quiz.shown = true; ctx.render(); return 'Results shown.'; } },
    { phrase: /^(yes|no)$/, example: 'yes', run: (m, ctx) => { vote(m[1], ctx); return null; } },
  ],
};

