// App shell: stage, mode rail, command handling and input wiring.
// Owner: Nurassyl Mauletkali (integration). Each mode and input lives in its own file.
import { emit, on } from './core/events.js';
import { register, plan, examples, normalise, confirmation } from './core/commands.js';
import * as strip from './core/strip.js';
import { lessonSlides } from './core/slides.js';
import { createPdfView, openPdf } from './core/pdf.js';
import { renderPageStrip, navigatePage, goToBoardPage } from './core/page-navigation.js';
import * as speech from './input/speech.js';
import { createCamera } from './core/camera.js';
import * as hands from './input/hands.js';
import * as head from './input/head.js';
import * as gaze from './input/gaze.js';
import * as settingsUI from './ui/settings.js';
import { settings } from './ui/settings.js';
import present from './modes/present.js';
import annotate from './modes/annotate.js';
import quiz, { quiz as quizState, vote } from './modes/quiz.js';
import whiteboard from './modes/whiteboard.js';

const modes = { present, annotate, quiz, whiteboard };
const state = { mode: 'present', slide: 1, annotations: [], boards: [], board: null };
const stage = document.getElementById('stage');

const pdfView = createPdfView();
let importRequest = 0;
let visibleSlide = null;
let visibleLesson;
let pendingBoardPreview;

const ctx = {
  state, stage, lastWords: [],
  show: strip.show,
  render,
  go(delta) {
    const next = Math.min(lessonSlides(state).length, Math.max(1, state.slide + delta + 1));
    if (next === state.slide + 1) return 'No more slides that way.';
    return ctx.goToSlide(next);
  },
  goToSlide(number) {
    const count = lessonSlides(state).length;
    if (!Number.isSafeInteger(number) || number < 1 || number > count) {
      return `Choose a slide from 1 to ${count}.`;
    }
    if (state.slide === number - 1) return `Already on Slide ${number}.`;
    state.slide = number - 1;
    render();
    return `Slide ${number} of ${count}.`;
  },
  annotate(target, type) { state.annotations.push({ slide: state.slide, target, type }); render(); },
  setMode,
};

function setMode(mode) {
  if (!modes[mode]) return;
  if (mode === state.mode) return `Already in ${modes[mode].label} mode.`;
  state.mode = mode;
  modes[mode].enter?.(state);
  syncHeadTracking();
  emit('mode', { mode });
  render();
  return `${modes[mode].label} mode.`;
}

function commandContext() {
  return { mode: state.mode, pageId: state.mode === 'whiteboard' && state.board
    ? `board:${state.board.id}` : `slide:${state.slide}` };
}

function renderStage() {
  const action = strip.getSnapshot();
  const preview = action.status === 'pending' && pendingBoardPreview?.commandId === action.commandId &&
    action.pageId === commandContext().pageId ? pendingBoardPreview.figure : undefined;
  if (state.mode === 'whiteboard' && whiteboard.refresh(stage, state, preview)) return;
  whiteboard.unmount(stage);
  stage.innerHTML = modes[state.mode].render(state, preview);
  if (state.mode === 'whiteboard') whiteboard.mount(stage, state, preview, handle);
  pdfView.mount(state, stage);
}

function render() {
  strip.setContext(commandContext());
  document.body.dataset.mode = state.mode;
  renderStage();
  const slide = state.mode === 'whiteboard' ? null : state.slide;
  if (slide !== null && (slide !== visibleSlide || state.lesson !== visibleLesson)) {
    stage.querySelector?.('.slide')?.classList.add('slide-arriving');
  }
  visibleSlide = slide;
  visibleLesson = state.lesson;
  document.getElementById('modeName').textContent = `${modes[state.mode].label} mode`;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === state.mode));
  document.getElementById('examples').textContent = 'Try: ' + examples(state.mode).slice(0, 4).map(e => `"${e}"`).join(', ');
  renderPageStrip(state, document.getElementById('pageStrip'));
}

strip.onLifecycle(action => {
  if (pendingBoardPreview?.commandId !== action.commandId ||
      !['cancelled', 'failed', 'committed'].includes(action.status)) return;
  pendingBoardPreview = undefined;
  if (action.status !== 'committed' && commandContext().pageId === action.pageId) renderStage();
});

function cancelCommand() {
  const cancelledMove = state.mode === 'annotate' && annotate.cancelMove();
  if (strip.cancel()) return null;
  return cancelledMove ? 'Move cancelled.' : 'Nothing to cancel.';
}

