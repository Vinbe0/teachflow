// Builds the TeachFlow final report (draft) as a Word file.
// Run from the repo root: node report/build.js
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, ImageRun, PageBreak, TableOfContents, LevelFormat, Footer,
  PageNumber, TabStopType,
} = require('docx');

const IMG = path.join(__dirname, 'img');
const FONT = 'Calibri';
const CONTENT = 9360; // 6.5 in of text width on US Letter with 1 in margins

// ---------- inline text: **bold**, *italic*, [[placeholder]]
function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|\[\[[^\]]+\]\])/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), ...base }));
    const t = m[0];
    if (t.startsWith('**')) out.push(new TextRun({ text: t.slice(2, -2), bold: true, ...base }));
    else if (t.startsWith('[[')) out.push(new TextRun({ text: `[${t.slice(2, -2)}]`, highlight: 'yellow', ...base }));
    else out.push(new TextRun({ text: t.slice(1, -1), italics: true, ...base }));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), ...base }));
  return out;
}

const body = [];
const H1 = t => body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)] }));
const H2 = t => body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] }));
const P = t => body.push(new Paragraph({ children: runs(t), spacing: { after: 140 } }));
const B = items => items.forEach(t => body.push(new Paragraph({ numbering: { reference: 'bullets', level: 0 }, children: runs(t), spacing: { after: 60 } })));
const N = (items, ref) => items.forEach(t => body.push(new Paragraph({ numbering: { reference: ref, level: 0 }, children: runs(t), spacing: { after: 60 } })));
const BREAK = () => body.push(new Paragraph({ children: [new PageBreak()] }));

function caption(t) {
  body.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 200 },
    children: runs(t, { italics: true, size: 19, color: '404040' }) }));
}

function image(file, widthIn, cap) {
  const buf = fs.readFileSync(path.join(IMG, file));
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20); // PNG header
  const px = Math.round(widthIn * 96);
  body.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120 },
    children: [new ImageRun({ type: 'png', data: buf, transformation: { width: px, height: Math.round(px * h / w) },
      altText: { title: cap, description: cap, name: file } })] }));
  caption(cap);
}

const border = { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' };
const borders = { top: border, bottom: border, left: border, right: border };
function table(widths, rows, { header = true } = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  const scaled = widths.map(w => Math.round(w / total * CONTENT));
  scaled[scaled.length - 1] += CONTENT - scaled.reduce((a, b) => a + b, 0);
  body.push(new Table({
    width: { size: CONTENT, type: WidthType.DXA },
    columnWidths: scaled,
    rows: rows.map((row, r) => new TableRow({
      tableHeader: header && r === 0,
      cantSplit: true,
      children: row.map((cell, c) => new TableCell({
        width: { size: scaled[c], type: WidthType.DXA },
        borders,
        shading: header && r === 0 ? { fill: 'E8E8F6', type: ShadingType.CLEAR, color: 'auto' } : undefined,
        margins: { top: 60, bottom: 60, left: 100, right: 100 },
        children: String(cell).split('\n').map(line => new Paragraph({
          children: runs(line, { size: 20, bold: header && r === 0 ? true : undefined }) })),
      })),
    })),
  }));
  body.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
}

// =====================================================================================
// Title page
body.push(new Paragraph({ spacing: { before: 2400 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'TeachFlow', bold: true, size: 64 })] }));
body.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 400 }, children: [new TextRun({ text: 'Final Interface Report', size: 36 })] }));
body.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'CS3483 Multimodal Interface Design', size: 24 })] }));
body.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 600 }, children: [new TextRun({ text: 'City University of Hong Kong', size: 24 })] }));
for (const name of ['Achmatylla Nassimi', 'Nurassyl Mauletkali', 'Ademi Orynbek', 'Adiyar Malik-Aidar'])
  body.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: name, size: 24 })] }));
body.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 600 }, children: runs('[[Draft — highlighted text still needs data from the user test or a team decision]]') }));
BREAK();

body.push(new Paragraph({ children: [new TextRun({ text: 'Contents', bold: true, size: 32 })], spacing: { after: 200 } }));
body.push(new TableOfContents('Contents', { hyperlink: true, headingStyleRange: '1-2' }));
body.push(new Paragraph({ children: runs('*(In Word: right-click the contents and choose Update Field to fill in page numbers.)*', { size: 18, color: '808080' }) }));
BREAK();

