import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const sourceRoot = fileURLToPath(new URL('../../app/src/', import.meta.url));

export function fakeClock() {
  let time = 5000;
  let sequence = 0;
  const timers = new Map();
  const callbacks = [];
  return {
    now: () => time,
    schedule(fn, ms) {
      const id = ++sequence;
      timers.set(id, { at: time + ms, fn });
      callbacks.push(fn);
      return id;
    },
    unschedule: id => timers.delete(id),
    callbacks,
    advance(ms) {
      const end = time + ms;
      while (true) {
        const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        time = next[1].at;
        timers.delete(next[0]);
        next[1].fn();
      }
      time = end;
    },
  };
}

export async function createApp({ sourceOverrides = {}, SpeechRecognition, webkitSpeechRecognition } = {}) {
  const clock = fakeClock();
  const listeners = new Map();
  const makeElement = () => ({
    hidden: false, textContent: '', innerHTML: '', value: '', style: {}, dataset: {},
    firstElementChild: { style: {} }, classList: { toggle() {} }, contains: () => true,
    attributes: {}, setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener() {}, removeEventListener() {},
  });
  const ids = Object.fromEntries([
    'stage', 'modeName', 'examples', 'heard', 'chip', 'suggest', 'cancelBar', 'commandForm',
    'commandInput', 'micBtn', 'settingsBtn', 'suggestYes', 'suggestNo', 'cameraBtn', 'camera', 'drawer', 'closeDrawer', 'recalibrate', 'pageStrip',
  ].map(id => [id, makeElement()]));
  const modes = ['present', 'annotate', 'quiz', 'whiteboard'].map(mode => ({ ...makeElement(), dataset: { mode } }));
  let target = null;
  let targets = [];
  let state = null;
  ids.stage.querySelectorAll = () => targets;
  const document = {
    getElementById: id => ids[id], querySelectorAll: () => modes,
    elementFromPoint: () => target, body: { dataset: {}, classList: { toggle() {} }, style: { setProperty() {} } }, activeElement: null,
  };
  // Model native page buttons only; the browser checks exercise real DOM/focus/layout.
  let pageMarkup = '', pageButtons = [];
  const decode = value => value.replace(/&(?:amp|lt|gt|quot|#39);/g, entity =>
    ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })[entity]);
  Object.defineProperty(ids.pageStrip, 'innerHTML', {
    get: () => pageMarkup,
    set(value) {
      pageMarkup = value;
      pageButtons = [...value.matchAll(/<button\b([^>]*)>([^<]*)<\/button>/g)].map(([, markup, label]) => {
        const attributes = Object.fromEntries([...markup.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, decode(value)]));
        const button = { ...makeElement(), attributes, textContent: decode(label),
          dataset: { pageId: attributes['data-page-id'] },
          getAttribute: key => attributes[key] ?? null,
          focus() { document.activeElement = button; },
          scrollIntoView() {},
          closest: selector => selector === 'button[data-page-id]' ? button : null,
        };
        return button;
      });
    },
  });
  ids.pageStrip.querySelectorAll = () => pageButtons;
  ids.pageStrip.contains = element => pageButtons.includes(element);
  const navigator = {};
  const context = vm.createContext({
    console, document, performance: { now: clock.now },
    window: { SpeechRecognition, webkitSpeechRecognition, addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    }, removeEventListener(type, fn) {
      listeners.set(type, (listeners.get(type) || []).filter(listener => listener !== fn));
    } },
    localStorage: { getItem: () => null, setItem() {} }, navigator,
    setTimeout: clock.schedule, clearTimeout: clock.unschedule,
    setInterval: (fn, ms) => {
      const tick = () => { fn(); clock.schedule(tick, ms); };
      return clock.schedule(tick, ms);
    },
    requestAnimationFrame: fn => fn(),
  });
  const cache = new Map();
  function load(filename) {
    if (cache.has(filename)) return cache.get(filename);
    const relative = path.relative(sourceRoot, filename).split(path.sep).join('/');
    const source = sourceOverrides[relative] ?? fs.readFileSync(filename, 'utf8');
    const module = new vm.SourceTextModule(source, { context, identifier: filename });
    cache.set(filename, module);
    return module;
  }
  const main = load(path.join(sourceRoot, 'main.js'));
  await main.link((specifier, module) => load(path.resolve(path.dirname(module.identifier), specifier)));
  await main.evaluate();
  const ns = filename => cache.get(path.join(sourceRoot, filename)).namespace;
  const board = ns('modes/whiteboard.js').default;
  const enter = board.enter;
  board.enter = value => { state = value; return enter(value); };
  return {
    clock, ids, ns, document, navigator,
    get state() { return state; },
    pageButtons: () => pageButtons,
    clickPage(id) {
      const button = pageButtons.find(button => button.dataset.pageId === id);
      if (!button) throw new Error(`No page button for ${id}`);
      button.focus(); ids.pageStrip.onclick({ target: button });
    },
    type(text) { ids.commandInput.value = text; ids.commandForm.onsubmit({ preventDefault() {} }); },
    dispatch(type, event = {}) { for (const fn of listeners.get(type) || []) fn(event); },
    key(key) { for (const fn of listeners.get('keydown') || []) fn({ key }); },
    mouse(x, y) { for (const fn of listeners.get('mousemove') || []) fn({ clientX: x, clientY: y }); },
    setTarget(value) { target = value; },
    setTargets(value) { targets = value; },
  };
}

export async function loadModule(relativePath) {
  const context = vm.createContext({ performance });
  const module = new vm.SourceTextModule(fs.readFileSync(path.join(sourceRoot, relativePath), 'utf8'), { context });
  await module.link(() => { throw new Error('This helper only loads standalone modules.'); });
  await module.evaluate();
  return module.namespace;
}