// ---- commands
for (const m of Object.values(modes)) register(m.id, m.commands);
register('global', [
  { phrase: /^(present|annotate|quiz|whiteboard) mode$/, example: 'quiz mode', run: m => setMode(m[1]) },
  { phrase: /^go to board page(?: (.+))?$/, example: 'go to board page', run: (m, ctx) => goToBoardPage(ctx, m[1]) },
  { phrase: 'cancel', example: 'cancel', run: cancelCommand },
  { phrase: 'open settings', example: 'open settings', run: () => { settingsUI.open(onSetting); return 'Settings opened.'; } },
  { phrase: 'start listening', example: 'start listening', run: () => { startListening(); return null; } },
  { phrase: 'stop listening', example: 'stop listening', run: () => { speech.stop(); return null; } },
  { phrase: 'pause listening', example: 'pause listening', run: () => { speech.pause(); return null; } },
  { phrase: 'resume listening', example: 'resume listening', run: () => { if (settings.speech) speech.resume(); else startListening(); return null; } },
]);

// Speech recognition often mishears a lone "no", so accept close variants and repeats.
function answerWord(text) {
  const words = text.toLowerCase().replace(/[^a-z ]/g, ' ').split(' ').filter(Boolean);
  const all = re => words.length > 0 && words.every(w => re.test(w));
  if (all(/^(yes|yeah|yep)$/)) return 'yes';
  if (all(/^(no|nope|nah|noh|know|now)$/)) return 'no';
  return null;
}

function handle(text, source = 'typed', words = null) {
  ctx.lastWords = words || text.split(/\s+/).map(word => ({ word, t: performance.now() }));
  const said = answerWord(text);
  if (strip.hasSuggestion() && said) { strip.answerSuggestion(said === 'yes'); return; }
  if (state.mode === 'quiz' && said) { emit('command', { text, source, ok: true }); vote(said, ctx); return; }
  const { cmd, m, suggestion } = find(state.mode, text);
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
      if (cmd.edits) {
        const accepted = strip.defer(out.label, () => {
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
        if (accepted && out.preview) {
          pendingBoardPreview = { commandId: strip.getSnapshot().commandId, figure: out.preview };
          renderStage();
        }
        return accepted;
      } else { out.apply(); render(); strip.show(out.label, 'Done'); }
      return;
    }
    strip.show(typeof out === 'string' ? out : `"${text}"`, 'Done');
  } catch (error) {
    strip.fail(text, error, { ...commandContext(), source });
  }
}

// ---- inputs
on('speech:interim', e => strip.show(e.text, 'Listening'));
on('speech:final', e => {
  if (!settings.speech) return;
  // In quiz mode, if a single word was not heard as yes or no, try the recogniser's other guesses.
  if (state.mode === 'quiz' && !answerWord(e.text) && !/\s/.test(e.text)) {
    const guess = e.alternatives?.find(answerWord);
    if (guess) return handle(guess, 'speech');
  }
  handle(e.text, 'speech', e.words);
});
on('speech:interim', e => {
  if (plan(state.mode, e.text, { source: 'speech' }).kind !== 'ignore') strip.show(e.text, 'Listening');
});
on('speech:final', e => settings.speech && handle(e.text, 'speech', e.words, { confidence: e.confidence, sessionId: e.sessionId, resultId: e.resultId }));
on('gesture', e => {
  if (!settings.hands) return;
  if (e.name === 'open-palm') return handle('cancel', 'gesture');
  // Raising a hand to cancel can look like a swipe before the palm hold completes.
  if (!e.simulated && strip.hasPending()) return;
  if (!['present', 'annotate'].includes(state.mode)) return;
  if (e.name === 'swipe-left') handle('next slide', 'gesture');
  if (e.name === 'swipe-right') handle('go back', 'gesture');
});
on('tracking', event => {
  if (event.source === 'hands' && event.error) {
    strip.show('Hand tracking is unavailable. Arrow keys and P still work.', 'Hands');
  }
  if (event.source === 'face' && state.mode === 'quiz') {
    state.faceTracking = event.error ? 'unavailable' : event.ok ? 'ready' : 'searching';
    renderStage();
  }
});
on('head', e => {
  if (!e.simulated && !settings.head) return;
  if (strip.hasSuggestion()) return strip.answerSuggestion(e.name === 'nod');
  if (state.mode === 'quiz') vote(e.name === 'nod' ? 'yes' : 'no', ctx);
});

