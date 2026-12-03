# Phase 6 blank results record

**Unfilled template — no real microphone or participant results are claimed.** Copy the session and attempt sections as needed. Use Pass / Fail / Not observed / Not tested / Confounded explicitly. A blank or missing measurement is not zero.

## Session

| Field | Actual observation |
| --- | --- |
| Tester / anonymous participant ID | |
| Date and session identifier | |
| Chrome version and macOS version | |
| Device and microphone input | |
| URL / origin | |
| Source HEAD and uncommitted snapshot identifier | |
| Viewport, browser zoom, room/background conditions | |
| Input: real microphone / typed / transcript replay | |
| Selection: direct buttons / mouse-as-gaze / real gaze if separately integrated | |
| Cancellation control | |
| Run type: developer simulation / practice / participant | |
| Site and OS permission outcome | |
| Recording/evidence filename | |

## Functional checklist results

Refer to `phase-6-manual-testing.md` for the exact action/expected behavior. Each row needs actual evidence; do not fill it from automated results. Repeat rows with separate modalities rather than mixing them.

| ID | Feature | Modality | Result | Actual observation / evidence / defect |
| --- | --- | --- | --- | --- |
| M01 | Four modes and controls | | | |
| M02 | Ordinary teaching speech | | | |
| M03 | Start / pause / resume / stop / restart | | | |
| M04 | Circles, spoken decimals | | | |
| M05 | Rectangle dimensions | | | |
| M06 | Right triangle and hypotenuse label | | | |
| M07 | Linear graphs and negative coefficients | | | |
| M08 | Quadratic graph and vertex label | | | |
| M09 | Colour / zoom / undo | | | |
| M10 | Cancellation before deadline | | | |
| M11 | Second pending edit rejection | | | |
| M12 | Page strip / existing boards / state preservation | | | |
| M13 | Navigation during pending work | | | |
| M14 | Invalid/incompatible commands | | | |
| M15a | Typed similarity prompt | | | |
| M15b | Actual low-confidence ASR prompt | | | |
| M16 | Quiz answer isolation | | | |
| M17 | Repeated commands / duplicate protection | | | |
| Export | New JSON file and matching trial contents | | | |
| Fallback | Visible summary captured/transcribed if export unavailable | | | |

## Real speech attempt — copy per attempt

| Field | Actual observation |
| --- | --- |
| Attempt number / mode / page | |
| Intended spoken phrase | |
| Displayed transcript / command | |
| Confidence if actually available; otherwise unavailable | |
| State before and after | |
| Expected action / observed action | |
| Confirmation required? Answer used? | |
| Cancellation requested? Before or after commitment? | |
| Pass / Fail / Not observed / Confounded | |
| Retry count; permission/network/service error | |
| Evidence and notes | |

A microphone indicator alone does not establish recognition success. A typed command, mocked confidence value or transcript replay cannot fill a real-speech result row. A natural recognition-session end that never occurs during the session is **Not observed**.

## Participant recovery attempt — copy per attempt

Use the fuller blank `recovery-trial-template.md` when raw IDs, recordings and deviations need more space.

| Field | Actual observation |
| --- | --- |
| Participant ID and trial number | |
| Run type and input/selection/cancellation modalities | |
| Wrong target / intended target | |
| Correct transcript verified? | |
| Assigned path / actual path | |
| Cancellation time (ms), or reason unavailable | |
| Reselection time (ms), or reason unavailable | |
| Total recovery time (ms), or reason unavailable | |
| Undo time (ms), if applicable | |
| Wrong object unchanged/restored? Intended-only commit? | |
| Success / failure / aborted / confounded | |
| Trial / page / wrong-command / corrected-command IDs, if available | |
| JSON filename, or raw-trace-unavailable reason | |
| Screenshot / recording evidence | |
| Assistance, errors, comments and deviations | |

## Final observed evidence summary — fill after sessions

| Item | Actual result |
| --- | --- |
| Number of external participants | |
| Practice attempts excluded | |
| Participant attempts per condition and recovery path | |
| Successes / failures / aborted / confounded / missing data | |
| Each participant's cancellation median/range (successful cancellation trials only) | |
| Each participant's reselection median/range, separated by condition/path | |
| Each participant's total recovery median/range, separated by condition/path | |
| Real microphone findings and remaining errors | |
| JSON export outcome and fallback usage | |
| Most important usability problems and participant comments | |
| Changes recommended from actual evidence | |
| Demo/review readiness decision and unresolved issues | |

Retain failures and exclusions with reasons. With two participants, describe formative findings rather than population-level performance. Do not report a group average that mixes simulated replay, microphone, pointer selection and different recovery paths. Keep filled forms and recordings outside the repository unless inclusion is agreed and permitted.
