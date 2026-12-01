const SWIPE_DISTANCE = 0.25;
const SWIPE_WINDOW_MS = 400;
const SWIPE_REARM_MS = 350;
const PALM_HOLD_MS = 600;
const MAX_FRAME_GAP_MS = 250;
const STATIONARY_DISTANCE = 0.05;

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

function wristDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function createHandGestureClassifier({ mirrored = true } = {}) {
  let samples = [];
  let palm = null;
  let palmLatched = false;
  let settle = null;
  let lastFrame = -Infinity;

  return function update(points, time, shape = points) {
    if (time - lastFrame > MAX_FRAME_GAP_MS || !points) {
      samples = [];
      palm = null;
      settle = null;
      // Brief detection gaps do not count as releasing a held palm.
      if (time - lastFrame > PALM_HOLD_MS) palmLatched = false;
    }
    if (!points) return null;
    lastFrame = time;

    const wrist = points[0];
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
