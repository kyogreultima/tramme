# Contributing to Tramme

Thank you for your interest. Bug reports, ideas, documentation and code are all welcome.

By taking part, you agree to the [code of conduct](CODE_OF_CONDUCT.md). For a security problem, follow [SECURITY.md](SECURITY.md) rather than opening an issue.

## Before you start

- **Bugs:** open an issue with the steps to reproduce, what you expected, what happened, and your browser and OS. A small `.tramme` project that shows the problem helps a lot.
- **Features and larger changes:** open an issue first to discuss the idea. It avoids work that would not fit the project's direction.
- **Small fixes** (typos, obvious bugs): a pull request directly is fine.

## Setup

Node 24 or newer, and pnpm: `corepack enable` gives the version `packageManager` names in package.json. Chrome is needed for command-line renders and for the tests that draw: it is found where it is installed (Chrome, Chromium or Edge) or where Puppeteer and Playwright download it, and `CHROME_PATH` points to another; without one those tests are skipped, and `TRAMME_REQUIRE_CHROME=1` (set in CI) makes the run fail instead. Rust is needed for the desktop storage test: without `cargo` on the PATH those tests are skipped, and CI (which has Rust) makes sure they still run somewhere.

```sh
pnpm install
pnpm test  # unit tests (Vitest)
pnpm typecheck
pnpm dev   # the editor on http://localhost:8787/
```

`pnpm dev` runs the Worker locally with simulated storage in `.wrangler/state`. Model keys for the assistant go in `apps/worker/.dev.vars` (copy `apps/worker/.dev.vars.example`), which git ignores. More in [docs/deploy.md](docs/deploy.md).

### Looking at the whole catalogue

Most rendering faults are seen before they are measured. The audit scripts in `scripts/audit/` draw what a user can add and say what looks wrong; they need Chrome (as the render tests) and, for the editor's tools, a running editor (`pnpm dev:local`).

```sh
pnpm audit:sheet --part 0/3 --out /tmp/sheet   # every layer, effect and preset on a contact sheet (also 1/3 and 2/3)
pnpm audit:fuzz --part 0/6                     # every setting at its ends: numbers that are not finite, colours that are not colours
pnpm audit:rules --part 0/5                    # the same frame alone and after others, at half size, on the processor
pnpm audit:tools --url http://127.0.0.1:8787   # the tools of the / menu in the real editor, each in a new project, photographed
pnpm audit:list > /tmp/inventory.md            # everything that exists, packs included
pnpm audit:accept                              # draw the reference pictures again and keep them, with a before/after sheet
```

