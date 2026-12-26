// The command search (Ctrl+K, plan K18.2): one field over the table's commands, the effects, the presets, the layers of
// the composition and the settings of the chosen layer, in either language; arrows to move, Enter to run, Escape to close.

import { useMemo, useRef, useState } from 'preact/hooks';
import { TRANSFORM_SCHEMA } from '@tramme/core';
import { comp, S, select } from '../state.ts';
import { commandUsed, prefs } from '../settings.ts';
import { t, tr } from '../i18n/index.ts';
import { COMMANDS } from '../commands.ts';
import { rankFound, type Found, type FoundKind } from '../command-search.ts';
import { shelfEntries, words } from '../shelf.ts';
import { layerName } from '../model.ts';
import { canRun, keyOf, runCommand } from './command-actions.ts';
import { takeShelf } from './shelf-take.ts';
import { Modal, shownKey } from './controls.tsx';

const kindName = (k: FoundKind) => ({
  command: t('commands.kindCommand'), effect: t('commands.kindEffect'), preset: t('commands.kindPreset'), layer: t('commands.kindLayer'), setting: t('commands.kindSetting'), new: t('commands.kindNew'),
})[k];

/** what the search offers now: the commands that can be done, the composition's layers, the chosen layer's settings, the effects and presets */
function entries(): Found[] {
  const out: Found[] = [];
  for (const c of COMMANDS) if (canRun(c.id)) out.push({ id: `command:${c.id}`, kind: 'command', title: c.label, keys: keyOf(c.id), words: words(c.label, c.id), run: () => runCommand(c.id) });
  const c = comp.peek(), reg = S.registry.peek();
  for (const id of c.order ?? Object.keys(c.layers)) {
    const l = c.layers[id];
    if (l) out.push({ id: `layer:${id}`, kind: 'layer', title: layerName(id, l), detail: tr(reg.hasNode(l.type) ? reg.node(l.type).title : l.type), words: [layerName(id, l), id], run: () => select([id]) });
  }
  const [one] = S.selection.peek(), l = one ? c.layers[one] : undefined;
  if (one && l) {
    const node = reg.hasNode(l.type) ? reg.node(l.type) : undefined;
    for (const [name, def] of Object.entries(TRANSFORM_SCHEMA)) out.push({ id: `setting:transform.${name}`, kind: 'setting', title: def.label ?? name, detail: t('inspector.transform'), words: words(def.label, name), run: () => { S.focusProp.value = `${one}.transform.${name}`; } });
    for (const [name, def] of Object.entries(node?.props ?? {})) out.push({ id: `setting:${name}`, kind: 'setting', title: def.label ?? name, detail: tr(node?.title), words: words(def.label, name), run: () => { S.focusProp.value = `${one}.${name}`; } });
  }
  for (const e of shelfEntries(reg)) {
    // a kind of layer to add, found by its words in either language (plan J1: a star, an arrow)
    const kind: FoundKind | null = e.id.startsWith('effect:') ? 'effect' : e.id.startsWith('preset:') ? 'preset' : e.id.startsWith('node:') ? 'new' : null;
    if (!kind) continue;
    out.push({ id: e.id, kind, title: e.title, detail: e.detail, words: e.words, run: () => takeShelf(e) });
  }
  return out;
}

export function CommandSearch() {
  if (!S.commandSearch.value) return null;
  return <SearchBox />;
}

function SearchBox() {
  const [query, setQuery] = useState(''), [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const all = useMemo(entries, []);
  const found = rankFound(all, query, prefs.value.recentSearch);
  const close = () => { S.commandSearch.value = false; };
  const run = (f: Found | undefined) => {
    if (!f) return;
    close();
    commandUsed(f.id, 'recentSearch');
    void f.run();
  };
  const move = (d: number) => {
    const n = Math.max(0, Math.min(found.length - 1, at + d));
    setAt(n);
    list.current?.children[n]?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <Modal title={t('commands.search')} onClose={close}>
      <div class="modal-body command-search">
        <input class="input" autoFocus value={query} placeholder={t('commands.searchHint')} aria-label={t('commands.search')}
          onInput={(e) => { setQuery((e.target as HTMLInputElement).value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
            else if (e.key === 'Enter') { e.preventDefault(); run(found[at]); }
          }} />
        <div class="command-list" role="listbox" ref={list}>
          {found.length === 0 && <div class="muted command-none">{t('commands.nothingFound')}</div>}
          {found.map((f, i) => (
            <button key={f.id} role="option" aria-selected={i === at} class={`command-row${i === at ? ' on' : ''}`} data-found={f.id} onPointerEnter={() => setAt(i)} onClick={() => run(f)}>
              <span class="command-name">{tr(f.title)}{f.detail && <span class="muted"> · {tr(f.detail)}</span>}</span>
              <span class="command-kind muted">{kindName(f.kind)}</span>
              {f.keys && <kbd>{shownKey(f.keys)}</kbd>}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
