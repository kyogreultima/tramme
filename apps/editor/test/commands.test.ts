import { describe, expect, it } from 'vitest';
import { applyOps, validate, type ToolContext, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { applyCommand, commandQuery, commandsIn, fieldsOf, inputOf, listCommands, matchCommands, parseCommand, piecesOf, ranked, ready, type Command } from '../src/ai/commands.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const sky = {
  tools: [{
    name: 'demo.stars', title: 'Star field', description: 'scatters stars',
    input: { type: 'object', properties: { count: { type: 'integer', minimum: 1, title: 'Count' }, layer: { type: 'string', format: 'layer' }, glow: { type: 'boolean' } }, required: ['count'] },
    run: () => 'ok',
  }],
  prompts: [{ name: 'night', title: 'Night sky', description: 'a whole night scene', prompt: 'Make a night sky.' }],
};

function project(): TrammeDoc {
  const { doc } = newProject({ name: 'Talk', width: 1080, height: 1920, fps: 30, duration: 10 });
  doc.assets.talk = { type: 'video', src: 'assets/video/talk.mp4' };
  doc.assets['transcription-talk'] = { type: 'json', src: 'assets/transcripts/talk.json' };
  doc.assets['transcription-talk-edit'] = { type: 'json', src: 'assets/transcripts/talk-edit.json' };
  return doc;
}

const ctxOf = (doc: TrammeDoc, time = 0): ToolContext => ({ doc, compId: doc.root, time, selection: [], registry: editorRegistry() } as unknown as ToolContext);

describe('the / menu', () => {
  const reg = editorRegistry().clone().use(sky, 'sky');
  const list = listCommands(reg);

  it('lists the editor\'s tools and workflows with the plugins\' ones', () => {
    expect(list.filter((c) => c.kind === 'tool').map((c) => c.name)).toEqual(['captions', 'title', 'keyword', 'lower-third', 'progress', 'end-card', 'svg-paths', 'vectorize', 'kinetic-title', 'bar-chart', 'stat', 'transition', 'quote', 'logo-reveal', 'list', 'timeline', 'split-screen', 'map-journey', 'kit', 'typefaces', 'typeface-use', 'text-style', 'caption-style', 'pointer', 'terrain', 'keys', 'riffle', 'events', 'event-counter', 'event-tags', 'event-receipt', 'beats', 'shots', 'scenes', 'subjects', 'palette', 'space', 'still', 'track', 'callout', 'stabilize', 'proxy', 'define_component', 'instantiate', 'detach', 'component-keep', 'component-use', 'denoise', 'studio_voice', 'skin', 'upscale', 'interpolate', 'cutout', 'cutout-touch', 'depth', 'photo-2.5d', 'model', 'remove-bg', 'lipsync', 'silences', 'takes', 'ripple_delete', 'insert_clip', 'overwrite_clip', 'ripple_trim', 'roll', 'slip', 'slide', 'detach_audio', 'link', 'sync_clips', 'add_adjustment', 'match_look', 'publish', 'grade-scopes', 'grade-look', 'fillers', 'charter', 'moments', 'check', 'motion', 'compare', 'viewer', 'critique', 'scene-takes', 'references', 'reference-keep', 'cues', 'sfx', 'sound-ban', 'sound-find', 'music-find', 'synth', 'generate-sound', 'music-plan', 'voices', 'duck', 'fit_music', 'match_key', 'sound-keep', 'credits', 'mix', 'sound-profile', 'meters', 'chain', 'generate-image', 'generate-video', 'shorts', 'sources', 'block-add', 'block-use', 'brief', 'write_scene', 'edit_scene', 'check_scene', 'film-plan', 'scene-done', 'extract-moodboard', 'moodboard', 'read-reference', 'style-frames', 'surface', 'animate', 'preset-save', 'title-card', 'intro', 'end-screen', 'cover-design', 'mark', 'show-package', 'camera-move', 'follow-face', 'follow-subject', 'hide-faces', 'black-bars', 'freeze-frame', 'kit-from', 'stock', 'pin', 'push-in', 'library-add', 'library-use', 'market-find', 'market-install', 'demo.stars']);
    expect(list.filter((c) => c.kind === 'prompt').map((c) => `${c.name}:${c.from}`)).toEqual(['analyze:tramme', 'dress:tramme', 'review:tramme', 'polish:tramme', 'sound-design:tramme', 'shorts:tramme', 'transcript:tramme', 'cut-silences:tramme', 'beats:tramme', 'remake:tramme', 'still:tramme', 'blocks:tramme', 'from-voice:tramme', 'night:sky']);
  });

  it('finds commands by name first, then by title or description', () => {
    expect(matchCommands(list, 'ti').map((c) => c.name)[0]).toBe('title');
    expect(matchCommands(list, 'stars').map((c) => c.name)).toEqual(['demo.stars', 'surface']); // by name first, then by its description (the surface tool draws stars)
    expect(matchCommands(list, 'night scene').map((c) => c.name)).toEqual(['night']);
    expect(matchCommands(list, '').length).toBe(list.length);
  });

  it('reads a message written as a command', () => {
    expect(parseCommand('/demo.stars', list)).toMatchObject({ cmd: { name: 'demo.stars' }, rest: '' });
    expect(parseCommand('/demo.stars  denser at the top ', list)).toMatchObject({ cmd: { name: 'demo.stars' }, rest: 'denser at the top' });
    expect(parseCommand('/nothing here', list)).toBeNull();
    expect(parseCommand('make a title', list)).toBeNull();
  });

  it('opens on what was used last, and searches unchanged', () => {
    const cmd = (name: string): Command => ({ kind: 'tool', name, title: name.toUpperCase(), description: `the ${name} command`, from: 'tramme' });
    const [a, b, c] = [cmd('a'), cmd('b'), cmd('c')];
    expect(ranked([a, b, c], ['c'], '')[0]).toBe(c);
    expect(ranked([a, b, c], ['c', 'b'], '').map((x) => x.name)).toEqual(['c', 'b', 'a']);
    expect(ranked([a, b, c], ['zz'], '')).toEqual([a, b, c]);
    expect(ranked([a, b, c], ['c'], 'a')).toEqual(matchCommands([a, b, c], 'a'));
  });

  it('builds a form from the input schema and reads it back', () => {
    const doc = project();
    const fields = fieldsOf(reg.tool('demo.stars').tool.input, doc, doc.root);
    expect(fields.map((f) => `${f.key}:${f.kind}${f.required ? '*' : ''}`)).toEqual(['count:integer*', 'layer:layer', 'glow:boolean']);
    expect(ready(fields, inputOf(fields, {}))).toBe(false);
    expect(inputOf(fields, { count: '12,4', layer: '', glow: true })).toEqual({ count: 12, glow: true });
    const captions = fieldsOf(reg.tool('captions').tool.input, doc, doc.root);
    expect(captions.find((f) => f.key === 'transcript')?.options?.map(([id]) => id)).toEqual(['transcription-talk', 'transcription-talk-edit']);
  });
});

