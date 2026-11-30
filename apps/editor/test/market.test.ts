// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

const { download, newer, updateOf, checkRevoked, searchCatalogue, catalogue } = await import('../src/market.ts');
const { MARKET_TOOLS } = await import('../src/market-tools.ts');
const { answer, question, turnBegins, turnEnds } = await import('../src/confirm.ts');
const { writePluginPackage } = await import('@tramme/project');
const { installed } = await import('../src/installed.ts');

const hex = async (b: Uint8Array<ArrayBuffer>) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
const plugin = (sha256: string, version = '1.2.0') => ({
  id: 'ada/glow', name: 'Glow', author: { name: 'Ada', handle: 'ada' }, versions: [version],
  version: { version, permissions: { network: [], providers: [], files: [] }, kinds: [], size: 3, sha256 },
});
const mine = (version: string, enabled = true) => ({ file: 'glow.js', manifest: { id: 'ada/glow', name: 'Glow', version } as never, size: 1, modified: '', code: '', files: new Map(), enabled });

afterEach(() => { vi.unstubAllGlobals(); installed.value = []; catalogue.value = null; turnEnds(); });

describe('the marketplace from the editor', () => {
  it('installs a package only when its bytes are the ones the catalogue lists', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    vi.stubGlobal('fetch', async () => new Response(bytes));
    const file = await download(plugin(await hex(bytes)));
    expect(file.name).toBe('glow.trammeplugin');
    await expect(download(plugin('0'.repeat(64)))).rejects.toThrow();
  });

  it('offers a newer version of an installed plugin, never an older one', () => {
    expect(updateOf(mine('1.1.0'), [plugin('x')])?.version.version).toBe('1.2.0');
    expect(updateOf(mine('1.2.0'), [plugin('x')])).toBeNull();
    expect(updateOf(mine('2.0.0'), [plugin('x')])).toBeNull();
    expect(newer('1.10.0', '1.9.9')).toBe(true);
  });

  it('turns off an installed version the marketplace revoked', async () => {
    installed.value = [mine('1.0.0')];
    vi.stubGlobal('fetch', async () => Response.json([{ id: 'ada/glow', version: '1.0.0' }]));
    expect(await checkRevoked()).toEqual(['ada/glow']);
    expect(installed.value[0].enabled).toBe(false);
  });

  it('finds the plugins of the catalogue that answer a request, by name before description', () => {
    const at = (id: string, name: string, description: string, kinds: string[] = []) => ({ ...plugin('x'), id, name, description, version: { ...plugin('x').version, kinds } });
    const list = [at('ada/glow', 'Glow', 'a soft light around text'), at('bo/gantt', 'Gantt', 'project timelines as bars', ['chart.gantt']), at('cy/charts', 'Charts plus', 'bar and gantt charts')];
    expect(searchCatalogue(list, 'gantt').map((p) => p.id)).toEqual(['bo/gantt', 'cy/charts']);
    expect(searchCatalogue(list, 'Gantt chart').map((p) => p.id).sort()).toEqual(['bo/gantt', 'cy/charts']);
    expect(searchCatalogue(list, 'lumière')).toEqual([]);
    expect(searchCatalogue(list, 'light').map((p) => p.id)).toEqual(['ada/glow']);
    expect(searchCatalogue(list, '')).toEqual([]);
  });

  const tool = (name: string) => MARKET_TOOLS.find((x) => x.name === name)!;
  const run = (name: string, input: unknown) => tool(name).run(input as never, {} as never) as Promise<unknown>;

  it('says so when there is no marketplace, and lists what answers a request', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    expect(await run('market-find', { query: 'glow' })).toMatch(/no marketplace/);
    catalogue.value = [plugin('x')];
    installed.value = [mine('1.2.0')];
    const text = await run('market-find', { query: 'glow' }) as string;
    expect(text).toContain('ada/glow 1.2.0 "Glow"');
    expect(text).toContain('installed already');
    expect(await run('market-find', { query: 'gantt' })).toMatch(/Nothing in the marketplace/);
  });

  it('installs only with the yes of the user: never in a turn left alone, nothing when they say no', async () => {
    const bytes = writePluginPackage({ module: 'export const meta = { id: "ada/glow", name: "Glow", version: "1.2.0" };\n', files: new Map() }) as Uint8Array<ArrayBuffer>;
    catalogue.value = [plugin(await hex(bytes))];
    const fetched = vi.fn(async () => new Response(bytes));
    vi.stubGlobal('fetch', fetched);
    turnBegins(true);
    expect(await run('market-install', { id: 'ada/glow', why: 'a glow on the title' })).toMatch(/not here to say yes/);
    expect(fetched).not.toHaveBeenCalled();
    turnEnds();
    turnBegins(false);
    const off = question.subscribe((q) => { if (q) { expect(q.text).toContain('a glow on the title'); answer(false); } });
    expect(await run('market-install', { id: 'ada/glow', why: 'a glow on the title' })).toMatch(/said no/);
    off();
    expect(installed.value).toEqual([]);
    await expect(run('market-install', { id: 'ada/none', why: '' })).rejects.toThrow(/not in the marketplace/);
  });
});
