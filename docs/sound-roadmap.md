# Sound roadmap

How the assistant makes the sound of a video, not only its picture: effects on the moments that matter (a whoosh on a transition, a hit on a title, a riser before a reveal), ambiences, music beds and voice-overs. Before this plan Claude did it from a terminal (Claude Code), writing scripts that computed WAV files; the editor's assistant could not.

Status: steps 1 to 9 done. What is left is listed under each step. Tick the boxes as steps land, and keep this file as the reference instead of re-deciding the plan.

## Why

In Tramme a sound is always a file: an `audio` layer plays an asset from `start`, between its in and out points (`packages/core/src/audio.ts`). There is no node that synthesises sound at render time, and there should not be one: rendering stays a pure function of time.

So making a sound means making a file. From a terminal, Claude writes a script; the editor's assistant had no terminal, `write_file` writes text only, and its audio tools only analysed (`beats`, `get_transcript`, `cut_media`).

A model cannot hear. Designing a sound blind (synthesis) has a low ceiling for anything realistic; choosing among described recordings is what it does well, the way a motion designer works with a sound library. Hence the order: recordings first, code for what they lack, providers for what neither can make.

## Principles

CLAP compares sounds to text locally when its browser model is available; the catalog's 421 vectors are precomputed. Word search continues without the model or a connection.

