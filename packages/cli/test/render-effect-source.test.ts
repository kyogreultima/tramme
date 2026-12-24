// An effect's source layer (a matte, a displacement map, a depth map) where the treated layer is
// (plan B22): by default it stays where it is in the frame, also on a tilted layer drawn flat; with
// `follow: 'layer'` it moves, turns and tilts with the treated layer, as if placed inside it.
// Contributors without Chrome skip these (CHROME_PATH points to one).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME } from '../src/browser.ts';
import type { AuditPage } from '../../../scripts/audit/units.ts';

const W = 320, H = 180;
/** a white square matted by a small disc: the square moved or tilted, the disc where the case puts it */
const doc = (pic: Record<string, unknown>, follow: 'frame' | 'layer', disc: [number, number]) => ({
  schema: 'tramme/1', meta: { title: 'source' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: W, height: H, fps: 30, duration: 1, background: '#000000', motionBlur: { samples: 1, shutter: 0 },
    layers: {
      disc: { type: 'shape.ellipse', visible: false, transform: { position: disc }, props: { size: [50, 50], fill: '#FFFFFF' } },
      pic: { type: 'shape.rect', ...pic, props: { size: [120, 120], fill: '#FFFFFF' }, effects: [{ id: 'm', type: 'fx.matte', props: { source: 'disc', follow } }] },
    },
    order: ['disc', 'pic'] } },
});

describe.skipIf(!CHROME)('where an effect reads its source layer', () => {
  let page: AuditPage;
  beforeAll(async () => { page = await (await import('../../../scripts/audit/units.ts')).openAuditPage(); }, 120_000);
  afterAll(async () => { await page?.close(); });
  const at = async (d: unknown, pts: [number, number][]) => {
    await page.call('open', d, { raster: 'cpu' });
    const r = await page.call('still', 0.5);
    expect(r.errors).toEqual([]);
    const px = await page.pixels(r.url, W, H);
    return pts.map(([x, y]) => px[(y * W + x) * 3]);
  };

  it('stays in the frame by default: the square moved, the disc where it was', async () => {
    // the square at 200; the disc at 160 in the frame: lit where both are, dark at the square's middle
    expect(await at(doc({ transform: { position: [200, 90] } }, 'frame', [160, 90]), [[165, 90], [200, 90]])).toEqual([255, 0]);
  }, 60_000);

  it('follows the layer when asked: the disc at the square\'s middle wherever it goes', async () => {
    // the disc at [0, 0] in the square's own space: its middle
    expect(await at(doc({ transform: { position: [200, 90] } }, 'layer', [0, 0]), [[200, 90], [165, 90]])).toEqual([255, 0]);
    expect(await at(doc({ transform: { position: [100, 90], rotation: 30, scale: [1.2, 1.2] } }, 'layer', [0, 0]), [[100, 90], [160, 90]])).toEqual([255, 0]);
  }, 60_000);

  it('stays in the frame on a tilted layer too, and tilts with it when it follows', async () => {
    const tilted = { transform: { position: [160, 90], rotationX: 35 } };
    // staying: the disc at the frame's middle, lit there, dark at the edge of the square's picture
    expect(await at(doc(tilted, 'frame', [160, 90]), [[160, 90], [160, 120]])).toEqual([255, 0]);
    // the disc moved off the middle in the frame: the square's middle goes dark
    expect((await at(doc(tilted, 'frame', [100, 90]), [[160, 90]]))[0]).toBe(0);
    // following: the disc at the square's middle, squashed with it
    const follow = await at(doc(tilted, 'layer', [0, 0]), [[160, 90], [160, 125], [210, 90]]);
    expect(follow).toEqual([255, 0, 0]);
  }, 60_000);
});
