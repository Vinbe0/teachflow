# Phase 3 — Complete Voice Whiteboard

Implementation and validation record, 2026-12-01. Branch: `adiyar/whiteboard`.
HEAD remains `db57b22bef47e161c8b535589147f61325952a14`. All earlier work remains
uncommitted. No commit, push, merge, checkout, or pull request was performed.

## Scope and requirements

Read the current TASKS.md and the relevant Design Description Report sections,
particularly sections 4.3, 4.7 and 4.9 (pages 16–19), with visual inspection of page 19.
The report specifies circles, basic polygons, lines, linear/quadratic graphs, and
follow-ups that apply to the **last figure**. It does not specify arbitrary polygon
vertices or arbitrary expression evaluation. This implementation therefore uses a
small documented grammar and explicit supported numeric ranges.

The Single Stage layout, mode interfaces, existing speech confirmation, keyboard/mouse
simulations, and 1.5-second pending-command lifecycle are retained. The Whiteboard uses
two columns of SVG figure panels so coordinate labels remain readable. Changes are
local to Whiteboard markup; no global stylesheet, HTML, shell or teammate production
module was modified in this phase.

## Completed features

- Parameterized circles with radius validation, a radius line and dimension caption.
- Parameterized rectangles with correct width/height ratio.
- Right triangles with validated Pythagorean sides, a right-angle marker, correct
  proportions and side labels. Input side order is arbitrary; the longest side is
  treated as the hypotenuse. Decimal side values are supported.
- Horizontal line segments with numerical lengths, and regular polygons with 3–8
  equal sides. The named regular polygons are triangle, square, pentagon, hexagon,
  heptagon and octagon. Arbitrary vertex lists are outside this grammar.
- Linear, constant and quadratic graphs with positive, negative, decimal or zero
  coefficients, including the requested y=2x+1 and y=x² examples.
- Data coordinate systems, numbered ticks, axes at zero when visible, automatic
  bounds, per-figure clipping, equation captions and exact quadratic Bézier curves.
- Vertex labels at the computed quadratic vertex; hypotenuse labels using the
  computed hypotenuse. Empty-board and incompatible-last-figure cases give feedback.
- Seven figure colours: indigo, red, blue, green, orange, purple and black.
- Per-figure zoom in/out from 50% to 200%, matching the report's last-figure rule.
- Per-board undo for committed creation, labels, colours and zoom; up to 100 actions.
- Stable page/figure identities, explicit geometry, context/revision/target guards,
  cancellation, populated-page reuse and state preservation across mode changes.
- Accessible SVG descriptions and polite, atomic live command feedback.

## Supported commands

Commands can be spoken through the existing speech recognizer or typed. Spoken-number
forms use Phase 2 normalization. Examples below were exercised in automated tests;
selected commands were also exercised through the real browser command form.

| Task | Patterns/examples |
| --- | --- |
| Circle | `draw a circle with radius 2`; `draw a circle with radius zero point five` |
| Rectangle | `draw a rectangle 4 by 3`; `draw a rectangle with width 4 and height 3` |
| Right triangle | `draw a right triangle with sides 3, 4, 5`; `... five twelve thirteen`; `... three and four and five` |
| Line segment | `draw a line`; `draw a line with length three point five` |
| Named regular polygon | `draw a square with side 3`; `draw a regular pentagon with side length 2.5`; `draw a hexagon` |
| Regular n-gon | `draw a regular polygon with 5 sides of length 2` |
| Linear graph | `graph y equals 2x plus 1`; `graph y equals negative 2x plus 3`; `graph y=-.5*x+.25` |
| Quadratic graph | `graph y equals x squared`; `graph y=x²`; `graph y=-2.5*x^2+1.5*x-.25`; `graph y equals negative two x squared plus three x minus one` |
| Constant graph | `graph y=3`; `graph y=0` |
| Labels | `label the vertex` (last figure must be quadratic); `label the hypotenuse` (last figure must be a right triangle) |
| Colour | `make it red`, with any colour from the seven-colour palette |
| Zoom | `zoom in`; `zoom out` |
| History | `undo` |
| Return | `back to slides`; existing mode commands and rail buttons |

Bare line defaults to length 4. Bare named polygons and polygons without an explicit
side length default to side 3. Circles, rectangles and right triangles require their
values. General `draw a triangle` means a regular equilateral triangle; `draw a right
triangle with sides ...` is the separate Pythagorean command.

### Restricted mathematical grammar and limits