// =====================================================================================
P('TeachFlow is a browser app that lets a teacher run a lesson with voice, hand gestures, head movements and gaze, using only the laptop’s built-in webcam and microphone. Our design report compared two layouts and chose the **single stage**: one screen that stays up for the whole lesson, with four modes (Present, Annotate, Quiz and Voice Whiteboard) that change what the stage does. This report describes the interface we built from that design, how it changed on the way, and why it looks and behaves the way it does.');
P('The app runs in Chrome with no installation. All camera processing happens on the teacher’s laptop. It is covered by 397 automated tests, and every screenshot in this report was taken from the working app, not from a mock-up.');

// =====================================================================================
H1('1. User community');
P('TeachFlow serves two core user groups, teachers and students, and a third group that cuts across both: people for whom a mouse and keyboard are hard to use. Building the app changed our picture of each group in a few places, which we note below.');
table([1.5, 2.2, 2.2, 2.4], [
  ['User group', 'Who they are', 'What they use', 'Main needs and constraints'],
  ['Teachers (primary)', 'School teachers and university lecturers who present from a laptop, in class or online', 'All four modes, the settings drawer and gaze calibration', 'Control the lesson without walking back to the keyboard; see what the system understood; recover quickly from mistakes. They talk all lesson, so normal speech must not trigger commands'],
  ['Students (secondary)', 'One student, or a small group, in front of the laptop camera', 'Quiz mode (nod, shake, “yes”, “no”); they watch the output of the other modes', 'A fast, quiet way to answer and a clear sign that the answer was counted; nothing to install'],
  ['Users with motor limits or fatigue', 'Teachers or students with a disability, an injury such as RSI, or tiredness after long screen time', 'Any mode, through whichever input works for them', 'Every main action reachable through at least two inputs; large targets; inputs that can be switched off or made more or less sensitive'],
]);

H2('1.1 Teachers');
P('Teachers are the people TeachFlow is built for first. Most present from slides every day, but few think of themselves as technical users, and they will not spend a lesson debugging a tool in front of a class. During a lesson they talk, watch the class, answer questions and keep track of time, and every trip back to the keyboard breaks eye contact with the students.');
P('Building the app sharpened this picture in three ways. First, teachers need to **see what the system is about to do before it does it**, not only afterwards: a correctly recognised “circle this” can still land on the wrong object if the gaze estimate is off by one bullet point (Section 4.6). Second, cancelling has to be possible with whatever input the teacher has free, including a raised open palm, so the cancel window had to be long enough to raise a hand and hold it still; the final app waits 5 seconds before an edit is applied, instead of the 1.5 seconds in the design report. Third, teachers bring their own slides, so the app had to open real PDF lessons and find the large objects on each page by itself.');

H2('1.2 Students');
P('Students become active users only in Quiz mode. Version 1 assumes one student in front of the camera, which fits a tutorial or an online lesson where every student has their own camera. Some students do not want to speak in front of others, so a nod or a head shake counts exactly like saying “yes” or “no”, and a nod and a spoken “yes” given together count once. The quiz panel shows the answer immediately so the student knows it was counted.');

H2('1.3 Users with motor limitations or fatigue');
P('For this group the key rule is that no main action depends on a single input. A user who cannot make fine hand movements can run the lesson by voice; a user whose voice is tired, or who is in a noisy room, can change slides with a swipe, cancel with an open palm, confirm with a pinch and answer with a nod. Every input can also be replaced by a keyboard key or a typed command, and each can be switched off in the settings drawer. Gesture sensitivity can be raised for users who cannot make large head movements, and the command strip text can be enlarged.');

H2('1.4 Context of use');
B([
  '**Equipment:** a standard laptop with a built-in webcam and microphone, and Chrome. No extra hardware and nothing to install.',
  '**Place:** a classroom with a projector, or a home office during an online lesson. Lighting and noise vary a lot, which affects gaze, head tracking and speech.',
  '**Position:** the teacher sits or stands close to the laptop, so the camera mostly sees one face and one raised hand.',
  '**Network:** the page and its tracking libraries load from the internet once. Speech recognition in Chrome uses an online service; all video processing stays on the laptop.',
  '**Privacy:** no video leaves the computer. Settings, gaze calibration and quiz results are kept only in the browser on that laptop.',
]);

H2('1.5 Personas');
P('**Ms. Chan** teaches maths at a secondary school, five classes a day. She keeps walking back to the laptop to change slides or sketch a graph, and wants to say “graph y equals x squared” while still facing the class. **Daniel** is a university student with a wrist injury who cannot use a trackpad for long; in online tutorials he would rather answer the lecturer’s quick checks with a nod than type in the chat.');

