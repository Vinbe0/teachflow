# Phase 1: command lifecycle and recovery foundation

Owner: Adiyar Malik-Aidar. Implemented on `adiyar/whiteboard`, starting at
`db57b22`. No branches were merged. The user explicitly approved the proposed
`main.js` integration patch before that teammate-owned file was modified.

## Scope and status

The pending-command foundation is implemented and integrated with the shell.
The existing 1500 ms cancellation window, command form, mode buttons, speech
events, keyboard gestures and mouse-gaze simulation remain available.

The full wrong-object recovery interface is **not complete**: Annotate does not
yet expose its selected target ID, there is no frozen target outline, and no
participant recovery times have been collected. These require the coordination
described below. Speech recognition accuracy and lifecycle repairs are outside
this phase; `input/speech.js` was not changed.

## State and execution contract

`core/lifecycle.js` is a DOM-independent controller owned by Adiyar. Its clock
and timer functions can be injected for deterministic tests. `core/strip.js`
adapts the controller to the existing feedback elements.

```text
idle / committed / cancelled / failed
                  -> pending
                  -> committing -> committed
                               \-> failed
pending -> cancelled             (user or context change)
pending -> failed                (validation failure)
```

- Only one edit can be pending or committing. A second edit is rejected visibly;
  it is neither queued nor used to confirm or replace the first. The shell checks
  this before invoking the second edit's preparation handler.
- A pending action waits 1500 ms. Browser timer throttling can delay commitment;
  the timer is not an assertion of exact wall-clock latency.
- Cancellation invalidates the pending action object and clears its timer. A
  stale or repeated timer callback cannot invoke it later.
- Context consists of mode and page ID. Every shell render updates this context.
  Changing it cancels pending work and dismisses suggestions. Returning to the
  original context does not revive cancelled work.
- Immediately before application, the shell's live context guard and the action's
  optional validator run. The whiteboard also validates inside its own callback,
  so calling the callback outside the shell cannot redirect it to another board.
- Application is synchronous and invoked at most once per accepted pending action.
  `false`, an exception, or an unexpected Promise result produces `failed`, not
  `committed`. Declared async callbacks are rejected before invocation.
- This is not a general transaction/rollback engine. A callback that mutates
  state and then throws cannot be rolled back automatically. Action authors must
  validate before mutation. A non-async function that starts asynchronous work
  violates the contract; reporting its failure cannot stop work it already started.

`getSnapshot()` describes the last edit's lifecycle state. Ordinary slide changes
and Quiz votes remain immediate commands and do not create pending-action records.
Cancellation after commitment returns false; post-commit undo is separate work.

## Interfaces and identities

The existing exports `show`, `defer`, `cancel`, `askSuggestion`,
`answerSuggestion`, and `hasSuggestion` remain. New exports are `hasPending`,
`rejectPending`, `dismissSuggestion`, `setContext`, `fail`, `getSnapshot`,
`getTelemetry`, and `clearTelemetry`.

```js
strip.defer(label, synchronousApply, {
  mode, pageId, targetId, source,
  isCurrent, // optional synchronous live-context predicate
  validate,  // optional synchronous validator; false or throw rejects application
});
```

The controller also accepts an optional `trialId` for controlled evaluation.
The shell currently supplies mode, page ID, target ID and source, and does not
provide a trial-start UI. Legacy two-argument `defer` calls are supported, but
cannot supply identities they do not know.

| Identity | Meaning and limit |
| --- | --- |
| `command-N` | Unique accepted/failed/rejected attempt identity within this controller's browser session |
| `slide:N` | Zero-based slide index in the current static lesson; not a durable ID across imported lessons |
| `board:N` | Existing board page ID; revisiting a populated board reuses it |
| `figure-N` | Whiteboard figure identity allocated during preparation; cancelled attempts can leave gaps |
| `targetId: null` | The action did not expose an identity; this is unknown, not a guessed target |

Whiteboard action results expose `pageId`, `targetId`, and `validate` alongside
the existing `label` and `apply`. They capture the original board reference and
slide instead of dereferencing `state.board` when the timer expires.

## Suggestions and feedback

- The parser exports one normalizer and a `confirmation()` helper. `yes.`,
  `YES!`, and `no?` follow the same normalization as other commands. Decimal points
  between digits are retained; this does not add new numeric whiteboard commands.
- A suggestion is consumed once. Cancel, mode/page changes, and a different
  command dismiss it. A stale suggestion therefore cannot intercept a later Quiz
  answer. A current, visible suggestion intentionally takes priority over a vote.
- Interim speech and incidental status messages do not overwrite a pending edit
  or hide a current suggestion. Pending, cancelled, committed and failed edits
  have distinct feedback. `cancel(true)` retains its legacy silent UI behavior
  while still cancelling and recording the action.
