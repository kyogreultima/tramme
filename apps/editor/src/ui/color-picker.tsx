// The colour picker (plan J14.1): a square of saturation and brightness under a hue, an opacity, the colour written
// as hexadecimal, RGB or OKLCH, a dropper, the colours used last, and how it reads over what is under it.

import { useEffect, useRef, useState } from 'preact/hooks';
import { isColor, parseColor, type Token } from '@tramme/core';
import { m, t } from '../i18n/index.ts';
import { contrastLevel, contrastOver, cssOf, fromOklch, hsvToRgb, recentColours, rememberColour, rgbToHsv, toOklch } from '../colours.ts';
import { Icon } from './icons.tsx';
import { NumberField, resolveColor, Seg, TextInput } from './controls.tsx';

type Mode = 'hex' | 'rgb' | 'oklch';
const MODE_KEY = 'tramme.colourMode';
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const LEVEL = { AAA: m('colour.level_AAA'), AA: m('colour.level_AA'), large: m('colour.level_large'), low: m('colour.level_low') };
const CHANNELS = [[m('colour.red'), m('colour.redShort')], [m('colour.green'), m('colour.greenShort')], [m('colour.blue'), m('colour.blueShort')]] as const;

export function ColorPicker({ value, tokens, under: underOf, onDraft, onCommit, onPick, children }: {
  value: string; tokens: Record<string, Token>; under?: string | (() => string | undefined);
  onDraft?: (v: string) => void; onCommit: (v: string) => void; onPick?: () => void;
  children?: preact.ComponentChildren;
}) {
  const resolved = resolveColor(value, tokens);
  // what is under it, worked out once the picker is open
  const [under] = useState(() => (typeof underOf === 'function' ? underOf() : underOf));
  const [r, g, b, a] = (() => { try { return parseColor(resolved); } catch { return [0, 0, 0, 1] as const; } })();
  // the hue kept while the colour is grey, so the square does not jump back to red
  const [hsv, setHsv] = useState<[number, number, number]>(() => rgbToHsv(r, g, b));
  useEffect(() => { const next = rgbToHsv(r, g, b); setHsv((h) => (cssOf(...hsvToRgb(...h)) === cssOf(r, g, b) ? h : next[1] === 0 ? [h[0], next[1], next[2]] : next)); }, [resolved]);
  const [mode, setMode] = useState<Mode>(() => { try { return (localStorage.getItem(MODE_KEY) as Mode) || 'hex'; } catch { return 'hex'; } });
  const square = useRef<HTMLDivElement>(null);
  const fromHsv = (h: number, s: number, v: number, alpha = a) => cssOf(...hsvToRgb(h, s, v), alpha);
  const commit = (css: string) => { rememberColour(css); onCommit(css); };
  // the square: saturation across, brightness up; dragged, a draft at each move and the colour at the end
  const drag = (e: PointerEvent) => {
    const el = square.current;
    if (!el) return;
    e.preventDefault();
    // measured once: a draft may draw the picker anew while the pointer moves
    const box = el.getBoundingClientRect(), hue = hsv[0];
    const at = (ev: PointerEvent) => {
      const s = Math.min(1, Math.max(0, (ev.clientX - box.left) / box.width)), v = Math.min(1, Math.max(0, 1 - (ev.clientY - box.top) / box.height));
      setHsv([hue, s, v]);
      return fromHsv(hue, s, v);
    };
    onDraft?.(at(e));
    const move = (ev: PointerEvent) => onDraft?.(at(ev));
    const up = (ev: PointerEvent) => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); commit(at(ev)); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const dropper = async () => {
    const Dropper = (window as unknown as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
    if (!Dropper) { onPick?.(); return; }
    try { const got = await new Dropper().open(); if (isColor(got.sRGBHex)) commit(cssOf(...parseColor(got.sRGBHex).slice(0, 3) as [number, number, number], a)); } catch { /* the person stepped back */ }
  };
  const [L, C, H] = toOklch(cssOf(r, g, b));
  const recent = recentColours();
  const ratio = under ? contrastOver(resolved, under) : 0;
  const level = contrastLevel(ratio);
  return (
    <div class="color-picker">
      <div class="cp-square" ref={square} role="slider" aria-label={t('colour.square')} aria-valuetext={`${Math.round(hsv[1] * 100)} % ${Math.round(hsv[2] * 100)} %`} tabindex={0}
        style={{ backgroundColor: `hsl(${hsv[0]} 100% 50%)` }} onPointerDown={(e) => drag(e as unknown as PointerEvent)}
        onKeyDown={(e) => {
          const d = e.shiftKey ? 0.1 : 0.02, step: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
          const k = step[e.key];
          if (!k) return;
          e.preventDefault();
          const s = Math.min(1, Math.max(0, hsv[1] + k[0])), v = Math.min(1, Math.max(0, hsv[2] + k[1]));
          setHsv([hsv[0], s, v]); commit(fromHsv(hsv[0], s, v));
        }}>
        <i class="cp-dot" style={{ left: `${hsv[1] * 100}%`, top: `${(1 - hsv[2]) * 100}%`, background: cssOf(r, g, b) }} />
      </div>
      <input class="cp-range cp-hue" type="range" min={0} max={360} step={1} value={Math.round(hsv[0])} aria-label={t('colour.hue')}
        onInput={(e) => { const h = Number((e.target as HTMLInputElement).value); setHsv([h, hsv[1], hsv[2]]); onDraft?.(fromHsv(h, hsv[1], hsv[2])); }}
        onChange={(e) => { const h = Number((e.target as HTMLInputElement).value); commit(fromHsv(h, hsv[1], hsv[2])); }} />
      <input class="cp-range cp-alpha" type="range" min={0} max={100} step={1} value={Math.round(a * 100)} aria-label={t('colour.opacity')}
        style={{ '--cp-solid': cssOf(r, g, b) } as never}
        onInput={(e) => onDraft?.(cssOf(r, g, b, Number((e.target as HTMLInputElement).value) / 100))}
        onChange={(e) => commit(cssOf(r, g, b, Number((e.target as HTMLInputElement).value) / 100))} />
      <div class="row">
        <Seg size="sm" value={mode} options={[['hex', t('colour.modeHex')], ['rgb', t('colour.modeRgb')], ['oklch', 'OKLCH']]} onChange={(m) => { setMode(m as Mode); try { localStorage.setItem(MODE_KEY, m); } catch { /* private mode */ } }} />
        {(onPick || 'EyeDropper' in window) && <button class="icon-btn sm" data-dropper title={t('colour.dropper')} onClick={() => void dropper()}><Icon name="dropper" /></button>}
      </div>
      {mode === 'hex' && <div class="row"><TextInput value={cssOf(r, g, b, a)} mono label={t('colour.modeHex')} onCommit={(v) => { const s = v.trim(), css = /^[0-9a-f]{3,8}$/i.test(s) ? `#${s}` : s; if (isColor(css)) commit(cssOf(...parseColor(css))); }} /></div>}
      {mode === 'rgb' && <div class="row cp-fields">
        {CHANNELS.map(([name, short], i) => <label key={name} title={t(name)}><span>{t(short)}</span><NumberField value={Math.round([r, g, b][i])} min={0} max={255} step={1}
          onDraft={(v) => { const c = [r, g, b]; c[i] = v; onDraft?.(cssOf(c[0], c[1], c[2], a)); }} onCommit={(v) => { const c = [r, g, b]; c[i] = v; commit(cssOf(c[0], c[1], c[2], a)); }} /></label>)}
      </div>}
      {mode === 'oklch' && <div class="row cp-fields">
        <label title={t('colour.lightness')}><span>L</span><NumberField value={r3(L * 100)} min={0} max={100} step={1} unit="%" onDraft={(v) => onDraft?.(fromOklch(v / 100, C, H, a))} onCommit={(v) => commit(fromOklch(v / 100, C, H, a))} /></label>
        <label title={t('colour.chroma')}><span>C</span><NumberField value={r3(C)} min={0} max={0.4} step={0.005} onDraft={(v) => onDraft?.(fromOklch(L, v, H, a))} onCommit={(v) => commit(fromOklch(L, v, H, a))} /></label>
        <label title={t('colour.hue')}><span>H</span><NumberField value={Math.round(H)} min={0} max={360} step={1} unit="°" onDraft={(v) => onDraft?.(fromOklch(L, C, v, a))} onCommit={(v) => commit(fromOklch(L, C, v, a))} /></label>
      </div>}
      {under && <div class={`cp-contrast ${level}`} data-contrast={level} title={t(LEVEL[level])}>
        <i style={{ background: under }}><b style={{ color: resolved }}>Aa</b></i>
        <span>{t('colour.contrast', { ratio: ratio.toFixed(1) })}</span><span class="faint">{t(LEVEL[level])}</span>
      </div>}
      {recent.length > 0 && <>
        <div class="faint cp-head">{t('colour.recent')}</div>
        <div class="tokens cp-recent">{recent.map((c) => <button key={c} title={c} style={{ background: c }} onClick={() => commit(c)} />)}</div>
      </>}
      {children}
    </div>
  );
}
