// Browser PDF.js adapter and the lifecycle of the visible PDF page.
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/';
const MAX_CANVAS_PIXELS = 4_000_000;
const MAX_CANVAS_EDGE = 8192;
const IDENTITY = [1, 0, 0, 1, 0, 0];

export async function openPdf(file) {
  const [pdfjs, data] = await Promise.all([
    import(PDFJS + 'build/pdf.mjs'),
    file.arrayBuffer(),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'build/pdf.worker.mjs';
  const loading = pdfjs.getDocument({
    data,
    cMapUrl: PDFJS + 'cmaps/',
    standardFontDataUrl: PDFJS + 'standard_fonts/',
    wasmUrl: PDFJS + 'wasm/',
    isEvalSupported: false,
  });
  try {
    const document = await loading.promise;
    if (!document.numPages) throw new Error('The PDF has no pages.');
    const firstPage = await document.getPage(1);
    return {
      slides: Array.from({ length: document.numPages }, (_, index) => ({
        title: `PDF page ${index + 1}`,
        pageNumber: index + 1,
      })),
      getPage: number => number === 1 ? Promise.resolve(firstPage) : document.getPage(number),
      getRegions: (page, viewport) => pageRegions(pdfjs, page, viewport),
      destroy: () => loading.destroy(),
    };
  } catch (error) {
    await loading.destroy().catch(() => {});
    throw error;
  }
}

function bounds(matrix, x, y, width, height, viewport) {
  const corners = [[x, y], [x + width, y], [x, y + height], [x + width, y + height]];
  const xs = corners.map(([cx, cy]) => matrix[0] * cx + matrix[2] * cy + matrix[4]);
  const ys = corners.map(([cx, cy]) => matrix[1] * cx + matrix[3] * cy + matrix[5]);
  return {
    left: Math.max(0, Math.min(...xs)) / viewport.width,
    top: Math.max(0, Math.min(...ys)) / viewport.height,
    right: Math.min(viewport.width, Math.max(...xs)) / viewport.width,
    bottom: Math.min(viewport.height, Math.max(...ys)) / viewport.height,
  };
}

function mergeBounds(a, b) {
  return {
    left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom),
  };
}

function textRegions(pdfjs, text, viewport) {
  const lines = [];
  let line = null;
  for (const [index, item] of text.items.entries()) {
    const label = item.str?.trim();
    if (label && item.width > 0 && item.height > 0) {
      const matrix = pdfjs.Util.transform(viewport.transform, item.transform);
      const xScale = Math.hypot(item.transform[0], item.transform[1]);
      const yScale = Math.hypot(item.transform[2], item.transform[3]);
      if (xScale > 0 && yScale > 0) {
        const ascent = text.styles[item.fontName]?.ascent ?? 0.8;
        const height = item.height / yScale;
        const box = bounds(matrix, 0, (ascent - 1) * height, item.width / xScale, height, viewport);
        const gap = line && Math.max(box.left - line.right, line.left - box.right);
        const sameLine = line && gap < 0.035 && box.top < line.bottom && box.bottom > line.top;
        if (sameLine) Object.assign(line, mergeBounds(line, box), { label: line.label + ' ' + label });
        else {
          line = { ...box, id: `pdf-text-${index}`, label };
          lines.push(line);
        }
      }
    }
    if (item.hasEOL) line = null;
  }
  return lines.filter(box => box.bottom > box.top && box.right > box.left);
}

function imageRegions(pdfjs, operators, viewport) {
  const { OPS, Util } = pdfjs;
  const images = [];
  const saved = [];
  let matrix = IDENTITY;
  for (const [index, op] of operators.fnArray.entries()) {
    const args = operators.argsArray[index];
    if (op === OPS.save || op === OPS.paintFormXObjectBegin || op === OPS.beginGroup) {
      saved.push(matrix);
      const local = op === OPS.paintFormXObjectBegin ? args[0] : op === OPS.beginGroup ? args[0]?.matrix : null;
      if (local) matrix = Util.transform(matrix, local);
    } else if (op === OPS.restore || op === OPS.paintFormXObjectEnd || op === OPS.endGroup) {
      matrix = saved.pop() ?? IDENTITY;
    } else if (op === OPS.transform) {
      matrix = Util.transform(matrix, args);
    } else if (op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject ||
      op === OPS.paintImageMaskXObject) {
      const box = bounds(Util.transform(viewport.transform, matrix), 0, 0, 1, 1, viewport);
      if (box.right - box.left >= 0.06 && box.bottom - box.top >= 0.06) {
        images.push({ ...box, id: `pdf-image-${index}`, label: `Image ${images.length + 1}` });
      }
    }
  }
  return images;
}

async function pageRegions(pdfjs, page, viewport) {
  const [text, operators] = await Promise.allSettled([page.getTextContent(), page.getOperatorList()]);
  const texts = text.status === 'fulfilled' ? textRegions(pdfjs, text.value, viewport) : [];
  const images = operators.status === 'fulfilled' ? imageRegions(pdfjs, operators.value, viewport) : [];
  // Text takes precedence on overlap so a full-slide background can't mask it.
  const regions = [...texts, ...images];
  return regions.length ? regions : [{ id: 'pdf-page', label: 'Page', left: 0, top: 0, right: 1, bottom: 1 }];
}

export function createPdfView() {
  let current = null;

  function clear() {
    if (!current) return;
    current.observer?.disconnect();
    current.task?.cancel();
    current = null;
  }

  function applyMarks(view, annotations) {
    const byTarget = new Map();
    for (const mark of annotations) {
      if (mark.slide !== view.index) continue;
      const classes = byTarget.get(mark.target) ?? [];
      classes.push(`mark-${mark.type}`);
      byTarget.set(mark.target, classes);
    }
    for (const region of view.regions) {
      region.classList.remove('mark-circle', 'mark-highlight', 'mark-blue', 'mark-red', 'mark-green');
      region.classList.add(...(byTarget.get(region.dataset.target) ?? []));
    }
  }

  function addRegion(box) {
    const el = document.createElement('span');
    el.className = 'pdf-region';
    el.dataset.target = box.id;
    el.dataset.label = box.label;
    Object.assign(el.style, {
      left: `${box.left * 100}%`, top: `${box.top * 100}%`,
      width: `${(box.right - box.left) * 100}%`, height: `${(box.bottom - box.top) * 100}%`,
    });
    return el;
  }

  async function draw(view) {
    if (current !== view || !view.page || !view.frame.clientWidth) return;
    const base = view.page.getViewport({ scale: 1 });
    const pixelScale = Math.min(
      view.frame.clientWidth * (window.devicePixelRatio || 1) / base.width,
      Math.sqrt(MAX_CANVAS_PIXELS / (base.width * base.height)),
      MAX_CANVAS_EDGE / Math.max(base.width, base.height),
    );
    const viewport = view.page.getViewport({ scale: pixelScale });
    const width = Math.max(1, Math.floor(viewport.width));
    if (view.pixelWidth === width) return;
    view.pixelWidth = width;
    view.task?.cancel();

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.max(1, Math.floor(viewport.height));
    view.task = null;
    let task = null;
    try {
      task = view.page.render({ canvas, viewport });
      view.task = task;
      await task.promise;
      if (current !== view || view.task !== task) return;
      view.canvasSlot.replaceChildren(canvas);
      view.status.hidden = true;
    } catch {
      if (current !== view || view.task !== task) return;
      view.pixelWidth = null;
      view.status.textContent = 'This PDF page could not be rendered.';
      view.status.hidden = false;
    } finally {
      if (view.task === task) view.task = null;
    }
  }

  async function start(view) {
    try {
      view.page = await view.lesson.getPage(view.index + 1);
      if (current !== view) return;
      const viewport = view.page.getViewport({ scale: 1 });
      view.frame.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
      view.observer = new ResizeObserver(() => void draw(view));
      view.observer.observe(view.frame);
      void draw(view);
      const regions = await view.lesson.getRegions(view.page, viewport);
      if (current !== view) return;
      view.regions = regions.map(addRegion);
      view.overlay.replaceChildren(...view.regions);
      applyMarks(view, view.annotations);
    } catch {
      if (current !== view) return;
      view.status.textContent = 'This PDF page could not be opened.';
    }
  }

  function mount(state, stage) {
    const slot = state.lesson && stage.querySelector('[data-pdf-slot]');
    if (!slot) { clear(); return; }
    if (current?.lesson === state.lesson && current.index === state.slide) {
      slot.append(current.element);
      current.annotations = state.annotations;
      applyMarks(current, state.annotations);
      return;
    }

    clear();
    const element = document.createElement('div');
    element.innerHTML = '<p class="muted" role="status">Rendering page…</p>' +
      '<div class="pdf-frame"><div class="pdf-canvas"></div><div class="pdf-overlay"></div></div>';
    const [status, frame] = [...element.children];
    const [canvasSlot, overlay] = [...frame.children];
    current = { lesson: state.lesson, index: state.slide, annotations: state.annotations,
      element, status, frame, canvasSlot, overlay, regions: [] };
    slot.append(element);
    void start(current);
  }

  return { mount };
}
