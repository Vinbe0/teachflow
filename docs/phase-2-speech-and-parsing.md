# Phase 2 — Speech recognition and intelligent command parsing

Validated on 2026-12-01, on `adiyar/whiteboard`, based on HEAD
`db57b22bef47e161c8b535589147f61325952a14`. Phase 1's uncommitted work is preserved.
No commits, pushes, merges, branch switches, or pull requests were made.
This document records implementation and verification, not measured recognition accuracy
or participant performance. The Phase 1 report remains historical evidence in
[phase-1-command-lifecycle.md](phase-1-command-lifecycle.md).

## Implemented behavior

### Recognition sessions

- `supported()`, `start()`, and `stop()` retain their existing signatures. Additive exports
  are `pause()`, `resume()`, `getStatus()`, `MAX_RESTARTS`, and `SESSION_TIMEOUT_MS`.
- States are `idle`, `starting`, `listening`, `paused`, `stopping`, `stopped`,
  `restarting`, `unavailable`, and `error`. Starting does not claim listening until
  the recognizer's `start` event arrives. The microphone is reported stopped only
  after `end`, or when there was no recognition session to stop.
- One recognizer instance exists per session. Old callbacks are guarded by session
  identity. An explicit start is idempotent and cannot create a competing instance
  while another instance is starting or shutting down.
- Unexpected end, network failure, and no-speech may trigger at most three automatic
  restarts per explicit start, after 250, 500, and 1000 ms. Successful `start` events
  do not replenish the budget. A fresh explicit start after termination resets it.
- Permission/service denial, capture failure, interruption/aborted, unsupported language,
  unknown errors, constructor failures, and synchronous start failures require an
  explicit retry. Missing start/end events have a 10-second watchdog; a shutdown
  timeout does not falsely claim the browser released the microphone.
- Stop invalidates results immediately, cancels restart timers, and requests `abort()`
  to discard buffered speech, with `stop()` as a compatibility fallback. Late callbacks
  cannot execute commands. Leaving the document also requests shutdown.
- Pause keeps the recognizer/microphone on. Only start/resume/stop/cancel control phrases
  remain eligible; ordinary command processing and interim feedback are suppressed.
  Unfinished utterances crossing pause/resume are discarded. Results already observed
  while paused cannot replay on resume. Removed interim indices can be reused.
- Fully stopped recognition cannot hear a spoken wake command. Use the Mic button or
  type `start listening` / `resume listening`. `pause listening` is the control for
  retaining a voice resume path. Speech disabled in Settings must be enabled there first.
- Stopping or pausing recognition does not cancel an already accepted pending edit.
  Its existing 1.5-second lifecycle continues. Use cancel / P / open palm to cancel it.

### Result identity and timing

- Iterate from `event.resultIndex` through every changed result. Multiple final results
  in the same event are delivered in order. Invalid result indices are ignored.
- Final-result deduplication uses session plus result index, not transcript text or
  a time-based debounce. Repeating the same text at another index or in another
  session is intentional input and remains eligible. Final results are immutable
  under the Web Speech API contract.
- Each final carries `sessionId`, `resultId`, and `resultIndex`. A result ID is
  `speech-N:index`, local to this page load.
- Per-result word observations retain only matching-prefix timestamps across interim
  revisions. Removed hypotheses, pauses, stops, and new sessions clear stale timing.
  Timestamps use `performance.now()` and represent when tokens first appeared in
  recognition output. They are not acoustic word boundaries or measured ASR latency.
- If an earlier final in one event stops recognition, later finals in that event are
  discarded immediately.

### Command decisions and confidence

- Existing `register()`, `find()`, `examples()`, `normalise()`, and `confirmation()`
  remain available. `plan()` adds a decision-only layer; mode handlers still execute
  in the shell and edits still use the Phase 1 lifecycle.
