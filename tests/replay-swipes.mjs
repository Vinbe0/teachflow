import { readFileSync } from 'node:fs';
import { createHandGestureClassifier } from '../app/src/input/hand-gestures.js';

const args = process.argv.slice(2);
const requirePass = args.includes('--require-pass');
const paths = args.filter(arg => arg !== '--require-pass');
if (!paths.length) {
  console.error('Usage: node tests/replay-swipes.mjs [--require-pass] <swipe-session.json>');
  process.exit(1);
}

for (const path of paths) {
  const session = JSON.parse(readFileSync(path, 'utf8'));
  if (session.version !== 1 || !Array.isArray(session.attempts)) throw new Error(`Unsupported swipe session: ${path}`);

  const results = session.attempts.map(({ expected, outcome, finalSlide, frames }, index) => {
    const classify = createHandGestureClassifier();
    const swipes = [];
    let maxGapMs = 0;
    let lastTracked;
    for (const frame of frames) {
      const gesture = classify(frame.points, frame.t, frame.shape ?? frame.points);
      if (gesture?.startsWith('swipe-')) swipes.push(gesture);
      if (lastTracked !== undefined) maxGapMs = Math.max(maxGapMs, frame.t - lastTracked);
      if (frame.points) lastTracked = frame.t;
    }
    const passed = expected === 'idle' ? swipes.length === 0 : swipes.length === 1 && swipes[0] === expected;
    if (requirePass && !passed) process.exitCode = 1;
    return { attempt: index + 1, expected, recorded: outcome, finalSlide, replay: swipes.join(', ') || 'None',
      passed, frames: frames.length, untracked: frames.filter(frame => !frame.points).length,
      settling: frames.filter(frame => frame.settling).length, maxGapMs: Math.round(maxGapMs) };
  });
  console.log(path);
  console.table(results);
}
