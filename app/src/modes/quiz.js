// Quiz mode: a panel next to the slide; students answer with a nod, a head
// shake or by saying yes / no. Redundant answers (nod + "yes") count once.
// Owner: Ademi Orynbek.
// "show results" saves the tally in the browser under the lesson's name, and the panel lists
// the earlier results for the same slide.
// TODO(Ademi): count a small group (several faces).
import { renderSlide } from '../core/slides.js';

const RESULTS_KEY = 'teachflow-quiz-results';   // { [lesson name]: [{ slide, yes, no, at }] }
const lessonName = state => state.lessonName || 'Sample lesson';

function loadResults() {
  try { return JSON.parse(localStorage.getItem(RESULTS_KEY)) || {}; } catch { return {}; }
}
export function savedResults(state) {
  return (loadResults()[lessonName(state)] || []).filter(r => r.slide === state.slide);
}
function saveResult(state) {
  const all = loadResults(), name = lessonName(state);
  all[name] = [...(all[name] || []), { slide: state.slide, yes: quiz.yes, no: quiz.no, at: Date.now() }].slice(-200);
  try { localStorage.setItem(RESULTS_KEY, JSON.stringify(all)); return true; } catch { return false; }
}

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

function history(state) {
  const past = savedResults(state).slice(-3).reverse();
  if (!past.length) return '';
  const time = at => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `<h3>Earlier on this slide</h3><ul class="quiz-history">${past.map(r =>
    `<li>${time(r.at)}: Yes ${r.yes} · No ${r.no}</li>`).join('')}</ul>`;
}

function panel(state) {
  const faceTracking = state.faceTracking;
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
    ${history(state)}
  </aside>`;
}

export default {
  id: 'quiz',
  label: 'Quiz',
  render: state => `<div class="with-panel">${renderSlide(state)}${panel(state)}</div>`,
  commands: [
    { phrase: 'start question', example: 'start question', run: (m, ctx) => { Object.assign(quiz, { collecting: true, yes: 0, no: 0, shown: false, lastVote: null }); quiz.round++; ctx.render(); return 'Collecting answers.'; } },
    { phrase: 'show results', example: 'show results', run: (m, ctx) => {
      const asked = quiz.collecting;
      quiz.collecting = false; quiz.shown = true;
      const saved = asked && quiz.yes + quiz.no > 0 && saveResult(ctx.state);
      ctx.render();
      return saved ? 'Results shown and saved with the lesson.' : 'Results shown.';
    } },
    { phrase: /^(yes|no)$/, example: 'yes', run: (m, ctx) => { vote(m[1], ctx); return null; } },
  ],
};
