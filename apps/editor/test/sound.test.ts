import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyOps, scaleOf, searchSounds, variantsOf, type SoundEntry, type ToolContext, type Transcript, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { newProject } from '@tramme/project';
import { momentsOf, musicCandidate, musicKeyAt, place, soundMatch, SOUND_TOOLS, tuneTo } from '../src/sound.ts';
import { addVolumeBlockOps } from '../src/ui/timeline/mixer.ts';
import { SOUND_PRESETS } from '../src/sound-presets.ts';
// the preferences the tools read (imported here, before any module reset)
import { DEFAULT_PREFERENCES, prefs, setPrefs } from '../src/settings.ts';

const ROOT = path.resolve(__dirname, '../../..');
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'sounds/catalog.json'), 'utf8')).sounds as SoundEntry[];
const library = [...catalog, ...SOUND_PRESETS];
const tool = (name: string) => SOUND_TOOLS.find((x) => x.name === name)!;
/** the audio layers a tool adds */
const audioLayers = (ops: any[]) => ops.filter((o) => o.op === 'add' && /^\/compositions\/main\/layers\/[^/]+$/.test(o.path) && o.value.type === 'audio').map((o) => o.value);

describe('the credits', () => {
  const credits = SOUND_TOOLS.find((x) => x.name === 'credits')!;
  const doc = () => {
    const d = newProject({ name: 'Credits', width: 1920, height: 1080, fps: 30, duration: 10 }).doc;
    d.assets.bed = { type: 'audio', src: 'assets/sounds/bed.mp3', name: 'Bed' };
    d.assets.hit = { type: 'audio', src: 'assets/sounds/hit.mp3', name: 'Hit' };
    const c = d.compositions[d.root];
    c.layers = { bed: { type: 'audio', props: { audio: 'bed' } }, hit: { type: 'audio', props: { audio: 'hit' } } } as never;
    c.order = ['bed', 'hit'];
    return d;
  };
  const side: Record<string, unknown> = {
    'assets/sounds/bed.sound.json': { title: 'Calm bed', author: 'Ana', license: 'CC0', url: 'https://freesound.org/bed' },
    'assets/sounds/hit.sound.json': { provider: 'elevenlabs', model: 'eleven_sfx' },
  };
  const run = async (d: TrammeDoc, extra: Record<string, unknown> = {}) => {
    const written = new Map<string, string>();
    const records = { ...side, ...extra };
    const ctx = { doc: d, compId: d.root, time: 0, selection: [], registry: builtinRegistry(), signal: new AbortController().signal,
      readText: async (p: string) => (records[p] ? JSON.stringify(records[p]) : null), writeFile: async (p: string, data: string) => { written.set(p, data); return p; } } as unknown as ToolContext;
    const out = await credits.run({} as never, ctx) as { text: string };
    return { out, written };
  };

  it('keep the lines of the sounds as they were, in the same order, and write the file beside the video', async () => {
    const { out, written } = await run(doc());
    expect(written.get('assets/CREDITS.md')).toContain('- Bed: Calm bed, Ana, CC0 <https://freesound.org/bed>\n- Hit: made by elevenlabs (eleven_sfx)');
    expect(written.get('assets/sounds/CREDITS.md')).toBe('# Sound credits: Credits\n\n- Bed: Calm bed, Ana, CC0 <https://freesound.org/bed>\n- Hit: made by elevenlabs (eleven_sfx)\n');
    expect(out.text).toContain('assets/CREDITS.md');
  });

  // plan F17.3: a photo found in the Media tab, an icon and an emoji placed from there, all three credited
  it('add the icons and emoji of the packs beside the photos', async () => {
    const d = doc();
    d.assets['image-stock-pexels-11'] = { type: 'image', src: 'assets/stock/stock-pexels-11.jpg', name: 'A red car' };
    d.assets['emoji-fire'] = { type: 'image', src: 'assets/emoji/fire.svg', name: 'fire' };
    const c = d.compositions[d.root];
    c.layers['icon-rocket'] = { type: 'group', name: 'icon:rocket', children: [] } as never;
    c.order.push('icon-rocket');
    const { written } = await run(d, { 'assets/stock/stock-pexels-11.json': { title: 'A red car', author: 'Pia', license: 'Pexels', landing: 'https://www.pexels.com/photo/11/' } });
    const text = written.get('assets/CREDITS.md')!;
    expect(text).toContain('- A red car: A red car, Pia, Pexels <https://www.pexels.com/photo/11/>');
    expect(text).toContain('- Emoji (fire): Fluent Emoji Flat, Microsoft, MIT');
    expect(text).toContain('- Icons (rocket): Lucide, ISC');
    expect(text.match(/fire/g)).toHaveLength(1);
  });

  it('add the pictures, clips and models kept with a licence, and what a provider made', async () => {
    const d = doc();
    d.assets['image-stock-pexels-101'] = { type: 'image', src: 'assets/stock/stock-pexels-101.jpg', name: 'A bowl' };
    d.assets['model-stock-polyhaven-alarm'] = { type: 'model', src: 'assets/stock/stock-polyhaven-alarm.glb', name: 'Alarm clock' };
    d.assets['image-bowl'] = { type: 'image', src: 'assets/images/bowl.png', name: 'Bowl' };
    d.assets['image-mine'] = { type: 'image', src: 'assets/mine.png', name: 'Mine' };
    const { written } = await run(d, {
      'assets/stock/stock-pexels-101.json': { title: 'A bowl of ramen', author: 'Pia', license: 'Pexels', landing: 'https://www.pexels.com/photo/101/' },
      'assets/stock/stock-polyhaven-alarm.json': { title: 'Alarm Clock 01', author: 'Kirill', license: 'CC0', landing: 'https://polyhaven.com/a/alarm_clock_01' },
      'assets/images/bowl.image.json': { provider: 'openai', model: 'gpt-image-2' },
    });
    const text = written.get('assets/CREDITS.md')!;
    expect(text).toContain('## Pictures, clips, models, icons and emoji');
    expect(text).toContain('- A bowl: A bowl of ramen, Pia, Pexels <https://www.pexels.com/photo/101/>');
    expect(text).toContain('- Alarm clock: Alarm Clock 01, Kirill, CC0 <https://polyhaven.com/a/alarm_clock_01>');
    expect(text).toContain('- Bowl: made by openai (gpt-image-2)');
    expect(text).not.toContain('Mine');
    expect(text.indexOf('Calm bed')).toBeLessThan(text.indexOf('## Pictures'));
  });

  it('say there is nothing to credit when there is no sound and no credited file', async () => {
    const d = newProject({ name: 'Empty', width: 1920, height: 1080, fps: 30, duration: 10 }).doc;
    const { out, written } = await run(d);
    expect(out.text).toMatch(/Nothing to credit/);
    expect(written.size).toBe(0);
  });
});