- **Authoring time and render time are separate**, as for the plugins ([plugins-roadmap.md](plugins-roadmap.md#principles)). A sound is made once, saved as an asset with what made it (`assets/sounds/<name>.sound.json`: its code and seed, or its prompt and provider), and played by an `audio` layer.
- **One mixer.** The preview, the browser exports and the command line mix with the same code (`packages/render/src/audio.ts`): filters, gain curves, fades, reverb, speed sound the same everywhere. The command line mixes in its page and hands ffmpeg the finished track.
- **One mechanism for the assistant and the editor.** The sound tools are editor tools: the assistant calls them with `use_tool`, the user from the `/` menu. Their layers come as a proposal.
- **The model hears with its eyes.** Every sound carries measures (`soundFigures` in `@tramme/core`): length, the moment it lands on, peak, loudness, where its sound starts and ends. The tools answer with them, and with a waveform picture.
- **The landing moment goes on the frame.** A hit, the pass of a whoosh, the top of a riser: placed so that moment falls on the time asked for, not the file's start.
- **The picture's own timing, not typed times.** The moments a sound lands on come from the animation (`soundCues`): never a time the model computed by hand.
- **Real recordings, and checks that decide.** Hits, clicks and whooshes are recordings, never code; the checks measure the mix (as `qa.py` does in [opus-sound-layer](https://github.com/Bodila51/opus-sound-layer), whose method this follows) and a human does the final listen.

## Steps

### Step 1. Shared audio plumbing

- [x] The sound of a layer read once (`audioClips`): gain and its curve (animated `gain`), `fadeIn`, `fadeOut`, `rate`, `lowCut`, `highCut`, `reverb`, on audio layers and the sound of videos (`packages/nodes/src/sound.ts`).
- [x] One mixer (`clipChain`, `playClip`, `mixComposition`, `encodeWav`) used by the preview, the browser exports and the command line; the two ffmpeg filter graphs of the command line removed.
- [x] Measures of a sound (`soundFigures`): what the tools, the catalog and the checks read.

### Step 2. The sound library

- [x] Whole sound families can be banned from search; at equal scores, the user's library comes first.
- [x] CLAP ranks sounds by meaning and judges candidate recordings when available. Word search remains the fallback. `scripts/sound-clap.ts` rebuilds the shipped vectors in `sounds/clap.bin` without redownloading the sound library.
- [x] Anonymous Openverse accepts credited CC BY recordings as well as CC0; `music-find` keeps eligible Jamendo music and saves its beat analysis.

- [x] 421 recordings from Kenney's packs (CC0, public domain): impacts, interface sounds, digital sounds, jingles, sci-fi, UI (`sounds/`, 5.2 MB), measured in Chrome by `scripts/sound-library.ts` into `sounds/catalog.json`, shipped with the editor.
- [x] Sounds written as code where the recordings lack (`apps/editor/src/sound-presets.ts`): whoosh, swoosh, riser, reverse swell, sub boom, cinematic impact, thump, pop, tick, glitch, sparkle, power down, room tone.
- [x] One format for every source (`SoundEntry`, `packages/core/src/sounds.ts`) and a search by words with the kinds' synonyms, one sound per family (`searchSounds`).
- [x] The user's own library shared by the projects (`/api/sounds`, R2 `library/sounds/`, a sound's description kept in its metadata), with the plugin library on one shelf mechanism; `sound-keep` puts a project's sound there.
- [x] `sfx` tool: search, then place a sound on moments, its variants alternating, a lone sound's speed varied slightly when it repeats; copied into the project.
- [x] Recordings found on demand (`sound-find`): CC0 recordings of Freesound through Openverse, each judged (`soundFlaws`: two events in one clip, a steady noise, clicks in a smooth sound, a clipped take) and the good ones kept in the user's library with their credit.
- [x] A sheet of the candidates (waveform over spectrogram) with each search, and recordings ranked before code for hits, clicks and whooshes.
- [x] Recorded whooshes, risers and foley shipped with the editor (the CC0 recordings judged by hand first).
  Done 2026-12-01: 27 CC0 recordings of Freesound in `sounds/recorded/` (2 whooshes, 4 risers, 4 impacts, 4 paper and 4 cloth sounds, a click, 4 typing and keys, 4 footsteps; 1.9 MB), each with its author and page in the catalog. Gathered by `scripts/sound-candidates.ts` through Openverse (Freesound's CC0 sounds only), judged by `soundFlaws` (19 refused: two events in one clip, a steady noise, clicks in a smooth sound, a clipped take); among the ones passed, the files that string several sounds together where the kind is one event (series of clicks, several whooshes in one file) were set aside, at the user's word to decide without them. `sounds/recorded.json` is the list, `scripts/sound-recordings.ts` makes the files and their entries; `scripts/sound-library.ts` keeps them when it makes the packs again. The variants of one sound share a family, so a sound placed many times alternates them. Searched by words, the recordings come first ("whoosh", "riser", "paper rustle", "footsteps", "keyboard typing", "cinematic impact").

Done when: asked for "a whoosh on each transition", the assistant finds one and proposes it at every transition, and the export plays it. Checked in Chrome: hits placed on the frame, MP4 with its AAC track, WAV loud at the right instants.

### Step 3. Sound in sync

- [x] A tap leads its cue by 60 ms, a click by 11 ms, and a whoosh follows by 37 ms; the sync check follows these shifts.

- [x] Moments named by the document (`momentsOf`): `now`, `entrances`, `exits` (of the layers given, or every visible one), `markers`, `cuts` (between video layers and from the `shots` analysis), `beats` and `bars` (from the `beats` analysis, where the music's layer plays it), on the composition's frames.
- [x] Aligned on the landing moment (`peak`) or the start (`start`, by default for music, voices, jingles, ambiences).
- [x] Cues read from the picture (`soundCues`, `@tramme/core`): every frame placed, each layer followed on screen; a cut (half the frame changes), a move at its fastest, a land (it comes to rest), an appear (it shows); one cue a moment, the weak ones next to a strong one dropped; the heroes, about one in four seconds, spaced, the end card among them. The `cues` tool lists them; `on` takes `cues`, `heroes`, `moves`, `lands`, `appears` (and `cuts` includes the picture's), and a layer placed on a cue says what it underlines (`visual`) and its `weight`.

### Step 4. Sounds written as code

- [x] `synth` tool: Web Audio code on an `OfflineAudioContext` (`renderSynth`) with a kit: seeded `random`, `noise` (white, pink, brown), `env` (linear or exponential ramps); brought to a -1 dBFS peak; answers with its waveform and measures; the code and seed saved beside the file.

### Step 5. Teaching the model

- [x] System prompt, "Sound": which moments, the library first, code for what it lacks, a provider once, the levels, ducking, checking the mix.
- [x] `ai` notes on every sound tool; the `/sound-design` workflow.

### Step 6. Checks

- [x] Mono summing warns when cancellation loses at least 6 dB. A saved rhythm profile from reference films adds informational range checks; without one, this check is silent.

- [x] The `check` tool reads the mix: clipping, a mix far too loud or too quiet, two short sounds starting together.
- [x] Sounds against picture: an effect off its cue (1 frame for a hero, 2 for the others) or underlining a motion the picture does not make.
- [x] The mix measured as an engineer does (`apps/editor/src/mixing.ts`): the master's loudness (±1 LU) and true peak (≤ -1 dBTP), each effect heard over the bed in one of its bands (1.5 dB), a hero's body (3 dB), the music 8 LU under the voice, dips and silences nobody planned (a marker of kind `silence` plans one).
- [x] The picture of the mix for the assistant (waveform, spectrogram, the motion of the picture, a line at each effect, heroes red) and five moments for the user to check by ear.

### Step 7. Mixing

- [x] Pitched effects follow the detected music key within two semitones; tuned repeats keep a stable playback rate.

Shared with the plugins roadmap (step 10, audio processing).

- [x] Gain curves (keyframes on `gain`), fades, low and high cut, reverb, speed: in the preview and every export.
- [x] `duck` tool: the music lowered under each stretch of a transcript's speech, back between sentences.
- [x] `duck` without a transcript (plan M5): the voice layers (role `voice`, or given) listened to by the voice detector, in any language; `lead` lowers the music ahead of the voice; the volume curve it leaves is drawn on each clip in the timeline, its keys dragged.
- [x] `fit_music` (plan M6): a music made to last the film, in three versions (bars cut out, a part looped or ended at a bar, its intro and ending kept), every join on the first beat of a bar and crossed; the clip's menu « Fit to the film… » plays each version alone before one is chosen.
- [x] Repairs before the noise (plan M8, `packages/core/src/repair.ts`): a 50/60 Hz hum and seven harmonics notched (found by itself), clicks drawn again by a linear predictor from the sound around them, clipped peaks redrawn, the room's late reverberation lowered by spectral subtraction, the wind's rumble lowered, the breaths between sentences brought down; `denoise` takes each as an option, and `studio_voice` does them all with a clear voice equaliser, dynamics and a level of -16 LUFS, the state before kept for the inspector's before/after.
- [x] Buses (`role`): the effects through one short room the composition sets (`sound.room`), the bed under them.
- [x] The master brought to the composition's loudness (`sound.loudness`, -14 LUFS by default, BS.1770) with a look-ahead true-peak limiter at -1 dBTP, in every export; the preview applies the same gain, measured ahead, and a limiter.
- [x] `mix` tool: each effect's gain set against the bed band by band (a support sound 3.5 dB over it in its easiest band, a hero 5 dB in its main one), capped in the bright band and under the bed's peaks, a sound crowding the one before brought down, one sound kept within 2 dB of itself.
- [x] A hero stacked (`sfx` with `sound: "a+b"`, peaks aligned, each 4 dB under), the bed stopping before it (`stop`) and thinning out into it (`build`, an animated `lowCut`).
- [x] Equaliser bands beyond the two cuts: `eqLow` (shelf at 120 Hz), `eqMid` (bell at `eqMidFreq`, 200–8000 Hz, Q 0.9) and `eqHigh` (shelf at 8 kHz), in dB on every sound layer and the sound of videos, one biquad per band set in the one mixer.
- [x] A compressor per sound (compress, 0 to 1): one DynamicsCompressor between the equaliser and the gain in the one mixer - the loud moments brought down (a voice kept level), harder as the amount grows, preview and exports alike.

### Step 8. Made by providers

Shared with the plugins roadmap (step 8, generated assets).

- [x] `generate-sound` tool through the Worker (`/api/generate`, keys kept on the server): sound effects and music beds (ElevenLabs), voice-overs (ElevenLabs, OpenAI, Gemini); saved with their prompt, provider, model and voice; optionally kept in the library.
- [x] Voice-overs with Eleven v4 by default (v4 Turbo, v3, Multilingual v2 and Flash in the Sound settings); the style becomes an audio tag on v4 and v3 (an accent included); music with `music_v2_5`.
- [x] `voices` tool and the voice picker of the settings: the account's voices and the shared library's (filtered by language, accent, gender, age), a library voice added to the account when the provider asks.
- [x] When the assistant applies its changes by itself, paid generations are not asked for: an allowance per turn (Sound settings), then the library takes over.
- [ ] Tried against the real providers (the tests answer for them; it costs money on each).
  Tried 2026-12-01 through `/api/generate` on the trial server, one short request each: Gemini's voice-over (`gemini-3.8-flash-tts`, voice Kore, 3.4 s of speech at −16.8 dB), and through Hydracept a 2 s sound effect (`eleven_text_to_sound_v2`), a 10 s music bed (`music_v2`) and a voice-over (`eleven_v4`), each decoded and heard at a level (−22 to −25 dB). On the way, two video jobs of 2026-11-20 held Hydracept's two concurrent workflows and every request was refused (`max_concurrent_workflows=2 exceeded`): cancelled through its API. Left: ElevenLabs and OpenAI called directly, which have no key on this machine. The sound candidates to ship are gathered by `node scripts/sound-candidates.ts`, for the box above.

### Recording, the library and voices by scene (plan M11 to M13)

- **Recording** (`voiceover-run.ts`, `ui/RecordSetup.tsx`): the microphone is chosen and its level shown before the take; the browser's noise reduction is a setting, off by default so the studio voice cleans the raw voice; a pre-roll of 1 to 5 s plays the film before the take to pick up where it stopped; the project's script shows with the shots while recording (`scriptCues`). A take over the same passage replaces the clip and keeps the earlier ones in `props.takes`, chosen again from the inspector. When the film comes back in the take (`echoScore`, a correlation over lags up to 300 ms), headphones are suggested.
- **The library** (`foley.ts`, the Sounds tab): sounds by family, sounds like one (`similarSounds`), the user's own (`isMine`: the library's `library` source), and a sound proposed for each cue of the picture (`foleyProposals`), each with a box; the ticked ones are laid together by the `sfx` tool.
- **Voices by scene** (`voice-script.ts`, `ui/VoiceScript.tsx`): the words of each shot cut into sentences, each made alone by the provider (`toMake` counts the characters billed), laid one after the other from its scene, at the speed chosen (the clips' `rate`, the pitch kept), with pauses written `[pause 1]` or `...` and words said another way. A changed sentence is made again alone; the captions follow the sentences laid (a transcript spread over each clip by its letters). No voice runs offline yet: see the owner's question M13 in the work plan.

### Step 9. Delivery

- [x] `credits` tool: where each sound of the composition comes from and its license (`assets/sounds/CREDITS.md`), from what the tools keep beside each file.
- [x] The sounds placed by the tools go in a `Sound` group at the bottom of the stack; the layer menu puts loose sounds there.

Since plan M14, the sound sent apart lines up elsewhere: the stems ZIP (mix, voice, music, effects, ambience, all the same length, no master) can start each file with the same one-frame 1 kHz beep two seconds before the film, or carry the composition's markers as WAV cue points (`sound-sync.ts`); and an MP4 or WebM can hold each stem as a sound track of its own after the mix, named after its role and not played by default.

## Out of scope

- Sound synthesised at render time: sounds are files.
- Editing recorded sound beyond cuts, gains, fades, filters and reverb.

## Flagship results and what they need

| Result | Steps |
|---|---|
| Motion design with sound effects: whooshes on transitions, hits on titles, a riser before the reveal | 2, 3 |
| Logo sting: a recorded jingle or a designed sound on the logo's entrance | 2, 4 |
| Social clip with a music bed that ducks under the voice | 7, 8 |
| Explainer with voice-over and sound effects on the cuts | 3, 7, 8 |
