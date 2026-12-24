// Captions never go past their width (plan C5): transcripts in French (uppercase), German (compound
// words), Arabic and Japanese, in a vertical frame, at sizes 60 to 140, with a highlight box and an
// outline. Contributors without Chrome skip it (CHROME_PATH points to one).

import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { captionGroups } from '@tramme/core';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 1080, H = 1920, WIDTH = 900;
const SAID: Record<string, string[]> = {
  fr: ['Il', 'faut', 'anticonstitutionnellement', 'le', 'dire', '!', 'Vraiment', 'incroyable', '?'],
  de: ['Die', 'Donaudampfschifffahrtsgesellschaftskapitänsmütze', 'ist', 'weg', 'und', 'Rindfleischetikettierungsüberwachung', 'auch'],
  ar: ['مرحبا', 'بكم', 'في', 'هذا', 'الفيديو', 'الجديد', 'والاستثنائيةالمتواصلة', 'اليوم'],
  ja: ['今日は', 'とても', '良い天気ですね本当に素晴らしい一日になりそうです', 'よろしく'],
};
const transcriptOf = (language: string) => ({ version: 1, duration: SAID[language].length * 0.5, language, words: SAID[language].map((w, i) => ({ w, s: i * 0.5, e: i * 0.5 + 0.45 })) });

describe.skipIf(!CHROME)('captions in their width', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });

  for (const language of Object.keys(SAID)) {
    it(`keep ${language} inside the width at every size`, async () => {
      const t = transcriptOf(language);
      fs.writeFileSync(path.join(page.dir, `captions-${language}.json`), JSON.stringify(t));
      const bad: string[] = [];
      for (const size of [60, 100, 140]) {
        const doc = {
          schema: 'tramme/1', meta: { title: 'captions' }, tokens: {}, root: 'main',
          assets: { words: { type: 'json', src: `captions-${language}.json` } },
          compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: t.duration, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
            layers: { cap: { type: 'captions', transform: { position: [W / 2, H / 2] }, props: { transcript: 'words', size, width: WIDTH, uppercase: language === 'fr' || language === 'de', highlight: 'box', animation: 'none', stroke: '#333333', strokeWidth: 4 } } },
            order: ['cap'] } },
        };
        await page.call('open', doc, { raster: 'cpu' });
        for (const g of captionGroups(t.words as never)) {
          const r = await page.call('still', (g.s + g.e) / 2);
          expect(r.errors).toEqual([]);
          const px = await page.pixels(r.url, W, H);
          let lo = W, hi = -1;
          for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x++) if (px[(y * W + x) * 3] + px[(y * W + x) * 3 + 1] + px[(y * W + x) * 3 + 2] > 24) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
          if (hi < 0) bad.push(`${size} px "${g.words.map((w) => w.w).join(' ')}": nothing drawn`);
          else if (lo < W / 2 - WIDTH / 2 - 1 || hi > W / 2 + WIDTH / 2 + 1) bad.push(`${size} px "${g.words.map((w) => w.w).join(' ')}": x ${lo}..${hi}`);
        }
      }
      expect(bad).toEqual([]);
    }, 240_000);
  }
});
