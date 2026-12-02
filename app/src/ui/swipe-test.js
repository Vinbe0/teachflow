const DIRECTIONS = Array.from({ length: 20 }, (_, index) => index % 2 ? 'swipe-right' : 'swipe-left');
const TRIALS = [...DIRECTIONS, 'idle', 'idle'];

export function installSwipeTest({ prepare, observeFrames, readSlide }) {
  const panel = document.createElement('section');
  panel.className = 'swipe-test';
  panel.setAttribute('aria-label', 'Swipe test');
  panel.innerHTML = `
    <div><strong>Swipe test</strong> <span data-prompt></span></div>
    <p>Turn on the camera and hold your full hand above the bottom of the preview. Start an attempt, follow the prompt, then click Done even if the slide stays put.</p>
    <div class="swipe-test-actions">
      <button type="button" class="btn primary" data-start>Start attempt</button>
      <button type="button" class="btn" data-done disabled>Done</button>
      <button type="button" class="btn" data-download disabled>Download results</button>
      <span data-result role="status"></span>
    </div>
    <p data-tracking>Waiting for camera frames</p>`;
  document.body.classList.add('with-swipe-test');
  document.querySelector('.topbar').after(panel);

  const prompt = panel.querySelector('[data-prompt]');
  const result = panel.querySelector('[data-result]');
  const start = panel.querySelector('[data-start]');
  const done = panel.querySelector('[data-done]');
  const download = panel.querySelector('[data-download]');
  const tracking = panel.querySelector('[data-tracking]');
  const attempts = [];
  let active;
  let timer;
  let lastFrame = -Infinity;

  function showPrompt() {
    const expected = TRIALS[attempts.length];
    if (!expected) {
      prompt.textContent = 'Session complete';
      return;
    }
    const instruction = expected === 'idle' ? 'Move as you would while teaching' : expected.replace('-', ' ');
    prompt.textContent = `Attempt ${attempts.length + 1} of ${TRIALS.length} · ${instruction}`;
  }

  observeFrames(frame => {
    lastFrame = performance.now();
    const wrist = frame.points?.[0];
    const message = !wrist ? 'No hand detected' : wrist.y >= 0.90 ? 'Hand detected near the bottom. Raise your hand.' : 'Hand detected';
    if (tracking.textContent !== message) tracking.textContent = message;
    if (!active) return;
    const { timestamp, ...data } = frame;
    active.frames.push({ ...data, t: timestamp - active.started, slide: readSlide() });
  });
  setInterval(() => {
    if (performance.now() - lastFrame > 600 && tracking.textContent !== 'Waiting for camera frames') {
      tracking.textContent = 'Waiting for camera frames';
    }
  }, 600);

  function finish(timedOut = false) {
    if (!active) return;
    clearTimeout(timer);
    const { expected, frames } = active;
    const slide = readSlide();
    active = undefined;
    done.disabled = true;
    if (!frames.length) {
      result.textContent = 'No camera frames arrived. Wait for the preview, then retry.';
      start.disabled = false;
      return;
    }
    const swipes = frames.filter(frame => frame.gesture?.startsWith('swipe-'));
    const target = expected === 'idle' ? 2 : expected === 'swipe-left' ? 3 : 1;
    let outcome;
    if (swipes.length > 1) outcome = 'Multiple swipes detected';
    else if (expected === 'idle' && swipes.length) outcome = 'Accidental swipe';
    else if (expected !== 'idle' && !swipes.length) outcome = 'Swipe missed';
    else if (swipes.length && swipes[0].gesture !== expected) outcome = 'Wrong direction';
    else if ((swipes.length && swipes[0].slide !== target) || slide !== target) outcome = 'Unexpected slide';
    else outcome = 'Passed';
    attempts.push({ expected, initialSlide: 2, finalSlide: slide, outcome, timedOut, frames });
    result.textContent = `${outcome}. ${attempts.filter(attempt => attempt.outcome === 'Passed').length} of ${attempts.length} passed.`;
    download.disabled = false;
    start.disabled = attempts.length === TRIALS.length;
    showPrompt();
  }

  start.onclick = () => {
    const started = performance.now();
    if (!prepare()) {
      result.textContent = 'Use the sample deck with the camera and hand gestures on.';
      return;
    }
    active = { expected: TRIALS[attempts.length], started, frames: [] };
    result.textContent = 'Recording this attempt';
    start.disabled = true;
    done.disabled = false;
    timer = setTimeout(() => finish(true), 12000);
  };
  done.onclick = () => finish();
  download.onclick = () => {
    const file = new Blob([JSON.stringify({ version: 1, attempts })], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = `teachflow-swipes-${Date.now()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  showPrompt();
}
