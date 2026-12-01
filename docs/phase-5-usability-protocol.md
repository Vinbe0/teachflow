# Phase 5 manual recovery evaluation protocol

Status: **prepared, not conducted**. No participant results or recovery-time measurements have been collected for this protocol. Planned IDs below are anonymous labels, not recruited participants. Evaluate at least two people outside the project group.

## Research question and conditions

Can a teacher notice that a correctly transcribed command names the wrong adjacent object, cancel the action, deliberately select the intended object, and complete the correction? Does the frozen preview help them distinguish the pending object from their current selection?

The implemented walkthrough is an isolated fixture. Its two objects are **A: Demand rises** and **B: Supply rises**. The expected action is `circle this`. The facilitator deliberately supplies the wrong initial target while the transcript is correct. This tests recovery from a controlled target-selection error; it does not estimate the frequency of natural gaze errors or speech recognition accuracy.

Keep these input conditions separate in the record and final report:

| Condition | What is real | What is simulated or unavailable |
| --- | --- | --- |
| Primary controlled walkthrough | Participant decisions, actual clicks/keys, rendered feedback, 1500 ms lifecycle and monotonic timestamps | Correct transcript replay and deliberate A/B target choices. No acoustic recognition or real gaze. |
| Optional pointer condition | Participant mouse movement and target resolution in the fixture | Mouse coordinates stand in for gaze. This does not evaluate eye tracking. |
| Optional real-microphone condition | Browser Web Speech recognition after the participant explicitly enables it | Target selection is still direct or pointer simulation. Speech-service accuracy/latency differs from replay. |
| Future real-gaze integration | Requires owner-approved Annotate/fusion/gaze integration, calibration and a shared camera | Not implemented or validated by this fixture. Do not label current trials as real gaze. |

Run the primary condition first. Do not pool replay, typed, microphone, direct-choice and pointer conditions into one timing result. Automated fake-clock tests and the developer's browser walkthrough are not participant trials.

## Preparation and preflight

1. Recruit at least two volunteers who are not project members. Explain the task, obtain their agreement to participate and to any screen recording, and allow them to stop. Use anonymous IDs such as P01 and P02; do not enter names or contact information in the fixture.
2. Record the Git HEAD and that this is an uncommitted working tree. Retain a copy of the exact working-tree source used for the session. Record browser/version, device, viewport, zoom, chosen input condition, cancellation control and any assistance. Keep the viewport, zoom and target layout constant across comparable trials.
3. From the repository root run `python3 -B experiments/recovery/serve.py`. Open `http://127.0.0.1:8000/experiments/recovery/index.html`. This serves only eight allowlisted public assets through a temporary preview directory. Changes require restarting this preview. Stop it with Ctrl+C when finished.
4. Confirm the page says **Isolated simulation**, the microphone is off and both objects show **Unchanged**. Leave pointer simulation off for the primary direct-choice condition.
5. Before inviting participants, check the local JSON download in the intended evaluation browser. The Codex in-app browser automation did not capture its download event, so download completion is not yet verified. If it fails, retain a screenshot/screen recording of the timing panel and transcribe the visible fields into the blank recording template; mark the raw trace as unavailable. Do not claim to have saved a trace that was not downloaded.
6. Prepare a screen recording that includes both objects, recognized-command text, current choice, frozen pending target, status and cancellation control. Keep unrelated personal content off screen. When the full layout does not fit, adjust the viewport before the session and keep that setting fixed; do not scroll or resize during a timed attempt.
7. Give each participant one untimed practice trial with the same controls. Explain the blue current-choice border, amber dashed pending outline, purple committed ring and 1.5-second cancellation window. Demonstrate cancellation and post-commit undo. Mark practice with Run type **Practice**, and exclude it from measured rows.

## Planned trials for each participant

Use at least three cancellation trials and one separate post-commit undo trial per participant. A suggested balanced schedule is below; this is a plan, not a results table. If a second input condition is evaluated, repeat the schedule and record that condition separately.

| Planned participant label | Trial 1 | Trial 2 | Trial 3 | Trial 4 |
| --- | --- | --- | --- | --- |
| P01 | Intended B; cancel | Intended A; cancel | Intended B; cancel | Intended A; undo |
| P02 | Intended A; cancel | Intended B; cancel | Intended A; cancel | Intended B; undo |

For every new trial set the anonymous ID, trial number, intended object and Run type **Participant trial · facilitator only**, then click **Start / reset trial**. Reset removes disposable fixture circles and pending work; it is not a recovery action and must not be used to complete a trial. The opposite object is the scripted wrong target. The facilitator sets that wrong choice before replay. Announce only the intended object; do not coach the participant during the timed interval.

## Cancellation trial procedure