describe('the sound library', () => {
  it('drops every variant of a banned family', () => {
    const entries = [
      { id: 'hit-a-1', family: 'hit-a', kind: 'impact', title: 'Impact A1', tags: [], source: 'built-in', duration: 1, peakAt: 0.2 },
      { id: 'hit-a-2', family: 'hit-a', kind: 'impact', title: 'Impact A2', tags: [], source: 'built-in', duration: 1, peakAt: 0.2 },
      { id: 'hit-b', kind: 'impact', title: 'Impact B', tags: [], source: 'built-in', duration: 1, peakAt: 0.2 },
    ] as SoundEntry[];
    expect(searchSounds(entries, 'impact', { banned: new Set(['hit-a']) }).map((e) => e.id)).toEqual(['hit-b']);
  });

  it('prefers a library recording when word scores tie', () => {
    const entries = [
      { id: 'a-thud', kind: 'impact', title: 'Impact', tags: [], source: 'built-in', duration: 1, peakAt: 0.2 },
      { id: 'mine-thud', kind: 'impact', title: 'Impact', tags: [], source: 'library', duration: 1, peakAt: 0.2 },
    ] as SoundEntry[];
    expect(searchSounds(entries, 'impact')[0].id).toBe('mine-thud');
    expect(searchSounds(entries, '')[0].id).toBe('mine-thud');
  });

  it('can tune alternating sound variants by their own pitches', () => {
    const d = newProject({ name: 'Tune', width: 100, height: 100, fps: 30, duration: 5 }).doc;
    const ctx = { doc: d, compId: d.root } as ToolContext;
    const f = { duration: 1, peakAt: 0.1, peakDb: -1, loudDb: -12, rmsDb: -20, start: 0, end: 1 };
    const { ops } = place(ctx, [[{ asset: 'a', title: 'A', figures: f, kind: 'chime' }], [{ asset: 'b', title: 'B', figures: f, kind: 'chime' }]], [{ t: 1 }, { t: 2 }], { gain: -8, vary: true, tuned: (_m, sound) => sound.asset === 'a' ? 1 : -1 });
    const rates = (ops as any[]).filter((o) => o.value?.type === 'audio').map((o) => o.value.props.rate);
    expect(rates).toEqual([+(2 ** (1 / 12)).toFixed(4), +(2 ** (-1 / 12)).toFixed(4)]);
  });
  it('finds a semantic match without shared words and falls back to words alone', () => {
    const entries = [
      { id: 'door-slam', kind: 'impact', title: 'Door slam', tags: ['door'], source: 'built-in', duration: 1, peakAt: 0.2 },
      { id: 'glass', kind: 'chime', title: 'Glass ding', tags: ['glass'], source: 'built-in', duration: 1, peakAt: 0.2 },
    ] as SoundEntry[];
    const similarity = new Map([['door-slam', 0.6], ['glass', 0.1]]);
    expect(searchSounds(entries, 'heavy wooden noise', { meaning: (e) => similarity.get(e.id) ?? null }).map((e) => e.id)).toEqual(['door-slam']);
    expect(searchSounds(entries, 'camera shutter', { meaning: () => 0.4 })).toEqual([]);
    expect(searchSounds(entries, 'door', { meaning: () => null })).toEqual(searchSounds(entries, 'door'));
  });
  it('holds every file it lists, once, measured and described', () => {
    expect(catalog.length).toBeGreaterThan(300);
    expect(new Set(library.map((e) => e.id)).size).toBe(library.length);
    for (const e of catalog) {
      expect(fs.existsSync(path.join(ROOT, 'sounds', e.file!)), e.file).toBe(true);
      expect(e.duration).toBeGreaterThan(0);
      expect(e.peakAt).toBeLessThanOrEqual(e.duration);
      expect(e.license).toBe('CC0');
    }
    for (const p of SOUND_PRESETS) expect(p.code).toContain('ctx.destination');
  });

  it('finds sounds the way one asks for them, one per family', () => {
    expect(searchSounds(library, 'metal hit heavy')[0].id).toMatch(/^impact-impact-metal-heavy/);
    expect(searchSounds(library, 'whoosh').map((e) => e.id)).toContain('synth-whoosh');
    expect(searchSounds(library, 'logo sting')[0].kind).toBe('sting');
    expect(searchSounds(library, 'build tension')[0].kind).toBe('riser');
    const clicks = searchSounds(library, 'click', { limit: 50 });
    expect(new Set(clicks.map((e) => e.family ?? e.id)).size).toBe(clicks.length);
    expect(searchSounds(library, 'zzzz')).toEqual([]);
    const metal = catalog.find((e) => e.id === 'impact-impact-metal-heavy-000')!;
    expect(variantsOf(catalog, metal).length).toBe(5);
  });
});

