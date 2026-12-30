// Small controls shared by the panels: menus, popovers, scrubbable numbers,
// colour pickers with tokens, segmented controls, resizers.

import { isMac, keyLabel, layoutMap } from '../keyboard.ts';
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { isColor, type Token } from '@tramme/core';
import { Icon, type IconName } from './icons.tsx';
import { ColorPicker } from './color-picker.tsx';
import { t } from '../i18n/index.ts';

// ── context menu ─────────────────────────────────────────────
export interface MenuEntry {
  label: string;
  icon?: IconName;
  /** a line of detail under the label */
  detail?: string;
  /** the shortcut, shown at the right in mono */
  hint?: string;
  /** a check on the chosen entry */
  check?: boolean;
  /** the entry removes something: it reads in the danger colour */
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}
export type MenuItem = MenuEntry | { section: string } | 'sep';

/** a key as the person types it on their keyboard (plan K20): ⌘ on a Mac, their own characters, Shift and Space named in their language */
export const shownKey = (keys: string) => keyLabel(keys, { mac: isMac(), layout: layoutMap.value, names: { Shift: t('keys.shift'), Space: t('keys.space'), Delete: t('keys.delete') } });

/** the open menu, with the control that opened it (focus goes back to it when the menu closes from the keyboard) */
export const menuState = signal<{ x: number; y: number; items: MenuItem[]; opener?: HTMLElement | null } | null>(null);

/** close the open menu; `refocus`: give the focus back to the control that opened it (Escape) */
export function closeMenu(refocus = false) {
  const opener = menuState.peek()?.opener;
  menuState.value = null;
  if (refocus && opener?.isConnected) opener.focus();
}

/** beyond this many entries a menu gets a search field, and its height is capped */
const LONG_MENU = 14;

const isEntry = (it: MenuItem): it is MenuEntry => it !== 'sep' && !('section' in it);
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** whether an entry's label or detail holds the query (case and accents ignored) */
export const menuMatches = (it: MenuEntry, query: string): boolean => fold(`${it.label} ${it.detail ?? ''}`).includes(fold(query.trim()));

/** the entries whose label or detail holds the query, each under its section (the separators go); all of them for an empty query */
export function filterMenu(items: MenuItem[], query: string): MenuItem[] {
  if (!query.trim()) return items;
  const out: MenuItem[] = [];
  let section: MenuItem | null = null;
  for (const it of items) {
    if (it === 'sep') continue;
    if (!isEntry(it)) { section = it; continue; }
    if (!menuMatches(it, query)) continue;
    if (section) { out.push(section); section = null; }
    out.push(it);
  }
  return out;
}

export function openMenu(e: { clientX: number; clientY: number } | DOMRect, items: MenuItem[]) {
  // a button pressed with the keyboard gives no place of the pointer: the menu opens under the button
  const from = 'currentTarget' in e && e.currentTarget instanceof Element && 'clientX' in e && !e.clientX && !e.clientY ? e.currentTarget.getBoundingClientRect() : e;
  const x = 'clientX' in from ? from.clientX : from.left;
  const y = 'clientY' in from ? from.clientY : from.bottom + 4;
  const opener = 'currentTarget' in e && e.currentTarget instanceof HTMLElement ? e.currentTarget : typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null;
  menuState.value = { x, y, items, opener };
}

/** the browser's menu kept out of a work area (the timeline, the curves), except where one types (copy, paste) */
export function noBrowserMenu(e: MouseEvent) {
  const el = e.target as HTMLElement;
  if (!(el instanceof HTMLInputElement && el.type !== 'range') && !(el instanceof HTMLTextAreaElement)) e.preventDefault();
}

/**
 * A menu that also opens on a finger's long press, the same one as the right
 * click: Safari iOS never sends contextmenu. Touch only (mouse and pen have
 * the right click); ~500 ms held still, cancelled when the finger moves over
 * ~6 px or lifts. Returns the cleanup, for the drags that start on the same
 * press and must not survive the menu.
 */
export function longPress(e: { pointerType: string; clientX: number; clientY: number }, fire: (pos: { clientX: number; clientY: number }) => void): () => void {
  if (e.pointerType !== 'touch') return () => {};
  const x0 = e.clientX, y0 = e.clientY;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const move = (ev: PointerEvent) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) stop(); };
  const stop = () => {
    clearTimeout(timer);
    removeEventListener('pointermove', move, true);
    removeEventListener('pointerup', stop, true);
    removeEventListener('pointercancel', stop, true);
  };
  timer = setTimeout(() => { stop(); fire({ clientX: x0, clientY: y0 }); }, 500);
  addEventListener('pointermove', move, true);
  addEventListener('pointerup', stop, true);
  addEventListener('pointercancel', stop, true);
  return stop;
}

