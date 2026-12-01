import assert from 'node:assert/strict';
import test from 'node:test';
import { createCamera } from '../app/src/core/camera.js';
import { createHandGestureClassifier } from '../app/src/input/hand-gestures.js';

function hand(x, y = 0.6, open = false) {
  const points = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  if (open) {
    for (const base of [1, 5, 9, 13, 17]) {
      for (let joint = 0; joint < 4; joint++) {
        points[base + joint] = { x: x + (base - 9) * 0.01, y: y - (joint + 1) * 0.03, z: 0 };
      }
    }
  }
  return points;
}

test('one mirrored swipe emits once while the hand returns into position', () => {
  const update = createHandGestureClassifier();
  assert.equal(update(hand(0.25), 0), null);
  assert.equal(update(hand(0.55), 120), 'swipe-left');
  assert.equal(update(hand(0.25), 220), null);
  assert.equal(update(hand(0.25), 420), null);
  assert.equal(update(hand(0.55), 570), null);
  assert.equal(update(hand(0.55), 770), null);
  assert.equal(update(hand(0.55), 920), null);
  assert.equal(update(hand(0.25), 1000), 'swipe-right');
});

test('tracking loss and vertical motion cannot turn into a swipe', () => {
  const update = createHandGestureClassifier();
  update(hand(0.25), 0);
  assert.equal(update(null, 100), null);
  assert.equal(update(hand(0.65), 200), null);
  assert.equal(update(hand(0.35, 0.25), 340), null);
});

test('a stationary open palm emits after 600 ms and requires a release before repeating', () => {
  const update = createHandGestureClassifier();
  const palm = hand(0.4, 0.6, true);
  for (const time of [0, 200, 400, 599]) assert.equal(update(palm, time), null);
  assert.equal(update(palm, 600), 'open-palm');
  assert.equal(update(null, 650), null);
  for (const time of [700, 900, 1100, 1300]) assert.equal(update(palm, time), null);
  assert.equal(update(hand(0.4), 1400), null);
  for (const time of [1500, 1700, 1900]) assert.equal(update(palm, time), null);
  assert.equal(update(palm, 2100), 'open-palm');
});

test('camera coalesces pending starts and releases its tracks on stop', async () => {
  const video = { hidden: true };
  let requests = 0;
  let stops = 0;
  const stream = { getTracks: () => [{ stop() { stops++; } }] };
  const camera = createCamera(video, async () => { requests++; return stream; });
  const pending = camera.start();
  assert.strictEqual(camera.start(), pending);
  assert.strictEqual(await pending, stream);
  assert.strictEqual(video.srcObject, stream);
  assert.equal(camera.active, true);
  assert.equal(requests, 1);
  camera.stop();
  assert.equal(stops, 1);
  assert.equal(video.srcObject, null);
  assert.equal(video.hidden, true);
});

test('a stream returned after stop is closed without attaching to the preview', async () => {
  const video = { hidden: true };
  let stops = 0;
  let accept;
  const camera = createCamera(video, () => new Promise(resolve => { accept = resolve; }));
  const pending = camera.start();
  await Promise.resolve();
  camera.stop();
  accept({ getTracks: () => [{ stop() { stops++; } }] });
  assert.equal(await pending, null);
  assert.equal(stops, 1);
  assert.equal(video.srcObject, null);
  assert.equal(camera.active, false);
});

test('permission denial leaves the camera available for a later retry', async () => {
  const video = { hidden: true };
  let requests = 0;
  const stream = { getTracks: () => [] };
  const camera = createCamera(video, async () => {
    if (requests++ === 0) throw new Error('Permission denied');
    return stream;
  });
  await assert.rejects(camera.start(), /Permission denied/);
  assert.equal(camera.active, false);
  assert.strictEqual(await camera.start(), stream);
  assert.equal(camera.active, true);
});