The reference pictures (`packages/cli/test/references/`, 320 × 180, lossless WebP) are every layer, effect and preset that draws something, each transition at its middle and three frames of each example. `packages/cli/test/references.test.ts` draws them again and compares (structure and colours: SSIM above 0.985, under 0.5 % of pixels off by more than 24 levels, since a graphics card and the processor's engine disagree on the last bits). A failure names the element and leaves the picture drawn, the one expected and their difference in `TRAMME_REFERENCE_OUT` (the CI keeps them). When a change is meant to show, run `pnpm audit:accept`, look at the sheet it prints, and commit the pictures with the change.

Old projects (`packages/cli/test/fixtures/old-docs/`) are the projects each published version saved, made again by that version's own code and drawn by its own `tramme still`. `packages/cli/test/old-docs.test.ts` opens them with today's code: they must read in full, pass the checks and give the same pictures. After a release, `pnpm audit:old-docs` adds the new version's projects (it checks out each release tag in a temporary folder). A project saved by a newer version than the one opening it (a later `schema`, or settings this version does not know) opens read-only in the editor and is never written back.

The work of a frame (`packages/cli/test/frame-work.test.ts`) is counted, never timed: on the four examples and the load cases of `bench/load`, the GLSL passes, canvases made, pixels drawn through a canvas filter, layers painted, video frames decoded and bytes set aside per frame, against `packages/cli/test/fixtures/frame-work.json`. A count that grows by more than 10 % fails. When more work is meant, run the test with `TRAMME_WORK_ACCEPT=1` and commit the file with the change.

The interface is passed through by `packages/cli/test/editor/ui-audit.test.ts` (it starts the editor itself): every screen, panel, menu and dialog at 1600, 1280, 820 and 360 px in English and French (no control past its panel, no word cut without a tooltip), at 1280 and 360 px (a name for every control, touch targets of 32 px, 44 on a phone, the keyboard's tour) and at 1280 px in each theme (text at 4.5:1). What it finds today is in `packages/cli/test/fixtures/ui-findings.json`; a new finding fails the test. When you fix some, run it with `TRAMME_UI_ACCEPT=1` and commit the shorter list.

"nothing to see" is not a fault by itself: it is what a layer that needs a file, or an effect at neutral settings, draws. Look at the sheets yourself whenever a change touches rendering, and keep the one from before to compare.

## Where things are

| Folder | Content |
|---|---|
| `packages/core` | Document, properties, keyframes, expressions, modifiers, evaluation, operations, validation |
| `packages/nodes` | Native nodes and effects |
| `packages/render` | Canvas2D renderer, WebGL2 compositor, assets |
| `packages/interop` | Lottie and SVG export, Lottie import |
| `packages/project` | Project format and `.tramme` archives |
| `packages/assistant` | The assistant's models, prompt and tools |
| `packages/plugin` | The types of a plugin (nodes, effects, tools…) and `definePlugin()`, for completion and checks while writing one |
| `packages/api` | The `/api` routes wherever they run: storage over any bucket (R2, IndexedDB), providers reached with the user's keys |
| `packages/companion` | The assistant's local companion, published on npm as `@qualris/tramme` (see [The companion on npm](#the-companion-on-npm)) |
| `packages/cli` | Command line: offline rendering, exports |
| `apps/editor` | The web editor (Preact) |
| `apps/worker` | The Cloudflare Worker: serves the editor, projects in R2, assistant relay |
| `apps/desktop` | The native app (Tauri 2): one window on the editor, the `/api` storage answered from the local folders in Rust |
| `apps/site` | The project's site (Astro, static): the landing page and the docs under `/docs/` (Starlight, made from `docs/` and the README: `src/lib/docs.ts`) |

The document format is described in [docs/document.md](docs/document.md), the project format in [docs/project.md](docs/project.md).

## Guidelines

- **The engine stays generic.** `packages/` must not depend on a particular brand, product or project. Project-specific behavior belongs in project plugins or in `examples/`.
- **Rendering stays deterministic.** Every frame must be a pure function of time: no `Math.random()` without a seed, no wall clock, no state carried between frames.
- **The editor and the assistant share one API.** Every change to the document goes through operations, so it can be undone and the assistant can make it too.
- **Interface text is translated.** The editor is written in English: every visible text goes through `t()` with a key defined in `apps/editor/src/i18n/en.json` and `fr.json`. A test checks it. See [docs/i18n.md](docs/i18n.md).
- **The interface works on small screens and touch.** Check layouts down to 360 px wide.
- **Match the surrounding code:** naming, comment density, formatting. Add tests for engine and format changes.

## Branches

| Branch | Role |
|---|---|
| `develop` | Where the work comes together, and the base of every pull request. Its checks always pass. |
| `main` | What is released: a new version that reaches it is published by itself (see [Releases](#releases)). Only releases and urgent fixes go into it. |
| `feat/…`, `fix/…`, `docs/…`, `refactor/…`, `test/…`, `chore/…` | One change each, made from `develop`, deleted once merged. A short name for what it does: `feat/timeline-snapping`, `fix/export-black-frame`. |
| `release/X.Y.Z` | A version bump, made by a maintainer. |

Nobody pushes to `develop` or `main` directly: everything goes through a pull request whose checks pass.

## Pull requests

1. Fork the repository (or, with write access, work in the repository itself) and create a branch from `develop`: `git switch -c feat/timeline-snapping origin/develop`.
2. Keep each pull request focused on one change. Open it as a draft for early feedback.
3. Make sure `pnpm test` and `pnpm typecheck` pass.
4. Open the pull request against `develop`. Its title follows [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`, the type among `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `chore`, `ci`, `build`, `style`, `revert`, the scope optional (`editor`, `core`, `render`, `cli`, `worker`, `desktop`, `site`…). A check enforces it: pull requests are squashed, so the title becomes the commit on `develop`. The branch's own commits can say anything.
5. Add a line to the `Unreleased` section of [CHANGELOG.md](CHANGELOG.md) when the change is visible to users.
6. Describe what changed and why, and how you tested it. Add a screenshot for interface changes.
7. When `develop` has moved and the branch conflicts with it, rebase it (`git fetch origin && git rebase origin/develop`) or merge `develop` into it.

Every pull request runs the CI ([.github/workflows/ci.yml](.github/workflows/ci.yml): typecheck, tests, site build) and the title check ([.github/workflows/pr-title.yml](.github/workflows/pr-title.yml)). A maintainer reviews it and merges it once both pass.

## Releases

Maintainers release what `develop` holds:

1. On a branch `release/0.12.0` made from `develop`, `node scripts/version.ts 0.12.0` sets the version of every package and of the desktop app and dates the changelog's `Unreleased` section as `0.12.0`. Commit it as `chore(release): 0.12.0` and merge it into `develop`.
2. Open a pull request from `develop` into `main` and merge it with **Create a merge commit**, never a squash: `main` must keep `develop`'s commits, or the next release conflicts.

The desktop workflow ([.github/workflows/desktop.yml](.github/workflows/desktop.yml)) then finds a version on `main` without a tag: it builds the app on Windows, macOS and Linux, publishes the GitHub release `v0.12.0` with that changelog section as its notes, and deploys the site again. No tag to push by hand: the workflow makes it.

An urgent fix to the released version starts from `main` instead: a `fix/…` branch with the fix and a patch version (`node scripts/version.ts 0.11.2`), merged into `main`, which releases it the same way. A pull request from `main` into `develop` (a merge commit too) then brings it back; in the changelog, keep both sides.

### The companion on npm

The assistant's local companion is published on npm as `@qualris/tramme` (npm refuses the bare name `tramme`, too close to an existing package). Users start it with `npx @qualris/tramme`, or install it once with `npm install -g @qualris/tramme` and start it with `tramme`: the package's command keeps that name. The name is `COMPANION_PACKAGE` in `packages/assistant`, which the build and the command the editor shows both read. `pnpm companion:build` ([packages/companion/build.ts](packages/companion/build.ts)) writes the package in `packages/companion/dist/`:

- `bin/tramme.mjs` is the companion in one file, with Tramme's own packages inside it.
- `package.json` is the published manifest: the name `@qualris/tramme`, the command `tramme`, public access, the version of `packages/companion` (the project's, set by `scripts/version.ts`), the licence, the author and the dependencies npm installs beside it (the Claude Agent SDK, the MCP SDK, cross-spawn, zod).
- `README.md` is what npm shows ([packages/companion/README.md](packages/companion/README.md), with the site's address).
- `LICENSE` is the root licence.

transformers.js stays out of the package: the companion installs it in `~/.tramme/whisper` at its first transcription, at the version the editor uses.

**On its own.** [.github/workflows/companion.yml](.github/workflows/companion.yml) runs when a push to `main` changes `packages/companion/package.json`, which every new version does. It checks the types, runs the companion's tests, builds the package, installs it from its archive in an empty folder and starts it, then publishes it if npm does not have that version yet. It publishes through npm's trusted publishing: GitHub proves the run to npm, no npm token is kept in the repository, and npm shows where the package was built (provenance). A manual run on `main` (Actions, Companion on npm, Run workflow) does the same, and publishes nothing when the version is already there.

**Once, to let the workflow publish.** npm sets trusted publishing on an existing package, so the first version is published by hand (below), then:

1. On [npmjs.com](https://www.npmjs.com), the package `@qualris/tramme`, Settings, Trusted Publisher: choose GitHub Actions and give the owner `kyogreultima`, the repository `tramme`, the workflow file `companion.yml`, no environment.
2. In the same settings, Publishing access: *Require two-factor authentication and disallow tokens*. Only the workflow, and a maintainer with the two-factor code, can publish then.

**By hand** (the first version, or when the workflow cannot run). The account:

1. The package lives in the scope of the npm account `qualris`. Create it on [npmjs.com](https://www.npmjs.com/signup) if it does not exist yet, and turn on two-factor authentication for login and publishing (Account, Two-Factor Authentication).
2. Sign in on the computer that publishes: `npm login`, then `npm whoami` must answer `qualris`.

Then, once the release has reached `main` (see above):

1. Check out `main` and make sure it holds the released version (`node -p "require('./packages/companion/package.json').version"`).
2. Install and check:

   ```sh
   pnpm install --frozen-lockfile
   pnpm typecheck
   pnpm exec vitest run packages/companion
   ```

3. Build: `pnpm companion:build`. It prints the version and the size of `bin/tramme.mjs` (about 160 KB).
4. Look at what will be sent: `npm pack --dry-run ./packages/companion/dist`. It must list exactly `LICENSE`, `README.md`, `bin/tramme.mjs` and `package.json`, under the right version.
5. Try it as a user, in an empty folder outside the repository, with no companion already running on port 4317:

   ```sh
   npm pack ./packages/companion/dist --pack-destination <empty folder>
   cd <empty folder>
   npm install ./qualris-tramme-<version>.tgz
   npx tramme --version
   npx tramme
   ```

   It must print the version, then `Tramme companion ready`, the agents found and `automatic pairing for: https://app.tramme.dev, http://tramme.localhost, tramme://localhost`. Open the app, check that the assistant pairs and that its model menu lists the agents, then stop the companion with Ctrl+C.
6. Publish: `npm publish ./packages/companion/dist`. The access is public through the manifest; npm asks for the two-factor code.
7. Check, from another folder: `npm view @qualris/tramme version` gives the new version, `npx @qualris/tramme@latest --version` gives it too, and after `npm install -g @qualris/tramme`, `tramme --version` as well.

A published version can never be published again, even after it is removed. If a version is wrong, publish the fix as a patch version (after 0.26.0, `node scripts/version.ts 0.26.1`, as for an urgent fix) and mark the bad one with `npm deprecate @qualris/tramme@<version> "<what to use instead>"`. `npm unpublish` works only in the first 72 hours, and only while no other package depends on that version.

## Android

The Android app is the desktop crate built for Android (`apps/desktop`, the Kotlin in `apps/desktop/plugin-device`). The released `.apk` and `.aab` are built and signed on CI only: the generated Android project is not committed, CI makes it and builds it ([.github/workflows/android.yml](.github/workflows/android.yml), called by the desktop and desktop-beta workflows).

**On a phone, from your machine.** Install JDK 17, the Android command-line tools (platform-tools, `platforms;android-36`, `build-tools;36.0.0`, `ndk;27.2.12479018`, the same NDK as CI) and `rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`; set `JAVA_HOME`, `ANDROID_HOME` and `NDK_HOME`; on Windows, turn on the developer mode (the CLI links the built library into the project). Then, once, `pnpm tauri android init --ci` and copy `apps/desktop/src-tauri/icons/android/` over `apps/desktop/src-tauri/gen/android/app/src/main/res/` (as CI does). With the phone plugged in, USB debugging on: `pnpm android:build --apk --debug --target aarch64` then `adb install -r` the `.apk` it names, or `pnpm android:dev`; `adb logcat` tells why the app stops. Without a USB driver for the phone, wireless debugging works: `adb pair <ip:port> <code>` (the port `adb mdns services` lists), then `adb connect <ip:port>`. The Android icons are written by `node scripts/app-icons.ts`.

**The upload key, once.** Set the repository secrets `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_PASSWORD`, run the workflow *Android upload key* by hand (it makes `upload.jks`, certificate `CN=Tramme, O=Qualris`, alias `tramme`), download its artifact, and store `base64 -w0 upload.jks` as `ANDROID_KEYSTORE_BASE64` and `tramme` as `ANDROID_KEY_ALIAS`. Keep a copy of the file offline and delete the artifact. If the key is lost, Google can reset the upload key (Play App Signing holds the real one).

**What a run produces.**

- With the four secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`): a signed `tramme-android.apk`, published in the GitHub release next to the computers' installers (the stable one from `main`, a prerelease from `develop` for the beta), which the site offers on its download page; and a signed `tramme-<version>.aab` in the run's artifacts (`android-private`), for the Play Console. The signing step fails unless the certificate names Qualris.
- Without them: an unsigned debug `.apk` in the run's artifacts, a notice, and nothing Android in the release. The rest of the release goes on.

**The Play Console.** Download `android-private` from the run of the release, upload the `.aab` to a release of the app (Play App Signing on). The beta is its own product, *Tramme Beta* (`app.tramme.beta`), installable next to the stable app; the store listing, the privacy policy and the content rating are the owner's.

**The `.apk` of the site and the Play Store's cannot update each other** (not signed by the same key): moving from one to the other means uninstalling first, and the projects stored in the app go with it unless exported. The download page says so.

**Checks on a phone**, with the `.apk` from the site: create a project; import a video from the gallery; edit; export a 9:16 video of at least 60 seconds without a crash; find it in the gallery and share it; sign in to the account; save a provider key, close the app and reopen it, the assistant still works; the back button closes a menu or a dialog first, then goes back, then leaves the app; no purchase entry point shows anywhere.

## License and sign-off

Tramme is under the [Functional Source License 1.1, ALv2 Future License](LICENSE) (FSL-1.1-ALv2). By contributing, you agree that:

- your contribution is licensed under that licence, and under any later licence that the project's author chooses for the project, the same one on the same terms or another, a commercial one included;
- you wrote it, or you have the right to submit it under those terms, as the [Developer Certificate of Origin](https://developercertificate.org/) says.

Show it by signing off every commit: `git commit -s` adds a `Signed-off-by: Your Name <you@example.com>` line. Contributions made before this change, up to version 0.16.0, were made under the Apache License 2.0 and keep it: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
