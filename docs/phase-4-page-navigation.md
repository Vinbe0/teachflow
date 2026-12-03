# Phase 4: Page strip and board navigation

Implemented on `adiyar/whiteboard` on 2026-12-01. All changes remain uncommitted. This report describes the Phase 4 increment over the finalized Phase 3 working tree; earlier implementations and test cases are preserved.

## Result and selection rules

The Single Stage workspace now has a visible, horizontally scrollable lesson-page strip directly below the stage. It reuses `core/slides.js`'s existing `pages(state)` order: each slide, followed by all boards whose `after` field references that slide. Sibling boards retain creation order. Board numbers are stable Board IDs, so a lesson can show `Slide 1, Board 2, Slide 2, Board 1, Slide 3` if Board 2 was created later for Slide 1.

| Input | Behavior |
| --- | --- |
| `go to board page 2` | Open the existing board whose displayed ID is 2, from any mode. Spoken `two` also works through the existing number normalizer. |
| `go to board page` | Keep the currently open valid board; otherwise open the latest board associated with the current slide; otherwise open the latest created board anywhere in the lesson. |
| `back to slides` | From Whiteboard, return to Present on the selected board's originating slide. |
| Click, Enter or Space on a page button | Select that exact page. Slide buttons open Present; board buttons open Whiteboard. |
| `whiteboard mode` / Board rail button | Use the existing mode entry: reopen the selected board for this slide, otherwise the latest associated board; create a board only when this slide has none. |
| Existing `next slide` / `go back` | Retain the existing Present slide-only navigation and boundaries. Page-strip navigation does not replace these interfaces. |

Navigation to an existing board never creates a page. Missing boards, malformed IDs, negative/decimal IDs and ambiguous duplicate IDs are rejected without changing the page. If no boards exist, the feedback explains how to create one. Invalid selection while an edit is pending leaves the original edit and deadline intact; its pending feedback remains protected. Selecting the already active board also preserves the pending edit and its original deadline.

## State, cancellation and accessibility

Slides use `slide:<zero-based deck index>`, matching Phase 1 context identities. Boards use `board:<existing board.id>`. These identities remain stable during navigation within the loaded, fixed deck. Page descriptions are derived from the lesson model; board state is not copied into a second navigation model.

Opening a board sets both `state.board` to the existing object and `state.slide` to its `after` index. Figure objects and IDs, labels, colours, zoom, revision and the board's undo-history array survive page switches. Whiteboard entry now retains an explicitly selected sibling board instead of replacing it with another board for the same slide. Same-mode board selection calls the existing Whiteboard `enter(state)` interface to initialize missing history/revision metadata on legacy populated boards. This does not reconstruct their figures.

A different valid page goes through the existing mode/render context lifecycle. Pending edits are cancelled, their timer cannot execute after navigation or a return trip, and the page feedback includes `Pending edit cancelled.` A same-page no-op does not reset the cancellation window. The existing 1.5-second edit window, stable action/target identities, confidence confirmations, suggestion dismissal and Quiz routing remain in use.

The strip is a labelled `nav` containing native `button type="button"` controls. Each has a descriptive accessible name; board descriptions include originating slide and figure count. Exactly the active page receives `aria-current="page"`, an active class and visible colour/border/weight emphasis. Keyboard focus is restored to the same page ID after the strip re-renders; a changed active page is scrolled into view. Titles are escaped before insertion into HTML. Existing polite status feedback announces page results. Real screen-reader and participant validation remain outstanding.

## Files changed in Phase 4

| File | Reason |
| --- | --- |
| `app/src/core/page-navigation.js` (new) | Derive ordered stable page descriptors; select/validate existing pages; resolve board commands; render accessible controls and retain focus. |
| `app/src/modes/whiteboard.js` | Retain explicitly selected sibling boards; display stable Board ID in the board heading; clarify that export is a separate integration. |
| `app/src/main.js` (approved) | Connect the new navigation adapter to existing rendering, commands and clicks. Details below. |
| `app/index.html` (approved) | Wrap the existing stage in a workspace and add the labelled lesson-page navigation row. |
| `app/styles.css` (approved) | Add scoped workspace sizing, horizontal page-strip layout and active-page styling. |
| `tests/helpers/app.mjs` | Model native page buttons, attributes, focus and delegated clicks for deterministic shell tests. |
| `tests/page-navigation.test.mjs` (new) | 37 behavior-focused current-branch navigation regression tests. |
| `tests/annotate-page-compatibility.mjs` (new) | Three supplemental checks using pinned, unmerged Annotate source objects. |
| `docs/phase-4-integration.patch` (new) | Record the exact shared-file patch submitted to and approved by the user. |
| `docs/phase-4-page-navigation.md` (new) | Implementation, validation, task status and remaining integration requirements. |

### Every Phase 4 modification to main.js

