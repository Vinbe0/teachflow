import { createApp } from './app.mjs';

function target(id, left) {
  const classes = new Set();
  return {
    dataset: { target: id, label: id },
    getBoundingClientRect: () => ({ left, top: 0, right: left + 100, bottom: 100 }),
    classList: { toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); } },
    hasClass: name => classes.has(name),
  };
}

export async function createAnnotateApp({ SpeechRecognition } = {}) {
  const app = await createApp({ SpeechRecognition });
  const targets = [target('point-0', 0), target('point-1', 150), target('point-2', 300)];
  app.setTargets(targets);
  app.type('whiteboard mode'); // expose the shell state through the existing enter hook
  app.type('annotate mode');
  return {
    ...app, state: app.state, targets,
    lookAt(index) {
      app.mouse(index * 150 + 50, 50);
      app.clock.advance(600); // populate the branch's historical fusion window
    },
  };
}
