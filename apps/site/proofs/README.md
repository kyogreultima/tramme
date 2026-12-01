# Proofs

Each major feature shown working on real footage that does not already show the result, before and after, on the site's features page (the Before and after section, `apps/site/src/components/Proofs.astro`, fed by `apps/site/src/lib/proofs.ts`). A proof is what a visitor can check with their own eyes; a sentence on a page is a claim.

Each proof is a manifest here, `<id>/proof.json` (its source's address, hash, licence and author, the part used, the steps run in the editor, the texts in both languages, the measure), made again by `node scripts/proofs.ts <id>`: the source downloaded into `out/proofs/<id>/` (never committed, the hash checked), the before and the after rendered by the command line, the stills written to `apps/site/src/assets/proofs/` and the clip to `apps/site/src/videos/`. A manifest with a `draft` field is not shown: it says what it waits for.

The first grading test was run on a clip that was already clean: the difference did not show, and nobody believed it. The same test on flat log footage showed it at once, and it also found a real defect (out-of-gamut colours turning cyan) that a clean clip would never have shown. So a proof does two jobs: it convinces, and it tests the feature on the material it exists for.

## Principles

- **A source that has the problem.** Flat log for grading, a shaking hand for stabilisation, a noisy room for voice cleanup, a horizontal shot for a vertical reframe. Never footage that already looks done.
- **Untouched, and free to show.** Downloaded as published, its licence read on the day and recorded with the author and the page. Accepted when the licence allows modification and website use: Pexels, Pixabay, Unsplash (photos), CC0, CC BY and CC BY-SA (the derived clip is then published under CC BY-SA, said under it), public domain (NASA, the Prelinger Archives on the Internet Archive, LibriVox for voices), the Blender open films (CC BY). Each licence is re-read before use: they change.
- **Everything in Tramme.** No step outside the app: no hand retouch, no other grader, no re-encode with filters. The settings used are saved with the proof and shown under it, so anyone can redo it.
- **The same frame, the same time.** Before and after compared at the same instant, at the same size, encoded the same way.
- **Representative, not picked.** The proof uses the default or a stated setting; the clip is chosen for its problem, not for where the tool happens to shine. A feature that fails its proof is fixed first, as the grading was.
- **A measure where there is one.** Stabilisation: the residual motion in pixels per frame. Voice cleanup: the noise floor in dB. Silences: the seconds taken out. Upscaling: a crop at 200 %. Written beside the proof.
- **People shown with respect.** Pexels and Pixabay forbid showing identifiable people in a bad light: a retouch proof shows a subtle change on a neutral portrait and says it is retouched. No proof alters what a real person says (no lip sync, no dubbing of identifiable people).
- **Light.** Per proof: stills at most 800 KB each, a clip at most 4 MB (WebM VP9 first, MP4 fallback, a WebP poster), no sound unless the proof is about sound. Nothing of a proof loads before the visitor picks it.


## Not proven here

- **Lip sync and dubbing**: they change what a real person says; no proof on someone who has not agreed to it.
- **Voice and music apart**: blocked (`docs/editing-roadmap.md`: the one MIT export of HTDemucs measured does not put speech in its vocals).
- **HDR export**: done on the command line; a before and after on a screen that is not HDR shows nothing.
- **Features without a before and after** (transitions, packs, the studio's notes): shown by the examples and the showreel, not here.

## Decisions

1. Sources are never committed: the manifest holds their address and hash, `out/proofs/` holds the files.
2. A proof that would need a step outside Tramme is not published; the missing step becomes work on the feature.
3. The texts say what was done and what was not, in plain words, and name the engine when a better one is planned (interpolation, upscaling).
4. A source published in a format browsers no longer read (Ogg Theora, common on Wikimedia Commons) is taken in the form its host publishes too (Commons' WebM), named in the proof's settings: no conversion of ours.