The applied shared changes match the user-approved `phase-4-integration.patch` exactly, verified against the proposed files.

1. Import `renderPageStrip`, `navigatePage` and `goToBoardPage` from the new owned adapter.
2. Call `renderPageStrip(state, pageStrip)` at the end of the existing `render()` so strip order, figure counts and highlighting track application state.
3. Register the global `go to board page` command with an optional Board ID. It uses the existing speech/typed command pipeline, including low-confidence confirmation and context cancellation.
4. Add one delegated page-strip click handler. It accepts only descendant page buttons, dismisses stale suggestions, delegates validation/navigation and displays returned feedback through the existing strip.

No other Phase 4 shell changes were made. `ctx.go`, `setMode`, speech/gesture/Quiz routing, camera wiring and mode interfaces retain their prior implementations. `slides.js`, Annotate, gaze and fusion production files are unchanged. No shared-event contract changes were introduced: page changes continue to use existing `mode` events and `strip.setContext({mode, pageId})` during rendering. Direct page clicks do not fabricate speech/command telemetry events.

## Actual validation

| Check | Result |
| --- | --- |
| Full current-branch suite | **265 passed, 0 failed**: all 228 prior cases plus 37 new navigation cases. |
| Supplemental pinned Annotate suites | **14 passed, 1 known failure**: the original 11 passing cases plus all three new page-navigation checks. |
| Syntax | **17 application modules and 14 test/support modules** parsed successfully. Node prints its existing experimental VM-modules warning. |
| `git diff --check` | Passed. |
| Approved shared-file comparison | `main.js`, `index.html` and `styles.css` match the approved proposal exactly. |
| Preservation check | All six pre-existing `*.test.mjs` files and Phase 1–3 command, strip, speech, slides, Annotate, gaze and fusion production sources match their Phase 3 snapshot hashes. |

Tests use the built-in Node test runner and deterministic fake timers, without new dependencies. Cases cover order across slides/siblings, stable identities, direct controls, all four modes, default/explicit board selection, invalid pages, populated-board round trips, independent histories and undo, legacy populated boards, focus/active attributes, suggestion/Quiz isolation, low-confidence navigation confirmation/cancellation, and cancellation at 1499 ms. Navigation to another board or slide cannot apply an edit later. Current-page and invalid selections cannot silently replace an edit or extend its timer.

One additional regression initially reproduced a missing-history problem when navigating directly between a current board and a legacy board. Reusing Whiteboard's existing entry initializer resolved it; the final full suite above includes this case.

Run from the repository root:

```sh
node --experimental-vm-modules --test tests/*.test.mjs
node --experimental-vm-modules tests/check-syntax.mjs
git diff --check
node --experimental-vm-modules --test tests/annotate-compatibility.mjs tests/annotate-speech-compatibility.mjs tests/annotate-page-compatibility.mjs
```

The supplemental command deliberately exits 1 for the documented Annotate failure. It reads Git objects at `194d769599f05a4ca2e4b3c3bd145e77f77486f1` without checkout, merge or branch-file changes. Its lesson-order helper remains interface-compatible. These checks establish compatibility with that pinned source, not every future Annotate revision.

### Browser evidence

Targeted checks used the Codex in-app browser at `http://127.0.0.1:8000/`, with a 1280 × 720 viewport and real DOM/SVG rendering. Commands were typed and page controls used mouse/keyboard input. No microphone or camera was enabled.

- Created Board 1 after Slide 2 with a red, labelled 3–4–5 triangle at 80% zoom; then created Board 2 after Slide 1 with `y = x² − 4x + 3` and its vertex label.
- Observed strip order `Slide 1, Board 2, Slide 2, Board 1, Slide 3`, correct active attributes, a graph with actual coefficients `a=1, b=-4, c=3` and the vertex label `(2, -1)`.
- Reopened Board 1 with Enter: its full stage markup exactly matched the pre-navigation capture, and focus remained on the current Board 1 button. Space also selected the board from Quiz.
- `back to slides` restored Slide 2. Subsequent undo restored the triangle from 80% to its previous 100% zoom while retaining figure identity, red colour and hypotenuse label. Both board pages remained present.
- Started a blue colour edit, observed Pending, then selected Board 2 before commitment. Feedback included `Pending edit cancelled.` On return after the deadline, Board 1 retained its red stroke and original figure ID; no blue change occurred.
- Board 99 reported Unavailable without navigating. The strip remained visible with the correct slide highlighted in Present, Annotate and Quiz, and the correct board highlighted in Whiteboard.
- Browser warning/error log was empty during these checks. Screenshots were visually inspected; the strip sits below the stage without obscuring the board. After the legacy-initialization fix, a focused final browser check also passed same-mode board reopening, colour editing and undo with the original figure ID retained and no warning/error logs.

Screenshot files are external developer evidence and are not included in this checkout:

- `phase-4-graph-page-strip.jpg`: Board 2 graph and ordered strip.
- `phase-4-triangle-page-strip.jpg`: preserved Board 1 figure, focus and active selection.
- `phase-4-back-to-slides.jpg`: restored originating slide with both board pages retained.

To run the application locally:

```sh
python3 -B -m http.server 8000 --bind 127.0.0.1 --directory app
```

Open `http://127.0.0.1:8000/`. The temporary validation server and browser tab were closed afterward. Speech tests remain mocked; no speech accuracy, recovery-time or usability measurements are claimed.

## Status of Adiyar's five TASKS.md requirements

Repository policy says to tick tasks only after merging into `main`. **TASKS.md remains unchanged and all five checkboxes remain unticked.**

| Assigned requirement | Branch implementation status | Remaining evidence/integration |
| --- | --- | --- |
| Recognition restart and start/stop controls | Implemented in Phase 2, including bounded restart/session lifecycle and distinct pause/resume. | Real browser/microphone validation and speech-service variability. |
| Execute commands while ignoring ordinary teaching speech | Restricted command patterns and quiet speech rejection implemented in Phase 2. | Real teaching-speech false-trigger evaluation; intentional command phrases can still trigger during teaching. |
| Sized figures, graphs, vertex label, colour and zoom | Implemented in Phase 3; state and undo retained through Phase 4 navigation. | Restricted grammar, documented coefficient/dimension limits and last-figure follow-ups remain intentional. |
| Page strip between slides and `go to board page` | Implemented in Phase 4 with ordering, stable selection, accessible controls and populated-board reuse. | Future real PDF lesson identities and lesson save/export integration. |
| Low-confidence “Did you mean...?” feedback | Implemented in Phase 2; navigation confirmations tested in Phase 4. | Confidence availability/quality varies by browser; threshold is provisional and needs participant evidence. |

## Remaining limitations and integration ownership

1. **Known Annotate blocker:** the pinned unmerged module keeps a two-step move source after `put that there` → `cancel`; a later `there` can still reorder text. The supplemental test continues to fail for this reason. Achmatylla's implementation was not modified. Normal deferred annotation cancellation on direct page changes passes, but staged two-step module state still needs its owner's lifecycle integration. Existing missing Annotate action target metadata/frozen previews also require coordination.
2. **Professor Raymond's recovery scenario remains incomplete:** the existing monotonic telemetry and stable Whiteboard identities are preserved. The adjacent-slide-object walkthrough still needs Annotate's frozen target/identity contract, source cancellation, deliberate reselection and real participant recovery-time measurement. Navigation tests and mocked speech are not usability results.
3. **Fixed lesson and in-memory state:** slide keys use indexes in the current three-slide deck. They are stable for this loaded deck, but a future PDF importer/reordering feature must supply durable slide IDs and remap board associations. Refreshing the app loses lesson state. There is no new board deletion/reordering control or explicit extra-board creation command; the navigator supports existing sibling boards and the current one-board-per-slide creation behavior.
4. **Lesson saving/export from Design Report §4.9 remains outstanding:** this phase makes boards part of the ordered in-memory lesson view. It does not save/export them. Nurassyl owns the real PDF lesson/navigation and shell integration in current TASKS.md. A future shared lesson serializer/exporter must coordinate Adiyar's board geometry/style/labels/IDs and desired undo semantics with slide content, Achmatylla's annotations and Ademi's Quiz results. Export controls and any shared-file changes need separate ownership agreement/approval. No export completion is claimed.
5. **Mode policy:** direct slide buttons intentionally open Present, matching the Design B page-strip behavior; selecting a board opens Whiteboard. Existing Present next/previous navigation remains slide-only. Quiz session lifecycle is still owned by its current module. Pinned Annotate may later collapse shell controls; its owner must keep navigation discoverable and accessible when integrating that UI behavior.
6. **Validation limits:** desktop in-app browser checks and deterministic unit/integration tests passed; broad mobile layouts, real assistive technology, real microphone/camera services and external participants were not evaluated. Long page strips use native horizontal scrolling; large-lesson performance has not been benchmarked.

## Git scope and next phase

Phase 4 changes **10 files**, **645 insertions and 5 deletions**: five existing files edited and five files added. Phase 4 production delta: **125 insertions, 4 deletions** across five files. Tests/support and approval/report artifacts account for the rest. Cumulative working-tree scope after Phases 1–4 is **29 files, 4,604 insertions and 112 deletions**, including untracked text files as additions. No dependencies were added; no files were staged, committed, pushed or merged, and no pull request was created.

Review the uncommitted diff, then coordinate the Annotate target-preview/cancellation contract with its owner before planning the adjacent-object recovery study. The next evidence phase should validate real speech and the complete recovery walkthrough with at least two people outside the group, record failures and recovery times using a predefined timing protocol, and distinguish built features from simulations in the report/demo. Saving/export remains a separate shared integration task.
