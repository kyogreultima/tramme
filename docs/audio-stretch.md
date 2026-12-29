# Changing the pitch of a sound: Tramme's shifter against Signalsmith Stretch (plan M7)

Tramme keeps a sound's length while moving its pitch with one function (`createPitchShifter`, `packages/render/src/pitch.ts`): two read heads slide through a short delay line at the new pitch, each faded over its window so neither is heard as it jumps back. It runs in the live preview and in the exports alike, in an AudioWorklet.

[Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/) (MIT, WebAssembly, 113 kB as an ES module) works in the frequency domain. Plan M7 asks for it to be adopted only if the listening **and** the measures say so. The measures are below; the listening is the owner's (« Questions au propriétaire » in PLAN-DE-TRAVAIL.md), so nothing has been adopted.

## How it was measured

`node scripts/measure-stretch.ts <SignalsmithStretch.mjs>` (the module from `npm pack signalsmith-stretch@1.3.2`): a synthetic voice (140 Hz with a vibrato of ±2 %, three formants, syllables at 4 Hz), a chord (A, C, E with two overtones each) and percussion (bursts of noise every 250 ms), 3 s at 48 kHz, each shifted +5 and −7 semitones. Tramme's shifter runs in Node; Signalsmith's in headless Chrome's OfflineAudioContext. The middle second of each output is measured:

- **pitch error**: the strongest frequency near the voice's fundamental or the chord's lowest note, against the shift asked (cents, lower is better);
- **harmonic purity**: the energy on the shifted partials against everything else (dB, higher is better);
- **level ripple**: how much the chord's loudness wobbles over 10 ms windows (%, the chord's own beating gives 15.8 %);
- **click spread**: over how long 80 % of each hit's energy is spread (ms, the original's is 3.0 ms; lower keeps the attack sharper).

## Results (2026-12-29)

| signal | shift | measure | Tramme | Signalsmith |
| --- | --- | --- | --- | --- |
| voice | +5 | pitch error | 22.4 cents | 2.0 cents |
| voice | +5 | harmonic purity | 18.5 dB | 22.6 dB |
| chord | +5 | pitch error | 25.8 cents | 6.7 cents |
| chord | +5 | harmonic purity | 26.7 dB | 21.1 dB |
| chord | +5 | level ripple | 15.0 % | 13.1 % |
| drums | +5 | click spread | 3.3 ms | 2.6 ms |
| voice | -7 | pitch error | 40.8 cents | 1.3 cents |
| voice | -7 | harmonic purity | 24.8 dB | 24.7 dB |
| chord | -7 | pitch error | 53.5 cents | 11.2 cents |
| chord | -7 | harmonic purity | 25.2 dB | 19.9 dB |
| chord | -7 | level ripple | 24.6 % | 20.1 % |
| drums | -7 | click spread | 4.2 ms | 2.9 ms |
| drums | 0 | click spread (original) | 3.0 ms | 3.0 ms |
| voice | 0 | pitch error (original) | 1.0 cents | 1.0 cents |
| chord | 0 | pitch error (original) | 0.2 cents | 0.2 cents |
| chord | 0 | level ripple (original) | 15.8 % | 15.8 % |

## What it says

- Signalsmith lands the pitch where it was asked (1 to 11 cents off; the original measures 0.2 to 1 cent); Tramme's shifter reads 22 to 54 cents off, most at −7 semitones. Part of that may be the measure: the two heads' crossfades add sidebands that can pull the peak, and a voice may still sound in tune; the listening will tell.
- On the voice, Signalsmith is purer at +5 and level at −7; on the chord, Tramme's shifter is purer by about 5 dB.
- Both keep the chord's loudness about as steady as it is; Signalsmith a little steadier.
- Signalsmith keeps the attacks sharper (2.6 to 2.9 ms against 3.3 to 4.2 ms).

Adopting it would mean a 113 kB module and its worklet loaded where a sound's pitch moves, in the preview and in the offline mix of the exports, with its latency compensated.
