// Lesson page navigation and strip. Owner: Adiyar Malik-Aidar.
// Ordering remains owned by slides.js pages(state); this module adds stable keys/UI.
import { lessonSlides, pages } from './slides.js';
import { normalise } from './commands.js';
import { hasPending } from './strip.js';
import whiteboard from '../modes/whiteboard.js';

const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export function lessonPages(state) {
  return pages(state).map(page => {
    if (page.kind === 'slide') {
      return { ...page, id: `slide:${page.index}`, label: `Slide ${page.index + 1}`,
        description: `Slide ${page.index + 1}: ${lessonSlides(state)[page.index].title}` };
    }
    const count = page.board.shapes?.length ?? 0;
    return { ...page, id: `board:${page.board.id}`, label: `Board ${page.board.id}`,
      description: `Board ${page.board.id}, after slide ${page.board.after + 1}, ${count} figure${count === 1 ? '' : 's'}` };
  });
}

export function activePageId(state) {
  if (state.mode === 'whiteboard') {
    return state.board && state.boards.includes(state.board) && state.board.after === state.slide
      ? `board:${state.board.id}` : null;
  }
  return `slide:${state.slide}`;
}

function validBoard(state, board) {
  return Number.isSafeInteger(board.id) && board.id > 0 && Number.isInteger(board.after) &&
    board.after >= 0 && board.after < lessonSlides(state).length && Array.isArray(board.shapes);
}

// A selection never creates a board. Existing next/previous-slide behavior is separate.
export function navigatePage(id, ctx) {
  const { state } = ctx;
  const matches = lessonPages(state).filter(page => page.id === id);
  const page = matches.length === 1 ? matches[0] : null;
  if (!page || (page.kind === 'board' && !validBoard(state, page.board))) {
    ctx.show('That lesson page is unavailable. Choose an existing slide or board from the page strip.', 'Unavailable');
    return null;
  }
  const mode = page.kind === 'board' ? 'whiteboard' : 'present';
  if (id === activePageId(state) && state.mode === mode) return `Already on ${page.label}.`;
  const cancelled = hasPending();
  state.slide = page.kind === 'board' ? page.board.after : page.index;
  if (page.kind === 'board') state.board = page.board; // keep its object, figures and history
  if (state.mode === mode) {
    if (page.kind === 'board') whiteboard.enter(state); // initialize legacy history through its owner
    ctx.render(); // same-mode page changes still update context/cancel
  } else ctx.setMode(mode);
  const feedback = page.kind === 'board' ? `${page.label}, after slide ${state.slide + 1}.` : `${page.label} of ${lessonSlides(state).length}.`;
  return feedback + (cancelled ? ' Pending edit cancelled.' : '');
}

export function goToBoardPage(ctx, rawId) {
  const { state } = ctx;
  const available = lessonPages(state).filter(page => page.kind === 'board' && validBoard(state, page.board));
  let board;
  if (rawId != null) {
    const value = normalise(rawId);
    const id = /^\d+$/.test(value) ? Number(value) : NaN;
    if (!Number.isSafeInteger(id) || id < 1) {
      ctx.show('Use a positive whole Board ID, for example “go to board page 2”. IDs are shown in the page strip.', 'Invalid page');
      return null;
    }
    board = available.find(page => page.board.id === id)?.board;
    if (!board) {
      ctx.show(`Board ${id} is unavailable. Choose an existing Board ID from the page strip.`, 'Unavailable');
      return null;
    }
  } else {
    if (state.mode === 'whiteboard' && available.some(page => page.board === state.board && page.board.after === state.slide)) board = state.board;
    board ??= available.filter(page => page.board.after === state.slide).at(-1)?.board;
    // Prototype behavior: latest created board, not the last board in lesson order.
    board ??= state.boards.findLast(item => available.some(page => page.board === item));
    if (!board) {
      ctx.show('No board pages exist yet. Say “whiteboard mode” to create a board after this slide.', 'No board page');
      return null;
    }
  }
  return navigatePage(`board:${board.id}`, ctx);
}

export function renderPageStrip(state, root) {
  if (!root) return;
  const active = activePageId(state);
  const focused = root.contains(document.activeElement) ? document.activeElement?.dataset?.pageId : null;
  const previous = root.dataset.activePageId;
  root.innerHTML = '<span class="page-strip-label">Pages</span>' + lessonPages(state).map(page =>
    `<button type="button" class="btn${page.id === active ? ' active' : ''}" data-page-id="${escape(page.id)}" aria-label="${escape(page.description)}" title="${escape(page.description)}"${page.id === active ? ' aria-current="page"' : ''}>${escape(page.label)}</button>`
  ).join('');
  root.dataset.activePageId = active ?? '';
  const buttons = Array.from(root.querySelectorAll('button[data-page-id]'));
  // Re-rendering cannot strand keyboard focus on a detached page button.
  if (focused) buttons.find(button => button.dataset.pageId === focused)?.focus({ preventScroll: true });
  if (active !== previous) buttons.find(button => button.dataset.pageId === active)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