H2('1.6 Requirements and how the final design meets them');
table([3.2, 4.2, 1.2], [
  ['Requirement (from the design report)', 'How the final app meets it', 'Status'],
  ['R1 Every main action has at least two inputs', 'Voice, gesture, keyboard key or typed command for each main action (Table 5.1)', 'Met'],
  ['R2 Move between modes without leaving the lesson', 'One command or one rail button between any two modes; the slide stays on screen', 'Met'],
  ['R3 Always show what was heard or seen, before and after acting', 'Command strip shows the transcript, the target and a countdown; target outlined before the edit', 'Met'],
  ['R4 Any change can be cancelled or undone without the keyboard', '5-second cancel window (“cancel”, open palm); “undo” in Annotate and Whiteboard', 'Met'],
  ['R5 Normal teaching speech does not trigger commands', 'Only phrases matching the current mode’s command list run; others are ignored silently', 'Met'],
  ['R6 Gaze only chooses between large objects', 'Gaze snaps to the nearest large object within a radius that grows with the measured error', 'Met'],
  ['R7 A student can answer silently', 'Nod or shake', 'Met'],
  ['R8 Setup takes a few minutes, once per laptop', 'Camera on, then about one minute of calibration; the calibration is remembered on that laptop', 'Met'],
  ['R9 Nothing to install', 'Runs in Chrome from a local server or a website', 'Met'],
  ['R10 Each input can be switched off or tuned', 'Settings drawer: on/off per input, sensitivity, panel width, large text', 'Met'],
]);

// =====================================================================================
BREAK();
H1('2. Final structure of the interface');
P('The final TeachFlow keeps the structure we chose in the design report. There is one main screen, the **stage**, with four modes that act as states of that screen, plus a small number of overlays that open on top of it and always return to the same place. The teacher never navigates away from the lesson.');
image('00-structure.png', 6.4, 'Figure 2.1 · Screens of the final interface and how they connect');

H2('2.1 Areas of the stage');
table([1.6, 1.8, 4.6], [
  ['Area', 'Position', 'What it shows'],
  ['Top bar', 'Top edge', 'App name, the active mode written in a large label, and the Open PDF, camera and Settings buttons'],
  ['Mode rail', 'Left column', 'Four labelled mode buttons; the active one is highlighted. It shrinks to single letters in Annotate mode'],
  ['Stage', 'Centre', 'The current slide, the slide with the quiz panel, or a whiteboard page'],
  ['Page strip', 'Under the stage', 'One button per slide and per board page, in lesson order; the current page is highlighted'],
  ['Side panel', 'Right column', 'The camera picture (with an amber ring while the face is lost), example commands for the current mode and the keyboard stand-ins'],
  ['Command strip', 'Bottom edge', 'Mic button, what was heard, a status chip, “Did you mean…?” buttons, the cancel countdown bar and a command field for typing'],
]);

H2('2.2 Modes as states of the stage');
P('Switching mode changes only what the stage does; the command strip, page strip and side panel never move. **Present** shows the slide and accepts slide commands. **Annotate** adds a drawing layer on top of the same slide and turns on gaze targeting. **Quiz** places a panel beside the slide with the question state, the live tally and earlier results for that slide. **Whiteboard** inserts a board page into the lesson right after the current slide and shows it on the stage; “back to slides” returns to the slide the teacher came from, and the board stays in the page strip.');

H2('2.3 Overlays');
B([
  '**Calibration screen:** opened by “calibrate gaze” or the Recalibrate button. Nine dots, then four accuracy checks; Esc or “skip calibration” leaves it.',
  '**Settings drawer:** opened by “open settings” or the Settings button; slides over the right side so the lesson stays visible; Esc or “Back to lesson” closes it.',
  '**“Did you mean…?” prompt:** appears inside the command strip when a command is unclear; answered with “yes”/“no”, a nod, a pinch or the Yes/No buttons.',
  '**PDF file chooser:** the browser’s file dialog from Open PDF; the chosen PDF replaces the sample lesson.',
]);

H2('2.4 Moving between screens');
table([2.4, 2.4, 2.1, 1.7], [
  ['Move', 'Voice', 'Gesture', 'Click or key'],
  ['Any mode → any mode', '“present / annotate / quiz / whiteboard mode”', '—', 'Rail button'],
  ['Next / previous slide', '“next slide”, “go back”', 'Swipe left / right', 'Arrow keys'],
  ['Jump to a page', '“go to slide 5”, “go to board page”', '—', 'Page strip button'],
  ['Whiteboard → slides', '“back to slides”', '—', 'Present button'],
  ['Open / close settings', '“open settings”', '—', 'Settings button / Esc'],
  ['Start calibration', '“calibrate gaze”', '—', 'Recalibrate button'],
  ['Cancel a pending edit', '“cancel”', 'Open palm, held 0.6 s', 'P'],
  ['Accept a suggestion', '“yes”', 'Nod or pinch', 'Yes button / C'],
]);