/** a composition: a title entering at 1 s and leaving at 4 s, a card at 2.5 s, a music, a cut of a video at 3 s, a marker */
function project(): TrammeDoc {
  return {
    version: 1, meta: { title: 't' }, root: 'main',
    assets: {
      music: { type: 'audio', src: 'music.mp3' }, clip: { type: 'video', src: 'clip.mp4' },
      'analysis-music': { type: 'json', src: 'analysis.json' }, 'transcription-clip': { type: 'json', src: 't.json' },
    },
    compositions: {
      main: {
        name: 'main', width: 1920, height: 1080, fps: 30, duration: 10, markers: [{ t: 6, label: 'reveal' }],
        order: ['bed', 'v1', 'v2', 'title', 'card'],
        layers: {
          bed: { type: 'audio', in: 0, out: 10, props: { audio: 'music', start: 2, gain: -6 } },
          v1: { type: 'video', in: 0, out: 3, props: { video: 'clip', start: 0 } },
          v2: { type: 'video', in: 3, out: 8, props: { video: 'clip', start: 5 } },
          title: { type: 'text', in: 1, out: 4, props: { text: 'Hi' } },
          card: { type: 'shape.rect', in: 2.5, props: {} },
        },
      },
    },
  } as unknown as TrammeDoc;
}

