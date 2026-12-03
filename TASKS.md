# Tasks

Each person owns one mode, one recogniser and one shared part. Tick items here when they are merged into `main`.

## Nurassyl Mauletkali: Present mode, hand gestures, integration

- [ ] Hand Landmarker from MediaPipe running on the webcam stream (`input/hands.js`)
- [ ] Swipe left / right changes the slide
- [ ] Open palm held for about 0.6 s cancels the pending command
- [ ] Pinch as an optional "confirm"
- [ ] Load a real PDF lesson with pdf.js (`core/slides.js`) and mark large regions as gaze targets
- [ ] "go to slide 5"
- [ ] Integration: one shared camera stream for hands, face and gaze; keep `main` working after each merge

## Achmatylla Nassimi: Annotate mode, gaze, fusion

- [x] WebGazer.js running on the shared webcam (`input/gaze.js`)
- [x] Nine-point calibration screen: look at the dot, say "next"
- [x] Smooth the gaze samples before they are used
- [x] Snap the gaze point to the nearest large object within about 120 px (`core/fusion.js`)
- [x] "put that there": move a text block on the slide
- [x] Undo for annotations
- [x] Collapse the rail and command strip while Annotate mode is active

## Ademi Orynbek: Quiz mode, head gestures, settings

- [x] Face Landmarker from MediaPipe for nod and shake (`input/head.js`)
- [x] Nod and "yes" said together count as one answer (already roughly done, needs real testing)
- [x] Camera bubble turns amber when the face is lost
- [x] Results as a bar chart, saved with the lesson
- [x] Settings drawer: gesture sensitivity, gaze dwell time, quiz panel width, large strip text, recalibrate gaze (`ui/settings.js`)

## Adiyar Malik-Aidar: Voice Whiteboard, speech, feedback

- [ ] Restart speech recognition when the browser ends a session; "stop listening" / "start listening" (`input/speech.js`)
- [ ] Only text that matches a command runs; normal teaching speech is ignored
- [ ] Whiteboard: circle and rectangle with sizes, y = 2x + 1, "label the vertex", "make it red", "zoom out" (`modes/whiteboard.js`)
- [ ] Page strip under the stage that shows board pages between slides; "go to board page"
- [ ] Low-confidence results ask "Did you mean ...?" (`core/commands.js`, `core/strip.js`; basic version works)

## Together

- [ ] Test with at least two people who are not in the group and write down what went wrong
- [ ] Record a short demo video
- [ ] Final report: describe what was built and what was simulated