/** one entry of a menu, whatever menu shows it (the context menu, a list of choices) */
export function MenuButton({ it, onPick, active, iconed }: { it: MenuEntry; onPick: () => void; active?: boolean; iconed?: boolean }) {
  const check = it.icon === 'check' || it.check;
  return (
    <button class={`menu-item${active ? ' active' : ''}${it.danger ? ' danger' : ''}`} disabled={it.disabled} role="menuitem" onClick={onPick}>
      {it.icon && it.icon !== 'check' ? <Icon name={it.icon} /> : iconed && <span class="menu-icon-space" />}
      <span class="menu-text"><span>{it.label}</span>{it.detail && <span class="menu-detail">{it.detail}</span>}</span>
      {it.hint && <span class="menu-hint">{shownKey(it.hint)}</span>}
      {check && <Icon name="check" class="check" />}
    </button>
  );
}

/** the keys a menu answers: the arrows walk it, Escape closes; focus starts on the first entry */
function menuKeys(items: MenuItem[]) {
  const walk = (from: number, step: number) => {
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.menu .menu-item:not([disabled])')];
    // only the menu(s) holding these items
    const mine = buttons.filter((b) => items.some((it) => it !== 'sep' && !('section' in it) && it.label === b.querySelector('.menu-text > span')?.textContent));
    const i = mine.findIndex((b) => b === document.activeElement);
    const next = mine[(mine.length + (i === -1 ? 0 : i + step)) % mine.length];
    next?.focus();
    next?.scrollIntoView({ block: 'nearest' });
  };
  return (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); walk(0, 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); walk(0, -1); }
  };
}

export function MenuHost() {
  const m = menuState.value;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [query, setQuery] = useState('');
  const long = !!m && m.items.filter(isEntry).length > LONG_MENU;
  useLayoutEffect(() => {
    if (!m || !ref.current) return;
    setQuery('');
    // inside the window, placed again when it changes size (a phone's keyboard)
    const place = () => {
      const r = ref.current?.getBoundingClientRect();
      if (r) setPos({ x: Math.max(8, Math.min(m.x, innerWidth - r.width - 8)), y: Math.max(8, Math.min(m.y, innerHeight - r.height - 8)) });
    };
    place();
    addEventListener('resize', place);
    // the keyboard starts on the search of a long menu, else on the first entry; a touch screen focuses nothing (its keyboard would cover the menu)
    if (!handheld()) setTimeout(() => ref.current?.querySelector<HTMLElement>(long ? '.menu-search input' : '.menu-item:not([disabled])')?.focus());
    return () => removeEventListener('resize', place);
  }, [m]);
  useEffect(() => {
    if (!m) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) menuState.value = null; };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu(true);
      else menuKeys(m.items)(e);
    };
    setTimeout(() => { addEventListener('pointerdown', close); addEventListener('keydown', key); });
    return () => { removeEventListener('pointerdown', close); removeEventListener('keydown', key); };
  }, [m]);
  if (!m) return null;
  // when some items have an icon, the others keep its place: labels stay aligned
  const iconed = m.items.some((it) => it !== 'sep' && !('section' in it) && it.icon && it.icon !== 'check');
  const shown = long ? filterMenu(m.items, query) : m.items;
  return (
    <div class={`menu${long ? ' long' : ''}`} ref={ref} style={{ left: pos.x, top: pos.y }} role="menu">
      {long && (
        <div class="menu-search">
          <div class="field">
            <Icon name="search" />
            <input value={query} placeholder={t('common.findInMenu')} aria-label={t('common.findInMenu')} spellcheck={false}
              onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { const first = filterMenu(m.items, query).find(isEntry); if (first && !first.disabled) { menuState.value = null; first.onClick(); } } }} />
          </div>
        </div>
      )}
      {/* a long menu scrolls its entries under a search that stays put */}
      <div class={long ? 'menu-list' : 'menu-entries'}>
        {long && !shown.some(isEntry) && <div class="menu-label">{t('common.noMatch')}</div>}
        {shown.map((it, i) => it === 'sep' ? <hr key={i} /> : 'section' in it ? <div class="menu-label" key={i}>{it.section}</div> : (
          <MenuButton key={i} it={it} iconed={iconed} onPick={() => { menuState.value = null; it.onClick(); }} />
        ))}
      </div>
    </div>
  );
}