`parsePolynomial()` parses sums of signed constant, x, and x² terms. It accepts numeric
coefficients, optional multiplication before x, `^1` / `^2` / `²`, and spoken squared,
plus, minus, negative and times. Terms may be reordered and repeated; a maximum of six
terms is supported. Repeated degrees are combined into `{a,b,c}`. Zero leading
coefficients reduce the degree correctly. A zero polynomial draws y=0.

There is no eval, Function constructor, JavaScript execution or free expression engine.
Functions, division, parentheses, products of variables, scientific notation, cubic or
higher powers, malformed signs and extra syntax are rejected. Some unsupported input
close to a known pattern deliberately produces the existing confirmation suggestion;
it never executes without acceptance. Explicit formula intent such as `graph y=sin(x)`
receives unsupported-expression feedback, including for speech. Ordinary teaching
speech remains quiet under Phase 2's existing rules.

Supported dimension values are finite numbers from **0.01 to 1000** abstract units.
Rectangles and triangle legs additionally have a maximum 100:1 aspect ratio to avoid
unreadable extreme proportions. Nonzero graph coefficients, both individual and
combined, have magnitude **0.01 to 1000**; zero is allowed. These are explicit supported
ranges, not a claim to cover every positive real dimension or polynomial coefficient.
Right-triangle validation uses relative squared-side tolerance 1e-8; rendered geometry
uses the legs and `Math.hypot()` so its proportions and hypotenuse agree.

## Model, transactions and undo

Existing `state.boards`, `state.board`, `board.id`, `board.after`, `board.shapes`,
`figure.id` and `figure.kind` interfaces remain. New figures have:

```js
{
  id: 'figure-N',
  kind: 'circle', // rectangle, triangle, polygon, line, linear or parabola
  geometry: { type: 'circle', radius: 2 },
  color: 'indigo',
  zoom: 1,
  labels: {}
}
```

Other geometry variants hold rectangle width/height, right-triangle legs/hypotenuse,
regular-polygon side count/length, segment length, or polynomial `{a,b,c}`. Values are
validated before preparing an edit. Legacy Phase 1 triangle/parabola records without
geometry render through non-mutating defaults; they are not discarded or duplicated.

Each board owns `history` and a monotonic `revision`. All creation and follow-up edits,
including undo and zoom, use the shared pending lifecycle. Preparation captures page
object/ID, originating slide, revision and target ID. Follow-ups also capture the exact
last figure object and state. Delayed validation checks all of these before application.
Mode/page changes cancel through the existing shell guard; late target or external
figure changes fail rather than mutating an unintended figure. A second edit cannot
replace, execute or retarget a pending action.

Only commitment mutates the page or adds a history entry. Cancellation of creation,
labelling, colour, zoom or undo leaves shapes, display state, history and revision
unchanged. Reserved IDs from cancelled preparation are not reused. No-op labels,
unchanged colours, zoom limits and empty undo do not create history records.

Undo stores inverse creation/update records with expected post-action state. It
removes the exact created figure or restores that figure's prior labels/colour/zoom,
retaining object and ID identity for updates. Undo checks its page, current top entry
and expected figure state before changing anything. Its own cancellation does not pop
history. History is bounded at 100; earlier actions remain visible but are no longer
undoable once their records have been evicted. Redo is not part of this phase.

## Rendering and actual geometry

SVG output is derived from model values. Shapes use a single isotropic scale in each
panel; rectangles and triangles are not stretched independently along x and y. Small
figures are enlarged and large ones fitted while their actual dimensions remain
labelled. Panels therefore have individual display scales: do not compare absolute
sizes across panels as though the entire board used one common unit scale.

Graph data coordinates map to panel coordinates as:

```text
svgX = left + (x - xMin) * width / (xMax - xMin)
svgY = top  + (yMax - y) * height / (yMax - yMin)
```

The default x range includes -5 to 5 and expands to include the quadratic vertex.
The y range includes the origin, endpoint extrema and vertex, with padding. Horizontal
and vertical scales are independent and identified by numeric ticks; visual angles
are not a substitute for reading those ticks. Quadratics use an exact quadratic
Bézier representation with the x control point at the domain midpoint and y control
computed from the derivative at the left endpoint. Linear graphs use line paths.
Unique clip paths keep curves inside their plot rectangles.

Graph zoom changes the displayed data window about the vertex (or linear intercept),
while coefficients remain unchanged. Shape zoom changes the view scale, retaining
all geometric dimensions. Enlarged geometry can be clipped by its panel, as expected
for zooming; the caption and accessible description retain its full dimensions.
SVG coordinates are serialized to five decimal places; numeric captions use six
significant digits. These are display precision limits, not participant measurements.

