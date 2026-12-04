// The checks that read a picture asset: words drawn in it, and a picture
// shown larger than it is. They read a reading of the picture (its size, the
// lines of text found in it) that the editor makes for every picture on
// screen, so they hold for any picture, generated, imported or found.

import { s2 } from './check-report.ts';
import type { CheckType, PlacedLayer, QualityIssue } from './checks.ts';
import type { Rect } from './registry.ts';
import { pictureRect } from './track.ts';

/** the picture of a media layer in its frame, as the node draws it (cover crops around its focus, contain fits, fill stretches) */
export const pictureOf = (p: PlacedLayer, f: Rect, picW: number, picH: number): Rect =>
  pictureRect(String(p.props.fit ?? 'cover'), f.w, f.h, picW, picH, Array.isArray(p.props.focus) ? p.props.focus as number[] : undefined);

/** what the editor read of a picture asset: its own pixel size, and the lines of text found in it */
export interface PictureReading {
  kind: 'picture';
  width: number;
  height: number;
  /** the lines of words drawn in it, in fractions of the picture, with what each reads; absent when the picture was not read for words */
  words?: (Rect & { text?: string })[];
}
export const isPictureReading = (x: unknown): x is PictureReading =>
  !!x && typeof x === 'object' && (x as PictureReading).kind === 'picture' && (x as PictureReading).width > 0 && (x as PictureReading).height > 0;

/** the data id a picture's reading is served under */
export const pictureReadingId = (asset: string) => `picture-${asset}`.slice(0, 64);

const mediaAsset = (p: PlacedLayer) => (p.node.type === 'image' || p.node.type === 'video' ? String(p.props[p.node.type] ?? '') : '');
const name = (p: PlacedLayer) => p.layer.name ?? p.id;

/** a picture is drawn at most this many times its own pixels before it shows soft (a note), and before it shows blurred (a warning) */
const SOFT = 1.4, BLURRED = 2;
/** the share of a picture its words take before they are a warning rather than a note */
const WORDS_AREA = 0.01;

const upscaled: CheckType = {
  name: 'picture-upscaled', title: 'Picture too small', description: 'a picture or a video shown larger than its own pixels, which shows soft or blurred',
  texts: ['{name} is shown {k} times larger than its pixels at {t} s: it will look blurred', '{name} is shown {k} times larger than its pixels at {t} s: it will look soft'],
  run({ samples, data }) {
    const worst = new Map<string, { k: number; t: number; p: PlacedLayer; width: number; height: number }>();
    for (const s of samples) {
      for (const p of s.layers) {
        const asset = mediaAsset(p);
        if (!asset || !p.box || p.opacity < 0.3) continue;
        const r = data(pictureReadingId(asset));
        if (!isPictureReading(r)) continue;
        // the picture as it is drawn in its frame: cover enlarges it to fill, contain fits it
        const shown = pictureOf(p, p.box, r.width, r.height);
        const k = Math.max(shown.w / r.width, shown.h / r.height);
        if (k > (worst.get(p.id)?.k ?? SOFT)) worst.set(p.id, { k, t: s.t, p, width: r.width, height: r.height });
      }
    }
    return [...worst.values()].map(({ k, t, p, width, height }): QualityIssue => {
      const blurred = k >= BLURRED, times = Math.round(k * 10) / 10;
      return {
        check: 'picture-upscaled', severity: blurred ? 'warning' : 'info', t: s2(t), layers: [p.id], rank: k,
        message: `${name(p)} is shown ${times} times larger than its own ${width}×${height} pixels at ${s2(t)} s: it will look ${blurred ? 'blurred' : 'soft'}. Show it smaller, or take a larger file of it (an image generated again at a larger size, or upscaled).`,
        say: { text: blurred ? '{name} is shown {k} times larger than its pixels at {t} s: it will look blurred' : '{name} is shown {k} times larger than its pixels at {t} s: it will look soft', params: { name: name(p), k: times, t: s2(t) } },
      };
    });
  },
};

const words: CheckType = {
  name: 'picture-words', title: 'Words in a picture', description: 'words drawn inside a picture, which cannot be translated, corrected or captioned',
  texts: ['{name} has words drawn in it: they cannot be translated or corrected'],
  run({ samples, data }) {
    const out = new Map<string, QualityIssue>();
    for (const s of samples) {
      for (const p of s.layers) {
        const asset = mediaAsset(p);
        if (p.node.type !== 'image' || !asset || !p.box || p.opacity < 0.3 || out.has(asset)) continue;
        const r = data(pictureReadingId(asset));
        if (!isPictureReading(r) || !r.words?.length) continue;
        const area = r.words.reduce((a, w) => a + w.w * w.h, 0), said = r.words.map((w) => w.text).filter(Boolean).join(' / ');
        // words that take a real part of the picture are a warning; a sign far in a photo is a note
        const big = area >= WORDS_AREA;
        out.set(asset, {
          check: 'picture-words', severity: big ? 'warning' : 'info', t: s2(s.t), layers: [p.id], rank: area,
          message: `${name(p)} (asset ${asset}) has ${r.words.length} line${r.words.length > 1 ? 's' : ''} of words drawn in it${said ? ` ("${said.length > 120 ? `${said.slice(0, 120)}…` : said}")` : ''}, ${Math.round(area * 100)} % of the picture: words inside a picture cannot be translated, corrected or read aloud by captions, and generated pictures often misspell them. Unless it is a logo, a sign of a real place or a screenshot meant as it is, take a picture without words and write them as a text layer above it.`,
          say: { text: '{name} has words drawn in it: they cannot be translated or corrected', params: { name: name(p) } },
        });
      }
    }
    return [...out.values()];
  },
};

export const PICTURE_CHECKS: CheckType[] = [words, upscaled];