- ASR confidence is accepted only as a finite number in [0, 1]. Missing, nonnumeric,
  infinite, NaN, and out-of-range values become null. Null permits an exact registered
  command to follow its normal path; it does not establish that recognition was accurate.
- The provisional low-confidence threshold is **0.65**. An exact speech command below
  it produces `Did you mean "..."?` before running its handler. No action or cancellation
  timer begins until acceptance. This threshold is an engineering default, not an
  empirically calibrated accuracy boundary. Zero is a valid low-confidence estimate.
- Explicit cancellation and stop/pause/resume controls bypass this confidence gate so
  recovery and microphone shutdown remain available. This is a deliberate safety bias.
- A low-confidence yes/no cannot accept or replace a live suggestion. It requests a
  clearer answer or the buttons. Typed answers, suggestion buttons, and existing Y/N
  simulation remain available. Confirmed callbacks preserve the original words/times.
- Low-confidence Quiz votes request a repeat without creating a suggestion. Fuzzy
  speech matches to Quiz yes/no also do not create suggestions. Context changes clear
  old suggestions before votes route to Quiz. The Quiz module itself is unchanged.
- Similarity suggestions remain based on Levenshtein distance against command examples.
  Their normalized text similarity is recorded separately from recognition confidence.
  Text similarity is not an ASR probability or an intent-confidence estimate.
- Unknown speech is quiet, including interim speech that is not a candidate command.
  Fuzzy speech suggestions require a plausible command-leading token and bounded
  length. Typed unknown commands retain explicit feedback. Exact command phrases
  spoken as part of teaching can still be interpreted as commands; there is no wake
  word or speaker attribution in this phase.

### Numbers and mathematical notation

- Preserve decimal points, including `.5`, `-.5`, and fractional values after symbolic
  operators; retain negative signs and canonicalize Unicode minus. Common symbolic
  operators, exponents, and factorial notation in symbolic expressions are preserved.
- Parse spaced English cardinals, tens, hundreds, thousands, millions, hyphenated tens,
  negative/minus prefixes, and digit-by-digit decimal fractions. Adjacent single words
  such as `three four five` become `3 4 5`, not 345. No expression evaluation is used.
- Existing triangle accepts `three four five` and `three and four and five`. Existing
  parabola accepts compact `graph y=x^2`, `graph y=x²`, and spaced spoken forms.
- The drawable shapes remain the fixed 3-4-5 triangle and y=x² parabola. Arbitrary graphs,
  sized shapes, geometry, and expression evaluation are not added. Unsupported math
  must not silently draw a different graph; an explicit suggestion still needs acceptance.
- This is English command normalization, not a general mathematical lexer. For example,
  commas separate spoken arguments, and number words adjoining operators without spaces
  are not a supported spoken-number grammar. No claim of arbitrary expression support.

## Changed files and ownership

| File | Phase 2 purpose |
| --- | --- |
| `app/src/input/speech.js` | Session lifecycle, bounded restart/watchdogs, changed/multiple results, identity deduplication, pause/resume, errors and status. |
| `app/src/core/commands.js` | Number/math normalization, validated ASR confidence, separate decision and similarity metadata, quiet teaching-speech rejection. |
| `app/src/core/strip.js` | Speech status/button accessibility, optional suggestion metadata, low-confidence-answer reminder, stale-session suggestion dismissal. Pending feedback priority is preserved. |
| `app/src/modes/whiteboard.js` | Only Phase 2 command patterns: compact graph notation and optional conjunctions between triangle sides. Phase 1 target/page guards remain intact. |
| `app/src/main.js` | User-approved shell integration, enumerated below. |
| `tests/helpers/app.mjs` | Injectable standard/prefixed recognition constructor, DOM attribute support, window event dispatch. Default Phase 1 behavior unchanged. |
| `tests/helpers/annotate-branch.mjs` | Optional fake recognition injection into existing pinned-branch harness. |
| `tests/helpers/speech.mjs` | Small controllable recognition double, no dependencies or microphone access. |
| `tests/speech.test.mjs` | 28 lifecycle/session/error/result regression cases, using deterministic fake time. |
| `tests/parsing.test.mjs` | 38 parsing/confidence/command integration cases. |
| `tests/annotate-speech-compatibility.mjs` | Three supplemental checks against unchanged unmerged Annotate source. |
| `docs/phase-2-main.patch` | Original approved integration proposal; the actual main.js diff is authoritative. |
| `docs/phase-2-speech-and-parsing.md` | This implementation, event contract, test evidence, and remaining risks. |