// ── lasso selection ──────────────────────────────────────────
export interface Band { l: number; r: number; t: number; b: number }

/**
 * The rectangle of a drag between two points, in viewport coordinates, and
 * the ids (a data- attribute) of the elements it touches — the lasso's
 * intersection, shared by the timeline's tracks and the curve editor.
 */
export function bandOf(el: Element, from: { clientX: number; clientY: number }, to: { clientX: number; clientY: number }, query: string, attr: string): { band: Band; ids: string[] } {
  const band: Band = { l: Math.min(from.clientX, to.clientX), r: Math.max(from.clientX, to.clientX), t: Math.min(from.clientY, to.clientY), b: Math.max(from.clientY, to.clientY) };
  const ids = [...el.querySelectorAll<HTMLElement>(query)].filter((n) => {
    const b = n.getBoundingClientRect();
    return b.right >= band.l && b.left <= band.r && b.bottom >= band.t && b.top <= band.b;
  }).map((n) => n.getAttribute(attr)!);
  return { band, ids };
}

/** the phone's layout (one column, the tabs at the bottom): the width the editor's stylesheets switch at */
export const phoneLayout = (): boolean => typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches;

/** a touch screen (a phone, a tablet): fingers rather than a pointer, a keyboard that covers half the screen when a field takes the focus */
export const handheld = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

// ── popover ──────────────────────────────────────────────────
export function Popover({ anchor, onClose, children, class: cls = '', align = 'left' }: { anchor: HTMLElement; onClose: () => void; children: ComponentChildren; class?: string; align?: 'left' | 'right' }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; top?: number; bottom?: number; max: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current;
      if (!el) return;
      // its natural size, not the one a previous placement capped
      const capped = el.style.maxHeight;
      el.style.maxHeight = '';
      const a = anchor.getBoundingClientRect(), r = el.getBoundingClientRect();
      el.style.maxHeight = capped;
      let x = align === 'right' ? a.right - r.width : a.left;
      x = Math.max(8, Math.min(x, innerWidth - r.width - 8));
      // below the anchor when it fits, otherwise above; neither: the side with more room, scrolled inside
      const below = innerHeight - a.bottom - 14, above = a.top - 14;
      const down = r.height <= below || (r.height > above && below >= above);
      setPos(down ? { x, top: a.bottom + 6, max: below } : { x, bottom: innerHeight - a.top + 6, max: above });
    };
    place();
    // placed again when the window changes size (a phone's keyboard opening or closing halves or doubles the room)
    // and when its content does (a list arriving after it opened)
    addEventListener('resize', place);
    const grown = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => place());
    if (ref.current) grown?.observe(ref.current);
    return () => { removeEventListener('resize', place); grown?.disconnect(); };
  }, [anchor]);
  useEffect(() => {
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('pointerdown', close); addEventListener('keydown', key);
    return () => { removeEventListener('pointerdown', close); removeEventListener('keydown', key); };
  }, [anchor, onClose]);
  // at the page's level: a panel with CSS containment would otherwise place it from its own corner
  const place = pos ? { left: pos.x, top: pos.top, bottom: pos.bottom, maxHeight: pos.max } : { left: -9999, top: -9999 };
  return createPortal(<div ref={ref} class={`popover ${cls}`} style={place}>{children}</div>, document.body);
}

// ── numbers ──────────────────────────────────────────────────
export const fmtNum = (v: number, step: number) => {
  const d = step >= 1 ? 1 : step >= 0.1 ? 2 : 3;
  return String(+v.toFixed(d));
};
/** '12', '1,5', '100+20', '50*2': simple arithmetic only */
export { parseNumber } from '../number-text.ts';
import { parseNumber } from '../number-text.ts';

