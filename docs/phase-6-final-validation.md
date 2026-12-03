# Phase 6: final automated validation and manual-evaluation handoff

Prepared on **1 December 2026, Hong Kong**, on **adiyar/whiteboard**. HEAD remains `db57b22bef47e161c8b535589147f61325952a14`; the Phases 1–5 implementation remains uncommitted. Phase 6 adds validation/documentation only. **Real microphone and participant evaluation are pending Adiyar's own sessions.**

## Actual validation results

| Evidence category | Actual status |
| --- | --- |
| Current-branch automated regression | **314 passed, 0 failed**: all 313 baseline cases plus one focused export-wiring regression. |
| Unchanged pinned Annotate compatibility | **14 passed, 1 known failure**; separate suite intentionally exits 1. |
| Proposed, unapplied Annotate patch | **5 passed, 0 failed** using temporary source copies, not production. |
| Application/test JavaScript syntax | **18 application modules and 18 test/support modules** parsed successfully. |
| Isolated fixture JavaScript syntax | Passed separately. |
| Recovery preview Python syntax | Passed with AST parsing, without bytecode output. |
| `git diff --check` | Passed; new Phase 6 files also checked for trailing whitespace. |
| Main launch URL/static assets | Port 8001: HTML, stylesheet and all 17 imported ES modules returned HTTP 200. |
| Recovery launch URL/static assets | Port 8000: all eight allowlisted assets returned HTTP 200. Non-allowlisted Git/TASKS/docs paths returned 404. |
| New browser/microphone/participant tests in Phase 6 | None. Phase 5 browser evidence is retained; no repeated broad browser audit was performed. |

The two local servers were running together for the launch check, then stopped. HTTP status/module availability is not browser rendering or microphone validation. A first HTTP check lacked sandbox localhost permission; the approved read-only network check succeeded. No code defect was inferred from that environment restriction.

Tests ran with the available Node runtime (v26.8.2); its existing experimental VM-modules warning is expected. All baseline files, including prior test cases, approved integration changes, TASKS.md and teammate production files, are preserved byte-for-byte. No new production-code change, dependency, staged file, commit, push, merge or pull request was made in Phase 6.

### Export verification added in this phase

`tests/recovery-export.test.mjs` loads the **actual isolated recovery UI module and its actual dependencies** with a minimal DOM, Blob/URL/anchor stand-ins and deterministic fake timers. It runs a simulation through cancellation/reselection/corrected commitment, invokes the existing Download handler and verifies:

- A JSON Blob and the expected download filename are supplied to anchor activation.
- Exported current-trial metadata is explicitly simulation, with correlated trial/page/target/command identities and cancelled/committed events.
- The timing arithmetic is correct for the artificial fake-clock schedule.
- Visible fallback values match exported intervals/outcome and target identities.
- The temporary object URL is revoked after the configured delay.

This verifies export content/wiring and fallback consistency. **It does not verify Chrome saving a downloaded file.** In Phase 5, in-app browser automation could not capture the download event. Chrome file-save verification remains a manual preflight; the documented screenshot/recording-and-transcription fallback is ready. No artificial test durations or developer-run simulation timings are presented as participant results.

## Five assigned TASKS.md requirements and design-report alignment

This is a focused acceptance mapping, not a repeat repository audit. It uses current TASKS.md and the previously extracted Design Description Report sections 4.6, 4.7, 4.9, 4.11 and 4.12.

| Assigned requirement | Implemented branch evidence | Remaining acceptance evidence |
| --- | --- | --- |
| Recognition restart; start/stop controls | `input/speech.js` session identities, changed/multiple results, bounded automatic retries, error handling, explicit stop and separate processing pause/resume; shell/strip feedback wiring. | Actual Chrome/macOS microphone, permission/service behavior and naturally occurring restarts. |
| Only command-like speech executes; ordinary teaching speech ignored | Restricted mode/global grammar, quiet speech rejection, confidence/similarity separation in `core/commands.js`; main shell retains typed routing. Aligns with §4.7. | Real teaching-speech passage, accent/noise and false-trigger observations. Exact command phrases spoken during teaching can still trigger. |
| Sized circles/rectangles, graphs, labels, colour and zoom | Whiteboard geometry/model/SVG, linear/quadratic coefficients, follow-ups and undo, with actual geometry/transform tests. Aligns with §4.9 and the §4.11 Whiteboard sequence. | Chrome voice transcription of numbers/formulas; restricted grammar and documented bounds remain. |
| Visible page strip between slides; go to board page | Existing `pages(state)` order reused; stable board IDs, direct controls, populated-board reuse, active highlighting, origin restoration and history preservation. Aligns with §4.9. | MacBook usability/keyboard check; real PDF import and durable imported-slide identities remain shared integrations. |
| Low-confidence “Did you mean...?” feedback | Valid ASR confidence below provisional 0.65 triggers confirmation; missing/invalid confidence remains unknown; typed similarity suggestions are separately labelled in telemetry; cancellation and Quiz isolation tested. Aligns with §4.6. | Real ASR confidence/prompt observations. If none occur, record not observed; do not substitute a typed typo as ASR evidence. |

All five have branch implementations. **TASKS.md checkboxes remain unticked until merge**, as required.