No other teammate production files were changed. No dependencies were installed.
Phase 1 lifecycle implementation, original test files, and report are preserved.

### Every Phase 2 modification to main.js

The user explicitly approved the focused Phase 2 proposal after being informed that
main.js is Nurassyl's file. Final changes stay within its described integration purposes:

| Location (current file) | Modification and purpose |
| --- | --- |
| Import, line 4 | Use additive `plan()` instead of calling `find()` directly; centralize recognition/similarity decisions in owned commands.js. |
| Global controls, lines 66–69 | Register start/pause/resume; stop returns null so asynchronous status is not overwritten with a premature Done message. |
| `startListening()`, line 72 | Respect the existing speech setting before opening the recognizer; retain a clear typed fallback. |
| `handle()` signature, line 77 | Accept optional recognition metadata; existing typed, click, keyboard, gesture, and callback calls remain valid. |
| Decision/suggestion routing, lines 80–109 | Quietly reject unrelated speech; protect low-confidence confirmation replies; preserve original pointing words when accepting; attach separate confidence/similarity/session metadata; reject second edits before preparation; request repeat for low-confidence Quiz votes. |
| Interim listener, line 140 | Filter ordinary interim teaching speech and retain strip's existing pending/suggestion protection. |
| Final listener, line 143 | Forward confidence and session/result identities that were previously dropped. |
| Mic click handler, line 165 | Toggle actual start/shutdown and allow shutdown when a session is still active after an error; remove the eager, inaccurate Listening message. |

The approved draft was refined only by filtering interim teaching speech and recognizing
an active error session in the stop-button condition. Both are necessary for the approved
quiet-rejection and accurate-control behavior. Camera wiring, mode interfaces, settings
callbacks, gesture/head routing, state/render structure, and Phase 1 edit application
and page guards retain their behavior. main.js was not otherwise refactored.

## Shared-event and API contract

No new event type and no events.js implementation/comment modification was introduced.
The following documents additive payload fields on existing events for owner review:

| Existing event | Phase 2 payload / semantics |
| --- | --- |
| `speech:interim` | Existing `text`, plus `sessionId`, `resultId`, `resultIndex`. Emitted only while processing is active. |
| `speech:final` | Existing `text`, `words:[{word,t}]`, `confidence`; confidence is now valid [0,1] or null. Add session/result identity/index. Paused sessions emit only explicit recovery/listening controls. |
| `tracking` with `source:'speech'` | `ok` true only for processing-active listening; add `state`, `requested`, `paused`, `active`, `sessionId`, `restarts`, `error`; optional `message` and `retryIn`. `active` means a start event was observed without end, not independent hardware verification. |
| `command` | Existing payload and consumer behavior retained. Ignored teaching speech emits no command event. |

`strip.askSuggestion(phrase, onYes, details?)` remains compatible with two arguments.
Its telemetry includes reason (`recognition-confidence` or `text-similarity`), separate
scores, and nullable session/result identities. Existing pending edit IDs, target/page
identities, context guards, cancellation, and bounded `performance.now()` telemetry
remain unchanged. Error/status messages cannot displace pending edit feedback; the Mic
button still updates its accessible state/title.

Owners should copy these additive field definitions into events.js's comment when a
shared contract update is authorized. This phase does not require an implementation
change in events.js, Quiz, gaze, fusion, Annotate, settings, or the HTML/CSS.

## Actual validation

