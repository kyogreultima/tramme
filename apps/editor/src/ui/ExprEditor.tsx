// The expression of a property, written with help (plan L16): its words coloured, what can be typed offered under
// the cursor, its error said plainly, its value now, ready-made expressions, and « Convert to keys ». The wire drawn
// from a property to another links them.

import { signal } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { PropDef, TrammeDoc } from '@tramme/core';
import { exprCompletions, exprTokens, explainExpr, linkAddresses, presetsFor, presetSource, type Completion, type ExprProblem } from '../expressions.ts';
import { m, t } from '../i18n/index.ts';
import { S, toast } from '../state.ts';
import { openMenu } from './controls.tsx';
import { Icon } from './icons.tsx';

const PRESET_LABEL = {
  wiggle: m('exprPresets.wiggle'), sine: m('exprPresets.sine'), pulse: m('exprPresets.pulse'), inertia: m('exprPresets.inertia'), bounce: m('exprPresets.bounce'),
  counter: m('exprPresets.counter'), thousands: m('exprPresets.thousands'), percent: m('exprPresets.percent'), distance: m('exprPresets.distance'), follow: m('exprPresets.follow'),
  lookAt: m('exprPresets.lookAt'), typed: m('exprPresets.typed'), typedCursor: m('exprPresets.typedCursor'), clock: m('exprPresets.clock'), countdown: m('exprPresets.countdown'),
  timer: m('exprPresets.timer'), blink: m('exprPresets.blink'), jumps: m('exprPresets.jumps'), spin: m('exprPresets.spin'), circle: m('exprPresets.circle'),
  eight: m('exprPresets.eight'), music: m('exprPresets.music'), centre: m('exprPresets.centre'), steps: m('exprPresets.steps'), inFrame: m('exprPresets.inFrame'),
} as Record<string, string>;

/** an error of an expression in a sentence */
export function problemText(p: ExprProblem): string {
  switch (p.kind) {
    case 'unknown': return p.near ? t('expr.errUnknownNear', { name: p.name, near: p.near }) : t('expr.errUnknown', { name: p.name });
    case 'random': return t('expr.errRandom');
    case 'syntax': return t('expr.errSyntax');
    case 'cycle': return t('expr.errCycle');
    case 'undefinedRead': return t('expr.errUndefinedRead', { name: p.what || '…' });
    case 'notFunction': return t('expr.errNotFunction', { name: p.name });
    case 'shape': return t('expr.errShape', { value: p.value, why: p.why });
    case 'isolated': return t('expr.errIsolated');
    default: return p.message;
  }
}

export function ExprEditor({ value, onCommit, doc, compId, layerId, type, error, now, onBake }: {
  value: string; onCommit: (src: string) => void; doc: TrammeDoc; compId: string; layerId: string | null; type: PropDef['type'];
  error: string | null; now: string; onBake?: () => void;
}) {
  const [text, setText] = useState(value);
  const [menu, setMenu] = useState<{ from: number; items: Completion[]; i: number } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null), pre = useRef<HTMLPreElement>(null);
  useEffect(() => { setText(value); }, [value]);
  const addresses = useMemo(() => linkAddresses(doc, compId, S.registry.peek()), [doc, compId]);
  const tokens = useMemo(() => exprTokens(text), [text]);
  const done = () => { setMenu(null); if (text !== value) onCommit(text); };
  const suggest = (el: HTMLTextAreaElement, force = false) => {
    const c = exprCompletions(el.value, el.selectionStart, addresses);
    setMenu(c.items.length && (force || el.selectionStart > c.from) ? { ...c, items: c.items.slice(0, 8), i: 0 } : null);
  };
  const take = (c: Completion) => {
    const el = area.current!, at = el.selectionStart;
    el.setRangeText(c.insert, menu!.from, at, 'end');
    setText(el.value);
    setMenu(null);
    el.focus();
  };
  const presets = (e: MouseEvent) => openMenu(e, [{ section: t('expr.presets') }, ...presetsFor(type).map((p) => ({ label: PRESET_LABEL[p.id] ? t(PRESET_LABEL[p.id]) : p.id, onClick: () => {
    const src = presetSource(p, type, doc, compId, layerId ?? '');
    if (src) { setText(src); onCommit(src); }
  } }))]);
  const problem = error ? problemText(explainExpr(error)) : null;
  return (
    <div class="expr-editor" data-expr-editor>
      <div class="field area code expr-code">
        <pre ref={pre} class="expr-colours" aria-hidden="true">{tokens.map((x, i) => x.kind === 'space' || x.kind === 'punct' ? x.text : <span key={i} class={`ex-${x.kind}`}>{x.text}</span>)}{'\n'}</pre>
        <textarea ref={area} value={text} spellcheck={false} aria-label={t('expr.code')} rows={Math.min(12, Math.max(2, text.split('\n').length + 1))}
          onInput={(e) => { const el = e.target as HTMLTextAreaElement; setText(el.value); suggest(el); }}
          onScroll={(e) => { if (pre.current) { pre.current.scrollTop = (e.target as HTMLElement).scrollTop; pre.current.scrollLeft = (e.target as HTMLElement).scrollLeft; } }}
          onBlur={() => setTimeout(done, 120)}
          onKeyDown={(e) => {
            const el = e.target as HTMLTextAreaElement;
            if (menu) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setMenu({ ...menu, i: (menu.i + (e.key === 'ArrowDown' ? 1 : -1) + menu.items.length) % menu.items.length }); return; }
              if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); take(menu.items[menu.i]); return; }
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMenu(null); return; }
            }
            if (e.key === ' ' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); suggest(el, true); return; }
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); done(); el.blur(); return; }
            if (e.key === 'Tab') { e.preventDefault(); el.setRangeText('  ', el.selectionStart, el.selectionEnd, 'end'); setText(el.value); }
          }} />
        {menu && <div class="expr-complete" role="listbox" aria-label={t('expr.suggestions')}>
          {menu.items.map((c, i) => <button key={c.label} type="button" role="option" aria-selected={i === menu.i} class={`ex-opt ex-${c.kind}${i === menu.i ? ' on' : ''}`} onMouseDown={(e) => { e.preventDefault(); take(c); }}>{c.label}</button>)}
        </div>}
      </div>
      {problem ? <div class="prop-note err" data-expr-problem>{problem}</div> : <div class="prop-note" data-expr-now>= {now}</div>}
      <div class="expr-actions">
        <button type="button" class="btn sm" data-expr-presets onClick={presets}><Icon name="wand" />{t('expr.presets')}</button>
        {onBake && <button type="button" class="btn sm" data-expr-bake disabled={!!error} title={t('expr.bakeHint')} onClick={onBake}><Icon name="diamond" />{t('expr.bake')}</button>}
      </div>
    </div>
  );
}

