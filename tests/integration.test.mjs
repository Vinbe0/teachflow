import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './helpers/app.mjs';

test('numbered navigation uses source slides even after a board is inserted', async () => {
  const app = await createApp();
  app.type('go to slide 1');
  app.type('whiteboard mode');
  assert.equal(app.state.boards[0].after, 0);
  app.type('present mode');
  app.ns('core/events.js').emit('speech:final', { text: 'go to slide three', confidence: 0.99 });
  assert.equal(app.state.slide, 2);
  app.type('go to slide 1.5');
  assert.equal(app.state.slide, 2);
  assert.match(app.ids.heard.textContent, /Choose a slide from 1 to 3/);
});

test('shell preserves next/previous navigation, boundaries and immediate feedback', async () => {
  const app = await createApp();
  app.type('whiteboard mode');
  app.type('present mode');
  app.type('go back');
  app.type('go back');
  assert.equal(app.state.slide, 0);
  assert.match(app.ids.heard.textContent, /No more slides/);
  app.type('next slide');
  app.type('next slide');
  app.type('next slide');
  assert.equal(app.state.slide, 2);
  assert.equal(app.ns('core/strip.js').hasPending(), false);
});

test('all rail buttons still route click events through the shell', async () => {
  const app = await createApp();
  const commands = [];
  app.ns('core/events.js').on('command', e => commands.push(e));
  for (const mode of ['whiteboard', 'present', 'annotate', 'quiz']) {
    app.document.querySelectorAll('[data-mode]').find(button => button.dataset.mode === mode).onclick();
    assert.equal(app.state.mode, mode);
    assert.equal(commands.at(-1).source, 'click');
    assert.equal(commands.at(-1).ok, true);
  }
});

test('settings button and voice command preserve drawer callbacks and input toggles', async () => {
  const app = await createApp();
  app.ids.settingsBtn.onclick();
  assert.equal(app.ids.drawer.hidden, false);
  app.ids.drawer.onchange({ target: { dataset: { k: 'hands' }, checked: false } });
  assert.equal(app.ns('ui/settings.js').settings.hands, false);
  app.ids.closeDrawer.onclick();
  assert.equal(app.ids.drawer.hidden, true);
  app.type('open settings');
  assert.equal(app.ids.drawer.hidden, false);
  assert.equal(app.ids.heard.textContent, 'Settings opened.');
});

test('camera wiring retains one returned video stream without requesting real permissions', async () => {
  const app = await createApp();
  const stream = {};
  const requests = [];
  app.navigator.mediaDevices = { getUserMedia: async options => { requests.push(options); return stream; } };
  await app.ids.cameraBtn.onclick();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].video, true);
  assert.equal(requests[0].audio, false);
  assert.equal(app.ids.camera.srcObject, stream);
  assert.equal(app.ids.camera.hidden, false);
  assert.equal(app.ids.heard.textContent, 'Camera on.');
});

test('camera failure and unsupported microphone keep typed and keyboard controls available', async () => {
  const app = await createApp();
  app.navigator.mediaDevices = { getUserMedia: async () => { throw new Error('Permission denied'); } };
  await app.ids.cameraBtn.onclick();
  assert.equal(app.ids.chip.textContent, 'No camera');
  app.ids.micBtn.onclick();
  assert.equal(app.ids.chip.textContent, 'Unavailable');
  app.type('whiteboard mode');
  app.type('present mode');
  const previous = app.state.slide;
  app.key('ArrowLeft');
  assert.equal(app.state.slide, previous - 1);
});
