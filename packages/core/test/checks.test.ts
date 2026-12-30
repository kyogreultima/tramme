import { describe, expect, it } from 'vitest';
import { builtinRegistry } from '@tramme/nodes';
import { headOf, runChecks, sampleComposition, Evaluator, type CheckType, type Layer, type TrammeDoc } from '../src/index.ts';

/** a 1080 x 1920 composition of 6 s holding the given layers, in order */
function doc(layers: Record<string, Partial<Layer>>): TrammeDoc {
  return {
    schema: 'tramme/1', meta: { title: 'Checks' }, tokens: {}, assets: {}, root: 'main',
    compositions: { main: { name: 'Main', width: 1080, height: 1920, fps: 30, duration: 6, layers: layers as Record<string, Layer>, order: Object.keys(layers) } },
  };
}
const text = (s: string, extra: Partial<Layer> = {}, props: Record<string, unknown> = {}): Partial<Layer> =>
  ({ type: 'text', transform: { position: [540, 960] }, props: { text: s, size: 96, align: 'center', baseline: 'middle', ...props }, ...extra });
const checks = async (d: TrammeDoc) => (await runChecks(d, builtinRegistry())).map((i) => `${i.check}:${(i.layers ?? []).join('+')}`);

describe('the text past its box (plan R2.2)', () => {
  const words = 'Une offre valable pour tous les nouveaux abonnés jusqu’à la fin du mois de décembre';
  it('finds the lines that run past the height a block was given', async () => {
    expect(await checks(doc({ block: text(words, {}, { width: 600, height: 120, size: 64 }) }))).toContain('text-overflow:block');
    // shrunk to fit, a taller box, or no height: it holds
    expect(await checks(doc({ block: text(words, {}, { width: 600, height: 120, size: 64, fit: 'shrink', minSize: 10 }) }))).not.toContain('text-overflow:block');
    expect(await checks(doc({ block: text(words, {}, { width: 600, height: 900, size: 64 }) }))).not.toContain('text-overflow:block');
    expect(await checks(doc({ block: text(words, {}, { width: 600, size: 64 }) }))).not.toContain('text-overflow:block');
  });
  it('leaves a block shortened on purpose', async () => {
    expect(await checks(doc({ block: text(words, {}, { width: 600, size: 64, maxLines: 2 }) }))).not.toContain('text-overflow:block');
  });
});