function context(doc = project(), extra: Partial<ToolContext> = {}) {
  const written: Record<string, unknown> = {};
  const ctx = {
    doc, compId: 'main', time: 5.5, selection: [], registry: builtinRegistry(), signal: new AbortController().signal,
    assetUrl: (id: string) => `http://x/${id}`, readText: async () => null,
    writeFile: async (p: string, data: unknown) => { written[p] = data; return p; },
    renderStill: async () => '', transcript: async () => { throw new Error('no transcript'); },
    ...extra,
  } as unknown as ToolContext;
  return { ctx, written };
}

describe('cue shift for the sound kind', () => {
  const tap = { asset: 'sound-tap', title: 'Tap', figures: { duration: 1, peakAt: 0.05, peakDb: -1, rmsDb: -12, loudDb: -6, start: 0, end: 1 }, kind: 'tap' };
  it('lands a tap 60 ms before the cut', () => {
    const { ctx } = context();
    const layer = audioLayers(place(ctx, [[tap]], [{ t: 2, visual: 'cut' }], { gain: -8, vary: false }).ops)[0];
    expect(layer.in).toBeCloseTo(1.89, 4);
    expect(layer.props.cueShift).toBe(-0.06);
  });
  it('starts at zero with a file offset when the shifted peak precedes the film', () => {
    const { ctx } = context();
    const layer = audioLayers(place(ctx, [[tap]], [{ t: 0.03, visual: 'cut' }], { gain: -8, vary: false }).ops)[0];
    expect(layer.in).toBe(0);
    expect(layer.props.start).toBeCloseTo(0.08, 4);
  });
  it('leaves start-aligned sounds unshifted', () => {
    const { ctx } = context();
    const layer = audioLayers(place(ctx, [[tap]], [{ t: 2, visual: 'cut' }], { gain: -8, vary: false, align: 'start' }).ops)[0];
    expect(layer.in).toBe(2);
    expect(layer.props.cueShift).toBeUndefined();
  });
});

describe('pitch matching', () => {
  it('moves C natural to C sharp in D major', () => {
    expect(tuneTo(60, scaleOf({ tonic: 2, mode: 'major', confidence: 1 }))).toBe(1);
    expect(tuneTo(62, scaleOf({ tonic: 2, mode: 'major', confidence: 1 }))).toBe(0);
  });
  it('does not vary the speed of a tuned sound on repeated moments', () => {
    const { ctx } = context();
    const chime = { asset: 'sound-chime', title: 'Chime', kind: 'chime', figures: { duration: 1, peakAt: 0, peakDb: -1, rmsDb: -12, loudDb: -6, start: 0, end: 1 } };
    const layers = audioLayers(place(ctx, [[chime]], [{ t: 1 }, { t: 2 }, { t: 3 }], { gain: -8, vary: true, tuned: 1 }).ops);
    expect(new Set(layers.map((l) => l.props.rate))).toEqual(new Set([+(2 ** (1 / 12)).toFixed(4)]));
    expect(layers.every((l) => l.props.keepPitch === undefined)).toBe(true);
  });
  it('uses only the key of music playing at the moment', () => {
    const { ctx } = context();
    const key = { tonic: 2, mode: 'major' as const, confidence: 0.2 };
    const read = (id: string) => id === 'analysis-music' ? { kind: 'audio-analysis', beats: [], key } : undefined;
    expect(musicKeyAt(ctx, 2, read)).toEqual(key);
    expect(musicKeyAt(ctx, 11, read)).toBeNull();
  });
});

