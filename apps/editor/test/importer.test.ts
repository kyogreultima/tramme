// The import's guard of trust: an archive carrying code (plugins,
// expressions) is asked about before any of it runs; a refusal writes
// nothing to storage and loads no plugin.

import { describe, expect, it, vi } from 'vitest';
import { stringifyDoc, type TrammeDoc } from '@tramme/core';
import { newProject, packProject, type CodeInventory, type Manifest } from '@tramme/project';
import { ImportError, readArchive } from '../src/importer.ts';
import type { PluginHost } from '../src/plugins/host.ts';

// the api below the importer: its calls recorded, nothing stored
const calls = vi.hoisted(() => ({ list: [] as string[] }));
vi.mock('../src/api.ts', () => ({
  api: {
    create: async (o: Record<string, unknown>) => { calls.list.push('create'); return { id: 'p1', name: 'x', created: '', ...o } as Manifest; },
    write: async () => { calls.list.push('write'); },
    writeAny: async () => { calls.list.push('writeAny'); },
    update: async (_id: string, o: unknown) => o,
    remove: async () => { calls.list.push('remove'); },
  },
}));
// files.ts reads the project id from the editor's state; the guard runs before any of it
vi.mock('../src/state.ts', () => ({
  S: { project: { peek: () => ({ id: 'p1' }) } },
  toast: () => {},
}));

const PLUGIN = `globalThis.__trammePluginLoaded = true;
export const nodes = [];
`;

/** a project archive: its document as given, its plugins as files */
const archiveOf = (doc: TrammeDoc, plugins: Record<string, string> = {}): Uint8Array => {
  const files = new Map<string, Uint8Array>();
  files.set('tramme.json', new TextEncoder().encode(JSON.stringify({ format: 'tramme-project/1', id: 'imported-test', name: 'Imported test', created: '2026-01-01', modified: '2026-01-01' })));
  files.set('document.tramme.json', new TextEncoder().encode(stringifyDoc(doc)));
  for (const [p, src] of Object.entries(plugins)) files.set(p, new TextEncoder().encode(src));
  return packProject(files);
};

/** a document with one animated property, its expression as given */
const withCode = (expr: unknown, plugins: string[] = []): TrammeDoc => {
  const { doc } = newProject({ name: 'Imported test', width: 100, height: 100, fps: 30, duration: 2 });
  for (const id of plugins) doc.assets[id] = { type: 'module', src: `plugins/${id}.js` };
  doc.plugins = plugins;
  const c = doc.compositions[doc.root];
  c.layers.a = { type: 'shape.rect', transform: { position: expr as never } } as never;
  c.order = ['a'];
  return doc;
};

describe('readArchive', () => {
  it('imports without asking when the project carries no code', async () => {
    const ask = vi.fn();
    const { doc } = await readArchive(archiveOf(withCode([50, 50])), ask);
    expect(ask).not.toHaveBeenCalled();
    expect(doc.plugins).toEqual([]);
  });

  it('refuses and loads no plugin when the ask says no', async () => {
    const data = archiveOf(withCode({ $expr: 'time' }, ['stars']), { 'plugins/stars.js': PLUGIN });
    const err = await readArchive(data, async () => false).catch((e) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect(err.message).not.toMatch(/plugin/);
    expect((globalThis as Record<string, unknown>).__trammePluginLoaded).toBeUndefined();
    expect(calls.list).toEqual([]);
  });

  it('accepts expressions when the ask says yes', async () => {
    const ask = vi.fn(async (_inv: CodeInventory) => true);
    const { doc } = await readArchive(archiveOf(withCode({ $expr: 'time' })), ask);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][0].expressions).toBe(1);
    expect(doc.compositions[doc.root].layers.a).toBeDefined();
  });

  it('counts the plugins in what it shows the ask', async () => {
    const ask = vi.fn(async (_inv: CodeInventory) => false);
    await readArchive(archiveOf(withCode([50, 50], ['stars']), { 'plugins/stars.js': PLUGIN }), ask).catch(() => {});
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][0].plugins).toEqual([{ id: 'stars', path: 'plugins/stars.js', size: PLUGIN.length, kinds: ['nodes'] }]);
  });

  it('refuses an accepted plugin when no isolated worker is available', async () => {
    const oldWorker = globalThis.Worker;
    try {
      (globalThis as { Worker?: typeof Worker }).Worker = undefined;
      const data = archiveOf(withCode([50, 50], ['stars']), { 'plugins/stars.js': PLUGIN });
      const err = await readArchive(data, async () => true).catch((e) => e);
      expect(err).toBeInstanceOf(ImportError);
      expect(err.message).toMatch(/isolated worker/i);
      expect((globalThis as Record<string, unknown>).__trammePluginLoaded).toBeUndefined();
    } finally { (globalThis as { Worker?: typeof Worker }).Worker = oldWorker; }
  });

  it('validates a plugin in the sandbox: the page never imports it, even when accepted', async () => {
    const decls = new Map([['stars', {
      id: 'stars', meta: { name: 'stars', api: 1 }, tools: [], checks: [],
      nodes: [{ type: 'sky.moon', title: 'Moon', category: 'Shapes', props: { radius: { type: 'number', default: 10 } }, hasPath: true }],
      effects: [], modifiers: [],
    }]]);
    const sandbox = {
      ensure: async (list: { id: string }[]) => { expect(list.map((p) => p.id)).toEqual(['stars']); return decls; },
      runTool: async () => ({}), runCheck: async () => [], setDoc: () => {}, draw: async () => [], dispose: () => {},
    } as unknown as PluginHost;
    const d = withCode([50, 50], ['stars']);
    d.compositions[d.root].layers.a = { type: 'sky.moon', props: { radius: 5 } } as never;
    const { doc } = await readArchive(archiveOf(d, { 'plugins/stars.js': PLUGIN }), async () => true, { sandbox });
    // accepted and validated against the sandbox's declarations: the module's code never ran on the page
    expect((globalThis as Record<string, unknown>).__trammePluginLoaded).toBeUndefined();
    expect(doc.compositions[doc.root].layers.a).toBeDefined();
  });

  it('refuses a document that fails the sandbox validation', async () => {
    const decls = new Map([['stars', {
      id: 'stars', tools: [], checks: [],
      nodes: [{ type: 'sky.moon', title: 'Moon', category: 'Shapes', props: { radius: { type: 'number', default: 10 } } }],
      effects: [], modifiers: [],
    }]]);
    const sandbox = {
      ensure: async () => decls, runTool: async () => ({}), runCheck: async () => [], setDoc: () => {}, draw: async () => [], dispose: () => {},
    } as unknown as PluginHost;
    const d = withCode([50, 50], ['stars']);
    d.compositions[d.root].layers.a = { type: 'sky.moon', props: { radius: 'big' } } as never;
    const err = await readArchive(archiveOf(d, { 'plugins/stars.js': PLUGIN }), async () => true, { sandbox }).catch((e) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect(err.issues.some((i: { path: string }) => i.path.includes('radius'))).toBe(true);
  });
});