- The shell catches preparation errors and malformed action callbacks. The
  controller catches delayed application errors. These do not silently become
  successful commands.

## Telemetry and evaluation limits

`strip.getTelemetry()` returns copies of up to 1000 in-memory records. It does
not persist or upload them. Production timestamps use `performance.now()`.
Each action transition carries its stable command, page, target, source and
optional trial identities, plus its status/reason. Rejections identify the
original pending command. Suggestion display, dismissal and answers, and context
changes, are also recorded. A reload resets the trace and ID sequences.

The `pending` record contains `previewRequestedAt` and `deadline`.
`previewRequestedAt` is the controller's timestamp when feedback is requested;
it is **not** a measurement of physical screen paint. The `t` on cancelled or
committed records is the time the controller processed that transition.

For Raymond's future evaluation, pair a known intended target with the recorded
selected target. Record a wrong preview, cancellation, reselection, and successful
commit using separate command IDs and a trial identity. Report cancellation,
reselection and total recovery time separately, and validate actual visible
timing against the walkthrough recording. Test-clock timings are never user data.
An independent selection event, actual target metadata, and trial controls still
need integration before a full empirical recovery study.

## Shared contracts and teammate coordination

No new shared event type was introduced and `core/events.js` was not modified.
The strip subscribes to the existing `mode` and `command` events. The existing
`command.ok` still means a parser match, not that an edit committed.

The action-result contract has optional additive fields:

```text
{ label, apply, pageId?, targetId?, validate? }
```

If the team later needs lifecycle events in the shared event bus, a proposed
`command:lifecycle` payload would carry `commandId`, `mode`, `pageId`, `targetId`,
`source`, `status`, `reason?`, and the original monotonic timestamp. This is a
proposal only: agree with all owners, document it in `events.js`, and avoid
replacing the transition timestamp with a later forwarding timestamp.

### Achmatylla: Annotate and fusion

Reviewed local objects for the unmerged branch at `194d769`. No merge or branch
checkout was performed.

- Keep this phase's rejection policy when reconciling `strip.js`. The unmerged
  branch automatically applies the first pending edit when another edit arrives;
  that policy conflicts with cancellable wrong-object recovery.
- Both branches reuse the last board after a slide. Keep a single implementation
  when integrating that overlapping fix.
- Both branches clear stale suggestions in the shell. Keep the normalization and
  explicit cancellation behavior here when reconciling them.
- Annotate should capture a primitive target ID and return it as `targetId`, plus
  `pageId: slide:N` and an appropriate validity check. Its current action exposes
  only a display label and callback, so its lifecycle trace truthfully contains
  `targetId: null`. Annotate's file has not been modified in this phase.
- Coordinate a frozen pending-target outline separately from the moving gaze
  highlight, adjacent-target ambiguity, and cancellation of two-step moves. The
  current branch has no two-step moves; the unmerged branch keeps that state in
  its Annotate module.

### Nurassyl: shell, navigation and hands

The approved shell integration updates context before rendering, normalizes
confirmation before routing, forwards action metadata, guards the live context,
and reports failures. Future page navigation must continue to render or call
`setContext` before any delayed application. New lesson loading needs a lesson
identity/context revision so equal slide indices in different lessons cannot
refer to the same page accidentally. Real open-palm recognition remains separate
from the preserved P-key stand-in.

Every modification to `main.js` is accounted for below. Line numbers refer to
the current Phase 1 source. Its SHA-256 is
`5b9348cc477ca07a212b6ca32a3fb5e095bf9bd51a1c96e55463960067d026f8`.
The follow-up integration verification made no further production-code changes.

| Location | Modification | Purpose |
| --- | --- | --- |
| Line 4 | Import `normalise` and `confirmation` | Normalize before suggestion/Quiz routing |
| Lines 46-49 | Add private `commandContext()` | Capture mode and current `slide:N` or `board:N` identity |
| Line 52 | Update strip context before stage rendering | Cancel pending edits and stale suggestions on page/mode changes |
| Lines 71-76 | Normalize confirmation; dismiss superseded suggestions; preserve the cancel path | Handle punctuation without consuming later Quiz answers or clearing a suggestion before cancellation acknowledges it |
| Line 84 | Reject a second edit before `cmd.run` | Prevent preparation side effects, replacement, or implicit commitment |
| Lines 85 and 109-111 | Catch preparation/application-dispatch errors | Report failure without an unhandled command exception |
| Lines 88-91 | Detect and validate action callbacks | Reject malformed or declared asynchronous callbacks |
| Lines 92-93 | Capture origin; reject a mismatched explicit page ID | Do not dispatch an action declared for another page |
| Lines 94-98 | Forward apply results; render after synchronous success | Let the lifecycle report `false` or a Promise result as failure |
| Lines 99-104 | Forward identities and validator; supply live-context guard | Recheck the destination immediately before a delayed edit |