describe('quality checks', () => {
  it('place layers in composition space, through their groups', () => {
    const d = doc({ g: { type: 'group', transform: { position: [100, 0], scale: [2, 2] }, children: ['t'] } as Partial<Layer>, t: text('Hi', { transform: { position: [10, 20] } }) });
    d.compositions.main.order = ['g'];
    const [s] = sampleComposition(new Evaluator(d, builtinRegistry()), 'main', 1);
    const t = s.layers.find((p) => p.id === 't')!;
    expect(t.textSize).toBeCloseTo(192);
    expect(t.box!.x + t.box!.w / 2).toBeCloseTo(120);
    expect(t.box!.y + t.box!.h / 2).toBeCloseTo(40);
  });

  it('place layers through the composition camera, as the renderer draws them', async () => {
    // a label well inside the frame, pushed past its edge by a zoom of 2 onto a point above it
    const d = doc({ label: text('Order book', { transform: { position: [540, 400] } }, { size: 48 }) });
    expect(await checks(d)).not.toContain('safe-zone:label');
    d.compositions.main.camera = { zoom: 2, pan: [0, -400] } as never;
    const [s] = sampleComposition(new Evaluator(d, builtinRegistry()), 'main', 1);
    const label = s.layers.find((p) => p.id === 'label')!;
    // 400 px above the centre, panned there, zoomed twice: on the frame's centre line, its type twice as high
    expect(label.box!.y + label.box!.h / 2).toBeCloseTo(960 - 2 * (560 - 400), 0);
    expect(label.textSize).toBeCloseTo(96);
    // a point 300 px left of the centre lands 600 px left of it, past the edge
    const wide = doc({ side: text('Bid', { transform: { position: [240, 960] } }, { size: 48 }) });
    wide.compositions.main.camera = { zoom: 2 } as never;
    expect(await checks(wide)).toContain('safe-zone:side');
  });

  it('read a tilted layer through its projected quad', async () => {
    const flat = text('Tilted price', {}, { size: 60 }), tilted = text('Tilted price', { transform: { position: [540, 960], rotationX: 70 } }, { size: 60 });
    expect(await checks(doc({ price: flat }))).not.toContain('text-size:price');
    // text turned by 70 degrees reads about 20 px high: smaller than a phone can read
    expect(await checks(doc({ price: tilted }))).toContain('text-size:price');
    const [s] = sampleComposition(new Evaluator(doc({ price: tilted }), builtinRegistry()), 'main', 1);
    const placed = s.layers.find((p) => p.id === 'price')!;
    expect(placed.textSize).toBeGreaterThan(18);
    expect(placed.textSize).toBeLessThan(25);
    const [f] = sampleComposition(new Evaluator(doc({ price: flat }), builtinRegistry()), 'main', 1);
    // the box is the quad's: shorter than the flat one
    expect(placed.box!.h).toBeLessThan(f.layers[0].box!.h * 0.6);
  });

  it('find nothing to say on a clean composition', async () => {
    // two notes, no warning: nothing moves, and a title on a flat background is a flat plate
    expect(await checks(doc({ title: text('A clear title', { in: 0.5 }) }))).toEqual(['stillness:', 'flat-plate:']);
  });

  it('find text too small, too brief, past the edges, and overlapping', async () => {
    const found = await checks(doc({
      tiny: text('small print', {}, { size: 20 }),
      brief: text('a sentence far too long to be read in half a second', { in: 1, out: 1.5, transform: { position: [540, 400] } }),
      edge: text('Off the side', { transform: { position: [1060, 1500] } }),
      a: text('Overlap one', { transform: { position: [540, 1200] } }),
      b: text('Overlap two', { transform: { position: [560, 1210] } }),
    }));
    expect(found).toEqual(expect.arrayContaining(['text-size:tiny', 'text-time:brief', 'safe-zone:edge', 'text-overlap:a+b']));
    expect(found).not.toContain('text-size:edge');
  });

  it('measure heavy capitals wider than lower case, without a canvas', async () => {
    // a keyword of a short, 120 px black capitals, centred in 1080: drawn about 1070 px wide, to the edges
    const loud = text('NOT CUTTING IT', {}, { size: 120, weight: 900, tracking: -0.02 });
    expect(await checks(doc({ loud }))).toContain('safe-zone:loud');
    // the same words in lower case and a regular weight fit
    expect(await checks(doc({ quiet: text('not cutting it', {}, { size: 120 }) }))).not.toContain('safe-zone:quiet');
  });

  it('find crowded entrances and still stretches', async () => {
    const dots = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`dot${i}`, { type: 'shape.ellipse', in: 2, transform: { position: [200 + i * 150, 960] }, props: { size: [40, 40] } } as Partial<Layer>]));
    const found = await checks(doc(dots));
    expect(found).toContain('crowd:dot0+dot1+dot2+dot3+dot4');
    // empty for 2 s (under the threshold), then still from 2 to 6 s
    expect(found.filter((f) => f.startsWith('stillness'))).toHaveLength(1);
  });

  it('count a nested composition as playing, its own stretches found when it is checked', async () => {
    const d = doc({ scene: { type: 'comp', transform: { position: [540, 960] }, props: { comp: 'inner' } } });
    d.compositions.inner = { name: 'Inner', width: 1080, height: 1920, fps: 30, duration: 6, layers: { dot: { type: 'shape.ellipse', transform: { position: [540, 960] } } }, order: ['dot'] };
    expect(await checks(d)).toEqual([]);
    expect((await runChecks(d, builtinRegistry(), 'inner')).map((i) => i.check)).toEqual(['stillness', 'flat-plate']);
  });

  it('find text over a face once the people are known, through the framing of the video', async () => {
    // a 1920x1080 video filling a vertical frame (cover): its middle third shows
    const d = doc({
      clip: { type: 'video', transform: { position: [540, 960] }, props: { video: 'talk', size: [1080, 1920], fit: 'cover' } },
      onFace: text('Hello', { transform: { position: [540, 700] } }),
      below: text('Lower', { transform: { position: [540, 1700] } }),
    });
    d.assets = { talk: { type: 'video', src: 'talk.mp4' }, 'subjects-talk': { type: 'json', src: 'talk-subjects.json' } };
    // someone in the middle of the picture, head at the top, down to y 0.75 (1440 px in the frame)
    const subjects = { version: 1, kind: 'subjects', width: 1920, height: 1080, frames: [{ t: 0, boxes: [{ x: 0.4, y: 0.15, w: 0.2, h: 0.6, label: 'person', score: 0.9 }] }] };
    const issues = await runChecks(d, builtinRegistry(), 'main', { data: (id) => (id === 'subjects-talk' ? subjects : undefined) });
    const over = issues.filter((i) => i.check === 'text-over-subject');
    expect(over.map((i) => `${i.severity}:${i.layers}`)).toEqual(['warning:onFace']);
    // without the analysis, nothing is said
    expect((await runChecks(d, builtinRegistry())).some((i) => i.check === 'text-over-subject')).toBe(false);
    // a composition with a background drawn between the video and the text hides the face: the text sits on the plate
    d.compositions.main.layers.plate = { type: 'comp', transform: { position: [540, 960] }, props: { comp: 'plate' } } as Layer;
    d.compositions.main.order = ['clip', 'plate', 'onFace', 'below'];
    d.compositions.plate = { name: 'Plate', width: 1080, height: 1920, fps: 30, duration: 6, background: '#101010', layers: {}, order: [] };
    const plated = await runChecks(d, builtinRegistry(), 'main', { data: (id) => (id === 'subjects-talk' ? subjects : undefined) });
    expect(plated.some((i) => i.check === 'text-over-subject')).toBe(false);
  });

  it('read the head from the height of a person, not the width the arms give', () => {
    // a speaker from the waist, arms spread across the frame: the head is a third of the box's width, at its top
    const head = headOf({ x: 100, y: 50, w: 1400, h: 1000 });
    expect(head.h).toBe(450);
    expect(head.w).toBeCloseTo(382.5);
    expect(head.x + head.w / 2).toBe(800);
    // a whole body: its top seventh or so
    expect(headOf({ x: 0, y: 0, w: 200, h: 900 }).h).toBe(135);
  });

  it('find text over the busy part of a picture once its free space is known', async () => {
    // a picture filling the frame, its top left quarter crowded
    const d = doc({
      photo: { type: 'image', transform: { position: [540, 960] }, props: { image: 'shot', size: [1080, 1920], fit: 'fill' } },
      onDetail: text('Busy', { transform: { position: [270, 480] } }),
      clear: text('Calm', { transform: { position: [540, 1500] } }),
    });
    d.assets = { shot: { type: 'image', src: 'shot.png' }, 'space-shot': { type: 'json', src: 'shot-space.json' } };
    const space = { version: 1, kind: 'space', t: 0, width: 1080, height: 1920, cols: 2, rows: 2, busy: [0.9, 0.1, 0.1, 0.1], rect: { x: 0, y: 0.5, w: 1, h: 0.5 } };
    const issues = await runChecks(d, builtinRegistry(), 'main', { data: (id) => (id === 'space-shot' ? space : undefined) });
    expect(issues.filter((i) => i.check === 'text-over-detail').map((i) => i.layers?.join())).toEqual(['onDetail']);
    // without the analysis, nothing is said
    expect((await runChecks(d, builtinRegistry())).some((i) => i.check === 'text-over-detail')).toBe(false);
  });

  it('find text too close in colour to what sits behind it', async () => {
    // a picture bright at the top, dark at the bottom, its luminance known through the space analysis
    const d = doc({
      photo: { type: 'image', transform: { position: [540, 960] }, props: { image: 'shot', size: [1080, 1920], fit: 'fill' } },
      washed: text('Pale', { transform: { position: [540, 400] } }, { color: '#FFFFFF' }),
      dark: text('Dark', { transform: { position: [540, 1500] } }, { color: '#FFFFFF' }),
    });
    d.assets = { shot: { type: 'image', src: 'shot.png' }, 'space-shot': { type: 'json', src: 'shot-space.json' } };
    const space = { version: 1, kind: 'space', t: 0, width: 1080, height: 1920, cols: 1, rows: 2, busy: [0.1, 0.1], luma: [0.9, 0.15] };
    const issues = await runChecks(d, builtinRegistry(), 'main', { data: (id) => (id === 'space-shot' ? space : undefined) });
    expect(issues.filter((i) => i.check === 'text-contrast').map((i) => i.layers?.join())).toEqual(['washed']);
    // against the composition's own background when no picture is under
    const plain = doc({ t: text('Plate', {}, { color: '#F0EFEA' }) });
    plain.compositions.main.background = '#F0EFEA';
    expect((await runChecks(plain, builtinRegistry())).some((i) => i.check === 'text-contrast')).toBe(true);
    // and nothing without any ground to measure
    expect((await runChecks(doc({ t: text('Ghost', {}, { color: '#F0EFEA' }) }), builtinRegistry())).some((i) => i.check === 'text-contrast')).toBe(false);
  });

  describe('contrast against what the text sits on', () => {
    const contrast = async (d: TrammeDoc, reg = builtinRegistry()) => (await runChecks(d, reg)).filter((i) => i.check === 'text-contrast').map((i) => i.layers?.join());
    const card = (extra: Record<string, unknown> = {}): Partial<Layer> => ({ type: 'shape.rect', transform: { position: [540, 960] }, props: { size: [900, 300], fill: '#F4F4F4', ...extra } });
    const onDark = (layers: Record<string, Partial<Layer>>) => { const d = doc(layers); d.compositions.main.background = '#101010'; return d; };

    it('reads the card under the text, not the plate under the card', async () => {
      expect(await contrast(onDark({ card: card(), t: text('Price', {}, { color: '#111111' }) }))).toEqual([]);
      expect(await contrast(onDark({ card: card(), t: text('Price', {}, { color: '#F4F4F4' }) }))).toEqual(['t']);
    });

    it('measures contrast as the standard does: a muted grey on white passes, a grey on a grey does not', async () => {
      expect(await contrast(onDark({ card: card({ fill: '#FFFFFF' }), t: text('Subtitle', {}, { color: '#7E8797' }) }))).toEqual([]);
      expect(await contrast(onDark({ card: card({ fill: '#909090' }), t: text('Subtitle', {}, { color: '#808080' }) }))).toEqual(['t']);
    });

    it('does not judge a text while it fades in, nor a pictogram whose colours are its own', async () => {
      const fading = text('Subtitle', { transform: { position: [540, 960], opacity: { $k: [{ t: 0, v: 0 }, { t: 1, v: 1 }] } as never } }, { color: '#7E8797' });
      expect(await contrast(onDark({ card: card({ fill: '#FFFFFF' }), t: fading }))).toEqual([]);
      expect(await contrast(onDark({ card: card({ fill: '#FFFFFF' }), t: text('😐', {}, { color: '#FFFFFF' }) }))).toEqual([]);
      // half-transparent ink that stays so still sinks into its ground
      const ghost = text('Ghost ink', { transform: { position: [540, 960], opacity: 0.5 } }, { color: '#7E8797' });
      expect(await contrast(onDark({ card: card({ fill: '#FFFFFF' }), t: ghost }))).toEqual(['t']);
    });

    const scene = (back?: string, textColor = '#F4F4F4') => {
      const d = doc({ scene: { type: 'comp', transform: { position: [540, 960] }, props: { comp: 'card' } } });
      d.compositions.card = { name: 'Card', width: 1080, height: 1920, fps: 30, duration: 6, ...(back ? { background: back } : {}), layers: { t: text('Price', {}, { color: textColor }) as Layer }, order: ['t'] };
      return d;
    };

    it('judges the text of a transparent composition against what plays it', async () => {
      const d = scene();
      d.compositions.main.background = '#F0F0F0';
      expect(await contrast(d)).toEqual(['scene/t']);
    });

    it('judges the text on its composition\'s own plate, not the picture it covers', async () => {
      const d = scene('#101010', '#151515');
      d.compositions.main.layers = { photo: { type: 'video', transform: { position: [540, 960] }, props: { video: 'v', size: [1080, 1920] } }, ...d.compositions.main.layers } as never;
      d.compositions.main.order = ['photo', 'scene'];
      expect(await contrast(d)).toEqual(['scene/t']);
    });

    it('does not take a translucent card for a ground', async () => {
      const frosted = card({ fill: 'rgba(255,255,255,0.08)' });
      expect(await contrast(onDark({ frosted, t: text('Price', {}, { color: '#F4F4F4' }) }))).toEqual([]);
    });

    it('judges a text that is dimmed and held', async () => {
      const dimmed = text('Held', { transform: { position: [540, 960], opacity: { $k: [{ t: 0, v: 1 }, { t: 1, v: 1 }, { t: 1.25, v: 0.6 }] } as never } }, { color: '#6B7280' });
      expect(await contrast(onDark({ card: card({ fill: '#FFFFFF' }), t: dimmed }))).toEqual(['t']);
    });

    it('judges the symbols drawn in the ink colour, not the pictograms', async () => {
      expect(await contrast(onDark({ card: card({ fill: '#FFFFFF' }), t: text('→', {}, { color: '#F4F4F4' }) }))).toEqual(['t']);
      expect(await contrast(onDark({ card: card({ fill: '#FFFFFF' }), t: text('✅', {}, { color: '#F4F4F4' }) }))).toEqual([]);
    });

    it('falls back to the background when the card holds only part of the text', async () => {
      const half = card();
      half.props = { size: [322, 300], fill: '#F4F4F4' };
      half.transform = { position: [379, 960] };
      expect(await contrast(onDark({ half, t: text('Half on card', {}, { color: '#111111' }) }))).toEqual(['t']);
    });

    it('does not judge text on a layer whose colour it cannot read', async () => {
      const reg = builtinRegistry().clone().use({ nodes: [{ type: 'x.plate', title: 'Plate', category: 'x', props: { size: { type: 'vec2', default: [900, 300] } }, bounds: ({ size: [w, h] }: { size: number[] }) => ({ x: -w / 2, y: -h / 2, w, h }), render: { canvas2d() {} } }] } as never, 'x');
      const d = onDark({ plate: { type: 'x.plate', transform: { position: [540, 960] }, props: { size: [900, 300] } }, t: text('Price', {}, { color: '#111111' }) });
      expect(await contrast(d, reg)).toEqual([]);
    });

    it('reads the background of the composition the text is played in', async () => {
      const d = onDark({ scene: { type: 'comp', transform: { position: [540, 960] }, props: { comp: 'card' } } });
      d.compositions.card = { name: 'Card', width: 1080, height: 1920, fps: 30, duration: 6, background: '#F4F4F4', layers: { t: text('Price', {}, { color: '#111111' }) as Layer }, order: ['t'] };
      expect(await contrast(d)).toEqual([]);
      d.compositions.card.layers.t.props!.color = '#F4F4F4';
      expect(await contrast(d)).toEqual(['scene/t']);
    });
  });

  describe('coverage of a talking video', () => {
    const long = (layers: Record<string, Partial<Layer>>, duration = 40) => { const d = doc(layers); d.compositions.main.duration = duration; return d; };
    const clip = (asset: string, from?: number, to?: number): Partial<Layer> => ({ type: 'video', in: from, out: to, transform: { position: [540, 960] }, props: { video: asset, size: [1080, 1920] } });
    const title = (id: string, from: number, to: number) => ({ [id]: text(id, { in: from, out: to }) });
    const coverage = async (d: TrammeDoc) => (await runChecks(d, builtinRegistry())).filter((i) => i.check === 'coverage');

    it('flags a film with only the speaker and the captions on screen', async () => {
      const found = await coverage(long({ talk: clip('talk'), words: { type: 'captions' } as Partial<Layer> }));
      expect(found).toHaveLength(1);
      expect(found[0]).toMatchObject({ severity: 'warning', t: 0 });
      expect(found[0].message).toContain('from 0 s to 40 s (40 s)');
    });

    it('counts a speaker cut into pieces as one stretch', async () => {
      const found = await coverage(long({ a: clip('talk', 0, 10), b: clip('talk', 10, 20), c: clip('talk', 20, 30), d: clip('talk', 30, 40) }));
      expect(found).toHaveLength(1);
      expect(found[0].message).toContain('(40 s)');
    });

    it('calls a gap of 12 to 20 s a note and a longer one a warning', async () => {
      const gaps = await coverage(long({ talk: clip('talk'), ...title('one', 0, 3), ...title('two', 20, 23) }, 26));
      expect(gaps.map((i) => `${i.severity}:${i.t}`)).toEqual(['info:3']);
      const open = await coverage(long({ talk: clip('talk'), ...title('one', 0, 3) }, 26));
      expect(open.map((i) => `${i.severity}:${i.t}`)).toEqual(['warning:3']);
    });

    it('lets a picture, another clip or a composition cover the speaker', async () => {
      const d = long({
        talk: clip('talk'),
        pic: { type: 'image', in: 10, out: 14, transform: { position: [540, 960] }, props: { image: 'pic', size: [1080, 1920], fit: 'fill' } },
        broll: clip('broll', 25, 30),
        scene: { type: 'comp', in: 30, out: 36, transform: { position: [540, 960] }, props: { comp: 'inner' } },
      });
      d.compositions.inner = { name: 'Inner', width: 1080, height: 1920, fps: 30, duration: 6, layers: {}, order: [] };
      expect(await coverage(d)).toEqual([]);
    });

    it('does not count a logo on all film, nor an adjustment layer', async () => {
      const found = await coverage(long({
        talk: clip('talk'),
        logo: { type: 'shape.rect', transform: { position: [100, 100] }, props: { size: [80, 80] } },
        grade: { type: 'adjust' } as Partial<Layer>,
      }));
      expect(found).toHaveLength(1);
    });

    it('counts the sub-clips of one media as one speaker', async () => {
      const d = long({ a: clip('s1', 0, 10), b: clip('s2', 10, 20), c: clip('s3', 20, 30), e: clip('s4', 30, 40) });
      d.assets = { talk: { type: 'video', src: 'talk.mp4' }, ...Object.fromEntries(['s1', 's2', 's3', 's4'].map((id) => [id, { type: 'video', of: 'talk', range: [0, 10] }])) } as never;
      const found = await coverage(d);
      expect(found).toHaveLength(1);
      expect(found[0].message).toContain('(40 s)');
    });

    it('says the longest stretch is the worst, and does not count a screen without the speaker', async () => {
      const found = await coverage(long({ talk: clip('talk', 0, 30), ...title('one', 0, 3) }, 40));
      expect(found).toHaveLength(1);
      expect(found[0].message).toContain('from 3 s to 30 s (27 s)');
      expect(found[0].rank).toBe(27);
    });

    it('says when the inserts hide the speaker too long, and how little the face is seen', async () => {
      // a full-frame picture over the speaker from 5 s to 35 s of 40
      const found = await coverage(long({ talk: clip('talk'), ...title('one', 0, 3), pic: { type: 'image', in: 5, out: 35, transform: { position: [540, 960] }, props: { image: 'pic', size: [1080, 1920], fit: 'fill' } } }));
      expect(found.map((i) => `${i.severity}:${i.t}`)).toEqual(['warning:0', 'warning:5']);
      expect(found[1].message).toContain('hidden from 5 s to 35 s (30 s)');
      expect(found[0].message).toContain('seen 25 %');
      // a plate the size of a keyword hides nothing
      const small = await coverage(long({ talk: clip('talk'), ...title('one', 0, 3), ...title('two', 12, 15), ...title('three', 24, 27), pill: { type: 'shape.rect', in: 5, out: 35, transform: { position: [540, 1700] }, props: { size: [600, 120] } } }));
      expect(small.some((i) => i.message.includes('hidden'))).toBe(false);
    });

    it('leaves out what the footage itself shows without the speaker, once the people are known', async () => {
      // an edited talk: from 10 s to 30 s of the file, its own inserts, nobody filmed
      const d = long({ talk: clip('talk'), ...title('one', 0, 3) });
      d.assets = { talk: { type: 'video', src: 'talk.mp4' }, 'subjects-talk': { type: 'json', src: 'talk-subjects.json' } };
      const person = [{ x: 0.3, y: 0.1, w: 0.4, h: 0.9, label: 'person', score: 1 }];
      const subjects = { version: 1, kind: 'subjects', width: 1080, height: 1920, frames: Array.from({ length: 41 }, (_, t) => ({ t, boxes: t >= 10 && t < 30 ? [] : person })) };
      const found = (await runChecks(d, builtinRegistry(), 'main', { data: (id) => (id === 'subjects-talk' ? subjects : undefined) })).filter((i) => i.check === 'coverage');
      // the stretches of the speaker alone stop where the footage cuts away: 3 to 10 s is short, 30 to 40 s a note
      expect(found.map((i) => `${i.severity}:${i.t}`)).toEqual([]);
      // without the analysis, the whole talk reads as the speaker alone
      expect((await coverage(d)).map((i) => `${i.severity}:${i.t}`)).toEqual(['warning:3']);
    });

    it('stays silent without a full-frame video, and on a short one', async () => {
      expect(await coverage(long({ ...title('t', 0, 40) }))).toEqual([]);
      expect(await coverage(long({ talk: clip('talk') }, 10))).toEqual([]);
    });
  });

  it('run the checks of a plugin, and report one that fails', async () => {
    const custom: CheckType = { name: 'brand', description: 'logo present', run: () => [{ check: 'brand', severity: 'warning', message: 'no logo' }] };
    const broken: CheckType = { name: 'broken', description: 'fails', run: () => { throw new Error('boom'); } };
    const reg = builtinRegistry().clone().use({ checks: [custom, broken] }, 'brandkit');
    const issues = await runChecks(doc({ t: text('Hello') }), reg);
    expect(issues.find((i) => i.check === 'brand')?.message).toBe('no logo');
    expect(issues.find((i) => i.check === 'broken')?.message).toMatch(/boom/);
  });
});

