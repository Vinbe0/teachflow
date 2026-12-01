// App shell: stage, mode rail, command handling and input wiring.
// Owner: Nurassyl Mauletkali (integration). Each mode and input lives in its own file.
import { emit, on } from './core/events.js';
import { register, plan, examples, normalise, confirmation } from './core/commands.js';
import * as strip from './core/strip.js';
import { deck } from './core/slides.js';
import { renderPageStrip, navigatePage, goToBoardPage } from './core/page-navigation.js';
import * as speech from './input/speech.js';
import * as hands from './input/hands.js';
import * as head from './input/head.js';
import * as gaze from './input/gaze.js';
import * as settingsUI from './ui/settings.js';
import { settings } from './ui/settings.js';
import present from './modes/present.js';
import annotate from './modes/annotate.js';
import quiz, { vote } from './modes/quiz.js';
import whiteboard from './modes/whiteboard.js';

const modes = { present, annotate, quiz, whiteboard };
const state = { mode: 'present', slide: 1, annotations: [], boards: [], board: null };
const stage = document.getElementById('stage');

const ctx = {
  state, stage, lastWords: [],
  show: strip.show,
  render,
  go(delta) {
    const next = Math.min(deck.length - 1, Math.max(0, state.slide + delta));
    if (next === state.slide) return 'No more slides that way.';
    state.slide = next; render();
    return `Slide ${next + 1} of ${deck.length}.`;
  },
  annotate(target, type) { state.annotations.push({ slide: state.slide, target, type }); render(); },
  setMode,
};

function setMode(mode) {
  if (!modes[mode]) return;
  if (mode === state.mode) return `Already in ${modes[mode].label} mode.`;
  state.mode = mode;
  modes[mode].enter?.(state);
  emit('mode', { mode });
  render();
  return `${modes[mode].label} mode.`;
}

function commandContext() {
  return { mode: state.mode, pageId: state.mode === 'whiteboard' && state.board
    ? `board:${state.board.id}` : `slide:${state.slide}` };
}

function render() {
  strip.setContext(commandContext());
  document.body.dataset.mode = state.mode;
  stage.innerHTML = modes[state.mode].render(state);
  document.getElementById('modeName').textContent = `${modes[state.mode].label} mode`;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === state.mode));
  document.getElementById('examples').textContent = 'Try: ' + examples(state.mode).slice(0, 4).map(e => `"${e}"`).join(', ');
  renderPageStrip(state, document.getElementById('pageStrip'));
}

// ---- commands
for (const m of Object.values(modes)) register(m.id, m.commands);
register('global', [
  { phrase: /^(present|annotate|quiz|whiteboard) mode$/, example: 'quiz mode', run: m => setMode(m[1]) },
  { phrase: /^go to board page(?: (.+))?$/, example: 'go to board page', run: (m, ctx) => goToBoardPage(ctx, m[1]) },
  { phrase: 'cancel', example: 'cancel', run: () => (strip.cancel() ? null : 'Nothing to cancel.') },
  { phrase: 'open settings', example: 'open settings', run: () => { settingsUI.open(onSetting); return 'Settings opened.'; } },
  { phrase: 'start listening', example: 'start listening', run: () => { startListening(); return null; } },
  { phrase: 'stop listening', example: 'stop listening', run: () => { speech.stop(); return null; } },
  { phrase: 'pause listening', example: 'pause listening', run: () => { speech.pause(); return null; } },
  { phrase: 'resume listening', example: 'resume listening', run: () => { if (settings.speech) speech.resume(); else startListening(); return null; } },
]);

function startListening() {
  if (!settings.speech) return strip.show('Speech is disabled in Settings. Enable it before starting the microphone.', 'Disabled');
  return speech.start();
}

