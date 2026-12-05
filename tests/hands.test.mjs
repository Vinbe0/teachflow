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
  assert.equal(update(hand(0.45), 220), null);
  assert.equal(update(hand(0.35), 320), null);
  assert.equal(update(hand(0.25), 420), null);
  assert.equal(update(hand(0.25), 620), null);
  assert.equal(update(hand(0.55), 750), 'swipe-left');
});

test('tracking loss and vertical motion cannot turn into a swipe', () => {
  const update = createHandGestureClassifier();
  update(hand(0.25), 0);
  assert.equal(update(null, 100), null);
  assert.equal(update(hand(0.65), 200), null);
  assert.equal(update(hand(0.35, 0.25), 340), null);
});

test('a short horizontal swipe can advance a slide without spanning the frame', () => {
  const update = createHandGestureClassifier();
  for (const [time, x] of [[0, 0.4], [100, 0.43], [200, 0.46], [300, 0.49]]) {
    assert.equal(update(hand(x), time), null);
  }
  assert.equal(update(hand(0.52), 400), 'swipe-left');
  assert.equal(update(hand(0.43), 500), null);
});

test('slow horizontal drift does not turn into a swipe', () => {
  const update = createHandGestureClassifier();
  for (let step = 0; step <= 20; step++) {
    assert.equal(update(hand(0.4 + step * 0.01), step * 100), null);
  }
});

test('a brief tracking dropout does not erase an in-progress swipe', () => {
  const update = createHandGestureClassifier();
  assert.equal(update(hand(0.4), 0), null);
  assert.equal(update(hand(0.45), 90), null);
  assert.equal(update(null, 150), null);
  assert.equal(update(hand(0.52), 210), 'swipe-left');
});

test('a swipe can cross a short gap when the hand reappears along its path', () => {
  const update = createHandGestureClassifier();
  update(hand(0.59, 0.97), 0);
  update(hand(0.58, 0.94), 67);
  update(null, 133);
  update(null, 200);
  assert.equal(update(hand(0.29, 0.92), 267), 'swipe-right');
});

test('a large jump after dropout cannot count as a swipe', () => {
  const update = createHandGestureClassifier();
  update(hand(0.59), 0);
  update(hand(0.58), 67);
  update(null, 133);
  assert.equal(update(hand(0.18), 267), null);
});

test('a second deliberate swipe works after a short pause', () => {
  const update = createHandGestureClassifier();
  update(hand(0.35), 0);
  assert.equal(update(hand(0.5), 150), 'swipe-left');
  assert.equal(update(hand(0.51), 270), null);
  assert.equal(update(hand(0.51), 350), null);
  assert.equal(update(hand(0.37), 480), 'swipe-right');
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

// thumb tip (4) and index tip (8) `gap` apart on a hand whose wrist-to-knuckle size is 0.2
function pinchHand(gap, x = 0.5, y = 0.6) {
  const points = Array.from({ length: 21 }, (_, i) => ({ x: x + (i % 5) * 0.03, y: y - 0.1, z: 0 }));
  points[0] = { x, y, z: 0 };
  points[9] = { x, y: y - 0.2, z: 0 };
  points[4] = { x: x - gap / 2, y: y - 0.25, z: 0 };
  points[8] = { x: x + gap / 2, y: y - 0.25, z: 0 };
  return points;
}

test('a held pinch is reported once and re-arms only after the fingers open', () => {
  const update = createHandGestureClassifier();
  assert.equal(update(pinchHand(0.2), 0), null);         // apart
  assert.equal(update(pinchHand(0.02), 40), null);       // closing
  assert.equal(update(pinchHand(0.02), 120), null);      // not held long enough yet
  assert.equal(update(pinchHand(0.02), 200), 'pinch');
  assert.equal(update(pinchHand(0.02), 400), null);      // still held: no repeat
  assert.equal(update(pinchHand(0.07), 440), null);      // in the gap: still latched
  assert.equal(update(pinchHand(0.02), 480), null);
  assert.equal(update(pinchHand(0.2), 520), null);       // opened
  assert.equal(update(pinchHand(0.02), 560), null);
  assert.equal(update(pinchHand(0.02), 720), 'pinch');
});

test('a brief touch of thumb and index is not a pinch', () => {
  const update = createHandGestureClassifier();
  assert.equal(update(pinchHand(0.02), 0), null);
  assert.equal(update(pinchHand(0.02), 80), null);
  assert.equal(update(pinchHand(0.2), 120), null);
  assert.equal(update(pinchHand(0.02), 160), null);
});
