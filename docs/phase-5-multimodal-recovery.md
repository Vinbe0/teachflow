# Phase 5: controlled multimodal error recovery

Implemented and validated on **adiyar/whiteboard**, 1 December 2026 (Hong Kong). Phases 1–4 are preserved. The controlled recovery fixture and evaluation preparation are complete within Adiyar's isolated scope. **Production Annotate integration remains blocked on owner coordination and specific approval.** No participant study has been conducted.

## Delivered behavior

The opt-in fixture at `experiments/recovery/index.html` has two adjacent, clearly identified slide objects: **A: Demand rises** and **B: Supply rises**. It represents an annotation with a visible purple committed ring on its disposable object model. It does not register a new mode or replace the lesson app's Annotate implementation.

The controlled sequence addresses Raymond's requested distinction between speech and target errors:

1. Set intended object B, choose A as the wrong target and replay the known correct transcript `circle this`.
2. The UI displays the transcript, its simulated source, current choice, frozen pending target A, stable command ID and the original 1500 ms cancellation window.
3. Changing the current choice to B leaves the pending outline and action on A. No figure/object is mutated while pending.
4. Cancel. The callback is invalidated, A remains unchanged and the choice is cleared to require deliberate reselection.
5. Select B after cancellation and repeat the same command. The corrected action commits once on B. A remains unchanged.
6. An alternative post-commit path supports undo of a fixture circle, followed by reselection and correction. This is separate from cancellation.

The primary replay is **simulated speech**, with a supplied confidence of 1 as a controlled fixture value. It is not an ASR accuracy result. Direct A/B buttons provide explicit choices. Optional pointer simulation supplies timestamped gaze-like samples; it is not eye tracking. The existing speech adapter is available through an explicit microphone control, but no microphone or camera was enabled during validation.

## Implementation and preservation

`app/src/core/recovery.js` orchestrates the isolated trial using the existing `createLifecycle` controller and command normalization/confidence helpers. It does not duplicate Annotate's rendering, gaze fusion, move implementation or history. The fixture supplies a small `prepare(targetId)` adapter with synchronous validation/application and an undo callback.

- Actions capture primitive target ID, label, target revision, page ID, command ID and trial ID before the delay. Validation rechecks target identity, enabled state, label, revision and active page before mutation.
- Pending target selection remains independent of later gaze/choice changes. A second edit is rejected before its preparation callback; it cannot replace or commit the first action or extend its deadline.
- Cancellation invalidates queued work. Navigation and reset abort the old trial, dismiss suggestions, clear choices and invalidate pending actions. Returning does not revive cancelled work.
- A fresh gaze sample is required when a command selects from gaze. The isolated selector rejects missing, nonfinite, future and older-than-500-ms samples. Targets within 120 px are ranked by distance to their boxes; a difference at most 8 px between the nearest two is treated as ambiguous and asks for deliberate selection. These provisional fixture values have not been calibrated with people and do not modify Achmatylla's fusion policy.
- Once captured, a valid pending target does not expire merely because the original gaze sample ages during the cancellation window. Target/page validity is checked separately.
- Low-confidence speech asks for confirmation and freezes its proposed target before confirmation. Normalized yes/no and cancel punctuation work. Ordinary teaching speech does not discard a visible prompt. Low-confidence speech undo also needs confirmation.
- A successful local edit refreshes the current direct choice's revision so legitimate commitment does not incorrectly produce stale-target feedback. External target changes still invalidate the choice.
- Recovery success also requires that every committed wrong-object action in the trial has been undone. An earlier cancellation cannot hide a later unresolved wrong-object commit.

The only Phase 5 production edit to an existing file is owned `core/strip.js`: additive `onLifecycle(listener)` returns an unsubscribe function and supplies frozen transition snapshots after normal feedback. Observer exceptions are recorded as `observer-failed`; they cannot throw through the lifecycle and cause a pending action to execute. Existing exports and command policies remain. The main lesson app has no new observers installed in this phase.

