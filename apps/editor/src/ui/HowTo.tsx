// "How do I…" (plan S9.2): the questions searched as one types, in either language, offline; an answer opened in place,
// naming the person's own keys, with a button that takes them where it is done. Its second page, the common problems
// (plan S9.4): each with its cause and what to do.

import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { commandById } from '../commands.ts';
import { findHowTo, HOW_TO, OTHER_KEYS, PROBLEMS, type HowTo } from '../howto.ts';
import { inEveryLanguage, t } from '../i18n/index.ts';
import { openSettings } from '../settings.ts';
import { toast } from '../state.ts';
import { keyOf, runCommand } from './command-actions.ts';
import { Modal, Seg, shownKey } from './controls.tsx';
import { Icon } from './icons.tsx';
import { sheetOpen } from './ShortcutSheet.tsx';

/** the help's dialog, on its questions or its common problems, or closed */
export const howToOpen = signal<false | 'how' | 'problems'>(false);

/** a command's key as shown, or that it has none */
const keyText = (id: string) => { const k = keyOf(id); return k ? shownKey(k) : t('howto.noKey'); };

/** an answer's words, with the names and keys of the commands it speaks of */
export function answerOf(h: HowTo): string {
  const id = h.go && 'command' in h.go ? h.go.command : undefined, def = id ? commandById(id) : undefined;
  const others = Object.fromEntries(Object.entries(OTHER_KEYS).map(([name, cmd]) => [name, keyText(cmd)]));
  return t(h.a, { ...others, ...(def && id ? { name: t(def.label), key: keyText(id) } : {}) });
}

const BUTTONS: Record<string, string> = { export: '[data-tour="export"]', versions: '[data-tour="versions"]', history: '[data-history]', formats: '[data-formats]' };

/** where an answer leads, the dialog closed first */
function go(h: HowTo) {
  const g = h.go;
  if (!g) return;
  howToOpen.value = false;
  if ('command' in g) { if (!runCommand(g.command)) toast(t('howto.cannotNow'), 'info', 4000); }
  else if ('open' in g) (document.querySelector(BUTTONS[g.open]) as HTMLElement | null)?.click();
  else if ('settings' in g) openSettings(g.settings);
  else if ('sheet' in g) sheetOpen.value = true;
  else location.assign('/');
}

export function HowToDialog() {
  if (!howToOpen.value) return null;
  return <Dialog first={howToOpen.value} />;
}

function Dialog({ first }: { first: 'how' | 'problems' }) {
  const [page, setPage] = useState(first);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const found = findHowTo(query, inEveryLanguage, page === 'how' ? HOW_TO : PROBLEMS);
  // the words typed go to the search, also when a menu that opened the dialog gives the focus back to its button as it closes
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { const id = requestAnimationFrame(() => field.current?.focus()); return () => cancelAnimationFrame(id); }, []);
  return (
    <Modal title={page === 'how' ? t('howto.title') : t('problems.tab')} onClose={() => { howToOpen.value = false; }}>
      <div class="modal-body howto" data-howto={page}>
        <Seg value={page} onChange={(v) => { setPage(v as 'how' | 'problems'); setOpen(null); }} options={[['how', t('problems.howTab')], ['problems', t('problems.tab')]]} role="tablist" />
        <input ref={field} type="search" value={query} autoFocus placeholder={t('howto.ask')} aria-label={t('howto.ask')} onInput={(e) => { setQuery((e.target as HTMLInputElement).value); setOpen(null); }} />
        {!found.length && <div class="faint">{t('commands.nothingFound')}</div>}
        <div class="howto-list">
          {found.map((h) => (
            <div key={h.id} class={`howto-item${open === h.id ? ' open' : ''}`} data-howto-item={h.id}>
              <button class="howto-q" aria-expanded={open === h.id} onClick={() => setOpen(open === h.id ? null : h.id)}><Icon name={open === h.id ? 'chevronDown' : 'next'} size={12} />{t(h.q)}</button>
              {open === h.id && <div class="howto-a">
                {h.cause && <p><b>{t('problems.cause')}</b> {t(h.cause)}</p>}
                <p>{h.cause && <b>{t('problems.fix')} </b>}{answerOf(h)}</p>
                {h.go && <button class="btn sm" data-howto-go onClick={() => go(h)}>{t('howto.showMe')}</button>}
              </div>}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
