// Owner: Ademi Orynbek. Rotation comes from MediaPipe's column-major pose matrix.
const WINDOW_MS = 1250, MIN_CYCLE_MS = 160, MAX_FRAME_GAP_MS = 250, REARM_MS = 1200;
const DEGREES = 180 / Math.PI;

export function faceAngles(matrix) {
  const data = matrix?.data;
  if (matrix?.rows !== 4 || matrix.columns !== 4 || data?.length !== 16) return null;
  const [x, y, z] = data.slice(8, 11);
  if (![x, y, z].every(Number.isFinite) || Math.hypot(x, y, z) < 0.001) return null;
  return { pitch: Math.atan2(-y, Math.hypot(x, z)) * DEGREES, yaw: Math.atan2(x, z) * DEGREES };
}

function completedMotion(samples, axis, otherAxis, threshold) {
  const current = samples.at(-1);
  let best = 0;
  for (let i = 0; i < samples.length - 2; i++) {
    const start = samples[i];
    if (current.time - start.time < MIN_CYCLE_MS) break;
    let minOther = Math.min(start[otherAxis], current[otherAxis]);
    let maxOther = Math.max(start[otherAxis], current[otherAxis]);
    let peak = 0;
    for (let j = i + 1; j < samples.length - 1; j++) {
      const sample = samples[j];
      minOther = Math.min(minOther, sample[otherAxis]);
      maxOther = Math.max(maxOther, sample[otherAxis]);
      const out = sample[axis] - start[axis], back = sample[axis] - current[axis];
      if (out * back > 0 && Math.abs(back) >= Math.abs(out) * 0.6) peak = Math.max(peak, Math.abs(out));
    }
    if (peak >= threshold && peak > (maxOther - minOther) * 1.4) best = Math.max(best, peak / threshold);
  }
  return best;
}

// scale() multiplies the movement needed: below 1 reacts to smaller nods and shakes.
export function createHeadGestureClassifier(scale = () => 1) {
  let samples = [], lastGesture = -Infinity;
  return (angles, time) => {
    if (!angles) {
      samples = [];
      return;
    }
    if (time - lastGesture < REARM_MS) return;
    let previous = samples.at(-1);
    if (previous && time - previous.time > MAX_FRAME_GAP_MS) {
      samples = [];
      previous = undefined;
    }
    const smooth = axis => previous ? previous[axis] * 0.35 + angles[axis] * 0.65 : angles[axis];
    samples.push({ pitch: smooth('pitch'), yaw: smooth('yaw'), time });
    samples = samples.filter(sample => time - sample.time <= WINDOW_MS);
    const nod = completedMotion(samples, 'pitch', 'yaw', 8 * scale());
    const shake = completedMotion(samples, 'yaw', 'pitch', 11 * scale());
    if (nod || shake) {
      samples = [];
      lastGesture = time;
      return nod > shake ? 'nod' : 'shake';
    }
  };
}
