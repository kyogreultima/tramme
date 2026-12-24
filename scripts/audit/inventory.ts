// Everything a project can use, as Markdown: layer types, effects, modifiers, checks, tools, and what each pack adds.
//   node scripts/audit/inventory.ts > inventory.md
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PluginModule, PropSchema } from '../../packages/core/src/index.ts';
import { editorRegistry } from '../../apps/editor/src/vocabulary.ts';

const r = editorRegistry() as any, root = path.resolve(import.meta.dirname, '../..');
const props = (p?: PropSchema) => (p ? Object.keys(p).join(' ') : '');
const list = (v: unknown): any[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const section = (title: string, rows: string[]) => { if (rows.length) console.log(`\n**${title}** (${rows.length})\n\n${rows.join('\n')}`); };
const inputs = (t: any) => Object.keys(t.input?.properties ?? {}).join(' ');

section('Layers', r.listNodes().map((n: any) => `- \`${n.type}\` ${props(n.props)}`));
section('Effects', r.listEffects().map((e: any) => `- \`${e.type}\`${e.stage === 'finish' ? ' (finish)' : ''} ${props(e.props)}`));
section('Modifiers', r.listModifiers().map((m: any) => `- \`${m.type}\` ${props(m.params)}`));
section('Tools', r.listTools().map((x: any) => x.tool ?? x).map((t: any) => `- \`${t.name}\` ${inputs(t)}`));
const packs: string[] = [];
for (const f of fs.readdirSync(path.join(root, 'plugins')).filter((x) => x.endsWith('.js')).sort()) {
  const m = await import(pathToFileURL(path.join(root, 'plugins', f)).href) as PluginModule & { default?: PluginModule };
  const p = (m.default ?? m) as any, part = (name: string, rows: string[]) => (rows.length ? `${name} : ${rows.join(', ')}` : '');
  packs.push(`- **${f.replace('.js', '')}** · ${[
    part('layers', list(p.nodes).map((n) => `\`${n.type}\``)), part('effects', list(p.effects).map((e) => `\`${e.type}\``)), part('modifiers', list(p.modifiers).map((x) => `\`${x.type}\``)),
    part('tools', list(p.tools).map((t) => `\`${t.name}\``)), part('checks', list(p.checks).map((c) => `\`${c.name}\``)), part('presets', list(p.presets).map((x) => `\`${x.name}\``)),
  ].filter(Boolean).join(' · ')}`);
}
section('Packs', packs);