describe('web scene folders brought in', () => {
  const file = (name: string, text = '') => new File([text], name);
  const manifest = JSON.stringify({ duration: 10, size: [1920, 1080], entry: 'index.html', parameters: {} });

  it('takes a folder holding a scene.json as a scene, its paths kept, the rest left as files', async () => {
    const { sceneFoldersOf } = await import('../src/importer.ts');
    const { scenes, rest } = sceneFoldersOf([
      { file: file('scene.json', manifest), path: 'kit/ui-home/scene.json' },
      { file: file('index.html'), path: 'kit/ui-home/index.html' },
      { file: file('a.woff2'), path: 'kit/ui-home/fonts/a.woff2' },
      { file: file('logo.svg'), path: 'kit/logo.svg' },
    ]);
    expect(scenes).toHaveLength(1);
    expect(scenes[0].name).toBe('ui-home');
    expect(scenes[0].files.map((f) => f.path).sort()).toEqual(['fonts/a.woff2', 'index.html', 'scene.json']);
    expect(rest.map((f) => f.path)).toEqual(['kit/logo.svg']);
  });

  it('writes each scene under a free scenes/<id>/, refuses an invalid manifest, leaves out a type the format refuses', async () => {
    const { writeSceneFolders } = await import('../src/importer.ts');
    const taken = new Set(['scenes/ui-home/index.html']);
    const written: string[] = [];
    const result = await writeSceneFolders([
      { name: 'UI Home', files: [{ file: file('scene.json', manifest), path: 'scene.json' }, { file: file('index.html'), path: 'index.html' }, { file: file('notes.docx'), path: 'notes.docx' }] },
      { name: 'broken', files: [{ file: file('scene.json', '{"duration":-1}'), path: 'scene.json' }, { file: file('index.html'), path: 'index.html' }] },
      { name: 'no-entry', files: [{ file: file('scene.json', manifest), path: 'scene.json' }] },
    ], taken, async (path) => { written.push(path); });
    expect(result.written).toEqual(['scenes/ui-home-2']);
    expect(result.refused).toEqual(['broken', 'no-entry']);
    expect(result.skipped).toEqual(['UI Home/notes.docx']);
    expect(written.sort()).toEqual(['scenes/ui-home-2/index.html', 'scenes/ui-home-2/scene.json']);
    expect(taken.has('scenes/ui-home-2/scene.json')).toBe(true);
  });
});

describe('a web scene in a .zip (plan N17.4)', () => {
  it('opens into its folder, its single wrapping folder unwrapped; another zip stays as it is', async () => {
    const { zipFiles } = await import('@tramme/project');
    const { openSceneZips, sceneFoldersOf } = await import('../src/importer.ts');
    const enc = (s: string) => new TextEncoder().encode(s);
    const scene = zipFiles(new Map([['intro/scene.json', enc('{"duration":1,"size":[320,180],"entry":"index.html","parameters":{}}')], ['intro/index.html', enc('<p>hi</p>')], ['intro/img/a.png', enc('png')], ['__MACOSX/intro/._index.html', enc('x')]]));
    const other = zipFiles(new Map([['notes.txt', enc('hello')]]));
    const picked = [
      { file: new File([scene as BlobPart], 'Intro.zip'), path: 'Intro.zip' },
      { file: new File([other as BlobPart], 'notes.zip'), path: 'notes.zip' },
    ];
    const items = await openSceneZips(picked);
    expect(items.map((i) => i.path).sort()).toEqual(['Intro/img/a.png', 'Intro/index.html', 'Intro/scene.json', 'notes.zip']);
    const { scenes, rest } = sceneFoldersOf(items);
    expect(scenes.map((s) => s.name)).toEqual(['Intro']);
    expect(scenes[0].files.map((f) => f.path).sort()).toEqual(['img/a.png', 'index.html', 'scene.json']);
    expect(await scenes[0].files.find((f) => f.path === 'index.html')!.file.text()).toBe('<p>hi</p>');
    expect(rest.map((r) => r.path)).toEqual(['notes.zip']);
  });
});
