# TeachFlow

A browser app that lets a teacher run a lesson with voice, hand gestures, head movements and gaze, using only the laptop's webcam and microphone. Group project for CS3483 Multimodal Interface Design, City University of Hong Kong.

## What is in this repo

| Folder | What it is |
| --- | --- |
| `app/` | The real app we are building now (Design B, the single stage). Plain HTML, CSS and ES modules, no build step. |
| `prototypes/` | The two clickable prototypes from the design report, `design-a.html` and `design-b.html`. Reference only, do not edit. |
| `docs/` | The design report (PDF) and the screenshots used in it. |
| `TASKS.md` | Who does what, with a checklist per person. |

## Run the app

Camera and microphone only work on `localhost` or HTTPS, so open the app through a local server, not by double-clicking the file.

```bash
cd app
python3 -m http.server 8000
# open http://localhost:8000 in Chrome
```

Use **Open PDF** to replace the sample lesson. Page numbers follow the original PDF even when the page strip includes boards. PDFs are read in the browser and the selected lesson lasts for the current session.

In Chrome, turn on the camera to use hand gestures or calibrate gaze. The first use downloads pinned browser library and model assets. The Mic button uses the browser's speech recognition when available. These keyboard and mouse controls are also available:

| Real input | Stand-in |
| --- | --- |
| Swipe left / right | Right / left arrow key |
| Open palm (cancel) | `P` |
| Pinch (confirm a "Did you mean" suggestion) | `C` |
| Nod / shake | `Y` / `N` |
| Gaze | Mouse pointer |
| Speech | Type in the command field, or press Mic in Chrome |

### Tests

Node 22 or newer, no install needed:

```bash
npm test
```

This runs `node --experimental-vm-modules --test tests/*.test.mjs`. The flag is required: the tests load the app's modules in a sandbox, and plain `node --test` stops at the first one. `npm run check` checks every module's syntax.

### Webcam swipes

In Present or Annotate, turn on the camera and raise your hand until your wrist and fingers are visible in the preview. Swipe horizontally. A left swipe advances one slide and a right swipe goes back one slide.

TeachFlow uses wrist movement to recognize a swipe. If your hand is low or partly out of frame, MediaPipe can lose track of it and the slide may stay put. Raising the hand restored swipe detection during the webcam test.

**Possible extension.** A finger-only swipe could use the index fingertip's sideways movement relative to the palm while the wrist stays still. This is a proposal. It still depends on the tracker seeing enough of the hand to locate the fingertip and palm, so fingertips alone at the edge of the frame would be unreliable.

## How the code is split

Inputs never call modes directly. Every recogniser writes events into a shared log (`src/core/events.js`), and the app reacts to those events. That way four people can work in parallel without touching each other's files.

```
input/hands.js  ─┐
input/head.js   ─┤                      ┌─ modes/present.js
input/gaze.js   ─┼─► core/events.js ─► main.js ─► core/commands.js ─┼─ modes/annotate.js
input/speech.js ─┘        ▲                    │                    ├─ modes/quiz.js
                          └── core/fusion.js ◄─┘                    └─ modes/whiteboard.js
                                                      core/strip.js (feedback, cancel window)
```

| Member | Owns | Files |
| --- | --- | --- |
| Nurassyl Mauletkali | Present mode, hand gestures, slide viewer, integration | `main.js`, `core/slides.js`, `modes/present.js`, `input/hands.js` |
| Achmatylla Nassimi | Annotate mode, gaze and calibration, gaze + speech fusion | `modes/annotate.js`, `input/gaze.js`, `core/fusion.js` |
| Ademi Orynbek | Quiz mode, head gestures, settings | `modes/quiz.js`, `input/head.js`, `ui/settings.js` |
| Adiyar Malik-Aidar | Voice Whiteboard, speech, command parsing, on-screen feedback | `modes/whiteboard.js`, `input/speech.js`, `core/commands.js`, `core/strip.js` |

`core/events.js` and `index.html` are shared. Changes there need a review from everyone.

Each file starts with a comment that says who owns it and what is left to do (`TODO(name)`). The full list is in [TASKS.md](TASKS.md).

## Working together

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: one branch per task, a pull request into `main`, one review from another member before merging.
