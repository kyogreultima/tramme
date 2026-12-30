// The marketplace for the assistant: it searches the catalogue when nothing
// built in, in the project or installed does what is asked, and installs a
// plugin only after the person's yes (the install question of an import).

import type { ToolType } from '@tramme/core';
import { alone } from './confirm.ts';
import { t } from './i18n/index.ts';
import { installed } from './installed.ts';
import type { MarketPlugin } from './market.ts';
import { ToolError } from '@tramme/core';

/** the marketplace's module, loaded when a tool runs (it reaches the editor's state, which lists these tools) */
const market = () => import('./market.ts');

const lineOf = (p: MarketPlugin) => {
  const reach = [...p.version.permissions.network, ...p.version.permissions.providers];
  return `- ${p.id} ${p.version.version} "${p.name}"${p.description ? `: ${p.description}` : ''}${p.version.kinds.length ? ` (brings ${p.version.kinds.join(', ')})` : ''}${reach.length ? ` (reaches ${reach.join(', ')})` : ''}`;
};

const find: ToolType<{ query: string }> = {
  name: 'market-find', title: 'Find a plugin in the marketplace', description: 'searches the catalogue of the marketplace of plugins for one that does what is asked',
  input: { type: 'object', properties: { query: { type: 'string', title: 'What it should do', description: 'a few words: "gantt chart", "lower thirds", "map route"' } }, required: ['query'] },
  ai: {
    when: 'nothing built in, in the project or installed does what the user asks (list_nodes { query } found nothing): look in the marketplace before drawing it by hand',
    avoid: 'installing without telling the user what it is: name the plugin found and why, then market-install it, which asks them',
  },
  async run({ query }) {
    const { catalogue, readCatalogue, searchCatalogue } = await market();
    const list = catalogue.peek() ?? await readCatalogue();
    if (!list) return 'There is no marketplace here (no accounts on this app): do it with what exists.';
    const found = searchCatalogue(list, query);
    if (!found.length) return `Nothing in the marketplace answers "${query}" (${list.length} plugins listed): do it with what exists.`;
    const have = new Set(installed.peek().map((p) => p.manifest.id));
    const lines = found.map((p) => `${lineOf(p)}${have.has(p.id) ? ' [installed already: list_nodes { query } finds it]' : ''}`);
    return [`Plugins of the marketplace for "${query}", best first:`, ...lines, 'market-install { id } asks the user before installing one.'].join('\n');
  },
};

const take: ToolType<{ id: string; why: string }> = {
  name: 'market-install', title: 'Install a plugin of the marketplace', description: 'installs a plugin of the marketplace on this device, once the user says yes',
  input: {
    type: 'object',
    properties: {
      id: { type: 'string', title: 'Plugin', description: 'its id, author/name, as market-find gives it' },
      why: { type: 'string', title: 'Why', description: 'one sentence for the user: what it will do in this film' },
    },
    required: ['id', 'why'],
  },
  ai: { when: 'market-find found a plugin that does what the user asks', avoid: 'installing without the user\'s yes; a plugin for what the editor\'s own tools already do' },
  async run({ id, why }) {
    const { catalogue, download, newer, readCatalogue } = await market();
    const list = catalogue.peek() ?? await readCatalogue();
    const p = list?.find((x) => x.id === id);
    if (!p) throw new ToolError('needs-choice', `${id} is not in the marketplace: market-find lists what is`);
    const had = installed.peek().find((x) => x.manifest.id === id);
    if (had && !newer(p.version.version, had.manifest.version)) return `${p.name} is installed already: list_nodes { query } finds what it brings.`;
    // installing is the person's choice, never given in advance: a turn left alone names the plugin instead
    if (alone()) return `The user is not here to say yes to installing ${p.name}: name it in your answer (the settings' Discover section installs it) and do the work with what exists.`;
    // the install question (loaded when asked: it reaches the interface's modules)
    const { installAsked } = await import('./plugin-install.ts');
    const yes = await installAsked(await download(p), why);
    if (!yes) return `The user said no to installing ${p.name}: do it with what exists, and do not offer it again.`;
    return { text: `${p.name} ${p.version.version} is installed: list_nodes { query } finds what it brings (${p.version.kinds.join(', ') || 'tools'}); drawing with it adds it to the project with your changes.`, notice: t('plugins.installed', { name: p.name }) };
  },
};

export const MARKET_TOOLS: ToolType[] = [find, take];
