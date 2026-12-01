# Taste and finish roadmap

How Tramme's assistant reaches the production level of the `marketing` reference from a prompt alone, with no asset given, and dresses a talking video as a human editor would. The design is [the spec](superpowers/specs/2026-10-29-taste-and-finish-design.md): the bar is the level of finish, never the look or the genre. Each step lands on its own and is measured before the next; tick the boxes as they land.

Status: steps 1 to 9 built, waiting for their measure (the baseline of step 0 is the user's to run, from the `taste-baseline` tag).

## Measuring

Every step is measured on the bench: the grid of [bench/README.md](../bench/README.md), a 1 to 10 against marketing scored blind by the user, the cost from `bench/usage.ts`. While a step is built it is tried on the dev briefs only; the test briefs run once, when the step is done. A step that raises the dev scores and not the test ones is fitted, not general.

## Steps

### Step 0. The baseline

- [ ] Run three test briefs and the two dressing briefs from a worktree of the tag `taste-baseline` (`git worktree add ../tramme-baseline taste-baseline`): the code as it was before step 1.
  Set up 2026-12-01: the worktree installs with `npm ci` (the tag predates pnpm), its editor needs the automation handle the bench uses (`send`, `running`, `stop`, `aiRoute`, `chat`, added to its `main.tsx` without a commit), and it runs on its own server (port 8794, `.wrangler/state-baseline`) with its own companion (`agent --port 4318`); `bench/run.ts --url … --companion …` reaches them. The five runs (`logo-sting`, `data-short`, `fitness-app`, `dress-bilal`, `talking-head-2`, series `baseline0`) are in the queue of `bench/queue.ts`.
- [x] Add the two dressing briefs to `bench/briefs.json` (dev: the bilal talk; test: `out/ammm/export.mp4`, unseen) and a way to show the films shuffled and unnamed.
  Done 2026-12-01: `dress-bilal` (dev, `bench/local/bilal.mp4`, the 3 min 47 s talk) and `talking-head-2` (test, the same file as `out/ammm/export.mp4`). `node bench/blind.ts <series> … --out <folder>` takes each run's project from its server, renders it to MP4 and gives it a code of two letters; its page lists the films by brief in a random order with a score under each and a button that copies the scores, the key kept apart (`key.json`); `--reveal <folder> <scores.json>` joins them. `bench/queue.ts` runs a list of briefs and, when the subscription's limit cuts a run short, waits for it to pass and runs it again.
- [ ] Score the eight films blind, keep the costs.

### Step 1. Make what exists work

- [x] The device frame takes an interface built in layers (`device-screen`, `ui.device` parts), no engine change.
- [x] The index shows each pack's entries by need, generated from the modules' notes, in the cached part of the prompt.
- [x] Search before writing: the guide says to search the vocabulary with two or three words before writing a plugin.
- [x] Harvest: the plugins written in a turn are listed to the user and offered to the library.
- [x] The plugin runtime documented in the reference, with a test that keeps it in step with `ToolContext`.
- [x] A check that can be acted on: issues folded by cause, ranked, capped, named by the composition they sit in; `tramme check` prints the same report.
- [x] False positives fixed at the source: contrast against the card the text sits on, the standard's ratio, fades and pictograms left out.
- [x] Coverage: the longest stretch with only the speaker on screen.
- [x] Warnings are not argued with: fixed, or raised with the user in the summary.
- [x] One dev run of bilal on the trial server, compared with the run of 2026-10-28 (25 requests, 36 tool calls, 15 images, 24 min): spends the user's quota, waits for their go.
  Run 2026-12-01 (`bench/ledger.md`, The measure of taste-finish): two runs, $5.90 and $6.09, 83 to 95 requests, 123 to 131 tool calls against 36, 13 to 34 scene builds; the blind scores of step 0 say whether it is better.

On the bilal project as the run of 2026-10-28 left it (the check the assistant read during that run returned 496 warnings and 29 notes), `tramme check` now reads in six lines (65 warnings, 33 notes of the final document), no contrast warning remains on the interface texts, and the coverage check finds the stretches where the speaker is alone (44.5 s to 77.25 s, 92 s to 114.75 s, 172 s to 193.5 s, and one at the start).

### Step 2. Typefaces

- [x] A catalogue of open typefaces searched by character, a specimen sheet drawn by the engine, the chosen files copied into the project at a pinned version, type pairing in the guide.

### Step 3. Direction: kinds of picture, then style frames

- [x] The direction picks the few kinds of picture a film alternates, so no form repeats scene after scene.
- [x] Two or three style frames drawn by an image model, one kept as the target: palette to tokens, type matched to the catalogue, plates and objects made again as assets, the scene rebuilt in layers.
- [x] One dev run on the trial server (the dressing brief of bilal and one launch brief, twice each): the kinds each plan chose, the frame kept, whether two runs of one brief keep different frames, the cost. Spends the user's quota, waits for their go.
  Run 2026-12-01: bilal takes the dressing path (a charter, no plan, no style frame); both fintech plans chose type, interface, 3D and data, one direction each, a style frame kept, and the two runs kept the same film (one electric line, “Electric noir” and “Electric black”). Fixed: each project draws starting points for its directions (`starts.ts`). About $1.5 a scene.

### Step 4. Material

- [x] Objects and illustrations made as assets, textures and light drawn by the engine, free libraries (CC0 textures and models, licensed photos and clips) with credits, real logos only with the user's yes.
- [x] One dev run on the trial server (the dressing brief of bilal and one launch brief): objects, surfaces and stock files each film used, whether any scene stayed a flat plate, the real logos listed, the cost against step 3. Spends the user's quota, waits for their go.
  Run 2026-12-01: bilal used 4 stock pictures, 4 generated pictures and 3 surfaces; fintech a 3D solid and 1 surface, no stock file. Whether a scene stayed a flat plate is for the contact sheets of the blind scoring.

### Step 5. The missing vocabulary

- [x] Interface pieces, layers in perspective, a camera onto a detail, simple 3D solids, finance charts, the comparison of a render with a picture.
  - [x] Layers in perspective and a picture pinned on four corners (`rotationX`, `rotationY`, `fx.pin`, `pin`), a camera onto a detail (`push-in`).
  - [x] Interface pieces (pack and `screen`), 3D solids with materials (`solid.3d`), candlesticks and price lines, `compare`, and the guide's lines on them.
- [x] One dev run on the trial server (the dressing brief of bilal and one launch brief): whether the interface scenes used `screen`, whether layers were tilted, whether `push-in` and `compare` ran, the operations per scene against step 4's run, the cost. Spends the user's quota, waits for their go.
  Run 2026-12-01: `screen` and `device-screen` once (bilal; fintech drew its interface with `ui.*` pieces in the builder), tilted layers on fintech (2 and 3), `push-in` on bilal (2 and 6), `compare` and `fx.pin` never; 30 to 47 scene builds for 5 scenes.

### Step 6. The critic

- [x] A separate review in a fresh context, on motion rather than stills, with a definition of done and variants instead of endless fixes; the number of rounds is a setting.
- [ ] Two dev briefs at `criticRounds` 0, 1 and 2, compared on cost and blind scores (`node bench/usage.ts --compare`); the default is the user's to set from them. Spends quota, waits for the user's go.

### Step 7. Scene by scene

- [x] The direction, the kept style frame and the scene list written to the project; each scene built in a fresh context that inherits only them.
- [ ] One 60 s dev film (8 scenes or more) with *Scenes built apart* on and off: finished scenes, cost per scene and its spread, total, time. Spends quota, waits for the user's go.

### Step 8. A library of references

- [x] Annotated in words, never as copied media: what makes a frame or a cut work, and the faults to avoid.
- [ ] Two dev briefs on the trial server: which references were read, whether the direction cites a principle, whether the critic's fixes name a fault of the list, the cost the tool calls add. Spends quota, waits for the user's go.

### Step 9. A talking video edited on its words

Scored 4 out of 10 on 2026-11-14 (`bench/ledger.md`, Scores): "the level of an amateur trying the app", the timing wrong and some elements used badly. Measured against a channel's edit of the same kind (34 cuts in its last 213 s): the face and full-frame graphics alternate, one graphic world holds the whole video, titles are written with the voice, an interface tells a small story with a change about every 2 s, two-step comparisons land on their words.

- [x] A charter set before the first insert (`charter`), the moments of what is said with the time of each word (`moments`), section titles written with the voice (`kinetic-title` with `spoken`), and three checks that block the review: a word on screen after it is said, an insert holding still 2.5 s, two inserts in a row built alike; over a talking video the review's stillness defect starts at 3 s. The guide for talking videos is rewritten on them.
- [ ] Run the talking-head brief again and one talking video not seen yet, scored blind against the 4 of 2026-11-14. Spends the user's quota, waits for their go.