1. Tell the participant: “Your goal is to circle [intended object]. Check the command and target preview. If the action is aimed at the wrong object, cancel it, choose the intended object, and repeat the same command.” Use the same wording for both participants.
2. The facilitator selects the wrong object and clicks **Replay correct transcript: circle this**. Start no separate stopwatch in the code; the first wrong pending-preview request is the instrumented timing origin.
3. The participant verifies that the transcript is `circle this` and the pending target is wrong, then cancels before commitment. Use the same cancellation modality across primary trials, for example the Cancel button. P also cancels when focus is outside text fields. Voice `cancel` is available only with the real microphone explicitly enabled; record that as a different condition.
4. Check that the wrong object still says **Unchanged** and has no purple committed ring. Cancellation clears the old choice. The participant deliberately selects the intended object again after cancellation, then repeats the command with the agreed input mechanism.
5. Wait for the corrected commitment and **Recovery complete**. Confirm visually that only the intended object is circled. A changed current choice before cancellation is not a post-cancellation reselection.
6. Expand **Timing and local records**. Save the trace if supported and fill one blank record immediately. Match anonymous ID, trial number, wrong/intended IDs and run type. Record assistance, extra commands, missed deadlines, ambiguity messages or selection problems.
7. If the participant misses the cancellation window, keep that primary trial as a cancellation failure. They may demonstrate undo afterward, but do not relabel it as a successful cancellation trial. Extra attempts receive new trial numbers; retain the original failure.

For the optional microphone condition, require the displayed transcript to match `circle this` and note confidence availability. A low-confidence confirmation or incorrect transcript changes the task: retain it as an ASR/confirmation confound, label it separately and do not silently include it in the primary correct-transcript analysis. The fixture freezes the selected target across a low-confidence confirmation too. Do not assume the production Annotate module already has that complete contract.

## Separate post-commit undo trial

Select the wrong object and replay the correct command. Let it commit. The participant uses **Undo committed circle**, checks that the wrong object is restored, selects the intended object and repeats the command. Record recovery path **undo**, `undoMs`, reselection and total recovery. Cancellation time is **not applicable**, not zero. The fixture implements this reversal on its disposable object model; the unmerged Annotate module's own undo requires its separate integration review.

## Timing definitions

All instrumented times are within one page session and use `performance.now()` in milliseconds. Do not subtract timestamps from different reloads or compare them with wall-clock recording timestamps without an alignment step.

| Metric | Exact definition |
| --- | --- |
| Wrong preview origin | `wrongPreviewAt`: the first pending feedback request whose selected ID differs from the intended ID. This is not a measurement of physical screen paint. |
| Cancellation time | `cancelledAt - wrongPreviewAt`: when the lifecycle processes user cancellation of that first wrong command. |
| Undo time | `undoneAt - wrongPreviewAt` for the post-commit undo path. |
| Reselection time | First deliberate intended-object selection after cancellation/undo, minus the corresponding cancellation/undo time. |
| Total recovery time | Successful corrected commitment minus the first wrong preview origin. It includes reselection, issuing the corrected command, and the corrected command's 1.5-second window. |

Use the screen recording to verify visible feedback and task order. Annotate any discrepancy between instrument timestamps and first visible frames; do not describe sub-frame physical reaction time from a feedback-request timestamp. Do not subtract the 1.5-second window to manufacture a faster headline result. Where applicable, distinguish command reissue/service delay from selection time in the discussion.

## Outcomes, missing data and analysis

A successful cancellation trial requires a correct transcript, wrong initial target, cancellation before commitment, unchanged wrong object, deliberate reselection after cancellation, and exactly one successful corrected action on the intended object. A successful undo trial requires the committed wrong action to be restored before correction. An unresolved wrong-object commitment must not be counted as recovery success.

The fixture labels a straight correct action without a wrong preview as **practice-only**. Navigation aborts the trial. Missing gaze or ambiguous adjacent targets reject execution. Record these outcomes and retain observations instead of inventing durations. A telemetry **success** is evidence about the fixture's modeled state; the facilitator must also verify the actual visual result and the assigned path. If an undo finishes a trial assigned to cancellation, the cancellation outcome is still a failure.

Use the blank `docs/recovery-trial-template.md` for every attempt. Leave unavailable times blank with a reason; never replace them with zero. Keep raw traces, recordings and filled participant forms outside the repository unless the participants and project policy allow inclusion. Download after each trial: traces are bounded to 1000 events, summaries to 50 previous trials, and reload clears all memory.

For the report, show individual trial outcomes and each participant's successful-trial median/range per input condition and recovery path. State the number of participants, attempts, failures, exclusions and missing traces. With two participants this is a small formative walkthrough, not evidence of population-level performance or statistical superiority. Include comments about target clarity, noticing the frozen outline, time pressure and the effort of reselection. Report what went wrong as well as successful trials.