H2('2.5 Changes since the design report');
table([2.2, 2.8, 3.6], [
  ['Planned', 'Built', 'Reason'],
  ['Separate four-step setup screen', 'Setup is spread out: turn the camera on, then “calibrate gaze” when needed', 'Teachers can start presenting at once; calibration is only needed for Annotate and is remembered per laptop [[confirm reason]]'],
  ['Camera bubble in the top-right corner of the stage', 'Camera picture in a side panel with example commands', 'Keeps the slide area free and gives the hints a fixed place [[confirm reason]]'],
  ['1.5-second cancel window', '5-second cancel window', 'Leaves time to raise a hand and hold an open palm to cancel, and to notice a wrong target'],
  ['Mode switch by gaze dwell on the rail', 'Mode switch by voice or rail button; dwell time setting stored for later', 'With a gaze error of around 124 px, the rail buttons are too small to select by gaze'],
  ['Group quiz with several faces', 'One face; a nod and a “yes” together count once', 'Not finished in time for version 1 [[confirm reason]]'],
  ['Lesson files in general', 'PDF lessons with automatic gaze targets', 'PDF is what teachers already export from their slide software'],
]);

// =====================================================================================
BREAK();
H1('3. Layout of the important screens');
P('All screenshots below come from the working app in Chrome at 1280 × 800. The mouse pointer stood in for gaze while they were taken, so the gaze outlines show exactly where the pointer was.');

H2('3.1 Present mode');
image('01-present.png', 5.0, 'Figure 3.1 · Present mode: the slide fills the stage; the page strip, side panel and command strip stay in place');
B([
  'The slide changes with a swipe, “next slide” / “go back”, “go to slide N” or the arrow keys.',
  'The large mode label in the top bar and the highlighted rail button always say which mode is active.',
  'The side panel lists example commands for the current mode, so the teacher does not have to remember them.',
]);

H2('3.2 Annotate mode');
image('02-annotate-gaze.png', 5.0, 'Figure 3.2 · Annotate mode: the rail shrinks to letters and the chart under the gaze is outlined before anything is said');
B([
  'The rail and command strip collapse to thin edges so the slide gets as much room as possible for gaze targets.',
  'A light outline follows the gaze, so the teacher sees which object “this” will refer to before speaking.',
  'Commands: “circle this”, “highlight this”, “make this blue / red / green”, “put that there”, “undo”.',
]);

H2('3.3 Quiz mode');
image('06-quiz.png', 5.0, 'Figure 3.3 · Quiz mode: the slide stays visible next to the panel with the live tally and earlier results for this slide');
B([
  '“start question” opens voting; students nod, shake, say “yes” / “no”, or press Y / N.',
  'The tally updates at once, and “show results” saves the result with the lesson.',
  '“Earlier on this slide” lists previous results, so a teacher can compare before and after an explanation.',
  'A status line reports whether head tracking is starting, searching for a face or ready.',
]);

H2('3.4 Voice Whiteboard');
image('08-whiteboard.png', 5.0, 'Figure 3.4 · Whiteboard: two graphs on one coordinate plane, with the board page inserted after slide 2 in the page strip');
B([
  'Commands follow fixed patterns: “draw a circle with radius 2”, “draw a rectangle 4 by 3”, “draw a right triangle with sides 3 4 5”, “graph y equals 2x plus 1”.',
  'Follow-ups apply to the last figure: “label the vertex”, “label the hypotenuse”, “make it red”, “zoom in / out”, “undo”.',
  'Equations share one plane with a sidebar listing them; the plane can be panned and zoomed and a point on a curve can be selected.',
]);

H2('3.5 Command strip and the “Did you mean…?” prompt');
image('07-did-you-mean.png', 5.0, 'Figure 3.5 · A misheard command (“nxt slide”) produces a question instead of a guess');
P('When a command is close to a known one but not exact, or the recogniser reports low confidence, the strip asks instead of acting. The teacher answers with “yes” or “no”, a nod, a pinch or the buttons.');

H2('3.6 Settings drawer');
image('09-settings.png', 5.0, 'Figure 3.6 · Settings drawer over the right side of the stage');
P('Each input can be switched off, and gesture sensitivity, quiz panel width and the size of the command strip text can be changed while the lesson stays visible. Settings are saved in the browser on that laptop. “Recalibrate gaze” closes the drawer and opens the calibration screen.');

H2('3.7 Gaze calibration');
image('10-calibration.png', 5.0, 'Figure 3.7 · Calibration screen: look at the dot and say “next”');
P('Nine dots appear one at a time across the screen. Saying “next” (or pressing Space) lets the teacher keep the same posture they use while teaching. Four extra points between the dots then measure the accuracy, and the app reports how many pixels off the gaze estimate is.');

