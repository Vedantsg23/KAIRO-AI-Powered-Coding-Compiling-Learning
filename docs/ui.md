# The KAIRO interface ("compiler console")

KAIRO (AI-Powered Coding. Compiling. Learning.) is laid out like a
developer command center: one screen shows the code, what the build
pipeline is doing, the program's terminal, the diagnostics and Saarthi's
analysis, with the system's real status along the edges. The look is a
light "signal" theme (white panels, crisp green) by default, with a
restrained graphite dark theme as the student's choice. Motion is quick and
purposeful, never decoration for its own sake.

## Design system

### Tokens

Colours live as CSS custom properties in `apps/web/src/index.css`
(`--cd-*`, exposed to Tailwind as `bg-surface`, `text-brand-fg`...). The
values switch with the `dark` class on `<html>`.

| Token | Signal (light, default) | Graphite (dark) | Used for |
|---|---|---|---|
| canvas / surface / raised | `#f3f6f4` / `#ffffff` / `#f7f9f8` | `#0a0a0a` / `#101010` / `#161616` | page, panels, panel headers |
| line / line-strong | `#e2e8e4` / `#c9d3cc` | `#222222` / `#2e2e2e` | hairline borders |
| fg / muted / faint | `#0b1510` / `#435049` / `#5f6b64` | `#e8e8e8` / `#a8a8a8` / `#8a8a8a` | text |
| brand (green) | `#22c55e`, text `#137a3a` | `#22c55e`, text `#4ade80` | Run, build, success, online |
| ai (cyan) | `#06b6d4`, text `#0b7185` | `#22d3ee`, text `#67e8f9` | everything Saarthi says or does |
| warn / danger / info | amber / red / blue | amber / red / blue | statuses |
| accent (gold) | `#f59e0b`, text `#a14e07` | `#f59e0b`, text `#fbbf24` | XP, streaks, badges |

Every text token reaches at least 4.5:1 contrast (WCAG AA) on canvas,
surface, raised and sunken in both themes, and the green Run button's dark
text reaches 7.5:1 (checked from the token values). The focus ring uses the
text green (3:1 or better against the surfaces).

### Type

Geist (interface) and JetBrains Mono (code, and the uppercase technical
labels: SYSTEM, BUILD, DIAGNOSTICS, CONCEPT, QUICK FIX...), both bundled; no
font CDN. Labels use the `k-label` class: 10.5 px mono, 0.14 em tracking.

### Components (`apps/web/src/styles/kairo.css`, `ui/primitives.tsx`)

* `k-panel` + `PanelHead`: flat surface, hairline border, a header strip with
  an index number ("01 EXPLORER", "04 DIAGNOSTICS") and a label.
* `k-chip`: status chips in the system bar ("BUILD · PASSED").
* `k-hud`: green corner brackets for highlighted frames (boot card, the
  sign-in card, the concept card, tour cards).
* The entry page's editorial layer (`styles/entry.css`, see "The entry
  page's design language" below): `k-display` and `k-title` type,
  `k-sechead` section heads, `k-pill` and `k-arrowlink` buttons with a
  rolling label (`Roll` in `auth/EntrySections.tsx`), `k-tick` figures.
* `Button` variants: `primary` (green, dark text), `ai` (cyan outline),
  `secondary`, `ghost`, `danger`.
* The build pipeline stations (`cd-station`), the editor's signal line
  (`k-editor-frame`), Saarthi's avatar (`k-avatar`), the floating assistant
  (`k-float`, `k-bubble`), the boot screen (`k-boot`).

All of `kairo.css` sits in Tailwind's `components` cascade layer, so
utilities (`hidden`, `max-lg:hidden`...) always win.

### Brand

The mark (`layout/Logo.tsx`) is a dark chip with a "K" built from a stem and
a code chevron (`|<`) and a green cursor. The wordmark draws KAIRO with the
"I" as a green text caret (KA|RO). The favicon is the mark.

## The screens

