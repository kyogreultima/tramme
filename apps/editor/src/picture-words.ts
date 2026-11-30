// Words drawn in a picture, found and read on this machine by PaddleOCR's
// two mobile networks (chosen in the settings' Models section): the detector
// finds the lines of text, the recognizer reads each one, and only a line that
// reads as words is kept (a row of round lights, a flag, a pattern is found
// by the detector and dropped by the reading). The checks need to know that a
// picture carries words, which can be neither translated nor corrected.
// Nothing is bundled: the models download the first time a picture is read,
// and stay in the browser's cache.

import { charactersOf, isWords, linesOf, readCtc, readSize, type Rect } from '@tramme/core';
import { hubFile } from './cutout.ts';
import type { ModelEntry } from './models.ts';
import { canvas, onDemand } from './perception.ts';
import { chosenModel } from './settings.ts';

/** a line of words in a picture: where it is, in fractions of the picture, and what it reads */
export type WordsLine = Rect & { text: string };
/** the lines of words of a picture */
export type WordsIn = (picture: CanvasImageSource, width: number, height: number) => Promise<WordsLine[]>;

/** the lines read at most per picture, the largest first: past them, a picture is a page of text and says so already */
const MOST = 24;
/** the height the recognizer reads a line at, and its longest width */
const LINE = 48, WIDEST = 3200;

const READERS = new Map<string, () => Promise<WordsIn>>();

type Ort = typeof import('onnxruntime-web/webgpu');

/**
 * A network run on the processor (WebAssembly). These two are small, and
 * every picture and every line has a size of its own: on the GPU each new
 * size compiles the network again, which costs far more than running it.
 */
async function runner(ort: Ort, model: ArrayBuffer) {
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  return async (x: Float32Array, dims: number[]) => (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, dims) }))[session.outputNames[0]];
}

/** a picture's pixels as PaddleOCR reads them: BGR planes, each normalised with the mean and deviation in that order */
function planes(g: CanvasRenderingContext2D, w: number, h: number, mean: readonly number[], std: readonly number[]): Float32Array {
  const px = g.getImageData(0, 0, w, h).data, n = w * h, x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[k * n + i] = (px[i * 4 + (2 - k)] / 255 - mean[k]) / std[k];
  return x;
}

/** the reader chosen on this computer, loaded once */
export function wordsReader(entry: ModelEntry = chosenModel('text')): Promise<WordsIn> {
  if (entry.adapter.kind !== 'text') return Promise.reject(new Error(`${entry.name} does not read words`));
  const a = entry.adapter;
  if (!READERS.has(entry.id)) READERS.set(entry.id, onDemand('the words reader', async () => {
    // transformers.js sets onnxruntime up (where its wasm files are): load it first
    await import('@huggingface/transformers');
    const ort = await import('onnxruntime-web/webgpu');
    const [det, rec, dict] = await Promise.all([hubFile(entry.source), hubFile(a.rec), hubFile(a.dict)]);
    const chars = charactersOf(new TextDecoder().decode(dict));
    if (!chars.length) throw new Error('the recognizer lists no characters');
    const [find, read] = await Promise.all([runner(ort, det), runner(ort, rec)]);
    return async (picture, width, height) => {
      const [w, h] = readSize(width, height, a.long), small = canvas(w, h);
      small.g.drawImage(picture, 0, 0, w, h);
      const prob = await find(planes(small.g, w, h, a.mean, a.std), [1, 3, h, w]);
      const lines = linesOf(prob.data as Float32Array, w, h, a).sort((p, q) => q.w * q.h - p.w * p.h).slice(0, MOST);
      const out: WordsLine[] = [];
      for (const r of lines) {
        // each line read from the picture itself, at its own resolution, 48 px high
        const sw = r.w * width, sh = r.h * height, lw = Math.min(WIDEST, Math.max(16, Math.ceil((LINE * sw) / sh))), line = canvas(lw, LINE);
        line.g.drawImage(picture, r.x * width, r.y * height, sw, sh, 0, 0, lw, LINE);
        const o = await read(planes(line.g, lw, LINE, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]), [1, 3, LINE, lw]);
        const said = readCtc(o.data as Float32Array, o.dims[1], o.dims[2], chars);
        if (isWords(said)) out.push({ ...r, text: said.text });
      }
      return out.sort((p, q) => p.y - q.y || p.x - q.x);
    };
  }));
  return READERS.get(entry.id)!();
}