/** start a horizontal scrub: calls onMove with the accumulated value, onEnd once */
export function scrub(e: PointerEvent, start: number, step: number, onMove: (v: number) => void, onEnd: (v: number | null) => void, clamp?: (v: number) => number) {
  const x0 = e.clientX;
  let moved = false, v = start;
  const el = e.currentTarget as HTMLElement;
  el.setPointerCapture?.(e.pointerId);
  const move = (ev: PointerEvent) => {
    const dx = ev.clientX - x0;
    if (!moved && Math.abs(dx) < 3) return;
    if (!moved) document.body.style.cursor = 'ew-resize';
    moved = true;
    // Shift: 10x faster, Alt: 10x finer; values snap to the step in use
    const k = ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1;
    const snapTo = step * (ev.altKey ? 0.1 : 1);
    v = Math.round((start + dx * step * k) / snapTo) * snapTo;
    if (clamp) v = clamp(v);
    onMove(v);
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    document.body.style.cursor = '';
    onEnd(moved ? v : null);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}

export interface NumberProps {
  value: number;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  axis?: string;
  /** live value during a scrub */
  onDraft?: (v: number) => void;
  onCommit: (v: number) => void;
  onCancel?: () => void;
  disabled?: boolean;
  /** the setting's unit as the schema names it (px, deg, s…), read after a number typed (plan K15) */
  unitName?: string;
  /** the value a double click on the axis puts back */
  fallback?: number;
  /** a setting that may be left empty (plan J2: a corner that takes the general radius): shown empty under this
   * hint while it is, emptied by clearing the field */
  empty?: { hint: string; onClear: () => void };
}

export function NumberField({ value, step = 1, min, max, unit, axis, onDraft, onCommit, onCancel, disabled, unitName, fallback, empty }: NumberProps) {
  const [text, setText] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const startScrub = (e: PointerEvent) => {
    if (disabled || e.button !== 0 || document.activeElement === input.current) return;
    e.preventDefault();
    scrub(e, value, step, (v) => onDraft?.(v), (v) => {
      if (v === null) { input.current?.focus(); input.current?.select(); onCancel?.(); }
      else onCommit(v);
    }, clamp);
  };
  const commitText = () => {
    if (text === null) return;
    setText(null);
    if (empty && !text.trim()) { if (!Number.isNaN(value)) empty.onClear(); return; }
    const v = parseNumber(text, { current: Number.isNaN(value) ? 0 : value, unit: unitName });
    if (v !== null && v !== value) onCommit(clamp(v));
  };
  // the wheel over the field being typed in steps its value (Shift ×10, Alt ×0.1)
  const wheel = (e: WheelEvent) => {
    if (disabled || document.activeElement !== input.current || !e.deltaY) return;
    e.preventDefault();
    const k = (e.shiftKey ? 10 : e.altKey ? 0.1 : 1) * step * (e.deltaY < 0 ? 1 : -1);
    setText(null); onCommit(clamp(+(value + k).toFixed(6)));
  };
  return (
    <div class="field num">
      {axis && <span class="axis" onPointerDown={startScrub} onDblClick={() => { if (fallback !== undefined && !disabled) onCommit(fallback); }}>{axis}</span>}
      <input
        ref={input} disabled={disabled}
        value={text ?? (Number.isNaN(value) ? '' : fmtNum(value, step))}
        placeholder={empty && Number.isNaN(value) ? empty.hint : undefined}
        onWheel={wheel}
        onPointerDown={startScrub}
        onInput={(e) => setText((e.target as HTMLInputElement).value)}
        onBlur={commitText}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { commitText(); (e.target as HTMLInputElement).blur(); }
          else if (e.key === 'Escape') { setText(null); (e.target as HTMLInputElement).blur(); }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const k = (e.shiftKey ? 10 : e.altKey ? 0.1 : 1) * step * (e.key === 'ArrowUp' ? 1 : -1);
            setText(null); onCommit(clamp(value + k));
          }
        }}
      />
      {unit && <span class="unit">{unit}</span>}
    </div>
  );
}

