// node scripts/measure-stems.ts <model.onnx> <speech.f32> <music.f32>
//
// The measure a stem separator must pass before Tramme uses it on speech (the
// one HTDemucs failed, docs/editing-roadmap.md): mono 44.1 kHz float samples
// of a talk alone and of music alone; the talk alone must come out in the
// dialogue stem, and the talk over the music at an equal level must come out
// closer to the talk (the gain in signal-to-distortion, dB) with the music
// in the music stem. Runs the network in onnxruntime-node, the spectra by
// packages/core/src/stems.ts as the editor does.

import fs from 'node:fs';
import { createRequire } from 'node:module';
import { addStems, rms, stemFrames, stemSegments, stemSignal, stemSlice, stemSpectrum, STEM_BINS, STEMS } from '../packages/core/src/stems.ts';

// onnxruntime-node comes with @huggingface/transformers (no package of the repository depends on it directly)
const require = createRequire(new URL('../node_modules/.pnpm/onnxruntime-node@1.30.0/node_modules/onnxruntime-node/package.json', import.meta.url));
const ort = require('onnxruntime-node') as typeof import('onnxruntime-node');
const [modelPath, speechPath, musicPath] = process.argv.slice(2);
const read = (p: string) => { const b = fs.readFileSync(p); return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.byteLength / 4)).slice(); };
const SEG = 529200;

const session = await ort.InferenceSession.create(modelPath);
console.log('inputs', session.inputNames, 'outputs', session.outputNames);

async function separate(x: Float32Array): Promise<Float32Array[]> {
  const stems = STEMS.map(() => new Float32Array(x.length)), frames = stemFrames(SEG);
  for (const start of stemSegments(x.length, SEG)) {
    const spec = stemSpectrum(stemSlice(x, start, SEG));
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', spec, [1, 2, STEM_BINS, frames]) });
    const y = out[session.outputNames[0]].data as Float32Array;
    addStems(stems, STEMS.map((_, k) => stemSignal(y, frames, SEG, k * 2 * STEM_BINS * frames)), start);
  }
  return stems;
}

const sdr = (ref: Float32Array, est: Float32Array) => {
  let s = 0, e = 0;
  for (let i = 0; i < ref.length; i++) { s += ref[i] * ref[i]; e += (ref[i] - est[i]) ** 2; }
  return 10 * Math.log10(s / Math.max(e, 1e-12));
};

const n = Math.min(read(speechPath).length, read(musicPath).length, SEG);
const speech = read(speechPath).subarray(0, n), musicRaw = read(musicPath).subarray(0, n);
const music = musicRaw.map((v) => (v * rms(speech)) / rms(musicRaw));
const mix = speech.map((v, i) => v + music[i]);

// the transform alone gives back what it was given
const back = stemSignal(stemSpectrum(speech), stemFrames(n), n);
console.log(`round trip: ${sdr(speech, back).toFixed(1)} dB`);

const t0 = Date.now();
const alone = await separate(speech);
console.log(`talk alone (rms ${rms(speech).toFixed(4)}): ${STEMS.map((s, k) => `${s} ${rms(alone[k]).toFixed(4)}`).join(', ')}  (${((Date.now() - t0) / 1000).toFixed(1)} s for ${(n / 44100).toFixed(0)} s)`);
const parts = await separate(mix);
console.log(`talk over music at an equal level: dialogue ${sdr(speech, parts[0]).toFixed(2)} dB against the mix's ${sdr(speech, mix).toFixed(2)} dB (gain ${(sdr(speech, parts[0]) - sdr(speech, mix)).toFixed(2)} dB); music stem ${sdr(music, parts[1]).toFixed(2)} dB against ${sdr(music, mix).toFixed(2)} dB`);
if (process.argv[5]) {
  const wav = (x: Float32Array, p: string) => {
    const b = Buffer.alloc(44 + x.length * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
    x.forEach((v, i) => b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2));
    fs.writeFileSync(p, b);
  };
  fs.mkdirSync(process.argv[5], { recursive: true });
  wav(mix, `${process.argv[5]}/mix.wav`); STEMS.forEach((s, k) => wav(parts[k], `${process.argv[5]}/${s}.wav`));
}