it('bans a chosen variant with its whole family and can undo the ban', async () => {
  const { ctx } = context();
  try {
    await tool('sound-ban').run({ sound: 'impact-impact-metal-heavy-002' }, ctx);
    expect(prefs.peek().bannedSounds).toContain('impact-impact-metal-heavy');
    await tool('sound-ban').run({ sound: 'impact-impact-metal-heavy-002', undo: true }, ctx);
    expect(prefs.peek().bannedSounds).not.toContain('impact-impact-metal-heavy');
  } finally { setPrefs({ bannedSounds: [] }); }
});

it('keeps only credited Jamendo tracks within the requested length', () => {
  expect(musicCandidate({ license: 'by', license_version: '3.0', duration: 95000 }, 20, 300)).toBe('CC BY 3.0');
  expect(musicCandidate({ license: 'by-nc', duration: 95000 }, 20, 300)).toBeNull();
  expect(musicCandidate({ license: 'by', duration: 10000 }, 20, 300)).toBeNull();
});

it('refuses a recording whose sound does not match the search, when vectors exist', () => {
  const query = Float32Array.from([1, 0]), wrong = Float32Array.from([0, 1]);
  expect(soundMatch(query, wrong)).toBe(false);
  expect(soundMatch(null, wrong)).toBe(true);
});