The board image has an associated description of each figure's dimensions, colour,
zoom and requested vertex/hypotenuse labels. Individual groups also have labels and
titles. The command strip now exposes a polite atomic status region. Browser checks
verified the DOM semantics; a real screen-reader user test has not been conducted.

## Files changed in this phase

| File | Reason |
| --- | --- |
| `app/src/modes/whiteboard.js` | Explicit geometry, validated shape commands, graphs, renderer, follow-ups, per-figure zoom, guarded undo, accessible descriptions and page preservation. |
| `app/src/core/commands.js` | Add the restricted polynomial parser. Add optional `fallback:true` command matching for explicit unsupported formula feedback after close-pattern suggestions. Existing command interfaces remain usable. |
| `app/src/core/strip.js` | Three attribute assignments: role=status, aria-live=polite, aria-atomic=true on the existing heard element. Existing lifecycle and feedback logic unchanged. |
| `tests/parsing.test.mjs` | Retain the Phase 2 test case and extend its obsolete unsupported-coefficient expectation: -2.5x²+.5 now succeeds; a cubic retains the unsupported-expression rejection check. No original test cases were removed. |
| `tests/whiteboard.test.mjs` | 110 new behavior/geometry/transaction/accessibility regression tests, reusing existing fake timers and speech harness. |
| `docs/phase-3-voice-whiteboard.md` | This requirements, command, implementation and validation record. |

No teammates' production files were changed. main.js, speech.js, Annotate, gaze,
fusion, Quiz, settings, shared events, HTML/CSS and prototypes retain their Phase 2
contents. No additional approval, dependency or shared-event change was required.
The original first Whiteboard graph handler remains callable through its prior
interface for the existing independent page-guard regression test.

## Automated verification

From the repository root:

```sh
node --experimental-vm-modules --test tests/*.test.mjs
node --experimental-vm-modules tests/check-syntax.mjs
git diff --check
```

Final result: **228 passed, 0 failed, 0 skipped**. This runs the **118 prior cases**
(including the single extended coefficient-graph case described above) together with
**110 new Whiteboard cases**. Syntax: **16 application modules, 12 test/support modules**.
Git diff whitespace/error checking passed. No external test dependencies were added.

Coverage includes numeric limits, invalid/no-op commands, spoken values, positive/
negative/decimal coefficients, real serialized SVG point ratios, regular polygon edge
lengths, curve evaluation at several Bézier parameters, coordinate inversion, clipping,
axes/ticks, computed label positions, colour styles, zoom bounds/window transforms,
undo sequences and cancellation, identity guards, pending navigation, per-page history,
legacy figures, bounded history, script-like expression rejection, speech confidence,
accessibility descriptions and the existing lifecycle/Quiz/simulation regressions.

Supplemental pinned Annotate-source checks remain separate:

```sh
node --experimental-vm-modules --test tests/annotate-compatibility.mjs tests/annotate-speech-compatibility.mjs
```

Result: **11 passed, 1 known failure** at unchanged Annotate commit
`194d769599f05a4ca2e4b3c3bd145e77f77486f1`. The failing scenario remains
`put that there` → `cancel` → `there`, which retains the staged move source and changes
text order. The diagnostic suite deliberately exits 1. Achmatylla's module was not
modified, merged or worked around. These are pinned-source compatibility checks, not
a claim about a later remote branch tip.

## Targeted browser validation

Served app/ locally with Python and tested through the actual command form in the
Codex in-app browser. No microphone permission was granted. Speech recognition and
confidence paths were tested using mocks, not recorded audio. No speed, recognition
accuracy or usability measurements were collected.

- Circle radius 2 rendered as an SVG circle with radius 80 at its panel scale.
- Rectangle 4 by 3 rendered with side lengths 160 and 120; the 4:3 ratio is preserved.
- Triangle 5/12/13 rendered with edge lengths approximately 108.33334, 260 and
  281.66667 SVG units, preserving the requested proportions. The hypotenuse label
  displayed 13. Values here describe geometry, not human task times.
- A regular pentagon with side 2.5, coloured blue and zoomed out to 80%, had five
  rendered edges approximately 80 SVG units each. Undo restored 100% and indigo
  while preserving the figure ID.
- A line of length 3.5 rendered from x=110 to x=250 (140 SVG units), then creation
  undo removed it.
- Cancelled colour edits never changed the figure after the pending window elapsed.
  Invalid 3/4/6 triangle input left both figures unchanged and showed a useful failure.