// =====================================================================================
BREAK();
H1('4. Justification of the design');
P('This section explains the main design decisions with the theories, principles and guidelines from the course.');

H2('4.1 Norman’s gulfs of execution and evaluation');
P('Norman [8] describes two gaps a user must cross: the **gulf of execution** (how do I tell the system what I want?) and the **gulf of evaluation** (did it do what I wanted?). A multimodal interface makes both wider, because the recognisers are invisible. We narrowed the gulf of execution with example commands for the current mode in the side panel, a small command set with fixed patterns, and keyboard stand-ins printed on screen. We narrowed the gulf of evaluation by showing every step: the live transcript, the recognised command and its target in the strip, a dashed outline on the object that will be changed, a countdown bar, and finally the status “Committed” or “Cancelled”.');

H2('4.2 Nielsen’s usability heuristics');
table([2.4, 6.0], [
  ['Heuristic [3]', 'Where it appears in TeachFlow'],
  ['Visibility of system status', 'Command strip in every mode; camera picture with an amber ring when the face is lost; head-tracking status in the quiz panel; Mic button shows Listening / Paused / Off'],
  ['Match with the real world', 'Commands use the teacher’s own words (“next slide”, “circle this”, “graph y equals x squared”); a nod means yes and a shake means no'],
  ['User control and freedom', '5-second cancel window, “undo”, “stop listening”, Esc on every overlay, and every input can be turned off'],
  ['Consistency and standards', 'The strip, page strip and side panel never move between modes; the same cancel and undo work everywhere'],
  ['Error prevention', 'Only phrases in the current mode’s list run; edits wait before applying; a second edit is refused while one is pending; whiteboard sizes are checked before drawing'],
  ['Recognition rather than recall', 'Example commands for the current mode are always shown; rail buttons are labelled; the active mode is written in large text'],
  ['Flexibility and efficiency of use', 'The same action by voice, gesture, key or click; experienced users can type commands'],
  ['Aesthetic and minimalist design', 'The rail and strip collapse in Annotate mode; the quiz panel takes only part of the slide'],
  ['Help users recover from errors', '“Did you mean…?” instead of a guess; whiteboard errors explain the accepted pattern, for example the allowed sizes'],
  ['Help and documentation', 'Side panel hints and keyboard stand-ins on screen at all times'],
]);

H2('4.3 Shneiderman’s eight golden rules');
P('Several of Shneiderman’s rules [9] map directly onto features. **Offer informative feedback:** every command produces a visible response, and edits show their target before they happen. **Permit easy reversal of actions:** cancel before an edit is applied and undo after it. **Design dialogs to yield closure:** each command ends with a clear “Committed”, “Cancelled” or “Done” in the strip. **Prevent errors:** commands that do not fit a pattern are refused with an explanation instead of being guessed. **Keep users in control:** nothing changes on the slide without a command from the teacher, and the microphone can be paused or stopped at any time. **Reduce short-term memory load:** example commands are always visible.');

H2('4.4 Fitts’ law and the size of gaze targets');
P('Fitts’ law [10] says that the time to hit a target grows as the target gets smaller and further away. With a webcam eye tracker the “pointer” itself is imprecise: in our own test the calibration check reported an error of about 124 px. We therefore treat gaze as a coarse pointer. Annotate only targets large objects (charts, images and text blocks, not single words); the gaze point snaps to the nearest object within 120 px, and the radius grows to 1.25 times the measured error, up to 300 px, when calibration was less accurate. The rail and command strip collapse in Annotate mode to make the targets larger. We dropped gaze dwell on the rail buttons for the same reason: they are too small for webcam gaze.');

H2('4.5 Hick–Hyman law and a small command set');
P('The time to choose grows with the number of choices [11]. Each mode therefore accepts only a short list of commands, shown in the side panel, and commands follow fixed patterns that start with a verb (“draw…”, “graph…”, “label…”). This also keeps speech recognition reliable: matching a small set of patterns is much more robust than understanding free speech, and it is what lets the app ignore everything else the teacher says.');