Run from the repository root with Node 26 (uses its built-in test runner and VM modules):

```sh
node --experimental-vm-modules --test tests/*.test.mjs
node --experimental-vm-modules tests/check-syntax.mjs
git diff --check
```

- Current-branch suite: **118 passed, 0 failed, 0 skipped**. Includes all **52 unchanged
  Phase 1 cases** plus **66 Phase 2 cases** (28 speech and 38 parsing). No external test
  dependencies. Tests use a fake recognizer, VM DOM adapter, and deterministic fake time.
- Syntax: **16 application modules and 11 test/support modules passed**.
- Git whitespace/error check: passed.
- These counts establish behavior under the tested mocks, not cross-browser recognition
  correctness, measured latency, speech accuracy, or user study outcomes.

Supplemental unmerged-source validation is deliberately separate:

```sh
node --experimental-vm-modules --test tests/annotate-compatibility.mjs tests/annotate-speech-compatibility.mjs
```

Uses unchanged Git objects at Achmatylla's pinned Annotate commit
`194d769599f05a4ca2e4b3c3bd145e77f77486f1`; no merge, checkout, or branch file edits.
The branch tip was verified in Phase 1; this phase checks that pinned version, not a
claim about subsequent remote changes.

- **11 passed, 1 failed**: original eight passing checks remain passing; the three new
  speech checks pass (original pointing-time retention after confidence confirmation,
  cancel/second-edit protection, multiple-result navigation without replay).
- The same existing failure remains visible: `put that there` → `cancel` → `there`
  still reorders `[0,1,2]` into `[1,0,2]` because the branch's staged move source survives
  cancellation. The diagnostic command intentionally exits 1. It is not part of the
  current-branch regression glob and is not a new Phase 2 regression.

### Targeted real-browser smoke checks

Served `app/` on `http://127.0.0.1:8000` using:

```sh
python3 -B -m http.server 8000 --bind 127.0.0.1 --directory app
```

Tested with the Codex in-app browser using the actual DOM and command form:

1. `stop listening` while inactive showed Mic off; `pause listening` while inactive
   said no active microphone, without pretending to start recognition.
2. Board accepted `draw a right triangle with sides three and four and five`, showed
   Pending, then Committed, with exactly one polygon in the DOM.
3. `graph y=x^2` followed immediately by `CANCEL!` showed Cancelled, with no parabola
   present after the window elapsed.
4. `graph y = -2.5*x^2 + .5` retained the expression in explicit unsupported-command
   feedback and did not draw a graph.
5. `graph y equals x square` produced Did you mean; `YES!?` confirmed it through Pending
   to Committed. DOM inspection showed one triangle and one parabola.
6. A Present-mode suggestion was cleared on switching to Quiz. Start question → YES! →
   show results produced Yes 1, No 0 on the original slide, without consuming the vote
   as confirmation or navigating the slide.
7. Final source reload initialized successfully; typed stop listening still reported
   Mic off. Browser console inspection returned **no warning/error entries**.

The four-mode browser baseline from Phase 1 was not unnecessarily repeated. Automated
four-mode initialization/routing checks still pass on this run, including the pinned
Annotate integration. Targeted browser work covered Present, Board, and Quiz paths
changed by this phase. The browser approval service timed out once on the last reload;
its permitted single retry succeeded. There is no remaining approval blocker.

Evidence screenshots outside the source tree:
- `teachflow-phase-2-board.jpg`: committed triangle and parabola, microphone off.
- `teachflow-phase-2-quiz.jpg`: Quiz Yes 1 / No 0 after clearing the stale suggestion.

No microphone permission was granted and no real speech was recorded. Start/onstart,
permission denial, pause/resume with an active microphone, network failure, restart,
confidence, and result delivery were tested with the automated recognition double.
Actual microphone/browser-service validation and noisy-room evaluation remain outstanding.

## Remaining limitations and integration risks