The report's broader behavior is only partly implemented: §4.6's real hand/head tracking, swipe confirmation and adaptive cross-modality guidance are not established by these tests. §4.9's lesson saving/export remains unimplemented shared work; the recovery JSON trace is not lesson/PDF export. The current lesson is a fixed three-slide deck and boards are in memory. §4.12's approximate one-second performance target has not been measured on real input; committed edits deliberately wait 1.5 seconds. Distinguish preview responsiveness, ASR service delay and delayed commitment in the final report.

## Manual-test materials and launch instructions

Use `docs/phase-6-manual-testing.md` for exact Terminal commands and URLs, current official Chrome/macOS permission instructions, and the M01–M17 checklist. Both apps can run together using these commands in separate Terminal windows:

```sh
# Run from the TeachFlow repository root.
python3 -B -m http.server 8001 --bind 127.0.0.1 --directory app
```

Main: `http://127.0.0.1:8001/`.

```sh
# Run from the TeachFlow repository root.
python3 -B experiments/recovery/serve.py
```

Recovery: `http://127.0.0.1:8000/experiments/recovery/index.html`.

Stop each server with Ctrl+C. The manual guide includes `open -a "Google Chrome"` commands. Keep one microphone session active at a time. In the main app enable Settings → Voice commands, then click Mic and grant site/OS permission. A stopped microphone cannot hear a start command; use Mic or type `start listening`. Pause means processing paused while the microphone remains on.

Use the existing `docs/phase-5-usability-protocol.md` rather than inventing a new study. Plan at least two non-group participants, one practice each, three cancellation trials and a separate undo trial per participant. Counterbalance intended A/B, keep conditions stable, retain failures and record all assistance. Correct transcript replay and direct/pointer target simulation must remain labelled; real gaze is not integrated. Do not merge those conditions with actual microphone results.

`docs/phase-6-results-template.md` is a blank functional/microphone and final-evidence template. `docs/recovery-trial-template.md` remains the detailed blank per-attempt form. Neither contains participant data. Cancellation time is wrong preview request → processed user cancellation; reselection is cancellation/undo → deliberate intended selection; total recovery is wrong preview request → corrected commitment, including its 1.5-second window. Verify intended-only success and the assigned recovery path visually and against the recording.

## High-priority remaining issues and review readiness

1. **Production Annotate recovery is not integrated.** The unchanged pinned module still retains a two-step move source after `put that there` → `cancel`, allowing a later `there` to reorder text. Keep its failure separate from current-branch regressions. The five passing proposal checks do not constitute an applied fix.
2. **Owner review/approval remains required.** Do not apply `docs/phase-5-annotate-integration.patch` without Achmatylla's coordination and explicit user approval for Annotate/shared-CSS changes. Its Annotate baseline is the pinned unmerged branch, not the older current module. Real gaze freshness/ambiguity, target snapshots across confidence confirmation, preview visibility and any main-app trial integration still need agreement.
3. **Real microphone evidence is missing.** Permission denial, network/service failures, formula transcription, confidence variability and cancellation arrival within 1.5 seconds can affect the demo. Have typed commands and P outside the input ready as existing alternatives; label any fallback honestly. Do not claim actual recognition reliability until the user records it.
4. **Participant evidence is missing.** Raymond's controlled illustration is available, but the empirical recovery-time request is pending actual participant walkthroughs. Complete the planned sessions and preserve failures/observations before presenting usability results.
5. **Chrome file export requires preflight.** Verify a newly saved JSON file and matching trial values. Use the expanded visible summary plus recording/form if unavailable, and state raw trace missing. Do not reload or reset before saving/transcribing; memory and event histories are bounded.
6. **Demonstration scope must be explicit.** The isolated recovery page is separate from the production lesson app. Hands/head/mouse stand-ins, the fixed deck and absent lesson save/export must be disclosed. Existing sidebar wording about stand-ins is broad; explain accurately which inputs were actually tested rather than modifying teammate-owned UI text in this phase.

The implementation is **ready for Adiyar's manual acceptance testing and focused code review**. Final demo/usability sign-off is conditional on the user's microphone test, export preflight and two external participant sessions. A future PR can review the owned implementation with the known Annotate dependency explicitly documented; it must not claim that dependency is fixed, that the study is complete or that the report's entire design is implemented. No PR was opened and no merge recommendation is implied by automated passes alone.

## Phase 6 scope and reproduce checks

New files only: `tests/recovery-export.test.mjs`, `docs/phase-6-manual-testing.md`, `docs/phase-6-results-template.md`, and this validation report. No existing file was edited. Phase 6 delta: **4 new files, 396 insertions, 0 deletions**. Cumulative working-tree scope: **45 files, 6,120 insertions and 112 deletions**, counting untracked text files as additions. All 70 baseline files were verified unchanged by SHA-256.

```sh
# Run from the TeachFlow repository root.
node --experimental-vm-modules --test tests/*.test.mjs
node --experimental-vm-modules tests/check-syntax.mjs
node --input-type=module --check < experiments/recovery/recovery.js
python3 -B -c 'import ast,pathlib; ast.parse(pathlib.Path("experiments/recovery/serve.py").read_text())'
git diff --check
node --experimental-vm-modules --test tests/annotate-compatibility.mjs tests/annotate-speech-compatibility.mjs tests/annotate-page-compatibility.mjs
node --experimental-vm-modules --test tests/annotate-recovery-proposal.mjs
```

The unchanged supplemental Annotate command is expected to exit 1 for its known failure. Proposal checks read pinned Git objects and apply the proposal to temporary copies. Filled forms/recordings and actual human measurements are future evidence, not generated by this validation.