describe('the dressings as tools', () => {
  it('lay out at the current time and stay valid', () => {
    const reg = editorRegistry();
    let doc = project();
    for (const [name, input] of [['title', { text: 'Hello' }], ['keyword', { text: 'now' }], ['lower-third', { text: 'Ada', subtitle: 'Engineer' }]] as const) {
      const out = reg.tool(name).tool.run(input, ctxOf(doc, 2.5)) as { ops: never[] };
      doc = applyOps(doc, out.ops).doc;
    }
    expect(validate(doc, reg)).toEqual([]);
    const c = doc.compositions[doc.root];
    expect(Object.values(c.layers).every((l) => (l.in ?? 0) >= 2.5)).toBe(true);
  });

  it('put the captions on the transcript of the edit when none is given', () => {
    const doc = project();
    const out = editorRegistry().tool('captions').tool.run({}, ctxOf(doc)) as { ops: { value?: { props?: { transcript?: string } } }[] };
    expect(out.ops.find((o) => o.value?.props?.transcript)?.value?.props?.transcript).toBe('transcription-talk-edit');
  });

  it('places a .glb asset as a model.3d layer that validates', () => {
    const reg = editorRegistry();
    let doc = project();
    doc.assets.beetle = { type: 'model', src: 'assets/chat/beetle.glb', name: 'beetle' };
    const out = reg.tool('model').tool.run({ at: 1, duration: 3 }, ctxOf(doc, 4)) as { ops: never[] };
    doc = applyOps(doc, out.ops).doc;
    expect(validate(doc, reg)).toEqual([]);
    const c = doc.compositions[doc.root];
    const [id, l] = Object.entries(c.layers).find(([, l]) => l.type === 'model.3d')!;
    expect(l.props?.source).toBe('beetle');
    expect(c.order).toContain(id);
    expect(l.in).toBe(1);
  });
});

describe('several commands in one message', () => {
  const reg = editorRegistry().clone().use(sky, 'sky');
  const list = listCommands(reg);

  it('opens the menu on a / at the caret, at the start or after a space, never inside a word', () => {
    expect(commandQuery('/st', 3)).toEqual({ from: 0, query: 'st' });
    expect(commandQuery('make it /ni', 11)).toEqual({ from: 8, query: 'ni' });
    expect(commandQuery('1/2 of it', 3)).toBeNull();
    expect(commandQuery('https://x', 9)).toBeNull();
  });

  it('puts the chosen name in place of what was typed, the caret after it', () => {
    expect(applyCommand('make it /ni please', { from: 8, query: 'ni' }, 'night')).toEqual({ text: 'make it /night  please', caret: 15 });
  });

  it('finds every command a message names, once each, in order, the unknown ones left out', () => {
    expect(commandsIn('/night with /demo.stars and /nothing, /night again', list).map((c) => c.name)).toEqual(['night', 'demo.stars']);
    expect(commandsIn('a path a/night is no command', list)).toEqual([]);
  });

  it('marks the known commands and tags apart from the words', () => {
    const isCommand = (n: string) => n === 'night', isTag = (t: string) => t === 'logo';
    expect(piecesOf('/night over @logo, @nobody and /nope', isCommand, isTag)).toEqual([
      { text: '/night', kind: 'command' },
      { text: ' over ' },
      { text: '@logo', kind: 'tag' },
      { text: ', @nobody and /nope' },
    ]);
    expect(piecesOf('plain words', isCommand, isTag)).toEqual([{ text: 'plain words' }]);
    // a file named in another language: its whole name is the tag, accents included
    const long = '@Le_secret_derrière_ces_apps_étrangement_addictives_mp4.mp4';
    expect(piecesOf(`/night et aussi ${long} ici`, isCommand, (tk) => tk === long.slice(1))).toEqual([
      { text: '/night', kind: 'command' }, { text: ' et aussi ' }, { text: long, kind: 'tag' }, { text: ' ici' },
    ]);
  });
});