function handle(text, source = 'typed', words = null, recognition = {}) {
  ctx.lastWords = words || text.split(/\s+/).map(word => ({ word, t: performance.now() }));
  const said = normalise(text);
  const decision = plan(state.mode, text, { source, ...recognition });
  if (strip.hasSuggestion()) {
    const answer = confirmation(text);
    if (answer !== null) {
      if (decision.needsConfirmation) { strip.remindSuggestion(); return; }
      strip.answerSuggestion(answer); return;
    }
    if (decision.kind !== 'ignore' && said !== 'cancel') strip.dismissSuggestion('another-command');
  }
  if (decision.kind === 'ignore') return;
  const { cmd, m, suggestion } = decision;
  emit('command', { text, source, ok: !!cmd });
  if (cmd?.edits && strip.hasPending()) { strip.rejectPending(text); return; }
  if (decision.kind === 'confirm' || decision.kind === 'suggest') {
    strip.askSuggestion(cmd ? decision.text : suggestion,
      p => handle(p, source, words, { ...recognition, confirmed: true }), {
        reason: decision.kind === 'confirm' ? 'recognition-confidence' : 'text-similarity',
        recognitionConfidence: decision.recognitionConfidence, textSimilarity: decision.textSimilarity,
        sessionId: recognition.sessionId ?? null, resultId: recognition.resultId ?? null,
      });
    return;
  }
  if (!cmd) {
    strip.show(`"${text}" is not a command in ${modes[state.mode].label} mode.`, 'Not recognised');
    return;
  }
  if (decision.kind === 'repeat') {
    strip.show('Please repeat your Quiz answer clearly, or use Y / N.', 'Repeat answer');
    return;
  }
  try {
    const out = cmd.run(m, ctx);
    if (out === false || out === null) return;
    if (out && typeof out === 'object' && 'apply' in out) {
      if (typeof out.apply !== 'function' || out.apply.constructor.name === 'AsyncFunction') {
        throw new Error('An edit needs a synchronous apply callback.');
      }
      const origin = commandContext();
      if (out.pageId != null && out.pageId !== origin.pageId) throw new Error('The edit belongs to another page.');
      if (cmd.edits) strip.defer(out.label, () => {
        const result = out.apply();
        if (result !== false && !(result && typeof result.then === 'function')) render();
        return result;
      }, {
        ...origin, targetId: out.targetId ?? null, source, validate: out.validate,
        isCurrent: () => {
          const current = commandContext();
          return current.mode === origin.mode && current.pageId === origin.pageId;
        },
      });
      else { out.apply(); render(); strip.show(out.label, 'Done'); }
      return;
    }
    strip.show(typeof out === 'string' ? out : `"${text}"`, 'Done');
  } catch (error) {
    strip.fail(text, error, { ...commandContext(), source });
  }
}

// ---- inputs
on('speech:interim', e => {
  if (plan(state.mode, e.text, { source: 'speech' }).kind !== 'ignore') strip.show(e.text, 'Listening');
});
on('speech:final', e => settings.speech && handle(e.text, 'speech', e.words, { confidence: e.confidence, sessionId: e.sessionId, resultId: e.resultId }));
on('gesture', e => {
  if (!settings.hands) return;
  if (e.name === 'open-palm') return handle('cancel', 'gesture');
  if (['present', 'annotate'].includes(state.mode)) handle(e.name === 'swipe-left' ? 'next slide' : 'go back', 'gesture');
});
on('head', e => {
  if (!settings.head) return;
  if (strip.hasSuggestion()) return strip.answerSuggestion(e.name === 'nod');
  if (state.mode === 'quiz') vote(e.name === 'nod' ? 'yes' : 'no', ctx);
});

function onSetting(key, value) {
  if (key === 'speech' && !value) speech.stop();
}

const pageStrip = document.getElementById('pageStrip');
pageStrip.onclick = e => {
  const button = e.target.closest('button[data-page-id]');
  if (!button || !pageStrip.contains(button)) return;
  strip.dismissSuggestion('page-selection');
  const feedback = navigatePage(button.dataset.pageId, ctx);
  if (typeof feedback === 'string') strip.show(feedback, 'Page');
};

document.getElementById('commandForm').onsubmit = e => {
  e.preventDefault();
  const input = document.getElementById('commandInput');
  if (input.value.trim()) handle(input.value);
  input.value = '';
};
document.getElementById('micBtn').onclick = () => {
  if (speech.getStatus().requested || speech.getStatus().active) speech.stop();
  else startListening();
};
document.getElementById('settingsBtn').onclick = () => settingsUI.open(onSetting);
document.getElementById('suggestYes').onclick = () => strip.answerSuggestion(true);
document.getElementById('suggestNo').onclick = () => strip.answerSuggestion(false);
document.querySelectorAll('[data-mode]').forEach(b => (b.onclick = () => handle(`${b.dataset.mode} mode`, 'click')));
document.getElementById('cameraBtn').onclick = async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    const video = document.getElementById('camera');
    video.srcObject = stream; video.hidden = false;
    hands.start(video); head.start(video);
    strip.show('Camera on.', 'Camera');
  } catch { strip.show('Camera not available. Keyboard simulation is still on.', 'No camera'); }
};

// keyboard and mouse stand in for the recognisers until they are built
hands.start(null); head.start(null); gaze.start();
render();
strip.show('Type a command below, or press the mic button.', 'Ready');