export function TextInput({ value, onCommit, onDraft, onCancel, placeholder, mono, area, code, label }: {
  value: string; onCommit: (v: string) => void;
  /** the words as they are typed, before Enter or leaving the field: the picture follows them, and a tab closed meanwhile keeps them (plan S13.2) */
  onDraft?: (v: string) => void; onCancel?: () => void;
  placeholder?: string; mono?: boolean; area?: boolean; code?: boolean; /** its name for a screen reader, where no label element names it */ label?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  // Enter then the blur it causes: one commit, not two (each would be its own undo)
  const handled = useRef<string | null>(null);
  // drafted as typed, the value shown is already the typed one: what was typed is committed all the same
  // Escape gave the words up: the blur that follows commits nothing
  const dropped = useRef(false);
  const done = () => { if (text !== null && !dropped.current && (onDraft || text !== value) && handled.current !== text) { handled.current = text; onCommit(text); } dropped.current = false; setText(null); };
  if (area || code) {
    return (
      <div class={`field area${code ? ' code' : ''}`}>
        <textarea value={text ?? value} placeholder={placeholder} aria-label={label} spellcheck={false} rows={code ? Math.min(12, Math.max(3, (text ?? value).split('\n').length + 1)) : 2}
          onInput={(e) => { handled.current = null; dropped.current = false; const v = (e.target as HTMLTextAreaElement).value; setText(v); onDraft?.(v); }} onBlur={done}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' && (e.ctrlKey || e.metaKey)) || (e.key === 'Enter' && !code && !e.shiftKey)) { e.preventDefault(); done(); (e.target as HTMLElement).blur(); }
            if (e.key === 'Escape') { dropped.current = true; setText(null); onCancel?.(); (e.target as HTMLElement).blur(); }
            if (e.key === 'Tab' && code) { e.preventDefault(); const el = e.target as HTMLTextAreaElement; const s = el.selectionStart; el.setRangeText('  ', s, el.selectionEnd, 'end'); setText(el.value); }
          }} />
      </div>
    );
  }
  return (
    <div class="field">
      <input value={text ?? value} placeholder={placeholder} aria-label={label} spellcheck={false} class={mono ? 'mono' : ''}
        onInput={(e) => { handled.current = null; dropped.current = false; const v = (e.target as HTMLInputElement).value; setText(v); onDraft?.(v); }} onBlur={done}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { dropped.current = true; setText(null); onCancel?.(); (e.target as HTMLInputElement).blur(); } }} />
    </div>
  );
}

type SelectOption = string | [string, string] | SegOpt;
const optValue = (o: SelectOption): string => Array.isArray(o) ? o[0] : typeof o === 'string' ? o : o.value;
const optLabel = (o: SelectOption): string => Array.isArray(o) ? o[1] : typeof o === 'string' ? o : typeof o.label === 'string' ? o.label : optValue(o);

/**
 * A list of choices: a field and its chevron, which opens a menu — the same
 * one everywhere. The keyboard works (arrows, Enter, Escape, first letter) and
 * a check sits on the chosen option. On a touchscreen the native select stays:
 * its list is the platform's, and it feels right there.
 */
