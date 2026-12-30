// The pieces the settings are laid out with: a section, a row (label, hint,
// control), and the search that filters them. Shared by the settings dialog
// and the key vault's page, which shows the providers the same way.

import { createContext, isValidElement, toChildArray, type ComponentChildren, type VNode } from 'preact';
import { useContext, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { num, t } from '../i18n/index.ts';
import { DEFAULT_PREFERENCES, prefs, setPrefs, type Preferences } from '../settings.ts';

// ── the search: a row shows when its label or hint holds the words, a section entirely when its title does ──
export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const Search = createContext<{ query: string; whole: boolean }>({ query: '', whole: true });
/** a setting's default: its value, the value now, and how to put it back */
export interface ByDefault { value: unknown; now: unknown; reset: () => void }
/** the settings a section's rows hold, gathered as they are drawn, so the section can put them back (plan S10) */
const Gathered = createContext<Map<string, ByDefault> | null>(null);

/** a preference's value said in words: a choice by the label its control shows, a switch as on or off, a number with its unit */
export function valueWords(value: unknown, control: ComponentChildren): string {
  const el = toChildArray(control).find(isValidElement) as VNode<{ options?: unknown[]; unit?: string }> | undefined;
  const options = el?.props.options;
  if (Array.isArray(options)) {
    const hit = options.find((o) => (Array.isArray(o) ? o[0] : (o as { value?: unknown })?.value) === value);
    const label = Array.isArray(hit) ? hit[1] : (hit as { label?: unknown } | undefined)?.label;
    if (typeof label === 'string') return label;
  }
  if (typeof value === 'boolean') return value ? t('common.on') : t('common.off');
  if (typeof value === 'number') return `${num(value)}${el?.props.unit ? ` ${el.props.unit}` : ''}`;
  return typeof value === 'string' && value ? value : t('settings.nothingChosen');
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A section: its title, what it is for (hint), its rows; the hint, which names what the rows hold, is not searched.
 * Its rows that set a preference can be put back to their defaults together (plan S10), after a question.
 */
export function Section({ title, hint, children }: { title: string; hint?: string; children: ComponentChildren }) {
  const { query } = useContext(Search);
  // drawn again when a preference changes: what can be put back changes with it
  void prefs.value;
  const gathered = useRef(new Map<string, ByDefault>()).current;
  const [asking, setAsking] = useState(false);
  // the button shows once the rows drawn say they hold settings with a default
  const [held, setHeld] = useState(false);
  useLayoutEffect(() => { if (held !== gathered.size > 0) setHeld(gathered.size > 0); });
  const changed = () => [...gathered.values()].filter((d) => !same(d.now, d.value));
  const reset = () => { changed().forEach((d) => d.reset()); setAsking(false); };
  return (
    <Search.Provider value={{ query, whole: !query || norm(title).includes(query) }}>
      <Gathered.Provider value={gathered}>
        <section class="set-section" data-set-section={title}>
          <div class="set-section-head"><h3>{title}</h3>
            {held && <button class="btn ghost sm" data-set-reset disabled={!changed().length} onClick={() => setAsking(true)}>{t('settings.resetSection')}</button>}
          </div>
          {hint && <p>{hint}</p>}
          {asking && <Confirm label={t('settings.resetSection')} question={t('settings.resetSectionAsk', { n: changed().length })} action={t('settings.resetSection')} onCancel={() => setAsking(false)} onConfirm={reset} />}
          <div class="set-group-card">{children}</div>
        </section>
      </Gathered.Provider>
    </Search.Provider>
  );
}

/**
 * A setting: its label (and a badge) and hint, its control; `below`, what goes under it (a list), found by the search
 * with it. `pref`: the preference it sets, whose default it says (plan S10) and that its section can put back.
 */
export function Row({ label, badge, hint, children, below, stack, pref, byDefault, defaultWords }: { label: string; badge?: string; hint?: string; children: ComponentChildren; below?: ComponentChildren; stack?: boolean; pref?: keyof Preferences; /** a setting kept elsewhere than the preferences: its default */ byDefault?: ByDefault; /** the default said otherwise than by the control's labels */ defaultWords?: string }) {
  const { query, whole } = useContext(Search);
  const gathered = useContext(Gathered);
  const d: ByDefault | undefined = pref ? { value: DEFAULT_PREFERENCES[pref], now: prefs.value[pref], reset: () => setPrefs({ [pref]: structuredClone(DEFAULT_PREFERENCES[pref]) } as Partial<Preferences>) } : byDefault;
  // held by the section while the row is drawn
  useLayoutEffect(() => {
    if (!d || !gathered) return;
    gathered.set(label, d);
    return () => { gathered.delete(label); };
  });
  if (!whole && !norm(`${label} ${hint ?? ''}`).includes(query)) return null;
  const words = d ? defaultWords ?? valueWords(d.value, children) : null;
  return (
    <>
      <div class={`set-row${stack ? ' stack' : ''}`} data-set-pref={pref}>
        <div class="set-label"><span>{label}{badge && <span class="tag" style={{ marginLeft: 6 }}>{badge}</span>}</span>{hint && <span class="faint">{hint}</span>}{words !== null && <span class="faint set-default">{t('settings.byDefault', { value: words })}</span>}</div>
        <div class="set-control">{children}</div>
      </div>
      {below}
    </>
  );
}

/** the question asked under a row before a setting takes effect; danger: something is removed */
export function Confirm({ label, question, action, danger, onCancel, onConfirm }: { label: string; question: string; action: string; danger?: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <div class="set-confirm" role="alertdialog" aria-label={label}>
      <span>{question}</span>
      <div class="set-confirm-actions">
        <button class="btn ghost sm" onClick={onCancel}>{t('common.cancel')}</button>
        <button class={`btn sm ${danger ? 'danger solid' : 'primary'}`} onClick={onConfirm}>{action}</button>
      </div>
    </div>
  );
}