beforeEach(() => {
  vi.stubGlobal('location', { href: 'http://x/' });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const u = String(url);
    if (u.endsWith('/sounds/catalog.json')) return Response.json({ sounds: catalog });
    if (u.endsWith('/api/sounds')) return Response.json([]);
    // the music's analysis: beats every 0.5 s of the file, bars every 2 s
    if (u.endsWith('/analysis-music')) return Response.json({ version: 1, kind: 'audio-analysis', source: 'music', duration: 20, rate: 50, envelope: { rms: [], low: [], mid: [], high: [] }, tempo: 120, beats: [2, 2.5, 3, 3.5, 4], downbeats: [2, 4, 6], onsets: [], sections: [] });
    return new Response(new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/ogg' }));
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('moments of a video', () => {
  it('names them from the document: entrances, exits, markers, cuts, beats and bars where the music plays, now', async () => {
    const { ctx } = context();
    const times = async (on: unknown, layers?: unknown, at?: unknown) => (await momentsOf(ctx, at, on, layers)).map((m) => m.t);
    expect(await times('entrances')).toEqual([1, 2.5, 3]);
    expect(await times('entrances', ['title'])).toEqual([1]);
    expect(await times('exits')).toEqual([3, 4, 8]);
    expect(await times('markers, now')).toEqual([5.5, 6]);
    expect(await times('cuts')).toEqual([3]);
    // the music starts 2 s into its file: its beats fall 2 s earlier in the composition
    expect(await times('bars')).toEqual([0, 2, 4]);
    expect(await times(undefined, undefined, [1.01, '2'])).toEqual([1, 2]);
    expect(await times(undefined, undefined, '7.5, 99')).toEqual([7.5]);
    await expect(momentsOf(ctx, undefined, 'sometimes', undefined)).rejects.toThrow('unknown moment');
  });

  it('reads the cues of the picture: what each one underlines and its weight', async () => {
    const doc = project();
    const main = doc.compositions.main;
    main.layers.card = { type: 'shape.rect', transform: { position: { $k: [{ t: 1, v: [200, 540], ease: [0.4, 0, 0.2, 1] }, { t: 1.6, v: [1600, 540] }] } }, props: { size: [400, 400], fill: '#fff' } };
    const { ctx } = context(doc);
    const moves = await momentsOf(ctx, undefined, 'moves', ['card']);
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ visual: 'move' });
    expect(moves[0].t).toBeGreaterThan(1.1);
    expect(moves[0].t).toBeLessThan(1.5);
    const lands = await momentsOf(ctx, undefined, 'lands', ['card']);
    expect(lands[0].visual).toBe('land');
  });
});

describe('the sfx tool', () => {
  it('answers at once by words, in French too, and only offers the meaning model, its weight said (plan C14)', async () => {
    const { ctx } = context();
    const fetched = vi.fn();
    const out = await tool('sfx').run({ query: 'choc métallique lourd' }, { ...ctx, progress: fetched }) as { text: string };
    expect(out.text).toMatch(/impact-impact-metal-heavy-000/);
    expect(out.text).toMatch(/found by their words/);
    expect(out.text).toMatch(/CLAP model \(200 MB/);
    // nothing downloaded, nothing reported as downloading
    expect(fetched).not.toHaveBeenCalled();
  });

  it('lists what a search finds, with when each lands and how loud it is', async () => {
    const { ctx } = context();
    const out = await tool('sfx').run({ query: 'metal hit heavy' }, ctx) as { text: string; ops?: unknown };
    expect(out.text).toMatch(/impact-impact-metal-heavy-000: Impact metal heavy 1 \[impact\] .* lands at 0\.0\d s, loud -?\d/);
    expect(out.text).toContain('5 variants');
    expect(out.ops).toBeUndefined();
  });

  it('places a sound so its hit falls on each moment, its variants alternating, copied into the project', async () => {
    const { ctx, written } = context();
    const out = await tool('sfx').run({ sound: 'impact-impact-metal-heavy-000', on: 'entrances', gain: -10 }, ctx) as { ops: any[] };
    const metal = variantsOf(catalog, catalog.find((e) => e.id === 'impact-impact-metal-heavy-000')!);
    const layers = audioLayers(out.ops);
    expect(layers.map((l) => l.props.audio)).toEqual(metal.slice(0, 3).map((e) => `sound-${e.id}`));
    layers.forEach((l, i) => {
      expect(l.in + metal[i].peakAt).toBeCloseTo([1, 2.5, 3][i], 3);
      expect(l.props.gain).toBe(-10);
    });
    // in the Sound group, made at the bottom of the stack
    expect(out.ops.find((o) => o.path === '/compositions/main/layers/sound')?.value).toMatchObject({ type: 'group', name: 'Sound' });
    expect(out.ops.find((o) => o.path === '/compositions/main/order/0')?.value).toBe('sound');
    expect(out.ops.filter((o) => o.path === '/compositions/main/layers/sound/children/-')).toHaveLength(3);
    // each file with where it comes from and its license beside it, for the credits
    expect(Object.keys(written)).toEqual(metal.slice(0, 3).flatMap((e) => [`assets/sounds/${e.id}.ogg`, `assets/sounds/${e.id}.sound.json`]));
    expect(JSON.parse(written[`assets/sounds/${metal[0].id}.sound.json`] as string)).toMatchObject({ from: metal[0].id, license: 'CC0', author: 'Kenney (www.kenney.nl)' });
  });

  it('starts music and jingles on the moment, and a sound repeated alone varies its speed a little', async () => {
    const { ctx } = context();
    const out = await tool('sfx').run({ sound: 'jingle-hit00', at: [2, 6], vary: false }, ctx) as { ops: any[] };
    const layers = audioLayers(out.ops);
    expect(layers.map((l) => l.in)).toEqual([2, 6]);
    expect(layers.every((l) => l.props.rate === undefined)).toBe(true);
    const lone = { ...catalog.find((e) => e.id === 'interface-tick-001')!, family: undefined };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).endsWith('catalog.json') ? Response.json({ sounds: [lone] }) : String(url).endsWith('/api/sounds') ? Response.json([]) : new Response(new Blob([new Uint8Array([1])], { type: 'audio/ogg' })))));
    // a fresh module: the library is read again
    vi.resetModules();
    const fresh = await import('../src/sound.ts');
    const again = await fresh.SOUND_TOOLS.find((x) => x.name === 'sfx')!.run({ sound: lone.id, at: [1, 2, 3] }, context().ctx) as { ops: any[] };
    const rates = audioLayers(again.ops).map((l) => l.props.rate ?? 1);
    expect(new Set(rates).size).toBe(3);
    expect(rates.every((r) => r > 0.95 && r < 1.05)).toBe(true);
  });

  it('follows the Sound settings when the call does not say: its level, no variants', async () => {
    setPrefs({ effectsDb: -14, varySounds: false });
    try {
      const { ctx } = context();
      const out = await tool('sfx').run({ sound: 'impact-impact-metal-heavy-000', on: 'entrances' }, ctx) as { ops: any[] };
      const layers = audioLayers(out.ops);
      expect(layers.map((l) => l.props.gain)).toEqual([-14, -14, -14]);
      expect(new Set(layers.map((l) => l.props.audio)).size).toBe(1);
      expect(prefs.peek().effectsDb).toBe(-14);
    } finally { setPrefs({ effectsDb: DEFAULT_PREFERENCES.effectsDb, varySounds: DEFAULT_PREFERENCES.varySounds }); }
  });

  it('stacks a hero, peaks together and each 4 dB under, the bed stopping and thinning out before it', async () => {
    const { ctx } = context();
    const ids = ['impact-impact-soft-heavy-000', 'impact-impact-metal-heavy-000'];
    const out = await tool('sfx').run({ sound: ids.join('+'), at: [6], weight: 'hero', stop: true, build: true, gain: -6 }, ctx) as { ops: any[] };
    const layers = audioLayers(out.ops);
    expect(layers.map((l) => l.props.gain)).toEqual([-6, -10]);
    expect(layers.every((l) => l.props.weight === 'hero')).toBe(true);
    layers.forEach((l, i) => expect(l.in + catalog.find((e) => e.id === ids[i])!.peakAt).toBeCloseTo(6, 3));
    // the music (a long sound: the bed) falls 24 dB before the hit and comes back after it
    const gain = out.ops.find((o) => o.path === '/compositions/main/layers/bed/props/gain');
    expect(gain.value.$k).toEqual([{ t: 5.6, v: -6 }, { t: 5.95, v: -30 }, { t: 6, v: -30 }, { t: 6.35, v: -6 }]);
    const cut = out.ops.find((o) => o.path === '/compositions/main/layers/bed/props/lowCut');
    expect(cut.value.$k).toEqual([{ t: 4, v: 0 }, { t: 4.01, v: 40 }, { t: 5.99, v: 300 }, { t: 6.05, v: 0 }]);
  });

  it('gives a sound placed on a cue what it underlines', async () => {
    const doc = project();
    doc.compositions.main.layers.card = { type: 'shape.rect', in: 2.5, transform: { position: [960, 540] }, props: { size: [400, 400], fill: '#fff' } };
    const { ctx } = context(doc);
    const out = await tool('sfx').run({ sound: 'impact-impact-soft-heavy-000', on: 'appears', layers: ['card'], vary: false }, ctx) as { ops: any[] };
    expect(audioLayers(out.ops).map((l) => l.props.visual)).toEqual(['appear']);
  });

  it('says where to place when nothing tells it', async () => {
    const { ctx } = context();
    const out = await tool('sfx').run({ sound: 'impact-impact-metal-heavy-000' }, ctx) as { text: string; ops: any[] };
    expect(out.text).toContain('Not placed');
    expect(out.ops.every((o) => o.path.startsWith('/assets/'))).toBe(true);
  });
});