describe('the sequence check', () => {
  /** two clips on V1 and a sound on A1, as given */
  const seq = (mut: (c: any) => void = () => {}): TrammeDoc => {
    const d = doc({
      a: { type: 'shape.rect', track: 'V1', in: 0, out: 3, props: { size: [100, 100] } } as Partial<Layer>,
      b: { type: 'shape.rect', track: 'V1', in: 3, out: 6, props: { size: [100, 100] } } as Partial<Layer>,
      s: { type: 'audio', track: 'A1', in: 0, out: 6 } as Partial<Layer>,
    });
    Object.assign(d.compositions.main, { kind: 'sequence', tracks: [{ id: 'V1', kind: 'video' }, { id: 'A1', kind: 'audio' }] });
    mut(d.compositions.main);
    return d;
  };
  const found = async (d: TrammeDoc) => (await runChecks(d, builtinRegistry(), 'main', { only: ['sequence'] })).map((i) => `${i.severity}:${i.layers?.join('+')}`);

  it('has nothing to say about clips that follow one another', async () => {
    expect(await found(seq())).toEqual([]);
  });

  it('warns of two clips overlapping on one track without a transition, not within one', async () => {
    expect(await found(seq((c) => { c.layers.b.in = 2; }))).toEqual(['warning:a+b']);
    expect(await found(seq((c) => { c.layers.b.in = 2; c.layers.b.effects = [{ id: 'tr', type: 'fx.transition', props: { from: 'a', duration: 1 } }]; }))).toEqual([]);
    expect(await found(seq((c) => { c.layers.b.in = 1.5; c.layers.b.effects = [{ id: 'tr', type: 'fx.transition', props: { from: 'a', duration: 1 } }]; }))).toEqual(['warning:a+b']);
  });

  it('warns of a sound on a video track and a picture on an audio track', async () => {
    expect(await found(seq((c) => { c.layers.s.track = 'V1'; c.layers.s.in = 6; c.layers.s.out = 6.5; }))).toEqual(['warning:s']);
    expect(await found(seq((c) => { c.layers.b.track = 'A1'; c.layers.s.out = 3; }))).toEqual(['warning:b']);
  });

  it('notes a link that joins only one clip', async () => {
    expect(await found(seq((c) => { c.layers.a.link = 'k1'; }))).toEqual(['info:a']);
    expect(await found(seq((c) => { c.layers.a.link = 'k1'; c.layers.s.link = 'k1'; }))).toEqual([]);
  });
});