H2('4.6 Error recovery: correct speech, wrong object');
P('Our design report showed recovery from a misrecognised command. Raymond’s feedback pointed out a harder case: the speech is recognised correctly, but gaze picks the **wrong object**, for example the bullet next to the intended one. Here a confidence check does not help, because the recogniser is sure of what it heard. The final design handles this with three pieces of feedback that are visible at the same time:');
B([
  'a **dashed amber outline** on the object the pending command will change, which stays fixed once the command is given;',
  'a **light outline** that keeps following the live gaze, so the teacher sees where they are looking now;',
  'the **command strip**, which names the target (“circle this” → Supply rises with price) and counts down the 5-second window.',
]);
P('Figure 4.1 shows the sequence with two adjacent bullets. The teacher wants to circle “Demand falls with price” but the gaze lands on the bullet above. The dashed outline and the strip show the mistake; the teacher cancels (“cancel”, an open palm or P), looks at the intended bullet and repeats the command. The wrong bullet is never changed. If the window has already passed, “undo” removes the wrong mark.');
image('03-wrong-target-pending.png', 4.4, 'Figure 4.1a · “circle this” is pending on the wrong bullet (dashed outline); the live gaze has already moved to the intended one');
image('04-cancelled.png', 4.4, 'Figure 4.1b · After “cancel”: nothing was drawn and the strip says Cancelled');
image('05-corrected.png', 4.4, 'Figure 4.1c · The command is repeated while looking at the intended bullet, which is circled');
P('**Measuring recovery time.** We measure recovery in a short prototype walkthrough with participants outside the group, using Adiyar’s controlled recovery page, which shows two adjacent objects (“Demand rises” and “Supply rises”), replays a correct “circle this” on the wrong one, and logs timestamps. Times are taken from the first wrong preview: **cancellation time** is until the cancel is processed, **reselection time** from the cancel until the intended object is chosen, and **total recovery time** until the corrected command is applied (this includes its cancel window). Each participant does three cancellation trials and one undo trial.');
table([1.2, 1.1, 1.8, 1.6, 1.8, 1.5], [
  ['Participant', 'Trial', 'Path', 'Cancel / undo (ms)', 'Reselection (ms)', 'Total (ms)'],
  ['P01', '1–3', 'Cancel', '[[fill]]', '[[fill]]', '[[fill]]'],
  ['P01', '4', 'Undo', '[[fill]]', '[[fill]]', '[[fill]]'],
  ['P02', '1–3', 'Cancel', '[[fill]]', '[[fill]]', '[[fill]]'],
  ['P02', '4', 'Undo', '[[fill]]', '[[fill]]', '[[fill]]'],
]);
P('[[Add the median and range per participant, any failed trials, and what participants said about noticing the dashed outline. With two participants this is a small formative walkthrough, not a statistical result.]]');

H2('4.7 Avoiding false triggers');
P('Because teachers talk for the whole lesson, the app reacts only to phrases that match the current mode’s command list; anything else is ignored without a message. A phrase that is close to a command produces a question rather than an action. In Quiz mode a low-confidence “yes” is not counted; the student is asked to repeat it. The microphone can be paused (“pause listening”), which keeps it on but ignores commands, or stopped completely.');

H2('4.8 Accessibility');
P('Following the principle of equivalent alternatives, every main action has a voice, gesture, keyboard or click route (Table 5.1). The interface uses large, labelled buttons, a large mode label and a text option for the command strip. Head-gesture sensitivity has five levels for users who cannot make large movements. Because the app never depends on one recogniser, a user whose input fails, or who switches it off, can still finish the task.');

// =====================================================================================
BREAK();
H1('5. Alternative modalities of interaction');
P('TeachFlow replaces the mouse and keyboard with four input modalities, combined in the ways described by the CARE properties. Table 5.1 shows which input can do which main action.');
table([2.3, 1.8, 1.7, 1.4, 1.4], [
  ['Action', 'Speech', 'Hand', 'Head', 'Gaze'],
  ['Change slide', '“next slide”, “go back”', 'Swipe', '—', '—'],
  ['Cancel pending edit', '“cancel”', 'Open palm', '—', '—'],
  ['Confirm a suggestion', '“yes”', 'Pinch', 'Nod', '—'],
  ['Mark an object', '“circle this”, “make this blue”', '—', '—', 'Picks “this”'],
  ['Move a text block', '“put that there”', '—', '—', 'Picks “that” and “there”'],
  ['Answer a quiz', '“yes”, “no”', '—', 'Nod, shake', '—'],
  ['Draw on the whiteboard', '“draw…”, “graph…”', '—', '—', '—'],
  ['Calibrate gaze', '“next”', '—', '—', 'Look at dots'],
]);
caption('Table 5.1 · Inputs per main action (each also has a keyboard key or a typed command)');

H2('5.1 Speech');
P('Speech uses the browser’s Web Speech API [7] in continuous mode with interim results. The word timings come from when each word first appeared in the interim results, which is what gaze fusion needs. Results below a confidence of 0.65 ask for confirmation, and if Chrome ends a recognition session the app restarts it, at most three times, before asking the teacher to start again. “pause listening”, “resume listening” and “stop listening” control the microphone by voice.');