Mode implementations, existing `ctx` methods, command registration, input event
names/payloads, camera setup, settings callbacks, rail bindings, and keyboard/mouse
startup were not refactored. Immediate navigation and Quiz voting retain their
existing paths. No module export was removed or renamed.

### Ademi: Quiz, head input and settings

Quiz logic is unchanged. A current suggestion intentionally takes priority over
yes/no or a nod; a dismissed or context-stale suggestion does not. The real head
recognizer, vote deduplication policy and settings remain with Ademi.

## Reproduce validation

From the repository root, with Node.js (tested here with v26.8.2):

```bash
node --experimental-vm-modules tests/check-syntax.mjs
node --experimental-vm-modules --test tests/*.test.mjs
git diff --check
```

No package installation or build step is needed. Node prints an experimental VM
modules warning because the dependency-free harness loads the browser ES modules
in isolated contexts. The tests load actual application source, using a fake
clock and minimal DOM/input stand-ins. They do not establish browser layout or
speech/gaze recognition accuracy.

Supplemental branch compatibility checks require the Git object for the pinned
Annotate commit `194d769599f05a4ca2e4b3c3bd145e77f77486f1`, whose remote head
was reverified during follow-up. They run separately because this unmerged object
may not exist in a fresh clone:

```bash
node --experimental-vm-modules --test tests/annotate-compatibility.mjs
```

The fixture reads six unchanged modules from that Git object: fusion, slides,
gaze, Annotate, calibration and settings. It uses the actual current shell,
command interpreter, lifecycle, strip and whiteboard. It does not check out,
merge, or write branch files. It does not test branch CSS, actual WebGazer camera
startup, calibration accuracy or live microphone input.

**This supplemental command currently exits 1:** eight checks pass and one
required recovery check fails. The failing check is deliberately retained as an
executable integration blocker, not skipped or counted as passing. It is outside
the current-branch regression glob above and must be run explicitly for branch
integration review.

Reproduction with the unchanged branch Annotate module:

1. Look at point 0 and say/type `put that there`, selecting a move source.
2. Say/type `cancel` before giving a destination. No strip timer exists yet, so
   global cancellation does not clear Annotate's private source state.
3. Look at point 1 and say/type `there`.
4. After the cancellation window, point order still changes to `[1, 0, 2]`.

The expected order is unchanged. The move's source-selection state needs its own
cancellation contract with Achmatylla. Do not route global cancel through undo
as a workaround: that could undo a previously committed annotation. The branch
already supports undo to abandon its move, but global cancel and open palm are
not wired to that private state. No change to that teammate-owned module is
authorized by the `main.js` approval.

To perform the browser smoke checks:

```bash
cd app
python3 -m http.server 8000
```

Open `http://localhost:8000`. Exercise all four mode buttons; graph and triangle;
cancel before commitment; issue a second edit; leave and reopen a populated
board; confirm a suggestion with punctuation; switch from a suggestion to a Quiz
answer; check console errors. P/Y/N/arrows require focus outside the command field.

The existing speech adapter still needs its own result-batching, session/error,
confidence and timing work. No camera, microphone, real gaze accuracy, or outsider
usability measurements are claimed by these tests.

## Validation recorded on 1 December 2026

- Syntax: 16 application modules and seven test/support modules parsed successfully.
- Current-branch regression/integration suite: 52 tests passed; zero failed,
  skipped or marked TODO. The five added integration tests cover existing slide
  navigation, rail bindings, settings, mocked camera wiring and input fallbacks.
- Supplemental Annotate compatibility suite: eight passed, one failed. Passing
  checks cover mode initialization, snapped selection, recolouring/undo,
  same-mode navigation cancellation, rejection policy, movement/undo and input
  guards; a diagnostic also confirms the missing target metadata. The failing
  check is cancellation of an unfinished two-step move, as described above.
- `git diff --check`: passed.
- Codex in-app browser: all four modes opened; graph commitment, second-edit
  rejection, typed and P-key cancellation, populated-board reuse, navigation
  cancellation, punctuated confirmation and stale-suggestion/Quiz isolation passed.
- The navigation destination board had zero paths/polygons after cancellation;
  the revisited original board retained its one committed graph and no triangle.
- Browser warning/error capture returned zero entries during the smoke checks.
- Follow-up browser verification also exercised Present's arrow navigation,
  settings open/close, a committed mouse-gaze `circle this` annotation, Quiz
  results, second-edit rejection, P-key cancellation, board reuse and `YES.`.
  The annotation acquired `mark-circle`; the retained board had one graph and
  zero triangles after cancellation/re-entry. Warning/error capture was empty.
- Failed/invalid action paths and interim speech were exercised by automated
  tests; real microphone and camera permissions were not requested.
