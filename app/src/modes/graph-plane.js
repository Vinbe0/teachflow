// Whiteboard coordinate transforms and input. The SVG stays mounted while its contents redraw.
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function fitPlane(bounds, width, height) {
  const { xMin, xMax, yMin, yMax } = bounds;
  return { x: (xMin + xMax) / 2, y: (yMin + yMax) / 2,
    scale: Math.min(width / (xMax - xMin), height / (yMax - yMin)) };
}

export function planeBounds({ x, y, scale }, width, height) {
  return { left: 0, top: 0, width, height, scale,
    xMin: x - width / (2 * scale), xMax: x + width / (2 * scale),
    yMin: y - height / (2 * scale), yMax: y + height / (2 * scale) };
}

export function movePlane(camera, factor, anchor, destination, width, height) {
  const scale = clamp(camera.scale * factor, 0.00000001, 100000);
  return { scale,
    x: camera.x + (anchor.x - width / 2) / camera.scale - (destination.x - width / 2) / scale,
    y: camera.y - (anchor.y - height / 2) / camera.scale + (destination.y - height / 2) / scale };
}

export function nearestCurve(view, curves, pointer, radius) {
  const x = view.xMin + pointer.x / view.scale;
  const y = view.yMax - pointer.y / view.scale;
  const reach = radius / view.scale;
  let best, distance = reach;
  for (const { id, a, b, c } of curves) {
    const evaluate = u => (a * u + b) * u + c;
    // Express squared distance around the pointer. Its derivative is a cubic.
    const height = evaluate(x) - y, slope = 2 * a * x + b;
    const derivative = t => t + ((a * t + slope) * t + height) * (2 * a * t + slope);
    const min = Math.max(-reach, view.xMin - x), max = Math.min(reach, view.xMax - x);
    if (min > max) continue;
    const splits = [min, max];
    if (a) {
      const linear = 6 * a * slope;
      const discriminant = linear ** 2 - 24 * a * a * (1 + slope ** 2 + 2 * a * height);
      if (discriminant > 0) {
        for (const sign of [-1, 1]) {
          const t = (-linear + sign * Math.sqrt(discriminant)) / (12 * a * a);
          if (t > min && t < max) splits.push(t);
        }
      }
    }
    splits.sort((left, right) => left - right);
    const candidates = [...splits];
    for (let i = 1; i < splits.length; i++) {
      let lo = splits[i - 1], hi = splits[i];
      const negative = derivative(lo) < 0;
      if (negative === (derivative(hi) < 0)) continue;
      // Each interval is monotone, so bisection finds its only stationary point.
      for (let j = 0; j < 36; j++) {
        const mid = (lo + hi) / 2;
        if ((derivative(mid) < 0) === negative) lo = mid;
        else hi = mid;
      }
      candidates.push((lo + hi) / 2);
    }
    for (const t of candidates) {
      const value = evaluate(x + t);
      if (value < view.yMin || value > view.yMax) continue;
      const separation = Math.hypot(t, value - y);
      if (separation < distance) {
        distance = separation;
        best = { id, x: x + t, y: value };
      }
    }
  }
  return best;
}

export function mountPlane(surface, state, { fit, paint, select }) {
  const svg = surface.querySelector('svg');
  const pointers = new Map();
  let width = 694, height = 414, moved = false, start, frame;
  const camera = () => state.camera ?? fit(width, height);
  const draw = () => paint(svg, planeBounds(camera(), width, height), state.selection);
  const redraw = () => {
    if (frame === undefined) frame = requestAnimationFrame(() => {
      frame = undefined;
      draw();
    });
  };
  const measure = () => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height || (width === rect.width && height === rect.height)) return false;
    ({ width, height } = rect);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    return true;
  };
  const observer = new ResizeObserver(() => { if (measure()) redraw(); });
  observer.observe(svg);
  measure();
  draw();

  const local = event => {
    const rect = svg.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const center = () => ({ x: width / 2, y: height / 2 });
  const move = (factor, anchor, destination = anchor) => {
    state.camera = movePlane(camera(), factor, anchor, destination, width, height);
    redraw();
  };
  const gesture = () => {
    const [first, second] = pointers.values();
    return second ? { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2,
      span: Math.hypot(first.x - second.x, first.y - second.y) } : first;
  };

  svg.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    pointers.set(event.pointerId, local(event));
    if (pointers.size === 1) {
      start = gesture();
      moved = false;
    } else moved = true;
    svg.focus({ preventScroll: true });
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    const before = gesture();
    pointers.set(event.pointerId, local(event));
    const after = gesture();
    if (!moved && Math.hypot(after.x - start.x, after.y - start.y) < 5) return;
    move(after.span && before.span ? after.span / before.span : 1, moved ? before : start, after);
    moved = true;
    svg.classList.add('is-panning');
  });
  const release = event => {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size === 0) svg.classList.remove('is-panning');
    if (!moved && event.type === 'pointerup') {
      state.selection = select(planeBounds(camera(), width, height), local(event), event.pointerType === 'touch' ? 20 : 12);
      redraw();
    }
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) svg.addEventListener(type, release);
  svg.addEventListener('wheel', event => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
    move(Math.exp(clamp(-event.deltaY * unit * 0.002, -1, 1)), local(event));
  }, { passive: false });

  const reset = () => {
    state.camera = fit(width, height, true);
    redraw();
  };
  surface.querySelector('[data-plane-in]').onclick = () => move(1.25, center());
  surface.querySelector('[data-plane-out]').onclick = () => move(0.8, center());
  surface.querySelector('[data-plane-reset]').onclick = reset;
  svg.addEventListener('keydown', event => {
    const pan = { ArrowLeft: [45, 0], ArrowRight: [-45, 0], ArrowUp: [0, 45], ArrowDown: [0, -45] }[event.key];
    if (pan) {
      const anchor = center();
      move(1, anchor, { x: anchor.x + pan[0], y: anchor.y + pan[1] });
    } else if (event.key === '+' || event.key === '=') move(1.25, center());
    else if (event.key === '-') move(0.8, center());
    else if (event.key === 'Home') reset();
    else if (event.key === 'Escape') {
      state.selection = undefined;
      redraw();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });

  return { redraw, zoom: factor => move(factor, center()), dispose() {
    observer.disconnect();
    if (frame !== undefined) cancelAnimationFrame(frame);
  } };
}
