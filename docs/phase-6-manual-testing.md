# Phase 6: Chrome manual testing on Adiyar's MacBook

Preparation is complete; **real microphone testing and participant evaluation must still be performed by Adiyar**. Existing automated tests use mocked recognition/fake timers. Phase 5 browser screenshots use transcript replay and simulated target choices. None of those results establish real speech/gaze accuracy or participant recovery time.

## Launch both applications

Use two Terminal tabs/windows. These ports are intentionally different so both servers can run together. No npm installation or build is required.

**Terminal 1 — main TeachFlow app:**

```sh
# Run from the TeachFlow repository root.
git branch --show-current
python3 -B -m http.server 8001 --bind 127.0.0.1 --directory app
```

The branch must be `adiyar/whiteboard`. Keep this terminal running. Open [main TeachFlow](http://127.0.0.1:8001/) in Chrome, or use another terminal:

```sh
open -a "Google Chrome" "http://127.0.0.1:8001/"
```

**Terminal 2 — isolated recovery prototype:**

```sh
# Run from the TeachFlow repository root.
python3 -B experiments/recovery/serve.py
```

Open [controlled recovery](http://127.0.0.1:8000/experiments/recovery/index.html), or use another terminal:

```sh
open -a "Google Chrome" "http://127.0.0.1:8000/experiments/recovery/index.html"
```

This preview serves only eight allowlisted assets through a temporary directory. It copies them when starting, so restart it after source changes. Stop either server with **Ctrl+C in its own Terminal**. Do not serve the repository root. If a port is occupied, stop the previous preview in its original terminal; do not kill an unidentified process. Keep using the exact `127.0.0.1` URLs: another hostname/port is a different origin for site settings and saved app settings.

The main app's boards/undo history and recovery records are in memory. Save evidence before reloading, closing or resetting. Do not open the HTML through `file://`.

## Enable the real microphone in the main app

1. Open the main URL in a foreground Chrome tab. Record Chrome/macOS version, the input device and environment in the blank results form. Close or stop the other TeachFlow tab's microphone; use one speech session at a time. Camera access is not needed for these voice tests.
2. In TeachFlow, open **Settings**, enable **Voice commands**, then choose **Back to lesson**. This setting can persist from an earlier session. Enabling the checkbox does not itself start recognition.
3. Click **Mic**. Permit this local site to use the microphone when Chrome asks. If blocked, use Chrome's settings under **Privacy and security → Site settings → Microphone** to choose the correct device and repair this site's permission. Chrome's permission options vary by version/management. [Google's microphone instructions](https://support.google.com/chrome/answer/2693767?hl=en) describe these controls.
4. If macOS asks, grant Chrome access. To review it later, use **Apple menu → System Settings → Privacy & Security → Microphone**, and enable Google Chrome. Relaunch Chrome if the system requests it, then reopen the main URL. [Apple's microphone permission guide](https://support.apple.com/en-hk/guide/mac-help/mchl7fa8e3cc/mac) describes the OS permission.
5. Wait for **Listening** and the **Stop mic** button. A permission grant alone does not prove that speech recognition started. If it stays Starting, becomes Unavailable, or reports an error, record the exact message; do not mark the microphone test as passed.
6. Say **“whiteboard mode”** clearly, once. Then say **“draw a circle with radius two”**. Wait for a pending preview, the roughly 1.5-second window and commitment. Confirm exactly one circle with radius 2. If a confidence prompt appears, answer clearly or use its buttons and record that extra step.
7. Compare what you actually said, the visible transcript/command, selected action and resulting figure. Record every failed attempt and retry. A working microphone indicator without a recognized command is not a speech-command pass.
8. Say **“pause listening”**. Verify **Paused — mic on**. Say an ordinary edit command: it should not create a figure. Say **“resume listening”**, wait for Listening, and repeat the edit. Pause suspends command processing; it does not shut down microphone capture.
9. Say **“stop listening”** and wait for **Mic off**. Say a drawing command; it should have no effect. A fully stopped microphone cannot hear “start listening”: restart using **Mic**, or type **start listening** and press Run. Repeat stop/start a few times and check for duplicate figures or stale transcripts.
10. If Chrome ends a session naturally, observe whether recognition reconnects without replaying old commands. Automatic restarts are bounded to three per manual start. Record a naturally observed end/restart, or mark **not observed**; do not force an event in DevTools and call it real microphone evidence.
11. Finish with **stop listening** or Stop mic, and confirm shutdown. Site permissions for the recovery origin on port 8000 are separate. The recovery fixture's mic button is optional and does not use the main app's Settings drawer.

If the service fails, check microphone mute/device selection and site/OS permissions, then stop and retry explicitly. The app uses the browser's speech service; permission access does not guarantee that service/network recognition is available. Record permission denial, network/service errors or unsupported recognition honestly. Typed commands should remain usable. Do not repeatedly change system settings during participant trials.

## Concise functional checklist

Run each action serially and wait for commitment unless testing pending behavior. Follow-ups apply to the **last figure**. Start with typed commands to check the UI, then repeat the voice-relevant cases with the actual microphone. Keep those result rows separate.

| ID | Action | Expected result |
| --- | --- | --- |
| M01 | Open Present, Annotate, Quiz and Board using the rail; return to Board. | Each mode opens with usable controls and a page strip. This does not validate real hand/head/gaze recognition. |
| M02 | With Listening active, explain supply/demand in ordinary sentences without uttering exact command phrases. Record the passage and duration. | No figure, navigation or Quiz response is triggered. Any false trigger is recorded. Quoting an exact command can intentionally trigger it. |
| M03 | Perform the microphone start, pause, resume, stop and manual restart sequence above. | Paused processing and actual microphone shutdown are visibly distinguished; no stale command executes. |
| M04 | `draw a circle with radius 2`, then `draw a circle with radius two point five`. | Two separate correctly sized circles, one per accepted command. |
| M05 | `draw a rectangle 4 by 3`. | Rectangle proportions reflect width 4 and height 3. |
| M06 | `draw a right triangle with sides 3 4 5`, then `label the hypotenuse`. | Right-triangle proportions and label 5 on the hypotenuse. |
| M07 | `graph y equals 2x plus 1`; then `graph y equals negative two x plus three`. | Correct slopes/intercepts, axes, scales and clipping; no loss of minus sign. |
| M08 | `graph y equals x squared`, then `label the vertex`. Optionally type `graph y=x^2-4x+3` and label it. | Vertex (0, 0), or (2, -1) for the translated graph, with readable axes/labels. |
| M09 | On the last figure: `make it red`, `zoom out`, `zoom in`, `undo`. Wait between them. | Colour and view scale change on that figure; undo restores the preceding committed action. |
| M10 | Request a drawing, then cancel before its 1.5-second timer expires using voice cancel or P outside the command field. Wait beyond the deadline. | Cancelled feedback; no later figure appears. Record if real ASR cancellation arrived after commitment instead. |
| M11 | While an edit is visibly pending, issue a second edit. | Second edit is rejected, first is neither replaced nor automatically committed. If the second arrives after commitment, record the timing confound. |
| M12 | Populate a board, `back to slides`, go to another slide and create/populate its board. Use `go to board page 1`, `go to board page`, and page buttons. | Correct lesson order/highlight; existing boards reopen without duplicates; figures, labels, colours, zoom and undo survive; back returns to the originating slide. |
| M13 | Start a pending edit, then select a different page or mode and return. | Pending work is cancelled and never applied on either page. |
| M14 | Try radius `-2`, rectangle `0 by 3`, triangle `3 4 6`, or `graph y=sin(x)`. Try a vertex label after a circle. | Clear invalid/incompatible feedback without board/history mutation. |
| M15 | In Board mode type `graph y equals x square` to obtain a similarity suggestion. Try No; repeat and use `YES!`. If genuine low ASR confidence occurs during microphone testing, test that prompt separately. | No dismisses; Yes begins one pending edit. Typed similarity is not evidence of a low-confidence ASR result. If real ASR never produces a low-confidence prompt, record **not observed**, not pass. |
| M16 | Leave a suggestion, switch to Quiz, `start question`, then answer yes once and show results. | Stale suggestion does not consume the Quiz answer; one accepted vote is counted. If low-confidence speech asks for repetition, record it. |
| M17 | Say the same valid drawing command twice, waiting for each commit; observe a natural session restart if it occurs. | Intentional repeats work; a single recognized final result does not replay or create duplicates. |

**P/Y/N and arrow-key simulations require focus outside the command input.** Type commands in the field; click the stage before testing P. The main app has no dedicated Cancel button; the isolated recovery fixture does. Immediate slide navigation remains through Present's `next slide`/`go back`; selecting a slide button opens Present. Board-number commands use displayed stable Board IDs, not lesson-order ordinal positions.

Low-confidence testing must not be manufactured by calling a typed typo “speech.” The automated tests cover confidence values and confirmation routing. A real ASR prompt is a separate observation; confidence availability and the provisional 0.65 threshold require real evidence.

The main strip does not display a numeric confidence or prompt reason. For an optional **preflight diagnostic outside participant trials**, open Chrome's JavaScript console in the main app tab and read the latest suggestion record without changing state:

```js
(await import('/src/core/strip.js')).getTelemetry()
  .filter(e => e.event === 'suggestion-shown').at(-1)
```

Record the actual `reason` and `recognitionConfidence`. `recognition-confidence` identifies the ASR-confidence path; `text-similarity` identifies a text-match suggestion even if its input was spoken. If no record/score is available, write unavailable or reason unknown. Do not infer a confidence value from the presence of a prompt. Close DevTools before participant trials so the planned viewport remains fixed.

## Recovery export preflight and fallback

Before participants, leave the main microphone off. In the recovery URL use ID **DEMO**, Run type **Simulation**, intended B, and start/reset. Select A, replay `circle this`, cancel within the window, select B again and replay; wait for **Recovery complete**.

1. Expand **Timing and local records**. Confirm run kind/ID/trial, wrong A/intended B, successful outcome and non-null cancellation/reselection/total times for this successful cancellation path.
2. Click **Download local telemetry JSON**. Check for a newly saved `teachflow-recovery-record.json` in your download location; repeated downloads can add a suffix. Open the actual file and confirm its trial data matches the current run, not a previous file.
3. The JSON should contain `schemaVersion`, `clock: performance.now()`, `currentTrial`, `previousTrials` and `events`. Check wrong/corrected command IDs, target IDs and matching trial IDs on cancelled/committed events. The UI summary should match its intervals.
4. If no file is saved, record **download unavailable**. Capture the expanded timing panel and screen recording before reset, copy its actual visible values into the trial form, and mark raw trace/any unavailable IDs as missing. Null/inapplicable values stay missing; never substitute zero. The visible summary fallback was checked against actual exported JSON in an automated test, but a file save remains a Chrome preflight observation.
5. Save or transcribe every attempt before reload/reset. Timestamps reset on reload; traces are bounded. Do not use developer simulation durations as participant results.

## Participant sessions and timing

Use the existing [Phase 5 protocol](phase-5-usability-protocol.md) and [per-trial form](recovery-trial-template.md). Recruit at least two people outside the group, obtain their agreement to the task/recording, and give one untimed practice. Then run the planned three cancellation trials plus one separate undo trial per person, alternating intended A/B as documented. Set the correct anonymous ID, trial number and **Participant trial** run type before each attempt. Keep input/cancellation modality, viewport and instructions constant across comparable trials.

The facilitator selects the wrong object and replays the known correct transcript. The participant cancels, deliberately reselects the intended object **after cancellation**, and repeats the command. Check the wrong object remains unchanged and only the intended object commits. Preserve missed cancellation deadlines as failures; undo can demonstrate later recovery but cannot convert a failed cancellation trial into a successful cancellation trial. Record assistance and extra attempts.

| Measurement | Collect from the same trial/session |
| --- | --- |
| Cancellation time | `cancelledAt - wrongPreviewAt` |
| Reselection time | `reselectedAt - cancelledAt`, or minus `undoneAt` on the undo path |
| Total recovery time | `correctedAt - wrongPreviewAt`; includes reissue and the corrected action's 1.5-second window |
| Task success | Correct transcript, initial wrong target, required cancel/undo path, wrong object unchanged/restored, deliberate reselection and successful intended-only commitment |

These are feedback-request/event timestamps, not physical screen-paint reaction times. Verify sequence against the recording and identify any visible-frame discrepancy. Do not combine clocks across reloads. Report separate cancellation versus undo paths and separate replay, typed and real-microphone conditions. Real gaze is not available in this fixture. The controller and its fixtures do not prove production Annotate recovery is integrated.

Use [Phase 6 results template](phase-6-results-template.md) for microphone/functional session results and the final evidence summary. No results should be entered until observed.