H2('5.2 Hand gestures');
P('Hands are tracked with MediaPipe’s hand landmarker [6] in a background worker, on camera frames sent up to about 30 times a second. Three gestures are recognised from the 21 hand landmarks:');
B([
  '**Swipe:** the wrist moves at least 11.5% of the frame width within half a second, mostly sideways.',
  '**Open palm:** all five fingers straight and the hand held still for 0.6 s; cancels the pending edit.',
  '**Pinch:** thumb and index tips together (closer than a quarter of the hand’s size) for 0.15 s; accepts a “Did you mean…?” suggestion. It fires once and re-arms only when the fingers open.',
]);

H2('5.3 Head gestures');
P('The face landmarker gives the head’s rotation in each frame. A **nod** is a downward-and-back movement of at least 8° in pitch, and a **shake** a sideways-and-back movement of at least 11° in yaw, completed within about 1.25 seconds and clearly larger than movement on the other axis. The sensitivity setting scales both thresholds from 1.5× (level 1) to 0.65× (level 5). Head tracking runs only in Quiz mode with the camera on, and the camera picture gets an amber ring while the face is lost.');

H2('5.4 Gaze and calibration');
P('Gaze is estimated with WebGazer.js [5] on the camera stream the app has already opened, so the camera is not opened twice. During calibration the app feeds WebGazer twelve samples per dot, each from a new camera frame, then measures the error at four points that were not used for training. Predictions are smoothed over 250 ms, ignoring single jumps of more than 200 px. The calibration is remembered on that laptop as long as the window size stays similar. Until the eyes are calibrated, the mouse pointer stands in for gaze.');

H2('5.5 Fusion of gaze and speech');
P('For a pointing word (“this”, “that”, “there”, “here”) the app takes the median gaze position in a 300 ms window ending 150 ms before the moment the word was recognised, because the recogniser reports a word slightly after it was spoken. That point is snapped to the nearest large object (Section 4.4). For “put that there” the two words carry two different gaze moments, so one sentence moves a text block; if both words land on the same block, the app asks for the destination as a second step.');

H2('5.6 How the modalities work together (CARE)');
table([1.8, 3.0, 3.6], [
  ['Property [2]', 'Meaning', 'In TeachFlow'],
  ['Complementarity', 'Two inputs each give part of one command', '“make this blue”: speech gives the action, gaze the object'],
  ['Assignment', 'Only one input can do the task', 'Calibration needs gaze; whiteboard formulas need speech (or typing)'],
  ['Redundancy', 'Two inputs given together, counted once', 'A nod and a spoken “yes” within 1.2 s count as one quiz answer'],
  ['Equivalence', 'Different inputs each do the task alone', '“next slide” or a swipe; “cancel” or an open palm; “yes”, a nod or a pinch'],
]);
P('Equivalence is used the most, because it is what makes the app accessible. Complementarity is kept to Annotate mode, following Bolt’s “Put-that-there” [1] with gaze in place of the pointing device; as Oviatt [4] notes, users do not combine modalities for every command, so commands without a pointing word work with speech alone.');

H2('5.7 Architecture');
P('Inside the browser the app is a pipeline. The camera and microphone are opened once and shared. Each recogniser writes its results into a shared, time-stamped event log; the interpreter matches recognised text against the current mode’s commands, takes the gaze sample for any pointing word from the log, and sends the command to the strip, which shows it, waits for the cancel window if it is an edit, and then passes it to the mode. Modules only communicate through events and commands, which let four people work on separate files.');

H2('5.8 What is real and what is simulated');
P('All four modalities run on real camera and microphone input. Each also has a stand-in so the app can be tested and used without them: arrow keys for swipes, P for the open palm, C for the pinch, Y and N for nod and shake, the mouse pointer for gaze before calibration, and the command field for speech. The controlled recovery page used for the timing walkthrough replays a correct transcript and lets the facilitator choose the wrong target, so those measurements test recovery behaviour, not recognition accuracy.');

// =====================================================================================
BREAK();
H1('6. Possible future extensions');
B([
  '**Group quizzes:** count one answer per face for small groups, and let students on their own laptops answer in online lessons.',
  '**Gaze dwell selection:** use the stored dwell-time setting to switch modes or confirm by looking, once gaze is accurate enough (for example with a short recalibration before each lesson).',
  '**On-device speech recognition:** remove the dependency on an online speech service for schools that do not allow it.',
  '**Saving and exporting the whole lesson:** keep annotations and board pages with the PDF and export them, not only quiz results.',
  '**Finger-only swipes:** detect a swipe from the index fingertip while the wrist stays still, for teachers who cannot raise their arm.',
  '**Teacher profiles:** separate settings and calibration for teachers who share a classroom computer.',
  '**More quiz types:** multiple-choice answers with hand signs (one to four fingers).',
  '**A guided first-run tutorial:** a short interactive walkthrough of the gestures, which we planned in the design report but left out of version 1.',
  '**Hosting:** the app can already be built and deployed automatically to a website from the repository, so teachers can open it from a link instead of a local server.',
]);

