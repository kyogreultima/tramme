// The library of curves in the curve editor (plan L1.3): every named curve by family, drawn, with a dot that plays it
// while the pointer is over it; favourites kept beside the editor's own curves; the chosen key's curve copied as CSS,
// a CSS curve pasted, and a curve kept in the project as a token.

import { useEffect, useRef, useState } from 'preact/hooks';
import { easeFn, easeSamples, type EaseSpec } from '@tramme/core';
import { prefs, setPrefs } from '../settings.ts';
import { S, toast } from '../state.ts';
import { t } from '../i18n/index.ts';
import { CURVE_LIBRARY, cssOfEase, easeOfCss, type CurveEntry } from '../curve-library.ts';
import { Popover } from './controls.tsx';
import { Icon } from './icons.tsx';

/** a curve drawn small: its values over the segment, the room above and below kept for an overshoot */
export function CurveThumb({ spec, size = 36 }: { spec: EaseSpec; size?: number }) {
  const f = easeFn(spec, S.doc.peek().tokens), v = easeSamples(f, 40);
  const lo = Math.min(0, ...v), hi = Math.max(1, ...v), pad = 3;
  const y = (x: number) => pad + (1 - (x - lo) / (hi - lo)) * (size - 2 * pad);
  const d = v.map((x, i) => `${i ? 'L' : 'M'}${(pad + (i / 40) * (size - 2 * pad)).toFixed(1)},${y(x).toFixed(1)}`).join('');
  return <svg class="curve-thumb" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true"><path d={d} /></svg>;
}

/** a dot crossing a track at the curve's pace, over and over while it is shown */
function CurvePlay({ spec }: { spec: EaseSpec }) {
  const dot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const f = easeFn(spec, S.doc.peek().tokens);
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const p = ((now - t0) / 1100) % 1.4, x = p >= 1 ? 1 : f === 'hold' ? 0 : f(p);
      if (dot.current) dot.current.style.left = `calc(${(x * 100).toFixed(2)}% - 4px)`;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [spec]);
  return <span class="curve-play" aria-hidden="true"><span ref={dot} /></span>;
}

const toggleFavourite = (id: string) => {
  const fav = prefs.peek().curveFavourites;
  setPrefs({ curveFavourites: fav.includes(id) ? fav.filter((x) => x !== id) : [...fav, id].slice(-24) });
};

/** the favourite curves, for the editor's bar */
export const favouriteCurves = (): CurveEntry[] => prefs.value.curveFavourites.map((id) => CURVE_LIBRARY.find((c) => c.id === id)).filter((c): c is CurveEntry => !!c);

export function CurveLibrary({ anchor, onClose, chosen, apply, keep }: { anchor: HTMLElement; onClose: () => void; chosen: EaseSpec | undefined; apply: (spec: EaseSpec, label: string) => void; keep: (spec: EaseSpec) => void }) {
  const [over, setOver] = useState<string | null>(null), [pasted, setPasted] = useState('');
  const fav = prefs.value.curveFavourites, css = chosen === undefined ? null : cssOfEase(chosen);
  const families = [...new Set(CURVE_LIBRARY.map((c) => c.family))];
  const paste = () => {
    const spec = easeOfCss(pasted);
    if (!spec) { toast(t('curves.notACssCurve'), 'error'); return; }
    apply(spec, pasted.trim());
    setPasted('');
  };
  return (
    <Popover anchor={anchor} onClose={onClose} class="curve-library">
      <div class="curve-families">
        {families.map((fam) => (
          <div key={fam} class="curve-family">
            <div class="curve-family-name">{t(fam)}</div>
            <div class="curve-row">
              {CURVE_LIBRARY.filter((c) => c.family === fam).map((c) => (
                <div key={c.id} class={`curve-item${over === c.id ? ' over' : ''}`} onPointerEnter={() => setOver(c.id)} onPointerLeave={() => setOver(null)}>
                  <button class="curve-pick" data-curve={c.id} title={`${t(c.family)} · ${t(c.label)}`} onClick={() => apply(c.spec, `${t(c.family)} ${t(c.label)}`)}>
                    <CurveThumb spec={c.spec} />
                    <span>{t(c.label)}</span>
                  </button>
                  {over === c.id && <CurvePlay spec={c.spec} />}
                  <button class={`icon-btn sm curve-star${fav.includes(c.id) ? ' on' : ''}`} aria-pressed={fav.includes(c.id)} title={fav.includes(c.id) ? t('curves.unfavourite') : t('curves.favourite')} onClick={() => toggleFavourite(c.id)}><Icon name="star" size={12} /></button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div class="curve-css">
        <button class="btn sm ghost" disabled={!css} title={css ?? t('curves.noCssForThis')} onClick={() => { if (css) { void navigator.clipboard?.writeText(css).catch(() => {}); toast(t('curves.cssCopied', { css }), 'info', 1500); } }}><Icon name="copy" size={12} /> {t('curves.copyCss')}</button>
        <button class="btn sm ghost" disabled={chosen === undefined} onClick={() => { if (chosen !== undefined) keep(chosen); }}><Icon name="plus" size={12} /> {t('curves.keepInProject')}</button>
        <input class="input sm" value={pasted} placeholder="cubic-bezier(0.2, 0, 0, 1)" aria-label={t('curves.pasteCss')} onInput={(e) => setPasted((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); paste(); } }} />
        <button class="btn sm" disabled={!pasted.trim()} onClick={paste}>{t('curves.pasteCss')}</button>
      </div>
    </Popover>
  );
}
