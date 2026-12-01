# The roadmap of roadmaps

The only thread: every roadmap in `docs/`, in the order they should be worked, and how an agent works through them. Open boxes counted on 2026-11-05 (`- [ ]` against `- [x]`), counted again before this was last read: the figures below match the files.

## Order

| # | Roadmap | State | Why here | By an agent |
|---|---|---|---|---|
| 1 | [Safe projects](safe-projects-roadmap.md) | **In progress:** 3 open, 17 done. Steps 1 to 4 are done (2026-11-17): every project that carries code (plugins, Free code, expressions) is evaluated, drawn and converted in its opaque sandbox by default in the editor, the desktop app and the CLI; the trusted pages and the CLI process refuse any expression; the host's capabilities are scoped (tool writes under `assets/`) and validated. Step 5's questions per capability and the grants kept and taken back in the settings are built (2026-12-01); its first box, removing the general code question, waits for step 6, whose adversarial tests, comparison and web and command-line paths are done (2026-12-01); left are the desktop apps, Linux and an independent review | Marked "now" in its file. It blocks opening unknown projects, removing the code-execution question, the commercial launch and the isolation of web scenes | Steps 1 to 5: the boundary is chosen (an opaque-origin sandboxed iframe, see Decisions). What only a device shows (WebView2, WKWebView) is the user's to check. Step 6 ends on an independent security review and devices: the user's, and the general code question stays until then |
| 2 | [Web scenes](web-scenes-roadmap.md) | **In progress:** 1 open, 31 done. Step 0's prototypes and step 1's format are complete; step 2 has static lint, CLI checks and seek adapters. What is left is the bench with web scenes, on the user's quota | Lifts the ceiling on what a film can look like. Step 0 runs alongside 1; steps 5 and after wait for its boundary | Steps 1 to 4 and 6 to 8, and step 9 for desktop and CLI (no rendering service, see Decisions). Step 5, the isolation, waits for item 1's boundary. Step 10 is a blind scoring on the user's quota |
| 3 | [Taste and finish](taste-finish-roadmap.md) | 10 open, 21 done; steps 1 to 9 built, waiting for their measure (the runs started 2026-12-01, `bench/queue.ts`, paced by the subscription's limits; the blind scoring is the user's, `bench/blind.ts`) | The autonomy goal. Run the measure first: it says whether the limit is the tools or the prompt, and sets the baseline before web scenes | No. Every open box is a run on the user's quota ("waits for the user's go") or a blind scoring |
| 4 | Platform: accounts backend and billing | in progress; payment provider last | Needed for the commercial launch under FSL-1.1-ALv2 | Not in this repository. It lives in the private `tramme-platform` (`docs/accounts.md`, `docs/billing.md` there). Built since the first version of this file: the beta deployment of both repositories, the accounts in the web and desktop apps, the account mails. Left there: the payment provider, the sign-in with Google and GitHub, the cloud storage of projects |
| 5 | [Proofs](proofs-roadmap.md) | **Nearly done:** 21 done, 1 open (stabilisation, which waits for a handheld shot of a still scene) | Shows on the site what the features do, on real footage, and tests each one on the material it exists for (the grading proof found a defect) | Yes for steps 0 to 3: the sources are free and the tools run on the machine. Step 4 runs the assistant on the user's quota and waits for the user's go |
| 6 | [Start from a reference](reference-roadmap.md) | **Built:** 15 done, 2 open; steps 1 to 4 on 2026-11-13 | The same video as a reference the user gives, around the assets they add. After taste and finish: it builds on the film plan and the critic | No: the proof and the blind runs make films with the assistant, on the user's quota |
| 7 | [Creators](creator-roadmap.md) | **Nearly done:** 12 done, 1 open (the takes' before and after on real footage) | What a creator who talks to the camera every week needs | No: the proof waits for a recording with real retakes and its script, under a licence that allows it |
| 8 | Loose ends | [Editing](editing-roadmap.md) 1, [Sound](sound-roadmap.md) 1, [Plugins](plugins-roadmap.md) 1 | Small leftovers. The Plugins one is the isolation work of item 1 | See below |

The loose ends, one by one:

- Editing: voice and music apart waits for an ONNX export that separates speech (HTDemucs does not; TIGER-DnR, which splits dialogue, music and effects under Apache-2.0, is the candidate: its first measure, run on the processor of a loaded machine, was stopped after hours without a result, `scripts/measure-stems.ts` measures it again on a quiet one). HDR is done on the command line (2026-12-01).
- Sound: the recorded whooshes, risers and foley ship with the editor (2026-12-01). The real providers are tried through Gemini and Hydracept; ElevenLabs and OpenAI called directly wait for a key on this machine.
- Plugins: the isolation, which is item 1.

## Done

A roadmap with no open box is removed from `docs/`, and from the site's menu: its record is the changelog and the history. Ten went that way (motion, performance, polish, shorts, taste, sound parity; then on 2026-12-01 installed plugins, generation, packs and components, their last boxes landed together: the assistant offering a plugin of the marketplace, the checks that read a picture, words in 3D, the volume of a time field). The performance figures they leave behind are in [bench/README.md](../bench/README.md): once web scenes exist, a load case for a scene is added there, since a scene is a render path the load cases do not cover.

## Decisions

- 2026-11-05, safe projects: the boundary is an opaque-origin sandboxed iframe with a Content-Security-Policy that denies the network, hosting the worker. A dedicated origin only if a supported webview fails the proof. The independent security review comes later, and until it has happened the code question stays.
- 2026-11-05, web scenes: the web editor does not render scenes through a server; their export is for the desktop app and the command line, and the web editor says so.
- 2026-11-06, web scenes: after step 0's measurements, the user chose the pinned low-level `@hyperframes/engine` for CLI and desktop with documented iframe-preview limits. The higher-level HyperFrames CLI froze a custom-seek test scene; use the low-level seek capture path.

## What an agent can work

Of the open boxes of items 1 to 7, the ones an agent can land alone, in the order to take them:

1. Safe projects, steps 1 to 4: done (2026-11-17). Step 5 waits for the user (below); the devices' checks come back to them.
2. Web scenes: what is left waits for a desktop build (the Chrome sidecar) and for the user's quota (the bench).
3. The Generation palette-tool box: done.
4. Start from a reference, steps 1 to 4: done.
5. Sound parity: done, step 7 last (2026-11-14); the roadmap is removed.
6. On 2026-12-01: Safe projects step 5 (but its first box), the last boxes of installed plugins, generation, packs and components, and the creators' blocks side by side.

Everything else above waits for the user: a run on their quota, a blind scoring, a device, an independent review or a hand-picked set of recordings. The agent lists those as blocked and does not start them. The web scenes engine decision was recorded on 2026-11-06 from step 0's figures.

## Rules of the order

- A roadmap moves up when another one needs it, and down when it only catches up.
- Safe projects comes before anything that runs code a user did not write.
- The macOS download stays withheld until Apple signs the app (`WITHHELD` in `apps/desktop/downloads.ts`): a launch item, not a roadmap.
- The accounts backend and the billing are in the private repository: nothing in these roadmaps asks for them, and an agent working on this repository does not look for them.

## Running it

An agent works through the queue above, one box after the other, in this session or a fresh one. The roadmaps' checkboxes are the state; nothing else has to be explained to it.

**Where.** One branch for the whole run, made from the latest `develop` by the first iteration (`feat/roadmaps`) and pushed after every iteration, never `develop` or `main`: a push to `develop` deploys the beta site and the beta app (`beta.yml`), and a change of the app's version there builds the beta desktop app (`desktop-beta.yml`). Nothing is merged along the way. When the queue is done or blocked, one pull request is opened against `develop`, not merged: what each roadmap gained with its commits, what is blocked and why, what is to check on a device. The checks run on pull requests and on pushes to `develop` and `main`, not on this branch, so the scoped checks of step 5 before every push, and the full run before the pull request, are the gate.

**One iteration** lands one box, or a few of one step that only make sense together. Never a whole roadmap.

1. Sync: pull the branch, fetch `develop`, merge it in if it moved (a merge, never a rebase). No check run here: the last iteration left the branch green, and a merge that changed nothing needs none. After a merge that did bring changes, run the full suite once.
2. Pick the first unticked box of the queue that is not blocked.
3. Read the box, its step, its roadmap's principles, the files it names, and the nearest existing feature, built the same way.
4. Build it with its tests (vitest, next to the existing ones). The house rules: rendering stays a pure function of `t`; every new property comes from a schema (`pnpm schema` after a change of the document format); every new tool is a tool of the editor's vocabulary with its `ai` notes; every new string in English and French; no colour outside the theme's tokens; no model packed in the bundle.
5. Check, scoped to what the iteration touched, run once and not repeated after a green result:
   - `pnpm typecheck`, always.
   - `pnpm exec vitest run <the touched packages' test folders>` (for example `packages/project/test`), plus the tests of the packages that import them when an exported signature changed. Never the whole suite, and never `apps/site/test` unless `apps/site` or a page of `docs/` changed.
   - `pnpm site:build` only when a page of `docs/` or `apps/site` changed, and not for a roadmap's tick, status line or `CHANGELOG.md` line alone.
   - The full `pnpm test` and `pnpm site:build` run once, before opening the pull request (and after a merge of `develop` that brought changes), not per box.
   A failure is fixed, not skipped. Re-run only the failing file while fixing it (`pnpm exec vitest run <file>`), then the scoped set once. After three honest attempts at the same one, revert the work in progress, put the box in the blocked list with the reason, and take the next.
6. Write it down: tick the box and update its roadmap's status line, add what was left out under it, add a line to `CHANGELOG.md` under `Unreleased` written for the people who use Tramme (no box is ticked without it), and put what could not be checked here under the box as "to check on a device", and again in the pull request. That never blocks a box.
7. Commit (Conventional Commits, the code, its tests, the ticked box and the changelog line together; the commits are the user's, never Claude as author or co-author) and push.
8. Report one line: the box landed, its commit, what is next.

**It stops and asks** when a roadmap leaves a product decision open (a default the user would notice, a change of the document format that is not an addition, a dependency over 1 MB in the editor's bundle), when a model's or library's licence is unclear or forbids commercial use, when a box contradicts a principle of its roadmap or another, when `develop` has failing checks it did not cause, and when every box is ticked or blocked.

**It never** pushes to `main` or `develop`, force-pushes, merges anything, deletes or rewrites a roadmap's plan to make a box easier (a plan that turns out wrong is a question for the user), pushes a commit whose checks fail, or adds a provider, a key, an account or a server to a feature that is kept local.

## Blocked

Boxes the agent could not land, with why. It adds to this list; the user clears it.

- The boxes marked "No" in the order above, for the reasons given there.
- Creators, the takes' proof (2026-12-01): no free recording of a scripted talk with its retakes and false starts was found; the proof needs one, and its script.
- Proofs, stabilisation: still waits for a handheld shot of a still scene.
- Safe projects, step 5: its first box, removing the general code question, waits for step 6. Its questions and grants were built on 2026-12-01 with words and a place chosen by default (per plugin, one capability at a time): the user may want other words.
- Safe projects, step 6 (2026-11-17): adversarial and real-path tests on Windows/WebView2, macOS/WKWebView, Linux, Firefox and Safari, pixel and frame-time comparisons on real hardware, and the independent security review need devices, the user and an outside reviewer.