// =====================================================================================
H1('7. Updated responsibility of each group member');
P('Responsibilities changed after the design report: Nurassyl took over Present mode, hand gestures and integration, and Achmatylla took over Annotate mode, gaze and fusion. Each member owned the files of their part, and changes were merged through pull requests on GitHub.');
table([1.7, 3.6, 3.2], [
  ['Member', 'Interface responsibility (built)', 'Report sections'],
  ['Achmatylla Nassimi', 'Annotate mode, WebGazer gaze tracking, nine-point calibration with accuracy check, gaze + speech fusion, undo and “put that there”; interface fixes and merging of team work', '[[agree]]'],
  ['Nurassyl Mauletkali', 'Present mode, hand gestures (swipe, open palm, pinch), PDF lessons with automatic gaze targets, shared camera, integration of all modules, automatic deployment', '[[agree]]'],
  ['Ademi Orynbek', 'Quiz mode, head gestures (nod, shake), sensitivity and settings drawer, saved quiz results', '[[agree]]'],
  ['Adiyar Malik-Aidar', 'Voice Whiteboard and graph plane, speech recognition lifecycle, command parsing and “Did you mean…?”, command strip and cancel window, page strip, controlled recovery walkthrough and most of the automated test suite', '[[agree]]'],
]);
P('[[All four members ran the user test sessions together and reviewed the whole report before submission — confirm.]]');

// =====================================================================================
H1('References');
[
  '[1] Bolt, R. A. (1980). “Put-that-there”: Voice and gesture at the graphics interface. ACM SIGGRAPH Computer Graphics, 14(3), 262–270.',
  '[2] Coutaz, J., Nigay, L., Salber, D., Blandford, A., May, J., & Young, R. M. (1995). Four easy pieces for assessing the usability of multimodal interaction: The CARE properties. In Proceedings of INTERACT ’95 (pp. 115–120). Chapman & Hall.',
  '[3] Nielsen, J. (1994). Enhancing the explanatory power of usability heuristics. In Proceedings of CHI ’94 (pp. 152–158). ACM.',
  '[4] Oviatt, S. (1999). Ten myths of multimodal interaction. Communications of the ACM, 42(11), 74–81.',
  '[5] Papoutsaki, A., Sangkloy, P., Laskey, J., Daskalova, N., Huang, J., & Hays, J. (2016). WebGazer: Scalable webcam eye tracking using user interactions. In Proceedings of IJCAI 2016 (pp. 3839–3845).',
  '[6] Lugaresi, C., et al. (2019). MediaPipe: A framework for building perception pipelines. arXiv:1906.08172.',
  '[7] W3C Web Speech API Community Group. Web Speech API (Draft Community Group Report). https://webaudio.github.io/web-speech-api/',
  '[8] Norman, D. A. (2013). The Design of Everyday Things (Revised and expanded edition). Basic Books.',
  '[9] Shneiderman, B., Plaisant, C., Cohen, M., Jacobs, S., Elmqvist, N., & Diakopoulos, N. (2016). Designing the User Interface: Strategies for Effective Human-Computer Interaction (6th ed.). Pearson.',
  '[10] Fitts, P. M. (1954). The information capacity of the human motor system in controlling the amplitude of movement. Journal of Experimental Psychology, 47(6), 381–391.',
  '[11] Hick, W. E. (1952). On the rate of gain of information. Quarterly Journal of Experimental Psychology, 4(1), 11–26.',
].forEach(r => body.push(new Paragraph({ children: runs(r), spacing: { after: 100 }, indent: { left: 360, hanging: 360 } })));

// =====================================================================================
const doc = new Document({
  creator: 'TeachFlow group',
  title: 'TeachFlow Final Interface Report',
  styles: {
    default: { document: { run: { font: FONT, size: 22 } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 32, bold: true, color: '1B1B1F' }, paragraph: { spacing: { before: 360, after: 160 }, keepNext: true, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 26, bold: true, color: '3F3D99' }, paragraph: { spacing: { before: 260, after: 100 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [
    { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] },
  ] },
  features: { updateFields: true },
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '808080' })] })] }) },
    children: body,
  }],
});

Packer.toBuffer(doc).then(buf => {
  const out = path.join(__dirname, 'TeachFlow_Final_Report_draft.docx');
  fs.writeFileSync(out, buf);
  console.log('wrote', out, buf.length, 'bytes');
});