No shared event type or `core/events.js` change was introduced. The new callback API is an optional preview contract for future owner-reviewed Annotate integration. No additional changes were applied to `main.js`, the app HTML/CSS, slides, Annotate, gaze, fusion, Quiz, hands, head or settings.

## Telemetry and measurement definitions

The isolated fixture creates its own instance of the **existing lifecycle telemetry infrastructure**. Its trace is separate from `strip.getTelemetry()` in the lesson app. It is in-memory, not uploaded or persisted. Runtime timestamps use `performance.now()`; tests inject a fake clock.

Records include normal lifecycle transitions plus `recovery-started`, `recovery-selection`, `recovery-recognized`, `recovery-wrong-preview`, `recovery-cancelled`, `recovery-reselected`, `recovery-action-committed`, `recovery-undo`, `recovery-complete` and failure/abort records. Target, page, command and trial IDs correlate the attempts. Recognition records retain source/confidence and optional recognition-session/result identities.

| Field | Definition |
| --- | --- |
| `wrongPreviewAt` | First wrong-target pending feedback request, not physical screen paint. |
| `cancellationMs` | First wrong command's processed user cancellation minus its wrong preview origin. |
| `undoMs` | First wrong command's undo minus its wrong preview origin, when used. |
| `reselectionMs` | First deliberate intended-object selection after cancellation/undo minus that cancellation/undo. |
| `totalRecoveryMs` | Successful corrected commitment minus the first wrong preview origin, including command reissue and the corrected action's 1500 ms window. |

A missing/inapplicable interval is null, not zero. Going straight to the intended object without a wrong preview is `practice-only`. A correct action while a wrong commit remains is a failure, not a recovered outcome. Navigation/reset archive an unfinished trial as aborted. Modality metadata distinguishes command source and selection source; cancellation modality is recorded by the facilitator in the manual form. The trace is bounded to 1000 events and 50 previous trial summaries, and IDs reset on reload. Save records per attempt.

The UI shows trial ID metadata through the JSON export and a timing/outcome summary through **Timing and local records**. The JSON object's content and arithmetic are tested. **Browser download completion is unverified:** the in-app automation timed out waiting for the Blob download event, including a bounded retry. No console error appeared, but that does not establish that a file was saved. Before participant trials, verify export in the intended browser or use the documented visible-summary/recording fallback and mark the raw trace unavailable.

## Annotate review and unapplied integration proposal

The remote head for `achmatylla/annotate` was checked read-only and matched **194d769599f05a4ca2e4b3c3bd145e77f77486f1**. No fetch, checkout or merge was used. The GitHub connector could not access this repository, so the head check used `git ls-remote`. Review covered that branch's Annotate/fusion interfaces and the existing Phase 1/4 integration notes; earlier full audits were not repeated.

The branch already captures a primitive mark target in its closure and supports annotation undo. It does not expose target IDs/validators to the shell, freezes no separate pending outline, and retains its private two-step move source after global cancel. The older current-branch Annotate implementation has fewer capabilities; the proposal targets the reviewed unmerged source.

`docs/phase-5-annotate-integration.patch` is **unapplied**. It proposes only:

| Proposed file | Purpose |
| --- | --- |
| Achmatylla's `app/src/modes/annotate.js` | Return existing optional `pageId`, `targetId` and `validate` fields; include recognized normalized command and target in mark labels; validate live IDs/labels/page before marks and moves; protect planned text order; paint a pending target separately from live gaze using the new owned observer; clear private move state on the existing normalized cancel command event. |
| Shared `app/styles.css` | One scoped dashed-outline rule for the pending target. |

The Annotate hunk is based on the pinned unmerged commit; the CSS hunk is based on the Phase 4 working tree. **Do not blindly apply it to the current older Annotate source.** Tests apply the exact patch to temporary source copies and load the resulting module through the current shell. Neither production file was edited. Owner review, the user's specific approval, and the repository's shared-style review are still required before application/team integration.

