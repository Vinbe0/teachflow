// Supplemental navigation checks against the same pinned unmerged Annotate objects.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnnotateApp } from './helpers/annotate-branch.mjs';

for (const page of ['slide:2', 'board:1']) {
  test(`direct ${page} selection cancels a pending branch annotation`, async () => {
    const a = await createAnnotateApp(); a.lookAt(0); a.type('circle this');
    assert.equal(a.ns('core/strip.js').hasPending(), true);
    a.clickPage(page); a.clock.advance(5000);
    assert.equal(a.state.annotations.length, 0);
    assert.equal(a.ns('core/strip.js').getSnapshot().status, 'cancelled');
    assert.equal(a.state.mode, page === 'board:1' ? 'whiteboard' : 'present');
  });
}

test('pinned lesson pages preserve board ordering and branch annotations across board round trips', async () => {
  const a = await createAnnotateApp(); a.lookAt(0); a.type('circle this'); a.clock.advance(1500);
  const before = JSON.stringify(a.state.annotations);
  a.type('go to board page'); a.type('draw a circle with radius 2'); a.clock.advance(1500);
  const board = a.state.board;
  a.type('back to slides'); a.type('annotate mode');
  assert.equal(JSON.stringify(a.state.annotations), before);
  a.clickPage('board:1'); assert.equal(a.state.board, board); assert.equal(board.shapes.length, 1);
  assert.deepEqual(a.pageButtons().map(b => b.dataset.pageId), ['slide:0', 'slide:1', 'board:1', 'slide:2']);
});