// amber ring on the camera bubble while no face is found
on('tracking', e => {
  if (e.source !== 'face') return;
  document.getElementById('camera').style.boxShadow = e.ok ? '' : '0 0 0 4px #f5a623';
});

function onSetting(key, value) {
  if (key === 'speech' && !value) speech.stop();
  if (key === 'hands' && !value) hands.stop();
  if (key === 'hands' && value && camera.active) hands.start(video);
  if (key === 'head') {
    syncHeadTracking();
    if (state.mode === 'quiz') renderStage();
  }
}

const pageStrip = document.getElementById('pageStrip');
pageStrip.onclick = e => {
  const button = e.target.closest('button[data-page-id]');
  if (!button || !pageStrip.contains(button)) return;
  strip.dismissSuggestion('page-selection');
  const feedback = navigatePage(button.dataset.pageId, ctx);
  if (typeof feedback === 'string') strip.show(feedback, 'Page');
};

async function importLesson(file) {
  const request = ++importRequest;
  strip.show('Opening PDF…', 'Lesson');
  let lesson;
  try {
    lesson = await openPdf(file);
  } catch (error) {
    if (request !== importRequest) return;
    const message = error.name === 'PasswordException'
      ? 'Open an unlocked copy of this PDF.'
      : 'Could not open this PDF. Check the file and your internet connection, then retry.';
    strip.show(message, 'PDF unavailable');
    return;
  }
  if (request !== importRequest) {
    void lesson.destroy().catch(() => {});
    return;
  }

  const previous = state.lesson;
  strip.cancel(true);
  annotate.resetLesson?.();
  Object.assign(state, { lesson, slide: 0, annotations: [], pointOrder: {}, boards: [], board: null });
  if (state.mode === 'present') render();
  else setMode('present');
  if (previous) void previous.destroy().catch(() => {});
  strip.show(`${file.name} · ${lesson.slides.length} slides`, 'Lesson opened');
}

const pdfInput = document.getElementById('pdfInput');
const pdfButton = document.getElementById('pdfBtn');
if (pdfButton && pdfInput) {
  pdfButton.onclick = () => pdfInput.click();
  pdfInput.onchange = () => {
    const file = pdfInput.files[0];
    pdfInput.value = '';
    if (file) void importLesson(file);
  };
}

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
const video = document.getElementById('camera');
const cameraButton = document.getElementById('cameraBtn');
const camera = createCamera(video, () => navigator.mediaDevices.getUserMedia({ video: true, audio: false }));

function syncHeadTracking() {
  if (state.mode === 'quiz' && settings.head && camera.active) {
    state.faceTracking = 'loading';
    head.start(video, () => quizState.collecting ? quizState.round : null);
  } else {
    head.stop();
    state.faceTracking = settings.head ? 'off' : 'disabled';
  }
}

function stopCamera() {
  hands.stop();
  try { gaze.cameraStopped?.(); } finally { camera.stop(); }
  syncHeadTracking();
  if (state.mode === 'quiz') renderStage();
  cameraButton.textContent = 'Turn camera on';
}

cameraButton.onclick = async () => {
  if (cameraButton.disabled) return;
  if (camera.active) {
    stopCamera();
    strip.show('Camera off.', 'Camera');
    return;
  }
  cameraButton.disabled = true;
  try {
    if (!await camera.start()) return;
    if (settings.hands) hands.start(video);
    syncHeadTracking();
    if (state.mode === 'quiz') renderStage();
    cameraButton.textContent = 'Turn camera off';
    strip.show('Camera on.', 'Camera');
  } catch {
    strip.show('Camera not available. Keyboard simulation is still on.', 'No camera');
  } finally {
    cameraButton.disabled = false;
  }
};
globalThis.addEventListener?.('pagehide', stopCamera);

// Keyboard and mouse controls stay available with the camera off.
hands.installKeyboard(); head.installKeyboard(); gaze.start();
render();
strip.show('Type a command below, or press the mic button.', 'Ready');

if (globalThis.location) {
  const reviewMode = { cancel: 'annotate', gaze: 'annotate', board: 'whiteboard' };
  const review = new URLSearchParams(location.search).get('review');
  if (Object.hasOwn(reviewMode, review)) setMode(reviewMode[review]);
}
