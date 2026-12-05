const SWIPE_DISTANCE = 0.115;
const SWIPE_WINDOW_MS = 500;
const SWIPE_REARM_MS = 180;
const PALM_HOLD_MS = 600;
const MAX_FRAME_GAP_MS = 250;
const SWIPE_DROPOUT_MS = 225;
const SWIPE_REACQUIRE_DISTANCE = 0.30;
const STATIONARY_DISTANCE = 0.05;
// Pinch: thumb tip and index tip together, measured against the hand's own size
// (wrist to middle-finger knuckle) so it works at any distance from the camera.
const PINCH_CLOSE = 0.25;   // tips closer than this = pinched
const PINCH_OPEN = 0.45;    // and further than this = released (the gap stops flicker)
const PINCH_HOLD_MS = 150;
const MIN_HAND_SIZE = 0.02; // smaller than this is not a hand we can measure

function straight(points, first, joint, last) {
  const start = points[first];
  const end = points[last];
  const middle = points[joint];
  const a = [start.x - middle.x, start.y - middle.y, start.z - middle.z];
  const b = [end.x - middle.x, end.y - middle.y, end.z - middle.z];
  const length = Math.hypot(...a) * Math.hypot(...b);
  return length > 0 && a.reduce((sum, value, i) => sum + value * b[i], 0) / length < -0.75;
}

function openHand(points) {
  const thumb = straight(points, 1, 2, 4) && straight(points, 2, 3, 4);
  return thumb && [5, 9, 13, 17].every(base =>
    straight(points, base, base + 1, base + 3) &&
    straight(points, base + 1, base + 2, base + 3));
}

function pinchRatio(points) {
  const size = Math.hypot(points[9].x - points[0].x, points[9].y - points[0].y, (points[9].z ?? 0) - (points[0].z ?? 0));
  if (!(size >= MIN_HAND_SIZE)) return null;
  return Math.hypot(points[8].x - points[4].x, points[8].y - points[4].y, (points[8].z ?? 0) - (points[4].z ?? 0)) / size;
}

function wristDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function createHandGestureClassifier({ mirrored = true } = {}) {
  let samples = [];
  let palm = null;
  let palmLatched = false;
  let settle = null;
  let lastFrame = -Infinity;
  let lastWrist;
  let missedFrame = false;
  let pinch = null;           // time the current pinch started
  let pinchLatched = false;   // already reported; wait for the fingers to open

  return function update(points, time, shape = points) {
    const elapsed = time - lastFrame;
    if (elapsed > MAX_FRAME_GAP_MS) {
      samples = [];
      palm = null;
      settle = null;
      // Brief detection gaps do not count as releasing a held palm.
      if (elapsed > PALM_HOLD_MS) palmLatched = false;
      pinch = null;
    }
    if (!points) {
      missedFrame = true;
      palm = null;
      return null;
    }

    const wrist = points[0];
    // Keep a swipe in progress only when the same motion plausibly resumes.
    if (missedFrame && (elapsed > SWIPE_DROPOUT_MS || samples.length < 2 ||
        wristDistance(wrist, lastWrist) > SWIPE_REACQUIRE_DISTANCE)) samples = [];
    missedFrame = false;
    lastFrame = time;
    lastWrist = wrist;

    if (!openHand(shape)) {
      palm = null;
      palmLatched = false;
    } else if (!palm || wristDistance(wrist, palm.wrist) > STATIONARY_DISTANCE) {
      palm = { wrist, time };
    } else if (!palmLatched && time - palm.time >= PALM_HOLD_MS) {
      palmLatched = true;
      samples = [];
      return 'open-palm';
    }

    const ratio = pinchRatio(shape);
    if (ratio === null || ratio > PINCH_OPEN) { pinch = null; pinchLatched = false; }
    else if (ratio < PINCH_CLOSE && !pinchLatched) {
      pinch ??= time;
      if (time - pinch >= PINCH_HOLD_MS) {
        pinchLatched = true;
        samples = [];
        return 'pinch';
      }
    }

    if (settle) {
      if (wristDistance(wrist, settle.wrist) > STATIONARY_DISTANCE) settle = { wrist, time };
      if (time - settle.time < SWIPE_REARM_MS) return null;
      settle = null;
    }

    samples = samples.filter(sample => time - sample.time <= SWIPE_WINDOW_MS);
    const origin = samples.find(sample => {
      const dx = Math.abs(wrist.x - sample.wrist.x);
      return dx >= SWIPE_DISTANCE && dx >= 2 * Math.abs(wrist.y - sample.wrist.y);
    });
    if (origin) {
      samples = [];
      settle = { wrist, time };
      const dx = (wrist.x - origin.wrist.x) * (mirrored ? -1 : 1);
      return dx < 0 ? 'swipe-left' : 'swipe-right';
    }
    samples.push({ wrist, time });
    return null;
  };
}
