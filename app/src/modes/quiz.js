// Quiz mode: a panel next to the slide; students answer with a nod, a head
// shake or by saying yes / no. Redundant answers (nod + "yes") count once.
// Owner: Ademi Orynbek.
// TODO(Ademi): count a small group (several faces), "show results" as a bar chart,
// save results with the lesson, panel width from settings.
import { renderSlide } from '../core/slides.js';

export const quiz = { open: false, collecting: false, yes: 0, no: 0, shown: false, lastVote: null, round: 0 };

export function vote(answer, ctx) {
  if (!quiz.collecting) { ctx.show('Say "start question" first.', 'Not collecting'); return; }
  const now = performance.now();
  if (quiz.lastVote !== null && now - quiz.lastVote < 1200) return; // nod + "yes" together = one answer
  quiz.lastVote = now;
  quiz[answer]++;
  ctx.show(`${answer === 'yes' ? 'Yes' : 'No'} counted.`, 'Counted');
  ctx.render();
}

function panel(faceTracking) {
  const total = quiz.yes + quiz.no || 1;
  const bar = (n, cls) => `<div class="bar ${cls}" aria-hidden="true"><i style="width:${Math.round(n / total * 100)}%"></i></div>`;
  const status = quiz.collecting
    ? 'Collecting answers. Type or say “yes” or “no”. Press Y or N when focus is outside the command box.'
    : quiz.shown ? 'Results. Say “start question” to ask another.' : 'Say “start question” to begin.';
  const faceStatus = {
    off: 'Turn on the camera to answer with head gestures.',
    disabled: 'Head gestures are off in Settings.',
    loading: 'Starting head tracking…',
    searching: 'No face detected. Face the camera and keep your head in view.',
    ready: 'Head tracking ready. Nod for Yes or shake your head for No.',
    unavailable: 'Head tracking unavailable. You can still answer by voice or keyboard.',
  }[faceTracking];
  return `<aside class="quiz-panel">
    <h2>Quick question</h2>
    <p class="muted">${status}</p>
    ${faceStatus ? `<p class="muted" data-face-status="${faceTracking}">${faceStatus}</p>` : ''}
    <p>Yes ${quiz.yes}</p>${bar(quiz.yes, 'yes')}
    <p>No ${quiz.no}</p>${bar(quiz.no, 'no')}
  </aside>`;
}

export default {
  id: 'quiz',
  label: 'Quiz',
  render: state => `<div class="with-panel">${renderSlide(state)}${panel(state.faceTracking)}</div>`,
  commands: [
    { phrase: 'start question', example: 'start question', run: (m, ctx) => { Object.assign(quiz, { collecting: true, yes: 0, no: 0, shown: false, lastVote: null }); quiz.round++; ctx.render(); return 'Collecting answers.'; } },
    { phrase: 'show results', example: 'show results', run: (m, ctx) => { quiz.collecting = false; quiz.shown = true; ctx.render(); return 'Results shown.'; } },
    { phrase: /^(yes|no)$/, example: 'yes', run: (m, ctx) => { vote(m[1], ctx); return null; } },
  ],
};