describe('the duck tool', () => {
  it('refuses to claim ducking when the transcript has no speech in the composition', async () => {
    const transcript: Transcript = { version: 1, source: 'unplaced-video', duration: 10, words: [{ w: 'Hello', s: 1, e: 2 }] };
    const { ctx } = context(project(), { transcript: async () => transcript });
    await expect(tool('duck').run({ under: 'transcription-clip', layers: ['bed'] }, ctx)).rejects.toThrow(/no speech.*composition/i);
  });

  it('lowers the music under each stretch of speech and brings it back between them', async () => {
    // the clip speaks at 1–2 s and 2.3–3 s of its file (one stretch), then at 6–7 s (in v2, played from 5 s: composition 4–5 s)
    const words: Transcript['words'] = [{ w: 'Hello', s: 1, e: 1.5 }, { w: 'there', s: 1.6, e: 2 }, { w: 'friend', s: 2.3, e: 3 }, { w: 'Later', s: 6, e: 7 }];
    const transcript: Transcript = { version: 1, source: 'clip', duration: 10, words };
    const { ctx } = context(project(), { transcript: async () => transcript });
    const out = await tool('duck').run({ depth: -12, attack: 0.2, release: 0.5 }, ctx) as { ops: any[] };
    expect(out.ops).toHaveLength(1);
    expect(out.ops[0]).toMatchObject({ op: 'replace', path: '/compositions/main/layers/bed/props/gain' });
    expect(out.ops[0].value.$k).toEqual([
      { t: 0.8, v: -6 }, { t: 1, v: -18 }, { t: 3, v: -18 }, { t: 3.5, v: -6 },
      { t: 3.8, v: -6 }, { t: 4, v: -18 }, { t: 5, v: -18 }, { t: 5.5, v: -6 },
    ]);
  });

  it('writes the same four relative keys as two drawn blocks on a tracked music bed', async () => {
    const words: Transcript['words'] = [{ w: 'First', s: 1, e: 3 }, { w: 'Second', s: 6, e: 7 }];
    const transcript: Transcript = { version: 1, duration: 10, words };
    const d = project(), c = d.compositions.main;
    c.tracks = [{ id: 'A1', kind: 'audio', volume: -4 }];
    c.layers.bed.track = 'A1';
    const { ctx } = context(d, { transcript: async () => transcript });
    const out = await tool('duck').run({ depth: -12, attack: 0.2, release: 0.5 }, ctx) as { ops: any[] };
    expect(out.ops).toHaveLength(1);
    expect(out.ops[0].path).toBe('/compositions/main/tracks/0/volumeBlocks');
    expect(out.ops[0].value.map((block: { keys: unknown[] }) => block.keys)).toEqual([
      [{ t: 0.8, v: 0 }, { t: 1, v: -12 }, { t: 3, v: -12 }, { t: 3.5, v: 0 }],
      [{ t: 5.8, v: 0 }, { t: 6, v: -12 }, { t: 7, v: -12 }, { t: 7.5, v: 0 }],
    ]);
    const drawnOnce = applyOps(d, addVolumeBlockOps(c, 'main', 'A1', 1, 3, -12, 0.2, 0.5)).doc;
    const drawnTwice = applyOps(drawnOnce, addVolumeBlockOps(drawnOnce.compositions.main, 'main', 'A1', 6, 7, -12, 0.2, 0.5)).doc;
    expect(out.ops[0].value.map((block: { keys: unknown[] }) => block.keys)).toEqual(drawnTwice.compositions.main.tracks![0].volumeBlocks!.map((block) => block.keys));
    expect(c.tracks[0].volume).toBe(-4);
    expect(c.layers.bed.props?.gain).toBe(-6);
  });
});