// ── the wire from one property to another ───────────────────
interface Wire { path: string; type: PropDef['type']; from: { x: number; y: number }; self: string; onLink: (address: string) => void }
const wire = signal<Wire | null>(null);
const pointerAt = signal<{ x: number; y: number } | null>(null);

/** a wire drawn from a property: the next click on another property of the same type links this one to it */
export function startWire(w: Wire) {
  wire.value = w;
  pointerAt.value = w.from;
  toast(t('expr.wireHint'), 'info', 3500);
}

/** the address and the type of the property under a point of the page, from the inspector or the timeline */
function targetAt(x: number, y: number): { address: string; type: string | null } | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-link-address], [data-prop-row]');
  if (!el) return null;
  if (el.dataset.linkAddress) return { address: el.dataset.linkAddress, type: el.dataset.linkType ?? null };
  const [id, name] = (el.dataset.propRow ?? '').split('|');
  if (!id || !name || name.includes(':')) return null;
  return { address: `${id}.${name}`, type: null };
}

export function WireHost() {
  const w = wire.value, p = pointerAt.value;
  useEffect(() => {
    if (!w) return;
    const move = (e: PointerEvent) => { pointerAt.value = { x: e.clientX, y: e.clientY }; };
    const down = (e: PointerEvent) => {
      e.preventDefault(); e.stopPropagation();
      const hit = targetAt(e.clientX, e.clientY);
      wire.value = null;
      if (!hit || hit.address === w.self) return;
      const type = hit.type ?? (() => { try { return wireType(hit.address); } catch { return null; } })();
      if (type !== w.type) { toast(t('expr.wireWrongType'), 'error'); return; }
      w.onLink(hit.address);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); wire.value = null; } };
    addEventListener('pointermove', move, true);
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', key, true);
    return () => { removeEventListener('pointermove', move, true); removeEventListener('pointerdown', down, true); removeEventListener('keydown', key, true); };
  }, [w]);
  if (!w || !p) return null;
  return (
    <svg class="wire-layer" data-wire aria-hidden="true">
      <path d={`M${w.from.x},${w.from.y} C${w.from.x + 60},${w.from.y} ${p.x - 60},${p.y} ${p.x},${p.y}`} />
      <circle cx={w.from.x} cy={w.from.y} r={4} /><circle cx={p.x} cy={p.y} r={4} />
    </svg>
  );
}

let wireType: (address: string) => string | null = () => null;
/** how the host reads the type of a property of the timeline (set by the inspector, which has the document) */
export const setWireType = (f: (address: string) => string | null) => { wireType = f; };
