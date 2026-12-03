import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './helpers/app.mjs';

const { faceAngles, createHeadGestureClassifier } = await loadModule('input/head-gestures.js');
const matrix = (pitch, yaw, offset = 0) => {
  const p = pitch * Math.PI / 180, y = yaw * Math.PI / 180;
  return { rows: 4, columns: 4, data: [
    Math.cos(y), 0, -Math.sin(y), 0,
    Math.sin(y) * Math.sin(p), Math.cos(p), Math.cos(y) * Math.sin(p), 0,
    Math.sin(y) * Math.cos(p), -Math.sin(p), Math.cos(y) * Math.cos(p), 0,
    offset, offset, -100 + offset, 1,
  ] };
};

function classify(sequence) {
  const read = createHeadGestureClassifier();
  return sequence.map(([pitch, yaw], i) =>
    read(pitch == null ? null : faceAngles(matrix(pitch, yaw, i * 2)), i * 50)).filter(Boolean);
}

test('detects one nod and one shake from head rotation at a changing position', () => {
  assert.deepEqual(classify([[0, 6], [4, 6], [10, 6], [16, 6], [12, 6], [5, 6], [0, 6]]), ['nod']);
  assert.deepEqual(classify([[4, 0], [4, -7], [4, -18], [4, -24], [4, -12], [4, 0], [4, 12], [4, 0]]), ['shake']);
});

test('ignores translation, a one-way turn, diagonal motion and a lost face mid-gesture', () => {
  assert.deepEqual(classify(Array.from({ length: 10 }, () => [0, 0])), []);
  assert.deepEqual(classify([0, 6, 12, 18, 24, 24, 24].map(yaw => [0, yaw])), []);
  assert.deepEqual(classify([0, 6, 12, 20, 12, 6, 0].map(angle => [angle, angle])), []);
  assert.deepEqual(classify([[0, 0], [0, -12], [0, -24], [null], [0, -8], [0, 0], [0, 0]]), []);
});

test('does not bridge long frame gaps and rearms for a later answer', () => {
  const read = createHeadGestureClassifier();
  const nod = [0, 4, 10, 16, 12, 5, 0];
  const replay = start => nod.map((pitch, i) => read({ pitch, yaw: 0 }, start + i * 50)).filter(Boolean);
  assert.deepEqual(replay(0), ['nod']);
  assert.deepEqual(replay(350), []);
  assert.deepEqual(replay(1600), ['nod']);
  const interrupted = createHeadGestureClassifier();
  const outputs = [[0, 0], [0, 50], [12, 100], [20, 150], [5, 500], [0, 550]]
    .map(([pitch, time]) => interrupted({ pitch, yaw: 0 }, time)).filter(Boolean);
  assert.deepEqual(outputs, []);
});
