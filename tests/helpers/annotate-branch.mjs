import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';

export const ANNOTATE_REF = '194d769599f05a4ca2e4b3c3bd145e77f77486f1';
export const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));
export const branchPaths = [
  'core/fusion.js', 'core/slides.js', 'input/gaze.js', 'modes/annotate.js',
  'ui/calibration.js', 'ui/settings.js',
];

// Read unchanged Git objects: no fetch, checkout, merge, or application-file edits.
export function branchSources() {
  return Object.fromEntries(branchPaths.map(filename => [filename,
    execFileSync('git', ['show', `${ANNOTATE_REF}:app/src/${filename}`], {
      cwd: repositoryRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }),
  ]));
}

function target(id, left) {
  const classes = new Set();
  return {
    dataset: { target: id, label: id },
    getBoundingClientRect: () => ({ left, top: 0, right: left + 100, bottom: 100 }),
    classList: { toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); } },
    hasClass: name => classes.has(name),
  };
}

export async function createAnnotateApp({ SpeechRecognition, sourceOverrides = {} } = {}) {
  const app = await createApp({ sourceOverrides: { ...branchSources(), ...sourceOverrides }, SpeechRecognition });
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