- Returning to the original populated page preserved figure-1 and figure-2.
- y=2x+1 rendered M(58,241) to L(318,71), with x range [-5,5], y range [-11,13],
  numeric ticks and correctly positioned zero axes.
- y=x² rendered M(58,71) Q(188,411) (318,71), with proper clipping and vertex (0,0).
- y=-0.5x²+2x+1 displayed a downward red quadratic with vertex (2,3), correct numeric
  ticks and unchanged coefficients. Zoom in changed its x window to [-3.6,4.4] and
  y window to [-18.56,4.96]; undo restored the previous window.
- Navigation during a pending circle creation left the graph page with two figures
  after the window elapsed.
- Final-parser unsupported sin(x) feedback created no figure; the prior x-square
  typo still produced Did you mean rather than executing.
- Final accessible build linked its board description to the actual dimensions and
  exposed live status feedback. Browser console returned no warning/error entries.

The source screenshots were visually inspected at the default browser viewport:

| Screenshot | Content |
| --- | --- |
| `teachflow-phase-3-circle-rectangle.jpg` | Radius-2 circle and proportionally correct 4-by-3 rectangle. |
| `teachflow-phase-3-triangle-polygon.jpg` | Labelled 5/12/13 triangle and blue, zoomed regular pentagon. |
| `teachflow-phase-3-linear-quadratic.jpg` | y=2x+1 and y=x² with axes, ticks and vertex label. |
| `teachflow-phase-3-negative-quadratic.jpg` | Negative decimal quadratic, red colour and translated vertex (2,3). |

Screenshots are saved outside the source tree under the task's visualization directory.
A final semantic accessibility refinement does not alter these visible geometries.
No previous four-mode browser audit was repeated; all four modes still initialize
and route correctly in the combined automated and pinned-source checks.

## TASKS.md status

TASKS.md requires ticking items only when merged into main. It is intentionally
unchanged; implementation status for the user's work is recorded below instead.

| Adiyar task | Status on this uncommitted branch |
| --- | --- |
| Speech restart/start/stop | Implemented in Phase 2; mock regressions pass; real microphone validation outstanding. |
| Commands only; ignore normal teaching speech | Phase 2 behavior retained; exact command phrases still cannot be distinguished from quoted teaching speech. |
| Sized circles/rectangles, y=2x+1, labels, colour and zoom | Implemented and validated in Phase 3 within the documented grammar/ranges. |
| Page strip and go to board page | Deferred to Phase 4 as requested. Existing per-slide page reuse/state preservation works. |
| Low-confidence Did you mean | Phase 2 behavior retained; recognition threshold still provisional. |

The shared external-user testing and demo-video tasks are not completed by automated
or browser smoke tests. No claim about a grade or measured participant performance is made.

## Remaining limitations and next phase

- This is a bounded command grammar, not arbitrary geometry, a CAS or a freehand editor.
  Line segments are horizontal; polygons are regular. Unsupported types and numerical
  ranges give feedback. Captions are rounded for display; model calculations use JS numbers.
- Follow-ups always address the last committed figure, not a gaze-selected or clicked
  earlier figure. Zoom is per figure, not a board-wide camera transformation. Redo,
  resizing, rotation and arbitrary vertex lists are outside this phase.
- Boards and history remain in memory. Refreshing discards them. Persistent saving,
  lesson export, and Phase 4 page-strip/navigation integration are not implemented here.
- Real microphone recognition, screen-reader behavior, noisy-room performance and
  participant task performance remain unmeasured.
- Achmatylla's staged-move cancellation issue remains a separate blocker. The complete
  adjacent-object Annotate recovery scenario still requires owner integration, a frozen
  target preview, deliberate reselection and a real prototype walkthrough. It is not
  implemented or evaluated by this Whiteboard work.

Recommended next: review this diff, then implement Phase 4 page-strip navigation using
these stable page/figure IDs and existing board ownership, with approval before changing
shared/shell production files. Keep persistence/export scope explicit. Coordinate the
remaining Annotate cancellation/target contracts separately and validate real speech
before running the two-external-participant evaluation and Professor Raymond's measured
recovery walkthrough. Preserve the distinction between fake-clock regression timing and
actual participant measurements.

## Git diff summary

Phase 3 touches six files: three owned production modules, one extended baseline test
file, the new Whiteboard test file and this report. Its isolated diff is
**+1085 / -38**. The cumulative uncommitted Phase 1–3 working tree
contains **22 changed/created files**, **+3963 / -111**, including untracked
files. Nothing is staged. These cumulative totals include the preserved earlier work.
