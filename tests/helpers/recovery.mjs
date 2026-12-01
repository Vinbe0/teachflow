import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fakeClock } from './app.mjs';

export async function recoveryFixture() {
  const clock = fakeClock(), cache = new Map();
  const root = fileURLToPath(new URL('../../app/src/', import.meta.url));
  const context = vm.createContext({ performance: { now: clock.now }, setTimeout: clock.schedule, clearTimeout: clock.unschedule });
  function load(filename) {
    if (!cache.has(filename)) cache.set(filename, new vm.SourceTextModule(fs.readFileSync(filename, 'utf8'), { context, identifier: filename }));
    return cache.get(filename);
  }
  const module = load(path.join(root, 'core/recovery.js'));
  await module.link((specifier, from) => load(path.resolve(path.dirname(from.identifier), specifier)));
  await module.evaluate();
  const objects = [
    { id: 'a', label: 'A: Demand', revision: 0, circled: false, box: { left: 0, top: 0, right: 200, bottom: 160 } },
    { id: 'b', label: 'B: Supply', revision: 0, circled: false, box: { left: 224, top: 0, right: 424, bottom: 160 } },
  ];
  let preparations = 0, applications = 0, failure = null;
  const states = [];
  const recovery = module.namespace.createRecovery({ now: clock.now, schedule: clock.schedule, unschedule: clock.unschedule,
    getTargets: () => objects,
    prepare(id) {
      preparations++;
      if (failure === 'prepare') throw new Error('Preparation unavailable');
      const target = objects.find(object => object.id === id), revision = target.revision;
      if (target.circled) throw new Error('Already circled');
      return {
        validate: () => failure !== 'validate' && target.revision === revision,
        apply() { if (failure === 'apply') return false; target.circled = true; target.revision++; applications++; },
        undo() { if (target.revision !== revision + 1) return false; target.circled = false; target.revision++; },
      };
    }, onChange: value => states.push(value),
  });
  recovery.start({ intendedTargetId: 'b' });
  return { recovery, clock, objects, states, ns: module.namespace,
    get preparations() { return preparations; }, get applications() { return applications; },
    fail(value) { failure = value; },
    speech() { return recovery.submit('circle this', { source: 'speech', confidence: .99, sessionId: 'mock-speech', resultId: 'final-1' }); },
  };
}