1. **Known Annotate blocker remains unchanged.** Achmatylla must clear staged move
   selection on cancellation/context changes. No workaround edits or duplicate staged
   move implementation were introduced in this phase.
2. **Wrong-object recovery is not complete.** Original word times survive a confidence
   prompt and the pinned fusion test retains the original nearby object under its mocked
   history. That does not freeze a target preview: target selection still happens when
   the confirmed handler runs. Long delays, history eviction, layout changes, or gaze
   fallback can alter the selected target. The branch still omits target identity in
   its returned action metadata. Its currently passing target test is a synthetic test,
   not a real adjacent-object study.
3. **Owner coordination is required** for Annotate to return stable page/target identity,
   validity checks and a visibly frozen target preview through the shared pending lifecycle;
   for gaze/fusion to retain/reject historical observations explicitly; and for staged
   selection to honor cancellation. Those production modules were not changed.
4. **Real ASR calibration is outstanding.** Confidence scales vary between engines;
   some engines omit estimates or return zero frequently. A 0.65 threshold needs empirical
   calibration. Missing/invalid confidence allows exact commands along their existing
   path, with the Phase 1 cancel window for edits.
5. **Recognition availability is browser/service dependent.** The application cannot
   guarantee remote service/network availability or hardware shutdown if a browser never
   reports end. A watchdog reports the condition and advises using browser controls.
   At most three automatic restarts are allowed even over a long teaching session;
   after exhaustion the teacher must deliberately start again.
6. **Voice controls have an intentional tradeoff.** Pause keeps microphone recognition
   active for recovery/control phrases; stop shuts recognition down and requires the
   button or typed input to wake it. Pausing is not a privacy mute. Safety controls skip
   confidence confirmation to make stopping/cancellation easier.
7. **Shared speech/Quiz context remains explicit.** A deliberately active command
   confirmation in Quiz still interprets yes/no as confirmation, consistent with the
   existing interface. Low-confidence/fuzzy votes themselves never create that prompt;
   stale prompts are removed on context and speech-state changes. Speaker attribution
   or separate teacher/student channels would require further product/Quiz coordination.
8. **Quiet rejection is heuristic.** It reduces unrelated feedback and bounds fuzzy
   matching; it cannot infer teaching intent when an utterance exactly matches a command.
9. **Scope remains Phase 2.** Existing fixed shapes, limited command grammar, keyboard/
   mouse simulations, and Phase 1 synchronous-action restrictions remain. No arbitrary
   math, Phase 3 functionality, real gaze accuracy, or report-grade recovery timing is claimed.

## Recommended next work

First review this uncommitted diff and perform a short real Chrome/microphone validation
with explicit user permission: permission allow/deny, stop/restart, processing pause,
repeated commands, service interruption, and the documented typed fallback. Collect
real recognition outcomes before tuning the threshold or reporting accuracy.

Then agree the remaining Annotate/gaze contracts with the owners. For Professor Raymond's
walkthrough, use two adjacent objects: recognize the intended command correctly while
selecting A incorrectly; show A's frozen preview and identity; cancel before commitment;
deliberately select B; repeat/confirm and commit only B. Assign a trial ID, record selection,
preview, cancellation, reselection, and commit events on `performance.now()`, and predefine
which interval is the recovery-time measure. Record success, errors, recovery steps, and
actual elapsed time during the prototype walkthrough. Keep simulated unit-test timing
separate from participant measurements. Do not call this scenario implemented or evaluated
until the owner integration and real walkthrough are complete.

## Git review summary

The cumulative Phase 1 + Phase 2 working tree contains **20 changed/created files**:
five tracked production files and fifteen untracked source/test/document files.
Tracked diff: **+575 / -91**. Including untracked text files: **+2896 / -91**.
Phase 2 touched thirteen paths described above; seven paths were added to the Phase 1
working-tree file set. These totals include the preserved Phase 1 implementation and
its tests/report, not just Phase 2. Nothing is staged or committed.