* **Boot sequence** (`boot/BootSequence.tsx`): once per browser tab. Each
  line is a real check: the API (compiler kernel), the language runtimes
  (the READY count comes from the API), the diagnostic notes, the sandbox
  (Docker via the runner), Saarthi's provider, the analyzer (WebAssembly and
  workers), the language adapters. Any key or click skips it; it never waits
  more than 4.5 s; with motion off it shows the results at once. With motion
  on, a field of stars gathers into the KAIRO mark above the checks
  (`fx/AstraField.tsx`, one canvas; the card is drawn in the dark palette over
  the night sky in either theme), and the boot stays up at least 2.1 s so the
  mark can form.
* **Entry page** (`auth/LoginPage.tsx`, `auth/EntryHero.tsx`,
  `auth/EntrySections.tsx`, `auth/Screens.tsx`, `auth/HeroStage.tsx`,
  `auth/PipelineTour.tsx`, `auth/Playground.tsx`): the first screen (the
  headline in giant type, a short statement with Start coding and Try the
  live analyzer, Saarthi floating over its holo-platform with three cards: a
  live diagnostic, a quick fix, a verified run), then numbered sections:
  (01) Start, the session card (guest profile, or accounts when Supabase is
  configured) beside a statement and the (Guest) / (+Account) / (=Ready)
  notes; (02) the languages band; (03) KAIRO in numbers; (04) the pipeline
  tour; (05) what KAIRO does, in numbered rows; (06) a rail of the
  workspace's tools; (07) the analyzer playground; (08) Saarthi's
  explanations; (09) the questions; and the end: a band with the demo
  terminal and the footer with the KAIRO wordmark. Every "Start coding"
  button leads to the session card with the name field focused. See "The
  entry page's design language" and "The interaction layer" below.

  Right after the hero comes the KAIRO coaster in 3D (see "The KAIRO coaster
  in 3D" below): scrolling rides a cart through a city of code from CODE to
  VERIFY, with Saarthi riding along as the guide.

  The page changes with the scroll: each section is a *chapter* with a
  background scene drawn on one canvas (`fx/SceneCanvas.tsx`: stars, a grid,
  waves, orbits), which cross-fades into the next chapter's scene. The page
  keeps the chosen theme all the way down. (Until 22 Dec 2026 some chapters
  turned the whole page from dark to light and back by cross-fading every
  colour token for 0.7 s; that restyled the entire page on every frame of the
  fade and made scrolling stutter, so it was removed. The scene canvas now
  also stops drawing while its chapter has no scene.) The links in the header
  (the language count, Sandboxed runs, Live analyzer, Saarthi AI) go to their
  section. Clicking Saarthi makes it jump out big and say "Hii!", then go back;
  after signing in (or entering as a new guest) it says "Welcome, <name>!"
  (`mascot/SaarthiHello.tsx`). With reduced motion the scenes are drawn still
  and the hello is a simple fade.
* **Notebook** (`notebook/NotebookView.tsx`, the notebook button on the left
  bar): Python cells and Markdown cells, run in the sandbox, with `In [n]`,
  `Out[n]`, tracebacks and quick notes under each cell, live checks while
  typing, `.ipynb` import and export, and its own terminal (run log, input and
  a `>>>` console). See [languages.md](languages.md#python-notebooks).
* **Extensions** (the left bar, Ctrl+Shift+X): every built-in extension with
  a switch and a details page: language packs, Typo Guard, Saarthi Tips,
  Error Lens, Complexity Lens, TODO Highlight, Prettier, the sandbox
  formatters (clang-format, Black, gofmt, shfmt), Format on Save, Emmet, the
  Vim keymap (with a mode line under the editor), Minimap, Word Wrap, Sticky
  Scroll, bracket colours, whitespace, three editor themes, Saarthi
  Autocomplete, Live Preview and Notebooks. Nothing is downloaded from a
  marketplace: they ship with KAIRO and are loaded the first time they are used.
* **Workspace** (`App.tsx`, laid out by `layout/Workbench.tsx` like VS Code
  or Antigravity):

  | Area | What it shows |
  |---|---|
  | Top bar | KAIRO / COMPILER OS, the language runtime, BUILD and SAARTHI status, COMMANDS (Ctrl+K), examples, tour, keys, theme, **All tools / Simple view**, the **Layout** buttons (show or hide the explorer, the terminal and Saarthi's panel, each labelled in words), **Install app** where the browser offers it, RUN (and **STOP** while a program runs), profile |
  | Activity bar and side bar (left) | the explorer (drafts as files, one per language; `stdin.txt`; the language's examples; SYSTEM status) or Extensions. Ctrl+B shows or hides it |
  | Editor | Monaco with the KAIRO themes, minimap, folding, bracket matching, autocomplete, gutter glyphs for problems; the analyzer strip (live check, concept at the cursor, whether results are current); Saarthi floating in the corner |
  | Panel (bottom) | the terminal (the build pipeline over TERMINAL, INPUT, TESTS, BUILD LOG and DETAILS) and, beside it, **Problems** (live syntax problems with quick fixes, then the run's errors, warnings and crashes; a location jumps to the line). Ctrl+\` or Ctrl+J shows or hides it, its maximize button gives it the whole height (restore brings the editor back), and Run opens it |
  | Saarthi (right) | the chat: answers stream in word by word with a caret, three dots while Saarthi starts, suggestions ("Explain this error", "Give me a hint"), Stop, New chat, a copy button on each answer; plus the fix loop, the current concept, the live analysis and the AI explanations and fixes. Ctrl+Alt+B shows or hides it, Ctrl+Alt+I jumps to the question box |
  | Status bar | compiler core, sandbox, Saarthi, languages ready, queue, toolchain, cursor, draft saved, and for accounts **Synced**, **Syncing** or **Offline** |

  Every divider works like VS Code's: drag it, or focus it and use the arrow
  keys (Home and End for the smallest and largest size, Enter or a
  double-click for the default); dragging the side bar, the panel or
  Saarthi's panel below about half its smallest size hides it. The layout is
  remembered per browser and, for accounts, saved with the account. Below
  1024 px the workspace stacks: the editor, then one tabbed panel
  (Diagnostics, Saarthi, Terminal, Input, Tests, Build log, Details).

  **Simple view** (the default for new students, `ui/mode.ts`) keeps every
  feature and only shows fewer buttons: the side panel starts closed (the
  activity bar stays, one click opens it), and the BUILD chip, COMMANDS chip,
  keyboard button and code metrics card wait in **All tools**. Problems with
  **Explain** and **Fix**, Saarthi's panel and chip, the fix loop, the concept
  card and the mascot are all there. Saarthi shows a three-step card (Run,
  Explain, Fix) instead of the longer list. The choice is remembered.

  **Stop** ends a running program at once (`POST /executions/{id}/cancel`); the
  run is reported as STOPPED, never as a result of the code.

  **Tests** (`execution/TestsTab.tsx`, `outputTests.ts`): expected-output tests
  a beginner writes in plain text (the input, and what the program should
  print). Each test is a normal sandboxed run; results remember the exact
  code they ran and are hidden as soon as the code changes. "Use my last run
  as a test" turns a successful run into a test; tests can be saved as a file
  and opened by others (a teacher shares an assignment's tests). After Saarthi
  verifies a fix, the student's tests run by themselves and the fix card says
  whether the fixed program is also **correct**, not only compiling.

## The entry page's design language

The entry page (and the welcome screen that follows it) is laid out like an
editorial studio site, in KAIRO's own colours: the same tokens, the green
brand, Saarthi's cyan, the graphite and signal themes. Nothing new is
coloured outside them; the green-to-cyan card and the glows mix the brand and
ai tokens.

| Element | What it looks like | Where |
|---|---|---|
| Display type | The headline in giant Geist (up to about 10 rem, -0.058 em tracking) rising letter by letter; section titles (`k-title`) the same way when they scroll into view | `SplitText` with `by="letter"` in `fx/text.tsx` |
| Section heads | A hairline, the section's index and name on the left ("(02) Languages"), a note on the right | `SectionHead`, `.k-sechead` |
| Statements | Large text with an indented first line and a dimmer second half; the words light up one after another as the statement is read | `ScrubText` in `fx/scroll.tsx` (one CSS variable per frame, only while on screen) |
| Buttons | Pills with a dot and an arrow in a circle (green for the way in, ink for the top bar, outlined for the rest); links on a hairline with an arrow whose line leaves and draws back in; square arrow buttons for the sliders. Labels roll up on hover and a copy rolls in | `.k-pill`, `.k-arrowlink`, `.k-square`, `Roll` |
| The first screen | A frame that starts full screen and, on a wide screen with motion on, zooms out as the page scrolls over a wall of KAIRO's own screens (editors, the terminal, the notebook, the pipeline, Saarthi's cards, a badge, the preview) drifting in opposite directions | `auth/EntryHero.tsx`, `auth/Screens.tsx`; one variable (`--hero`) on the pinned box |
| Figures | Big numbers on a hairline with a corner tick; numbered rows (01 to 04) with a small screen beside each | `Numbers`, `Services`, `.k-tick`, `.k-service` |
| Cards | A rail of rounded cards that scrolls sideways (the first in the brand gradient), with arrows and a counter | `ToolRail`, `.k-rail`, `.k-toolcard` |
| Questions | An accordion with round plus and minus buttons; one answer open at a time | `Faq`, `.k-faq-item` |
| The end | A band with the demo terminal under giant moving words, then the footer on a slanted edge, the section list with numbers and the KAIRO wordmark (the I in green) over a green glow | `CtaBand`, `EntryFooter`, `.k-footer`, `.k-wordmark` |

On a phone the first screen is a plain hero (the headline first) and the
session card comes straight after its statement. With motion off nothing
moves: the frame stays full size, statements are fully lit, the tour is a
list.

## The interaction layer

Inspired by experimental studio sites (the brief named ilabsolutions.it),
the entry page and the console react to the pointer, the scroll and the
keyboard. The components are in `src/fx`, the styles in
`src/styles/fx.css`; the theme is unchanged.

| Where | Effect | How |
|---|---|---|
| Entry page | Custom cursor: a dot and a trailing ring that grows over controls and shows a label ("LAUNCH", "FIX", "RESUME") | `fx/CustomCursor.tsx`; mouse only; the system cursor is hidden only inside `.k-cursor-zone`, never over text fields |
| Entry page | Code glyphs drifting behind the hero, pushed aside by the pointer and wired to their neighbours near it | `fx/CodeField.tsx`: one 2D canvas, drawn only while on screen and the tab is visible, colours from the theme tokens |
| Entry page | Headlines rise into place letter by letter; the eyebrow decodes itself like a terminal; below-the-fold headings wait until they scroll into view; statements light up word by word as they are read | `SplitText` and `Scramble` in `fx/text.tsx`, `ScrubText` in `fx/scroll.tsx`; screen readers get the text once |
| Entry page | Hero layers drift with the pointer at different depths; the cards tilt towards it with a glare | `useParallax` (`data-depth` wrappers) and `Tilt` in `fx/pointer.tsx` |
| Entry page | The first screen zooms out over a wall of KAIRO screens as the page scrolls | `auth/EntryHero.tsx` (wide screens with motion on) |
| Entry page | Endless bands (the languages as tiles, the closing words) that speed up and turn with the scroll | `Marquee` in `fx/scroll.tsx` |
| Entry page | Numbers that count up, sections that slide in, a scroll progress line under the navigation | `Counter`, `Reveal`, `useScrollProgress` |
| Entry page | The pipeline tour: the panel stays pinned while CODE → ANALYZE → DIAGNOSE → EXPLAIN → FIX → COMPILE → VERIFY take turns, with Saarthi in the middle as the guide (a face and a line for each step: waving, thinking, concerned, explaining, suggesting, happy); a stepper on the left (a track below, on narrow screens) fills with the scroll; a step jumps there. Below it, your code rides the KAIRO coaster from stop to stop (see the next section) | `auth/PipelineTour.tsx`, `auth/CoasterRide.tsx` (a plain list of the seven steps, with Saarthi's lines and the coaster parked at VERIFY, when motion is off) |
| Entry page | The playground: three programs with one slip each, checked by the real live analyzer, with the same quick fix | `auth/Playground.tsx`; the analyzer loads only when it scrolls into view |
| Boot | Stars drift in from everywhere and settle into the KAIRO mark (the K and its cursor), which then twinkles over a slowly turning nebula | `fx/AstraField.tsx` (`gather`): one canvas, additive blending, paused while the tab is hidden; motion off draws the finished picture once |
| Entry → console | The coaster drop: a comic track across the screen, your code's cart tips over the crest, plunges down the drop and rides out of the frame ("WHOOSH!"), the page fades to the workspace, then the console's panels rise in one after another | `fx/CoasterDrop.tsx` (Web Animations of transform and opacity only, so it stays smooth while the workspace mounts underneath), `.k-in` |
| Saarthi's chat | Messages slide in, answers are written with a glowing caret, three dots bounce before the first word, suggestion chips arrive one after another, the question box cycles example questions | `.k-chat-in`, `.k-streaming`, `.k-typing`, `.k-chip-suggest` in `styles/astra.css`; `useTypedPrompt` in `assistant/SaarthiPanel.tsx` |
| Both | Magnetic buttons (RUN, the call-to-action buttons) and click ripples | `fx/MagneticField.tsx`: one global listener for `[data-magnetic]` and `[data-ripple]` |
| Console | Ctrl+K command palette: run, save, explain, the quick fix at the cursor, every language, every example, editor actions, view switches, help; fuzzy search; `:42` goes to line 42 | `workspace/CommandPalette.tsx`, `workspace/commands.tsx` |
| Console | Saarthi can be dragged anywhere in the editor (the spot is remembered), moved with the arrow keys, double-clicked to wave; five quick clicks make it spin | `mascot/Companion.tsx` |
| Console | Panel borders light up near the pointer; panel labels decode on hover | `useSpotlight` writes to each panel's empty `.k-spot` child; `Scramble` |
| Console | The terminal writes its output line by line; a light sweeps across it when a run finishes (green: passed, red: failed) | `LineReveal` (text content unchanged), `.k-sweep` |
| Console | Optional sounds: a tick, a chime for a clean run or a verified fix, a low blip for a failure | `fx/sound.ts`, Web Audio oscillators, off until switched on in the profile card |
| Console | Comic shouts under the Run button: "FIXED!" for a clean run right after a failed one, "VERIFIED!" when a real run proves Saarthi's fix, "LEVEL UP!" | `shout` in `cosmos/Celebrate.tsx`, `ComicBurst` in `fx/ComicBurst.tsx`; one at a time, about 1.5 s, never takes a click |

The command palette and Monaco share Ctrl+K: Monaco's own chords start with
it (Ctrl+K Ctrl+C comments a line, Ctrl+K Ctrl+0 folds everything), so when
the palette is opened from the editor, the second key of a chord closes it
and runs that editor action. The chords keep working as before.

Rules for every effect: it is decoration (nothing is only shown by it), it
stands still with motion off, looping decorations pause while the student
types, touch screens get no cursor effects, CSS animations use only
`transform` and `opacity`, and pointer effects restyle one small element
each (never a CSS variable on a large subtree).

## The KAIRO coaster

Along the bottom of the pipeline tour runs a comic-book roller coaster: your
code, as a little green cart with an editor screen and a status lamp, rides
a track from CODE to VERIFY while the tour is scrolled. The style follows comic-book web
experiences (the request named one; Ponpon Mania, a comic told with WebGL
and GSAP, is a well-known example): ink outlines, hard offset shadows,
halftone shading, jagged sound bursts in a comic face. Nothing is copied: the
track, the cart and every drawing are KAIRO's own SVG, in KAIRO's colours,
and they follow the light and graphite themes.

| Part | What it does | How |
|---|---|---|
| The track | A lift hill, a big drop, a loop-the-loop, two hills and the SANDBOX tunnel, on wooden supports, with an "ALL ABOARD" sign and a finish flag on a wide screen | Cubic Bézier segments sampled once into points with their arc length and direction (`fx/coaster.ts`); the rails are two strokes of one path, the crossties a dashed stroke |
| The ride | Each of the seven stops owns a seventh of the tour's scroll: in the first part the cart rides there from the last stop, then it waits at the stop. Between stops it rides like a coaster, slow over the crests and fast through the dips (speed from the height it has fallen, v² = v₀² + 2gh), and starts and stops gently | `rideTarget` and `rideMap`; a critically damped spring follows the scroll, so a fast scroll gives the cart some momentum; the cart leans and shows speed lines with its speed |
| Upside down | In the loop the cart turns with the track and hangs inside it ("WHEEE!") | the cart is placed with `translate` and `rotate` from the track's direction |
| The stops | Each stop's comic sound pops up when the cart arrives: TAP TAP! (CODE), SQUIGGLE! (ANALYZE), BZZT! (DIAGNOSE), AHA! (EXPLAIN), SNAP! (FIX), VROOM! (COMPILE), DING! ✓ (VERIFY); the stop tags along the ground fill in, the cart's lamp takes the stop's colour and the track behind it turns green | `data-on` on the burst; CSS pop animation (transform and opacity) |
| The camera | On a wide screen the whole track is in view; on a narrow one the view zooms in and follows the cart | the SVG's `viewBox`, fitted to the band with a `ResizeObserver` |
| Motion off | The coaster is drawn parked at VERIFY with the whole track ridden; nothing moves. Very short phone screens leave it out so the tour's text fits | `<CoasterRide still />`, `[data-still]`, a `max-height` media query |

Performance: one `requestAnimationFrame` loop, only while the cart is moving
(it stops once the spring settles); each frame sets the cart's `transform`
attribute, the trail's `stroke-dashoffset`, the speed lines' opacity and,
on a narrow screen, the `viewBox`. React renders only when the cart reaches
or leaves a stop. The geometry is built once.

The same cart drops into the workspace when it is launched (`fx/CoasterDrop.tsx`),
and the comic bursts come back inside it as the shouts above. The comic face
is Bangers (SIL Open Font License), self-hosted through `@fontsource/bangers`,
latin only (about 23 KB).

## The KAIRO coaster in 3D

Right after the entry page's hero, the coaster goes 3D: you ride in the front
cart, first person, through a city of code. It is KAIRO's take on the
scroll-driven flights of sites like Comic Mania (which flies a camera through
a WebGL city as you scroll); nothing is copied from it: the track, the city,
the signs and the captions are KAIRO's own, built with three.js
(`fx/ride3d/`, `auth/CoasterRide3D.tsx`).

| Part | What it does | How |
|---|---|---|
| The track | From the CODE station up a lift hill, over the ANALYZE crest, down the big drop into banked turns through the towers, through a loop-the-loop, over a camelback, through the sandbox tunnel and round a climbing turn to the VERIFY station | A Catmull-Rom curve sampled every half unit (`fx/ride3d/track.ts`). The rider's "up" is the world's up made perpendicular to the track, banked into flat turns; through the loop it is carried with a rotation-minimising frame (double reflection) and the small roll that frame gathers is spread over the loop, so the rider comes out upright |
| The ride | The section is about six screens tall and its stage stays pinned while you scroll: six legs, station to station; each leg takes three quarters of its share of the scroll and the cart waits at the next station for the rest. Within a leg it is slow over crests and fast in dips | `rideSchedule`: time per distance from the height fallen below the leg's highest point, eased in and out; a critically damped spring follows the scroll, so wheel and trackpad steps give a smooth ride |
| The city | Towers are giant source files: their windows are lines of highlighted code, with ink edges | Boxes merged into one mesh, one small canvas texture repeated by the tower's size, one `EdgesGeometry` |
| The stops | A gate before each station with a comic sign (number, stage, sound); a caption names the stop with its sound burst and says, in plain technical terms, what KAIRO does there to one C program with a missing ';', with a line of facts below (for DIAGNOSE: `main.c:3:5 · C_MISSING_SEMICOLON · exact range`; for COMPILE: no network, read-only system, time, memory and output limits); seven buttons jump to a stop; "Skip the ride" goes to the session card | A sign atlas drawn on a canvas in the Bangers face; the caption is HTML over the canvas |
| Saarthi | Saarthi rides along in the bottom right corner (at the top on narrow screens), with a face and a line for each stop, as in the pipeline tour: waving at CODE, concerned at DIAGNOSE, suggesting at FIX ("I show the change first; you decide"), happy at VERIFY. The mascot leans with the cart's speed | `SaarthiMascot` with a mood per stop; the lean is one CSS variable, written only when its rounded value changes, and only a `transform` changes |
| Feel | The cart's nose and lap bar are in view, the camera banks and turns upside down in the loop, the view widens and the cart rumbles a little with speed | The cart is a child of the camera; the field of view follows the speed |
| Themes | Night city with stars (dark), a white comic-page city with ink edges (light) | Every colour comes from a palette per theme; switching redraws the textures and recolours the materials, without rebuilding anything |
| Motion off, no WebGL | With motion off (the app's setting or the system's) there is no ride: the pipeline tour tells the same story. Without WebGL the captions and stops work over a plain backdrop | `useFx().motion`; `createRideScene` throws and the section shows `data-state="fallback"` |

Performance: three.js is its own chunk (about 144 KB gzipped), loaded only
once the visitor has started scrolling and the ride comes near (an
`IntersectionObserver`), so the first screen loads without it. About twenty draw calls and some 40,000
triangles: unlit flat colours, no lights or shadows, every static part merged
or instanced once. A frame is drawn only while the cart moves and the ride is
on screen; the loop stops when the spring settles, when the ride scrolls out
of view and when the tab is hidden. The pixel ratio is capped (1.5, or 1.25 on
very large screens) and drops further if frames take longer than about 26 ms.
The stage sits under the top bar, so the bar's blurred glass never has a
moving canvas behind it.

## Saarthi, drawn

`mascot/SaarthiMascot.tsx` is original SVG artwork: a white glossy helmet,
a dark visor with two green eyes that follow the pointer, green ear lights
and chest light, floating over a holo-platform. Moods: idle (calm), thinking
(analysing: narrowed eyes, a scan line), explaining (a voice equaliser and a
text panel), happy (a clean run or a verified fix), concerned (amber eyes and
an alert), suggesting (a fix is ready: a lightbulb), sleeping (two minutes
of quiet) and wave (hello). The floating assistant (`mascot/Companion.tsx`)
says what happened after each run in one line, in a polite live region.

## Live analysis, quick fixes and concepts

The live check (`live/`) parses the code with Tree-sitter in a Web Worker
150 ms after typing stops. Each problem carries a topic (semicolon, colon,
bracket, comparison, elif, indent, block keywords, incomplete expression,
print...) with a human-written WHY and CONCEPT (`live/topics.ts`), and,
where the repair is unambiguous, a rule-based quick fix: add a missing ';',
':' or ')', '=' to '==' in a condition, 'else if' to 'elif', print "x" to
print("x"), a missing 'then' or 'do'. A fix is applied only on a click, as
one undoable edit; the analyzer then re-reads the code (LIVE ANALYZER:
SYNTAX OK), and "Apply & run" lets the compiler verify the rest. No quick fix
is offered where the right repair depends on intent (indentation, a missing
'}' or 'end').

Concept detection (`live/concepts.ts`) reads the same syntax tree: the
concept at the cursor ("C → Input & output → Formatted output (printf) →
Arguments", in `main()`) and the concept areas a file uses. The labels are
fixed and human-written, keyed by syntax node types.

## Moods

The workspace's mood lives in `data-mood` on `.cd-app` (rules in
`cosmos/mood.ts`, first match wins): running, success (2.6 s after a clean
run), error, warn (live syntax problem), typing, calm. It colours the 2 px
signal line along the top of the editor (green, amber, red, a scanning line
while running). Only descendant selectors react to it, so a mood change
never restyles the whole page.

## Accessibility

* Everything works from the keyboard: Ctrl+Enter runs from anywhere, Ctrl+S
  saves the draft, Ctrl+K opens the command palette (a combobox with a
  listbox), dialogs trap focus and close with Esc, dividers resize with the
  arrow keys, the language menu is a listbox with arrow keys, and Saarthi
  moves with the arrow keys when it has focus.
* Motion: the system's "reduce motion" setting turns decorative animation
  off by default; the profile card has an **Animations** switch
  (`data-motion` on `.cd-app`); decorative motion pauses while you type.
* Saarthi's drawing and the hero art are decorative; what they express is
  also said in text. Statuses are never colour alone (words and icons too).

## Performance

CSS animations move only `transform` and `opacity`; the panel spotlight
repaints one empty element's background; the code-glyph canvas draws only
while it is on screen and the tab is visible; the entry page's zoom and its
statements each write one CSS variable per frame, only while they move (the
wall of screens exists only while the first screen can be pinned); the star field exists only
during the boot; the coaster moves only while its cart is moving, and the
launch's coaster drop is Web Animations of transform and opacity; the chat's typed example questions hold still
while the student types; panel dividers redraw once per animation frame while
dragged; the command palette builds its list only while it is open. Keystroke-to-markers latency
is measured by `e2e/latency.spec.ts` (500-line files, 14 languages, 20 edits
each, 150 ms pause included); see the milestone report for the numbers of
each run. The concept request is separate from the check (it runs after the
check, from the tree the check already built), so it does not add to the
check's latency.

## Tests

`e2e/kairo.spec.ts` covers the boot sequence (real counts, skipping, once
per tab), the default theme, live quick fixes (applied, verified by the
analyzer, undoable, and Apply & run), concept detection, the explorer, the
language runtimes' availability, Ctrl+S, the floating Saarthi and the tablet
layout. `e2e/interactive.spec.ts` covers the command palette (fuzzy search,
languages, go to line, Esc, Monaco's Ctrl+K chords), dragging Saarthi (and
that a click still opens it), the entry page's playground, tour and cursor,
reduced motion, and the sounds switch. `e2e/experience.spec.ts` covers the entry page, profiles, badges,
the companion's reactions and the mood. Unit tests: `live/analyze.test.ts`
(quick fixes on the real grammars), `live/concepts.test.ts`,
`lib/edits.test.ts`, `lib/fuzzy.test.ts` (the palette's matching),
`profile/achievements.test.ts`, `cosmos/mood.test.ts`.
`e2e/coaster.spec.ts` covers the coaster (the cart rides to a stop the
stepper jumps to, the stop's sound pops up, the tags fill in), the coaster
drop at launch and the still coaster with motion off; `fx/coaster.test.ts`
the track's geometry, the loop, the ride's speed, the scroll mapping, the
spring and the bursts.
`e2e/ride3d.spec.ts` covers the 3D ride (each stop's caption as the page
scrolls, Saarthi's face and line, the stop buttons, "Skip the ride", the
draw-call budget, no ride with motion off) and `fx/ride3d/track.test.ts` its track (stations in order, up
always perpendicular, upside down at the top of the loop and upright after
it, banking into turns, the scroll schedule).
`e2e/entry.spec.ts` covers the chapters' scenes (and that the page keeps its theme), the header links,
Saarthi's hello and welcome, the "Start coding" buttons (they lead to the
session card with the name field focused) and the questions (one answer open
at a time); `e2e/notebook.spec.ts` the notebook (runs,
shared variables, errors, the live typo check, the terminal and its console,
the time limit, `.ipynb` export and import, reloads);
`e2e/extensions.spec.ts` Prettier, clang-format and Black, Format on Save,
the palette's Format document, Emmet, the Vim keymap, the notebook switch and
AI autocomplete; `e2e/preview.spec.ts` HTML, CSS and React in the preview;
`e2e/workbench.spec.ts` the VS Code-style workspace (dragging and keyboard
resizing of the terminal, side bar and Saarthi's panel, maximize and restore,
Ctrl+\`, Ctrl+B and Ctrl+Alt+B, hiding by dragging, the layout kept across a
reload), Saarthi's streamed chat (written word by word, Stop, New chat, the
one-click suggestions), installing KAIRO as an app (manifest, icons, service
worker, the Install button and the browser's prompt) and the boot's star
field. Unit tests: `layout/workbench.test.ts` (sizes and limits),
`api/client.test.ts` (streamed runs and answers), `cloud/sync.test.ts`
(merging an account's saved work).
`notebook/model.test.ts` covers splitting a run into cells and the `.ipynb`
format.
