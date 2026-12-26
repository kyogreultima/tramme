// Keys as the person's keyboard types them (plan K20): the number keys read by their place, so a French or BÉPO keyboard
// reaches the markers without Shift; and the keys shown as they read on that keyboard (⌘ on a Mac, the person's own
// characters for the keys read by their place, the names of Shift, Space and Delete in the interface's language).

import { signal } from '@preact/signals';

/** the digit a key's place stands for: the top row or the keypad, 1 to 9 (0 too with `zero`); null for another key */
export function digitOf(e: { key: string; code?: string }, zero = false): number | null {
  const m = e.code ? /^(?:Digit|Numpad)([0-9])$/.exec(e.code) : /^([0-9])$/.exec(e.key);
  if (!m) return null;
  const n = Number(m[1]);
  return n === 0 && !zero ? null : n;
}

/** the keys read by their place, and the US character each is named by in the table */
const BY_PLACE: Record<string, string> = { ']': 'BracketRight', '[': 'BracketLeft' };

/** what the person's keyboard types at each place (navigator.keyboard.getLayoutMap where the browser has it) */
export const layoutMap = signal<ReadonlyMap<string, string> | null>(null);

/** reads the person's keyboard once, where the browser can say it */
export async function readLayout(): Promise<void> {
  const kb = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> } }).keyboard;
  try { if (kb?.getLayoutMap) layoutMap.value = await kb.getLayoutMap(); } catch { /* not allowed here (a frame): the table's names stay */ }
}

export const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * A key of the table ("Ctrl+Shift+]") as the person types it: ⌘ ⌥ ⇧ on a Mac, the names given for Shift, Space and
 * Delete, and a key read by its place named by what the person's keyboard prints there.
 */
export function keyLabel(keys: string, o: { mac?: boolean; layout?: ReadonlyMap<string, string> | null; names?: Partial<Record<'Shift' | 'Space' | 'Delete', string>> } = {}): string {
  // "Ctrl++" ends in the key +: split on the + between parts only
  const parts = keys.split(/\+(?=.)/);
  const out = parts.map((p, i) => {
    const last = i === parts.length - 1;
    if (!last && o.mac) return ({ Ctrl: '⌘', Alt: '⌥', Shift: '⇧' } as Record<string, string>)[p] ?? p;
    if (p === 'Shift' || p === 'Space' || p === 'Delete') return o.names?.[p] ?? p;
    const code = last ? BY_PLACE[p] : undefined, printed = code && o.layout?.get(code);
    return printed ? printed.toUpperCase() : p;
  });
  return o.mac ? out.join('') : out.join('+');
}