export function Select({ value, options, onChange, title }: { value: string; options: SelectOption[]; onChange: (v: string) => void; title?: string }) {
  const [open, setOpen] = useState<HTMLElement | null>(null);
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);
  const coarse = handheld();
  const entries = options.map((o) => ({ value: optValue(o), label: optLabel(o) }));
  const current = entries.find((o) => o.value === value);
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelectorAll<HTMLButtonElement>('.menu-item')[Math.max(0, active)]?.focus();
  }, [open, active]);
  if (coarse) {
    return (
      <div class="field">
        <select value={value} title={title} onChange={(e) => onChange((e.target as HTMLSelectElement).value)}>
          {entries.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
    );
  }
  const close = (focus = true) => { setOpen(null); setActive(-1); if (focus) open?.focus(); };
  const pick = (v: string) => { close(); onChange(v); };
  const walk = (step: number) => setActive((a) => {
    const n = entries.length;
    return (n + Math.max(0, a) + step) % n;
  });
  return (
    <>
      <button class="field select" type="button" title={title ?? current?.label} role="combobox" aria-haspopup="listbox" aria-expanded={!!open}
        onClick={(e) => { const el = e.currentTarget as HTMLElement; setOpen(open === el ? null : el); setActive(entries.findIndex((o) => o.value === value)); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const el = e.currentTarget as HTMLElement;
            setActive(entries.findIndex((o) => o.value === value));
            setOpen(el);
          }
        }}>
        <span class="sel-text">{current?.label ?? ''}</span>
        <Icon name="chevronDown" />
      </button>
      {open && (
        <Popover anchor={open} onClose={() => close(false)} class="as-menu">
          <div role="listbox" ref={listRef}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); walk(1); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); walk(-1); }
              else if (e.key === 'Enter') { e.preventDefault(); if (active >= 0) pick(entries[active].value); }
              else if (e.key === 'Escape') { e.stopPropagation(); close(); }
              else if (e.key.length === 1 && /\S/.test(e.key)) {
                const i = entries.findIndex((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase()));
                if (i >= 0) setActive(i);
              }
            }}>
            {entries.map((o, i) => (
              <button key={o.value} class={`menu-item${i === active ? ' active' : ''}`} role="option" aria-selected={o.value === value} tabindex={i === active ? 0 : -1}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(o.value)}>
                <span class="menu-text"><span>{o.label}</span></span>
                {o.value === value && <Icon name="check" class="check" />}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

/** one option of a segmented control */
export interface SegOpt { value: string; label?: ComponentChildren; icon?: IconName; tour?: string; count?: number }

export function Seg({ value, options, onChange, size, role, ariaLabel }: { value: string; options: (SegOpt | [string, string])[]; onChange: (v: string) => void; size?: 'sm' | 'md' | 'lg'; role?: 'tablist' | 'radiogroup'; ariaLabel?: string }) {
  return (
    <div class={`seg${size && size !== 'md' ? ` ${size}` : ''}`} role={role ?? 'radiogroup'} aria-label={ariaLabel}>
      {options.map((o, i) => {
        const opt: SegOpt = Array.isArray(o) ? { value: o[0], label: o[1] } : o;
        const on = opt.value === value;
        return (
          <button key={opt.value} type="button" class={on ? 'on' : ''} data-tour={opt.tour}
            role={role === 'tablist' ? 'tab' : 'radio'} aria-selected={role === 'tablist' ? on : undefined} aria-checked={role === 'tablist' ? undefined : on}
            title={typeof opt.label === 'string' ? opt.label : undefined}
            onClick={() => onChange(opt.value)}>
            {/* the label in its own element: a narrow bar keeps the icons alone (screens/*.css) */}
            {opt.icon && <Icon name={opt.icon} />}{opt.label ? <span class="seg-label">{opt.label}</span> : null}{opt.count !== undefined && opt.count > 0 && <span class="count">{opt.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export const Toggle = ({ on, onChange, title }: { on: boolean; onChange: (v: boolean) => void; title?: string }) =>
  <button class={`toggle${on ? ' on' : ''}`} role="switch" aria-checked={on} title={title} onClick={() => onChange(!on)} />;

// ── colours ──────────────────────────────────────────────────
export function resolveColor(v: string, tokens: Record<string, Token>): string {
  if (v?.startsWith('@')) { const t = tokens[v.slice(1)]; return typeof t?.value === 'string' ? resolveColor(t.value, tokens) : '#000000'; }
  return isColor(v) ? v : '#000000';
}

export function Swatch({ color, onClick, title }: { color: string; onClick?: (e: MouseEvent) => void; title?: string }) {
  return <button class="swatch" title={title} onClick={(e) => onClick?.(e as unknown as MouseEvent)}><i style={{ background: color }} /></button>;
}

/** a colour value: hex, rgba or '@token'; `under`, the colour under it, shows how it reads (plan J14.1) */
export function ColorField({ value, tokens, onCommit, onDraft, onPick, under, label }: { value: string; tokens: Record<string, Token>; onCommit: (v: string) => void; onDraft?: (v: string) => void; onPick?: () => void; under?: string | (() => string | undefined); /** its name for a screen reader, where no label element names it */ label?: string }) {
  const [open, setOpen] = useState<HTMLElement | null>(null);
  const resolved = resolveColor(value, tokens);
  return (
    <>
      <Swatch color={resolved} onClick={(e) => setOpen(open ? null : (e.currentTarget as HTMLElement))} title={t('common.pickAColor')} />
      <TextInput value={value ?? ''} mono label={label} onCommit={(v) => { const t = v.trim(); if (t.startsWith('@') ? tokens[t.slice(1)] : isColor(t)) onCommit(t); }} />
      {onPick && <button class="icon-btn sm" style={{ flex: 'none' }} title={t('common.pickInViewport')} onClick={onPick}><Icon name="target" /></button>}
      {open && (
        <Popover anchor={open} onClose={() => setOpen(null)} class="color-pop">
          <ColorPicker value={value} tokens={tokens} under={under} onDraft={onDraft} onCommit={onCommit} onPick={onPick ? () => { setOpen(null); onPick(); } : undefined}>
            {Object.entries(tokens).some(([, t]) => t.type === 'color') && <>
              <div class="faint" style={{ fontSize: '10.5px' }}>{t('common.colorTokens')}</div>
              <div class="tokens">
                {Object.entries(tokens).filter(([, t]) => t.type === 'color').map(([name]) => (
                  <button key={name} title={`@${name}`} class={value === `@${name}` ? 'on' : ''} style={{ background: resolveColor(`@${name}`, tokens) }} onClick={() => { onCommit(`@${name}`); setOpen(null); }} />
                ))}
              </div>
            </>}
          </ColorPicker>
        </Popover>
      )}
    </>
  );
}

// ── bars that fit their width ────────────────────────────────
/**
 * A bar whose items never run past its edge: while its content is wider than it,
 * it takes the next of its `levels`, and `data-fit` lists those taken ("1 2 …");
 * its CSS hides or tightens items by `[data-fit~="n"]`, the least useful first.
 * The widths that matter are the bar's own (the side panels set it, not the
 * screen), its items' (a tab added, a longer translation) and none other: it is
 * measured again when one of them changes, never on a timer. The last level
 * should let the bar scroll, so that whatever is left stays within reach.
 */
export function useFit<T extends HTMLElement>(levels: number) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const fit = () => {
      frame = 0;
      el.removeAttribute('data-fit');
      for (let n = 1; n <= levels && el.scrollWidth > el.clientWidth + 1; n++) el.dataset.fit = Array.from({ length: n }, (_, i) => i + 1).join(' ');
    };
    // measured once per frame at most, after the change that asked for it
    const later = () => { if (!frame) frame = requestAnimationFrame(fit); };
    const sizes = new ResizeObserver(later);
    const watch = () => { sizes.disconnect(); sizes.observe(el); for (const c of Array.from(el.children)) sizes.observe(c); later(); };
    // an item added or removed (a tab, the recording state): its width counts
    const items = new MutationObserver(watch);
    items.observe(el, { childList: true });
    watch();
    fit();
    return () => { sizes.disconnect(); items.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, [levels]);
  return ref;
}

// ── resizable panes ──────────────────────────────────────────
const stored =(key: string, d: number) => { try { const v = Number(localStorage.getItem('tramme.' + key)); return v > 0 ? v : d; } catch { return d; } };

/** a size in px persisted per viewer, and the handle that changes it */
export function useSize(key: string, initial: number, min: number, max: number) {
  const [size, setSize] = useState(() => stored(key, initial));
  const handle = (axis: 'x' | 'y', sign: 1 | -1) => ({
    onPointerDown: (e: PointerEvent) => {
      e.preventDefault();
      const el = e.currentTarget as HTMLElement;
      el.classList.add('dragging');
      const p0 = axis === 'x' ? e.clientX : e.clientY, s0 = size;
      let s = s0;
      const move = (ev: PointerEvent) => { s = Math.min(max, Math.max(min, s0 + sign * ((axis === 'x' ? ev.clientX : ev.clientY) - p0))); setSize(s); };
      const up = () => {
        el.classList.remove('dragging');
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        try { localStorage.setItem('tramme.' + key, String(s)); } catch { /* private mode */ }
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    },
  });
  return [size, handle] as const;
}

/** a dialog over the page; Escape or a click outside closes it */
/** `above`: over the popovers and menus too, for a dialog that answers a gesture made in one (the phone's save sheet after an export) */
export function Modal({ title, onClose, children, wide, above }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean; above?: boolean }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onClose]);
  // on the page's body: opened from a bar of glass (backdrop-filter makes it the box of its fixed children), it would stay inside the bar
  return createPortal(
    <div class={`modal-back${above ? ' above' : ''}`} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class={`modal${wide ? ' wide' : ''}`} role="dialog" aria-label={title}>
        <div class="modal-head"><span>{title}</span><button class="icon-btn sm" title={t('common.close')} onClick={onClose}><Icon name="x" /></button></div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** a text made here, saved as a file the person downloads (a CSV, a list) */
export function saveTextFile(name: string, text: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** a text file the person picks, read; null when none was picked */
export function pickTextFile(accept: string): Promise<string | null> {
  return new Promise((done) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept;
    input.onchange = () => { const f = input.files?.[0]; if (f) void f.text().then(done, () => done(null)); else done(null); };
    input.click();
  });
}

/** a file name from a title: its letters and digits, the rest as dashes */
export const fileNameOf = (title: string, fallback: string) => (title || fallback).replace(/[^\p{L}\p{N}_-]+/gu, '-');
