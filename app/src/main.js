// App shell: stage, mode rail, command handling and input wiring.
// Owner: Nurassyl Mauletkali (integration). Each mode and input lives in its own file.
import { emit, on } from './core/events.js';
import { register, find, examples } from './core/commands.js';
import * as strip from './core/strip.js';
import { deck } from './core/slides.js';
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

function render() {
  document.body.dataset.mode = state.mode;
  stage.innerHTML = modes[state.mode].render(state);
  document.getElementById('modeName').textContent = `${modes[state.mode].label} mode`;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === state.mode));
  document.getElementById('examples').textContent = 'Try: ' + examples(state.mode).slice(0, 4).map(e => `"${e}"`).join(', ');
}

// ---- commands
for (const m of Object.values(modes)) register(m.id, m.commands);
register('global', [
  { phrase: /^(present|annotate|quiz|whiteboard) mode$/, example: 'quiz mode', run: m => setMode(m[1]) },
  { phrase: 'cancel', example: 'cancel', run: () => (strip.cancel() ? null : 'Nothing to cancel.') },
  { phrase: 'open settings', example: 'open settings', run: () => { settingsUI.open(onSetting); return 'Settings opened.'; } },
  { phrase: 'stop listening', example: 'stop listening', run: () => { speech.stop(); return 'Stopped listening.'; } },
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
  emit('command', { text, source, ok: !!cmd });
  if (!cmd) {
    if (suggestion) strip.askSuggestion(suggestion, p => handle(p, source));
    else strip.show(`"${text}" is not a command in ${modes[state.mode].label} mode.`, 'Not recognised');
    return;
  }
  const out = cmd.run(m, ctx);
  if (out === false || out === null) return;
  if (out && typeof out === 'object' && out.apply) {
    if (cmd.edits) strip.defer(out.label, () => { out.apply(); render(); });
    else { out.apply(); render(); strip.show(out.label, 'Done'); }
    return;
  }
  strip.show(typeof out === 'string' ? out : `"${text}"`, 'Done');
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

// amber ring on the camera bubble while no face is found
on('tracking', e => {
  if (e.source !== 'face') return;
  document.getElementById('camera').style.boxShadow = e.ok ? '' : '0 0 0 4px #f5a623';
});

function onSetting(key, value) {
  if (key === 'speech' && !value) speech.stop();
}

document.getElementById('commandForm').onsubmit = e => {
  e.preventDefault();
  const input = document.getElementById('commandInput');
  if (input.value.trim()) handle(input.value);
  input.value = '';
};
document.getElementById('micBtn').onclick = () => {
  if (!speech.supported()) return strip.show('This browser has no speech recognition. Use Chrome, or type commands.', 'Unavailable');
  speech.start(); strip.show('Listening…', 'Listening');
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
