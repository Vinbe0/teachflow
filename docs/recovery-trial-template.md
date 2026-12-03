# Recovery trial recording template

**Blank form. No participant results have been entered.** Copy one form per attempt. Keep simulation/practice separate from actual participant trials. Leave unavailable measurements blank and explain why; do not enter zero for missing or inapplicable data.

| Field | Recorded value |
| --- | --- |
| Anonymous participant identifier | |
| Trial number | |
| Run type: simulation / practice / participant | |
| Date and facilitator | |
| Browser/version, device, viewport and zoom | |
| Source revision and working-tree snapshot identifier | |
| Input modality: transcript replay / typed / real microphone | |
| Selection modality: direct A/B / mouse-as-gaze simulation / owner-integrated real gaze | |
| Cancellation modality: button / P key / voice | |
| Recognized transcript and confidence, if available | |
| Wrong target ID and label | |
| Intended target ID and label | |
| Assigned path: cancel / post-commit undo | |
| Actual recovery path | |
| Cancellation time (ms) | |
| Reselection time (ms) | |
| Total recovery time (ms) | |
| Undo time (ms), if applicable | |
| Wrong object visually unchanged/restored? | |
| Intended object successfully changed? | |
| Success / failure / aborted / confounded, with reason | |
| Trial ID, page ID, wrong and corrected command IDs (if trace available) | |
| Raw trace filename, or reason unavailable | |
| Screen recording filename and relevant frame/time range | |
| Assistance, retries, extra commands or missed cancellation deadline | |
| Observations and participant comments | |
| Missing data or protocol deviations | |

Timing definitions: cancellation is wrong preview request → user cancellation; reselection is cancellation/undo → first deliberate intended-object selection; total recovery is wrong preview request → successful corrected commitment, including its 1.5-second pending window. These are instrument-request times, not measured screen-paint times. See `phase-5-usability-protocol.md` for the complete procedure.

For a failed cancellation followed by successful undo, record cancellation failure and the actual undo path separately. For simulated inputs, label the simulation even when an actual participant operated the controls. Do not describe a pointer condition as real eye tracking.
