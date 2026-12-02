// Export-wiring regression only: no real browser download or participant input.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fakeClock } from './helpers/app.mjs';

test('actual recovery UI exports a correlated simulation trace and matching visible fallback', async () => {
  const clock = fakeClock(), cache = new Map(), downloads = [], revoked = [];
  const element = () => {
    const classes = new Set(), mark = { textContent: '' };
    return { textContent: '', value: '', hidden: false, checked: false, style: {},
      classList: { toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); }, contains: name => classes.has(name) },
      firstElementChild: { style: {} }, setAttribute() {}, querySelector: () => mark,
    };
  };
  const ids = Object.fromEntries(['objectA', 'objectB', 'goal', 'recognized', 'target', 'frozen', 'status', 'confirmation',
    'countdown', 'metrics', 'trialForm', 'participant', 'trialNumber', 'intended', 'runKind', 'objects', 'return',
    'replay', 'cancel', 'undo', 'yes', 'no', 'commandForm', 'command', 'pointerGaze', 'leave', 'mic', 'micState', 'download']
    .map(id => [id, element()]));
  Object.assign(ids.participant, { value: 'DEMO' }); ids.trialNumber.value = '1';
  ids.intended.value = 'object-b'; ids.runKind.value = 'simulation';
  ids.objectA.getBoundingClientRect = () => ({ left: 0, top: 0, right: 200, bottom: 160 });
  ids.objectB.getBoundingClientRect = () => ({ left: 224, top: 0, right: 424, bottom: 160 });
  let exportedBlob = null;
  const context = vm.createContext({ Blob, performance: { now: clock.now },
    setTimeout: clock.schedule, clearTimeout: clock.unschedule, setInterval: () => 1,
    requestAnimationFrame: fn => fn(), window: { addEventListener() {} },
    document: { getElementById: id => ids[id], createElement(tag) {
      assert.equal(tag, 'a');
      return { click() { downloads.push({ href: this.href, filename: this.download }); } };
    } },
    URL: { createObjectURL(blob) { exportedBlob = blob; return 'blob:controlled-export'; }, revokeObjectURL: url => revoked.push(url) },
  });
  const filename = fileURLToPath(new URL('../experiments/recovery/recovery.js', import.meta.url));
  function load(file) {
    if (!cache.has(file)) cache.set(file, new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { context, identifier: file }));
    return cache.get(file);
  }
  const ui = load(filename);
  await ui.link((specifier, from) => load(path.resolve(path.dirname(from.identifier), specifier)));
  await ui.evaluate();
  ids.trialForm.onsubmit({ preventDefault() {} });
  ids.objectA.onclick(); ids.replay.onclick(); clock.advance(250); ids.cancel.onclick();
  clock.advance(400); ids.objectB.onclick(); ids.replay.onclick(); clock.advance(5000);
  assert.equal(ids.objectA.classList.contains('circled'), false);
  assert.equal(ids.objectB.classList.contains('circled'), true);
  ids.download.onclick();
  assert.deepEqual(downloads, [{ href: 'blob:controlled-export', filename: 'teachflow-recovery-record.json' }]);
  assert.equal(exportedBlob.type, 'application/json');
  const record = JSON.parse(await exportedBlob.text()), row = record.currentTrial;
  assert.equal(record.schemaVersion, 1); assert.equal(record.clock, 'performance.now()');
  assert.equal(row.runKind, 'simulation'); assert.equal(row.inputModality, 'simulated-speech');
  assert.equal(row.outcome, 'success'); assert.equal(row.wrongTargetId, 'object-a'); assert.equal(row.intendedTargetId, 'object-b');
  assert.equal(row.cancellationMs, 250); assert.equal(row.reselectionMs, 400); assert.equal(row.totalRecoveryMs, 5650);
  const wrong = record.events.find(e => e.event === 'cancelled' && e.commandId === row.wrongCommandId);
  const corrected = record.events.find(e => e.event === 'committed' && e.commandId === row.correctedCommandId);
  assert.equal(wrong.targetId, 'object-a'); assert.equal(corrected.targetId, 'object-b');
  assert.equal(wrong.trialId, row.trialId); assert.equal(corrected.trialId, row.trialId);
  const visible = JSON.parse(ids.metrics.textContent);
  for (const field of ['runKind', 'participantId', 'trialNumber', 'outcome', 'cancellationMs', 'reselectionMs', 'totalRecoveryMs', 'undoMs']) {
    assert.equal(visible[field], row[field], `visible fallback matches export: ${field}`);
  }
  assert.equal(visible.wrongTarget, row.wrongTargetId); assert.equal(visible.intendedTarget, row.intendedTargetId);
  assert.deepEqual(revoked, []); clock.advance(1000); assert.deepEqual(revoked, ['blob:controlled-export']);
  // This verifies actual handler/Blob content and anchor activation, not Chrome saving a file.
});