The proposal preserves the current shell's second-command rejection. Do not bring in the unmerged branch's older automatic-commit-on-second-command strip behavior. Its proposal tests exercise recognized speech metadata, frozen target identity while live gaze moves, cancellation/reselection/corrected mark, existing undo, missing-target validation, navigation and two-step source cancellation.

Additional owner coordination remains necessary even if this patch is accepted:

- Achmatylla must agree on sample provenance/age, ambiguity policy and validity across re-rendered or moved targets. The proposal does **not** modify the production fusion/gaze implementation or establish its real tracking accuracy.
- Preserve the selected target during low-confidence confirmation at the original recognition/pointing moment. The isolated controller does this; the production shell currently delays mode-handler preparation until confirmation. The complete shared selection-snapshot contract still needs agreement.
- Integrate the controlled fixture/adjacent-object stimulus and trial correlation into the actual lesson flow with Nurassyl if the group wants a production walkthrough. No additional main.js change is authorized by this phase.
- Confirm preview visibility when Annotate collapses shell controls and ensure cancellation remains discoverable. Branch CSS, real WebGazer calibration and assistive technology were not validated by proposal tests.

No message was sent to teammates and no owner approval is claimed. The patch and this checklist are the handoff for explicit coordination.

## Actual automated and browser validation

| Validation | Actual result |
| --- | --- |
| Full current-branch regression suite | **313 passed, 0 failed**: all 265 prior cases plus 48 new recovery/observer cases. |
| Unchanged pinned Annotate compatibility | **14 passed, 1 known failure**, deliberately retained. |
| Exact unapplied proposal against temporary pinned source copies | **5 passed, 0 failed**, separate from current production status. |
| Existing syntax checker | **18 application modules, 17 test/support modules**, passed. |
| Fixture JS and preview Python syntax | Passed separately. |
| `git diff --check` | Passed. |

The original compatibility failure is `put that there` → `cancel` → `there`: the private move source still permits a reorder in unchanged Annotate. Passing proposal tests demonstrate a candidate fix in temporary copies; they do not turn that production compatibility failure into a pass.

The final automated suite covers correct transcript/wrong target, frozen identities, cancellation at 1499 ms and queued callbacks, exactly-once correction, second-command rejection, missing/stale/invalid gaze, adjacent ties, invalid or removed targets, navigation/reset, confirmation/cancel normalization, ordinary speech, low-confidence undo, telemetry arithmetic and copies, observer errors, successful-commit feedback, and unresolved later wrong commits. Fake-clock durations are assertions about arithmetic, not participant measurements.

The targeted in-app browser walkthrough confirmed:

- Both adjacent objects and the simulation label were visible.
- With B intended, correct replayed transcript `circle this` selected A. Moving the current choice to B did not move A's pending outline. The screenshot shows both states simultaneously.
- Cancel cleared the pending outline and choice; both objects remained unchanged. Reselecting B and reissuing the command changed only B and showed **Recovery complete**.
- After the feedback correction, committed B remained a valid current choice. A stayed unchanged. Console warning/error logs were empty.
- The visible simulation summary contained nonnegative cancellation, reselection and total intervals, and total included the corrected command's 1500 ms window. These developer-run timings are not reported as usability measurements.
- A separate post-commit wrong circle was undone; A was restored, B was reselected and corrected successfully. The undo path had an undo interval and null cancellation interval.
- The later outcome-guard edge cases were validated by automated tests after the browser walkthrough. They do not change the captured normal-path feedback/layout.

Four screenshots were captured and visually inspected as external developer evidence: `phase-5-01-adjacent-objects.jpg`, `phase-5-02-frozen-wrong-preview.jpg`, `phase-5-03-cancelled.jpg`, and `phase-5-04-corrected.jpg`. These images are not included in this checkout. The temporary preview server and browser tab were closed afterward. No participant was recruited or tested and no real microphone, gaze tracker or camera was validated.

Reproduce the checks from the repository root:

```sh
node --experimental-vm-modules --test tests/*.test.mjs
node --experimental-vm-modules tests/check-syntax.mjs
node --input-type=module --check < experiments/recovery/recovery.js
python3 -B -c 'import ast,pathlib; ast.parse(pathlib.Path("experiments/recovery/serve.py").read_text())'
git diff --check
node --experimental-vm-modules --test tests/annotate-compatibility.mjs tests/annotate-speech-compatibility.mjs tests/annotate-page-compatibility.mjs
node --experimental-vm-modules --test tests/annotate-recovery-proposal.mjs
```

The unchanged supplemental command exits 1 for the known issue. Proposal checks require the pinned Git object and the system `patch` utility. No new package dependency was installed. The preview helper serves only eight allowlisted public assets from a temporary directory: automatic approval review rejected serving the repository root due to excessive exposure, and the narrower preview was approved and used successfully.

## Changed files, remaining work and final-report recommendations

| Phase 5 file | Reason |
| --- | --- |
| `app/src/core/recovery.js` (new) | Isolated command/target capture, trial orchestration, selection validity, recovery outcomes and existing-lifecycle telemetry. |
| `app/src/core/strip.js` | Owned, additive frozen-snapshot observer for future target-preview integration. |
| `experiments/recovery/index.html` (new) | Accessible adjacent-object stimulus, controls, preview and explicit simulation labels. |
| `experiments/recovery/recovery.css` (new) | Isolated current-choice, frozen-pending and committed feedback styles. |
| `experiments/recovery/recovery.js` (new) | Fixture-only annotation/undo adapter, input wiring, display, optional existing speech input and local JSON export. |
| `experiments/recovery/serve.py` (new) | Eight-asset, loopback-only preview without serving repository internals. |
| `tests/recovery.test.mjs` (new) | 48 behavior/telemetry/observer regression cases. |
| `tests/helpers/recovery.mjs` (new) | Actual-module loader and deterministic disposable target fixture. |
| `tests/helpers/annotate-branch.mjs` | Optional source override for the temporary proposal tests; existing callers retain their interfaces. |
| `tests/annotate-recovery-proposal.mjs` (new) | Five tests of the exact unapplied proposal in temporary copies. |
| `docs/phase-5-annotate-integration.patch` (new) | Concrete owner-review proposal; not applied to production. |
| `docs/phase-5-usability-protocol.md` (new) | Reproducible planned evaluation for at least two external participants. |
| `docs/recovery-trial-template.md` (new) | Blank per-attempt recording form with all required fields and modality provenance. |
| `docs/phase-5-multimodal-recovery.md` (new) | This implementation/testing/coordination report. |

Phase 5 touches **14 files**: two existing owned/test-support files edited and twelve files added. Phase 5 delta: **1,123 insertions and 3 deletions**. Cumulative Phases 1–5 working-tree scope: **41 files, 5,724 insertions and 112 deletions**, counting untracked text files as additions. All prior regression test files and teammate production files retain their Phase 4 snapshot contents; TASKS.md is untouched and remains unticked until merge. All changes remain uncommitted. No files were staged, no dependencies added, and no commit, push, merge or pull request was made.

For the final academic report, use a three-frame illustration: correct transcript with wrong frozen target, cancellation with unchanged wrong object, and deliberate corrected selection/commit. Caption it **controlled prototype with transcript replay and simulated target choice**. Explain that target error can occur independently of recognition confidence, and distinguish cancellation from post-commit undo. Include the timing definitions and the fixed window in the methods section.

The protocol and blank form are ready, but the report must leave participant outcomes/timing results unfilled until actual sessions occur. After conducting the planned sessions, report per-trial outcomes and observed problems, identify the two non-group participants anonymously, and separate simulated input from any real microphone or gaze condition. Do not claim the professor's empirical timing request or full production Annotate recovery integration is complete yet. Resolve owner approval and export-browser preflight before collecting or presenting those results.
