// The keys of the commands, set in the settings (plan L18): searched, changed by pressing the new key, put back,
// their conflicts shown; a profile close to another editor's; the whole set kept as a file and read back.

import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { COMMANDS } from '../commands.ts';
import { effectiveKeys, keyCapture, keyConflicts, keysOfEvent, readShortcutsFile, SHORTCUT_PROFILES, shortcutsFile, type ShortcutProfile } from '../shortcut-keys.ts';
import { prefs, setPrefs } from '../settings.ts';
import { m, t } from '../i18n/index.ts';
import { toast } from '../state.ts';
import { Select, saveTextFile, shownKey } from './controls.tsx';
import { Section } from './SettingsRows.tsx';
import { Icon } from './icons.tsx';

const PROFILE_NAME: Record<ShortcutProfile, string> = { tramme: m('shortcuts.profileTramme'), premiere: m('shortcuts.profilePremiere'), aftereffects: m('shortcuts.profileAfterEffects'), capcut: m('shortcuts.profileCapcut') };
const GROUP_NAME: Record<string, string> = { layer: m('shortcuts.groupLayer'), arrange: m('shortcuts.groupArrange'), edit: m('shortcuts.groupEdit'), view: m('shortcuts.groupView'), tool: m('shortcuts.groupTool'), timeline: m('shortcuts.groupTimeline') };
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function ShortcutsSettings() {
  const s = prefs.value.shortcuts;
  const [query, setQuery] = useState('');
  const [listening, setListening] = useState<string | null>(null);
  const keys = useMemo(() => effectiveKeys(s), [s]);
  const base = useMemo(() => effectiveKeys({ profile: s.profile, keys: {} }), [s.profile]);
  const conflicts = useMemo(() => keyConflicts(keys), [keys]);
  const clash = (id: string) => [...conflicts.values()].find((ids) => ids.includes(id))?.filter((x) => x !== id) ?? [];
  const set = (id: string, k: string | null) => {
    const next = { ...s.keys };
    if (k === null) delete next[id]; else next[id] = k;
    setPrefs({ shortcuts: { ...s, keys: next } });
  };
  // the next key pressed (with its modifiers) becomes the command's; Escape gives up, Backspace alone takes the key away
  // (listened for as soon as the button is pressed, before the page is painted again)
  useLayoutEffect(() => {
    if (!listening) return;
    keyCapture.on = true;
    const key = (e: KeyboardEvent) => {
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.key === 'Escape') { setListening(null); return; }
      const bare = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
      set(listening, bare && e.key === 'Backspace' ? '' : keysOfEvent(e)[0]);
      setListening(null);
    };
    addEventListener('keydown', key, true);
    return () => { keyCapture.on = false; removeEventListener('keydown', key, true); };
  }, [listening, s]);
  const shown = COMMANDS.filter((c) => !query || norm(t(c.label)).includes(norm(query)) || norm(keys[c.id] ?? '').includes(norm(query)));
  const groups = [...new Set(shown.map((c) => c.group))];
  const load = () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/json,.json';
    input.onchange = async () => {
      const f = input.files?.[0];
      const read = f ? readShortcutsFile(await f.text()) : null;
      if (!read) { toast(t('shortcuts.importFailed'), 'error'); return; }
      setPrefs({ shortcuts: read });
      toast(t('shortcuts.imported'), 'info', 2500);
    };
    input.click();
  };
  return (
    <Section title={t('shortcuts.title')} hint={t('shortcuts.hint')}>
      <div class="shortcuts-page" data-shortcuts>
      <div class="shortcuts-tools">
        <div class="field set-search"><Icon name="search" /><input type="search" value={query} placeholder={t('shortcuts.search')} aria-label={t('shortcuts.search')} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} /></div>
        <div class="shortcuts-profile"><Select value={s.profile} options={SHORTCUT_PROFILES.map((p) => [p, t(PROFILE_NAME[p])])} onChange={(v) => setPrefs({ shortcuts: { profile: v as ShortcutProfile, keys: {} } })} /></div>
      </div>
      <div class="shortcuts-actions">
        <button type="button" class="btn sm" data-shortcuts-export onClick={() => saveTextFile('tramme-shortcuts.json', shortcutsFile(s), 'application/json')}><Icon name="download" />{t('shortcuts.export')}</button>
        <button type="button" class="btn sm" data-shortcuts-import onClick={load}><Icon name="upload" />{t('shortcuts.import')}</button>
        <button type="button" class="btn sm" data-shortcuts-reset disabled={!Object.keys(s.keys).length && s.profile === 'tramme'} onClick={() => setPrefs({ shortcuts: { profile: 'tramme', keys: {} } })}><Icon name="undo" />{t('shortcuts.resetAll')}</button>
      </div>
      {conflicts.size > 0 && <p class="prop-note err" data-shortcuts-conflicts>{t('shortcuts.conflictsN', { n: conflicts.size })}</p>}
      {groups.map((g) => (
        <div key={g} class="shortcuts-group">
          <div class="set-group-title">{t(GROUP_NAME[g] ?? g)}</div>
          {shown.filter((c) => c.group === g).map((c) => {
            const k = keys[c.id], other = clash(c.id), changed = k !== base[c.id];
            return (
              <div key={c.id} class={`shortcut-row${other.length ? ' clash' : ''}`} data-shortcut={c.id}>
                <span class="name">{t(c.label)}{c.where === 'timeline' && <span class="faint"> · {t('shortcuts.overTimeline')}</span>}</span>
                <button type="button" class={`btn sm key-btn${listening === c.id ? ' on' : ''}`} aria-label={t('shortcuts.changeName', { name: t(c.label) })} onClick={() => setListening(listening === c.id ? null : c.id)}>
                  {listening === c.id ? t('shortcuts.pressKey') : k ? <kbd>{shownKey(k)}</kbd> : <span class="faint">{t('shortcuts.none')}</span>}
                </button>
                <button type="button" class="icon-btn sm" title={t('shortcuts.reset')} aria-label={t('shortcuts.reset')} disabled={!changed && !(c.id in s.keys)} onClick={() => set(c.id, null)}><Icon name="undo" /></button>
                {other.length > 0 && <span class="prop-note err">{t('shortcuts.alsoUsedBy', { names: other.map((x) => t(COMMANDS.find((y) => y.id === x)!.label)).join(', ') })}</span>}
              </div>
            );
          })}
        </div>
      ))}
      </div>
    </Section>
  );
}
