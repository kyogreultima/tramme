import { describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { runChecks, type Layer, type TrammeDoc } from '../src/index.ts';

/** a 1920 x 1080 composition of 4 s holding a picture as a layer of the given size and fit */
function doc(picture: Partial<Layer>): TrammeDoc {
  return {
    schema: 'tramme/1', meta: { title: 'Pictures' }, tokens: {}, assets: { shot: { type: 'image', src: 'shot.png' } }, root: 'main',
    compositions: { main: { name: 'Main', width: 1920, height: 1080, fps: 30, duration: 4, layers: { photo: picture as Layer }, order: ['photo'] } },
  };
}
const photo = (size: [number, number], fit = 'cover', scale = 1): Partial<Layer> =>
  ({ type: 'image', transform: { position: [960, 540], scale: [scale, scale] }, props: { image: 'shot', size, fit } });
const read = (r: unknown) => (id: string) => (id === 'picture-shot' ? r : undefined);
const issues = async (d: TrammeDoc, r: unknown, check: string) =>
  (await runChecks(d, builtinRegistry(), 'main', { data: read(r) })).filter((i) => i.check === check);

describe('the checks that read a picture', () => {
  it('say when a picture is shown larger than its pixels, by how much', async () => {
    const small = { kind: 'picture', width: 640, height: 360 };
    // filling a 1920 frame: three times its pixels, blurred
    const [blurred] = await issues(doc(photo([1920, 1080])), small, 'picture-upscaled');
    expect(blurred.severity).toBe('warning');
    expect(blurred.say?.params?.k).toBe(3);
    // 1.5 times: soft, a note
    expect((await issues(doc(photo([960, 540])), small, 'picture-upscaled')).map((i) => i.severity)).toEqual(['info']);
    // its own size, or a large file: nothing
    expect(await issues(doc(photo([640, 360])), small, 'picture-upscaled')).toEqual([]);
    expect(await issues(doc(photo([1920, 1080])), { kind: 'picture', width: 3840, height: 2160 }, 'picture-upscaled')).toEqual([]);
    // the layer's scale counts, and cover enlarges a picture of another shape to fill
    expect(await issues(doc(photo([640, 360], 'cover', 2.5)), small, 'picture-upscaled')).toHaveLength(1);
    expect((await issues(doc(photo([1920, 1080], 'cover')), { kind: 'picture', width: 1000, height: 2000 }, 'picture-upscaled'))[0].say?.params?.k).toBe(1.9);
    // unread, nothing is said
    expect(await issues(doc(photo([1920, 1080])), undefined, 'picture-upscaled')).toEqual([]);
  });

  it('say when a picture has words drawn in it, once per picture', async () => {
    const words = [{ x: 0.1, y: 0.1, w: 0.5, h: 0.1, text: 'GRAND SALE' }, { x: 0.1, y: 0.25, w: 0.3, h: 0.08, text: 'today' }];
    const found = await issues(doc(photo([1920, 1080])), { kind: 'picture', width: 1920, height: 1080, words }, 'picture-words');
    expect(found.map((i) => `${i.severity}:${i.layers}`)).toEqual(['warning:photo']);
    expect(found[0].message).toContain('2 lines of words drawn in it ("GRAND SALE / today")');
    // a sign far in a photo: a note
    const sign = await issues(doc(photo([1920, 1080])), { kind: 'picture', width: 1920, height: 1080, words: [{ x: 0.05, y: 0.1, w: 0.04, h: 0.05, text: 'RBC' }] }, 'picture-words');
    expect(sign.map((i) => i.severity)).toEqual(['info']);
    expect(await issues(doc(photo([1920, 1080])), { kind: 'picture', width: 1920, height: 1080, words: [] }, 'picture-words')).toEqual([]);
    expect(await issues(doc(photo([1920, 1080])), { kind: 'picture', width: 1920, height: 1080 }, 'picture-words')).toEqual([]);
  });
});
