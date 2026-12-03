// Owner-review proposal only. Apply its exact patch to temporary copies, never production.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createAnnotateApp, branchSources, repositoryRoot } from './helpers/annotate-branch.mjs';
import { fakeRecognition, result } from './helpers/speech.mjs';

function proposedSources() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'teachflow-owner-proposal-'));
  try {
    fs.mkdirSync(path.join(temp, 'app/src/modes'), { recursive: true });
    fs.writeFileSync(path.join(temp, 'app/src/modes/annotate.js'), branchSources()['modes/annotate.js']);
    fs.copyFileSync(path.join(repositoryRoot, 'app/styles.css'), path.join(temp, 'app/styles.css'));
    execFileSync('patch', ['--batch', '-p1', '-d', temp], { input: fs.readFileSync(path.join(repositoryRoot, 'docs/phase-5-annotate-integration.patch')), stdio: ['pipe', 'pipe', 'pipe'] });
    return { 'modes/annotate.js': fs.readFileSync(path.join(temp, 'app/src/modes/annotate.js'), 'utf8') };
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}
const sourceOverrides = proposedSources();
const setup = options => createAnnotateApp({ ...options, sourceOverrides });

test('PROPOSAL: correct speech exposes frozen target/page identities and recognized command before application', async () => {
  const fake = fakeRecognition(), a = await setup({ SpeechRecognition: fake.Recognition }); a.lookAt(0);
  a.ns('input/speech.js').start(); fake.instances[0].begin(); fake.instances[0].result([result('circle this', .99)]);
  const strip = a.ns('core/strip.js'); assert.equal(strip.getSnapshot().targetId, 'point-0'); assert.equal(strip.getSnapshot().pageId, 'slide:1');
  assert.match(a.ids.heard.textContent, /circle this.*point-0/); assert.equal(a.targets[0].hasClass('pending-target'), true);
  a.lookAt(1); assert.equal(a.targets[0].hasClass('pending-target'), true); assert.equal(a.targets[1].hasClass('gaze-target'), true);
});

test('PROPOSAL: cancellation discards a two-step source and a later destination cannot mutate order', async () => {
  const a = await setup(); a.lookAt(0); a.type('put that there'); a.type('CANCEL!'); a.lookAt(1); a.type('there'); a.clock.advance(1500);
  assert.deepEqual([...(a.state.pointOrder?.[1] || [0, 1, 2])], [0, 1, 2]); assert.equal(a.ns('core/strip.js').hasPending(), false);
});

test('PROPOSAL: wrong-target cancellation, deliberate reselection, corrected mark and existing undo work', async () => {
  const a = await setup(); a.lookAt(0); a.type('circle this'); a.type('cancel');
  assert.equal(a.targets[0].hasClass('pending-target'), false); assert.equal(a.state.annotations.length, 0);
  a.lookAt(1); a.type('circle this'); a.clock.advance(1500);
  assert.equal(a.state.annotations.length, 1); assert.equal(a.state.annotations[0].target, 'point-1');
  a.type('undo'); assert.equal(a.state.annotations.length, 0);
});

test('PROPOSAL: removed target fails before changing annotations', async () => {
  const a = await setup(); a.lookAt(0); a.type('circle this'); a.setTargets([a.targets[1], a.targets[2]]); a.clock.advance(1500);
  assert.equal(a.state.annotations.length, 0); assert.equal(a.ns('core/strip.js').getSnapshot().status, 'failed');
});

test('PROPOSAL: second edit remains rejected and direct navigation cancels the first', async () => {
  const a = await setup(); a.lookAt(0); a.type('circle this'); a.lookAt(1); a.type('make this blue');
  assert.equal(a.ns('core/strip.js').getSnapshot().targetId, 'point-0'); assert.equal(a.state.annotations.length, 0);
  a.clickPage('slide:2'); a.clock.advance(1500); assert.equal(a.state.annotations.length, 0);
});
