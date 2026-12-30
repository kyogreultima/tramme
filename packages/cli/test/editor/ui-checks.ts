// What the interface is checked for (plans C18 and E15), run in the editor's page: controls past the
// box that clips them, words cut with no tooltip, controls with no name, touch targets too small, text
// with too little contrast, and the keyboard's tour. Each returns its findings as short lines that
// name the control by its tag, its first class and its words, never by a position, so that a list of
// findings stays the same from one run to the next.

/** the controls a person can press, type in or choose from */
export const CONTROLS = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=tab], [role=checkbox], [role=switch], [role=radio], [role=slider], [role=combobox], [role=option], .btn';

/** in the page: the controls outside the box that clips them, and the shortened words with no tooltip */
export function overflowIn(scope: string): string[] {
  const bad: string[] = [];
  const root = document.querySelector(scope) ?? document.body;
  // the timeline and the wide tables scroll both ways on purpose
  const SCROLLING = '.tl-tracks, .tl-content, .json-table-wrap';
  // a row made to scroll sideways (tabs, chips): it scrolls that way only; a panel that scrolls down must not run sideways
  const sideways = (box: HTMLElement) => { const s = getComputedStyle(box); return (s.overflowX === 'auto' || s.overflowX === 'scroll') && box.scrollHeight <= box.clientHeight + 1; };
  const shown = (el: Element) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !el.closest('[inert], [aria-hidden=true]'); };
  const say = (el: Element) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${(el.getAttribute('title') ?? el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 32)}"`;
  for (const el of root.querySelectorAll<HTMLElement>('button, input, select, textarea, [role=button], .btn')) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    let box = el.parentElement;
    while (box && box !== document.body && getComputedStyle(box).overflowX === 'visible') box = box.parentElement;
    const b = !box || box === document.body ? { left: 0, right: innerWidth } : box.getBoundingClientRect();
    if (box && box !== document.body && (box.closest(SCROLLING) || sideways(box))) continue;
    if (r.right > b.right + 0.5 || r.left < b.left - 0.5) bad.push(`${say(el)} ${Math.round(r.left)}..${Math.round(r.right)} past ${Math.round(b.left)}..${Math.round(b.right)}`);
  }
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (el.children.length || !shown(el)) continue;
    if (getComputedStyle(el).textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && !el.closest('[title], [data-help]')) bad.push(`cut with no tooltip: ${say(el)}`);
  }
  return bad;
}

/**
 * In the page, for the controls shown in `scope`: a control with no name (none of its words, label,
 * aria-label, aria-labelledby, title, alt or placeholder), a target smaller than `target` px on a side
 * (32, or 44 on a phone; a link inside a sentence excepted), a text under 4.5:1 against what is behind
 * it (3:1 for large text; a disabled control excepted, a background that is a picture not measured)
 */
