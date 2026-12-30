// The shortcut sheet (plan S9.1): every command of the table (plan K18) with the key the person has given it, grouped,
// searched as one types, printed on a page. `?` opens it, and the help menu.

import { signal } from '@preact/signals';
import { useMemo, useState } from 'preact/hooks';
import { COMMAND_GROUPS, commandList, type CommandGroup } from '../commands.ts';
import { t } from '../i18n/index.ts';
import { prefs } from '../settings.ts';
import { effectiveKeys } from '../shortcut-keys.ts';
import { Modal, shownKey } from './controls.tsx';
import { Icon } from './icons.tsx';

export const sheetOpen = signal(false);
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** the commands that have a key, grouped in the table's order, those matching the words searched (their name or their key) */
export function sheetGroups(query: string, keys: Record<string, string | undefined>, name: (key: string) => string): [CommandGroup, { id: string; name: string; keys: string }[]][] {
  const q = norm(query.trim());
  const rows = commandList(name, keys).filter((c): c is typeof c & { keys: string } => !!c.keys && (!q || norm(c.name).includes(q) || norm(c.keys).includes(q)));
  return (Object.keys(COMMAND_GROUPS) as CommandGroup[]).map((g) => [g, rows.filter((r) => r.group === g)] as [CommandGroup, typeof rows]).filter(([, r]) => r.length);
}

/** the sheet alone on the printed page: the rest of the page left out while it prints */
function print() {
  document.body.classList.add('printing-sheet');
  addEventListener('afterprint', () => document.body.classList.remove('printing-sheet'), { once: true });
  window.print();
}

export function ShortcutSheet() {
  if (!sheetOpen.value) return null;
  return <Sheet />;
}

function Sheet() {
  const [query, setQuery] = useState('');
  const keys = useMemo(() => effectiveKeys(prefs.value.shortcuts), [prefs.value.shortcuts]);
  const groups = sheetGroups(query, keys, t);
  return (
    <Modal title={t('shortcutSheet.title')} onClose={() => { sheetOpen.value = false; }} wide>
      <div class="modal-body shortcut-sheet" data-shortcut-sheet>
        <div class="shortcut-sheet-bar">
          <input type="search" value={query} autoFocus placeholder={t('shortcutSheet.search')} aria-label={t('shortcutSheet.search')} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
          <button class="btn sm" data-sheet-print onClick={print}><Icon name="doc" />{t('shortcutSheet.print')}</button>
        </div>
        {!groups.length && <div class="faint">{t('commands.nothingFound')}</div>}
        <div class="shortcut-sheet-groups">
          {groups.map(([g, rows]) => (
            <section key={g} data-sheet-group={g}>
              <h3>{t(COMMAND_GROUPS[g])}</h3>
              {rows.map((r) => <div key={r.id} class="shortcut-sheet-row" data-sheet-command={r.id}><span>{r.name}</span><kbd>{shownKey(r.keys)}</kbd></div>)}
            </section>
          ))}
        </div>
        <div class="faint shortcut-sheet-foot">{t('shortcutSheet.change')}</div>
      </div>
    </Modal>
  );
}
