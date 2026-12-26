// The command search (Ctrl+K, plan K18.2): the table's commands, the effects, the presets, the layers to add (plan J1), the layers and the settings of
// the chosen layer, found in either language; each command with its key; with nothing typed, the choices made last first.

import { searchShelf } from './shelf.ts';

export type FoundKind = 'command' | 'effect' | 'preset' | 'layer' | 'setting' | 'new';

export interface Found {
  /** kind:name, what the list of the last choices keeps */
  id: string;
  kind: FoundKind;
  /** an interface text's key or a name */
  title: string;
  detail?: string;
  keys?: string;
  /** its words in every language */
  words: string[];
  run: () => unknown;
}

/** the order kinds come in when nothing is typed, and break ties when the search scores two the same */
const ORDER: FoundKind[] = ['command', 'layer', 'setting', 'effect', 'preset', 'new'];

/** the entries a query finds, best first; with nothing typed the last choices, then the commands, then the rest */
export function rankFound(entries: Found[], query: string, recent: readonly string[], limit = 40): Found[] {
  if (query.trim()) return searchShelf(entries, query).slice(0, limit);
  const byId = new Map(entries.map((e) => [e.id, e]));
  const last = recent.map((id) => byId.get(id)).filter((e): e is Found => !!e);
  const rest = entries.filter((e) => !recent.includes(e.id)).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  return [...last, ...rest].slice(0, limit);
}