export function auditIn(scope: string, controls: string, target: number): { names: string[]; targets: string[]; contrast: string[] } {
  const root = document.querySelector(scope) ?? document.body;
  const shown = (el: Element) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0 && !el.closest('[inert], [aria-hidden=true]'); };
  const words = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  const say = (el: Element, name: string) => `${el.tagName.toLowerCase()}${el.getAttribute('role') ? `[${el.getAttribute('role')}]` : ''}.${String(el.className).split(' ')[0] || '-'} "${name.slice(0, 32)}"`;
  const nameOf = (el: HTMLElement) => {
    const by = el.getAttribute('aria-labelledby');
    if (by) { const n = words(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent).join(' ')); if (n) return n; }
    const parts = [el.getAttribute('aria-label'), ...[...((el as HTMLInputElement).labels ?? [])].map((l) => l.textContent), el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ? '' : el.textContent, el.getAttribute('title'), el.getAttribute('alt'), el.querySelector('img[alt]')?.getAttribute('alt'), el.querySelector('svg title')?.textContent, el.getAttribute('placeholder'), el.tagName === 'SELECT' ? (el as HTMLSelectElement).selectedOptions[0]?.textContent : '', (el as HTMLInputElement).type === 'submit' || (el as HTMLInputElement).type === 'button' ? (el as HTMLInputElement).value : ''];
    const wrapped = el.closest('label');
    if (wrapped && wrapped !== el) parts.push(wrapped.textContent);
    return words(parts.find((p) => words(p)) ?? '');
  };
  const names: string[] = [], targets: string[] = [], contrast: string[] = [];
  const list = [...root.querySelectorAll<HTMLElement>(controls)].filter(shown);
  for (const el of list) {
    const name = nameOf(el);
    if (!name) names.push(say(el, el.className ? String(el.className) : el.outerHTML.slice(0, 40)));
    const r = el.getBoundingClientRect();
    // a link inside a sentence takes the line's height (WCAG 2.5.8 leaves it out); a field or a slider is measured on its box
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && !!el.parentElement && words(el.parentElement.textContent).length > words(el.textContent).length + 3;
    if (!inline && (r.width < target - 0.5 || r.height < target - 0.5)) targets.push(`${say(el, name)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  // contrast: each element that holds text of its own
  const rgba = (c: string) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = '1'] = m[1].split(/[ ,/]+/).filter(Boolean); return [Number(r), Number(g), Number(b), Number(a)]; };
  const lum = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (top: number[], below: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + below[i] * (1 - top[3])).concat(1);
  /** what is behind an element: its backgrounds laid over each other up to an opaque one; null where a picture or a blur is behind */
  const behind = (el: Element): number[] | null => {
    const layers: number[][] = [];
    for (let e: Element | null = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if ((s.backgroundImage && s.backgroundImage !== 'none') || (s.backdropFilter && s.backdropFilter !== 'none')) return null;
      const c = rgba(s.backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
    }
    let out = [255, 255, 255, 1];
    for (const c of layers.reverse()) out = over(c, out);
    return out;
  };
  const seen = new Set<string>();
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (!shown(el) || el.closest('canvas, svg, video')) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && words(n.textContent).length > 0);
    if (!own) continue;
    if (el.closest('[disabled], [aria-disabled=true]')) continue;
    const s = getComputedStyle(el);
    const fg = rgba(s.color), bg = behind(el);
    if (!fg || !bg) continue;
    let alpha = fg[3];
    for (let e: Element | null = el; e; e = e.parentElement) alpha *= Number(getComputedStyle(e).opacity);
    const text = over([fg[0], fg[1], fg[2], alpha], bg);
    const [a, b] = [lum(text), lum(bg)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
    const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    if (ratio < need - 0.005) {
      const line = `${say(el, words(el.textContent))} ${ratio.toFixed(2)}:1`;
      if (!seen.has(line)) { seen.add(line); contrast.push(line); }
    }
  }
  return { names, targets, contrast };
}

/** in the page: the controls shown that the keyboard's Tab never reaches (their tabindex says so) */
export function unreachableIn(scope: string, controls: string): string[] {
  const root = document.querySelector(scope) ?? document.body;
  const shown = (el: Element) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !el.closest('[inert], [aria-hidden=true]'); };
  const out: string[] = [];
  for (const el of root.querySelectorAll<HTMLElement>(controls)) {
    if (!shown(el) || el.matches(':disabled') || el.closest('[role=menu], [role=listbox]')) continue;
    // a radio group, a tab list and a toolbar take one Tab and arrows inside: one of them in the order is enough
    const group = el.closest('[role=radiogroup], [role=tablist], [role=toolbar], [role=grid]');
    if (group && group.querySelector('[tabindex="0"], :not([tabindex])')) continue;
    if (el.tabIndex < 0) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0] || '-'} "${(el.getAttribute('aria-label') ?? el.getAttribute('title') ?? el.textContent ?? '').trim().slice(0, 32)}"`);
  }
  return out;
}
