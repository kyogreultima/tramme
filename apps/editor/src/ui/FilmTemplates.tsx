// The home screen's templates (plan S1.1): whole films to fill in, sorted by use, in the format chosen.
// Each tile shows the film's still, drawn by the engine when the tile comes into view (one at a time);
// on hover the engine plays the film itself, silent, at a small size. A tap makes the project: the film
// built, its music synthesised, the archive imported like an example.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { Registry, TrammeDoc } from '@tramme/core';
import { Renderer } from '@tramme/render';
import { FILM_FORMATS, FILMS, filmSeconds, previewFilm, type FilmFormat, type FilmTemplate, type FilmUsage } from '../films.ts';
import { S } from '../state.ts';
import { t } from '../i18n/index.ts';
import type { Manifest } from '@tramme/project';
import { api } from '../api.ts';
import { Seg } from './controls.tsx';
import { Icon } from './icons.tsx';

const USAGES: FilmUsage[] = ['sell', 'inform', 'people', 'celebrate'];
const USAGE_LABEL: Record<FilmUsage, () => string> = { sell: () => t('films.usage.sell'), inform: () => t('films.usage.inform'), people: () => t('films.usage.people'), celebrate: () => t('films.usage.celebrate') };
/** the preview's width at most, in pixels of the composition drawn (a film of 1920 is drawn at a sixth) */
const PREVIEW_W = 360;

// the films built for preview, by template and format, and the drawing of stills one after the other (the home screen stays light)
const built = new Map<string, Promise<TrammeDoc>>();
const docOf = (f: FilmTemplate, format: FilmFormat, reg: Registry) => {
  const key = `${f.id}|${format}`;
  if (!built.has(key)) built.set(key, previewFilm(f, format, reg).catch((e) => { built.delete(key); throw e; }));
  return built.get(key)!;
};
let stills: Promise<unknown> = Promise.resolve();

export function FilmTemplates({ onUse, busy, mine = [], onUseMine }: { onUse: (f: FilmTemplate, format: FilmFormat) => void; busy: boolean; mine?: Manifest[]; onUseMine?: (m: Manifest) => void }) {
  const [usage, setUsage] = useState<'all' | FilmUsage>('all');
  const [format, setFormat] = useState<FilmFormat>('16:9');
  const shown = FILMS.filter((f) => usage === 'all' || f.usage === usage);
  const present = USAGES.filter((u) => FILMS.some((f) => f.usage === u));
  return (
    <section data-tour="home-templates" class="templates">
      <div class="home-h"><h2>{t('films.shelf')}</h2><span class="faint">{t('films.shelfHint')}</span></div>
      <div class="templates-bar">
        <div class="chips" role="radiogroup" aria-label={t('films.usageLabel')}>
          {(['all', ...present] as const).map((u) => (
            <button key={u} class={`chip${usage === u ? ' on' : ''}`} role="radio" aria-checked={usage === u} onClick={() => setUsage(u)}>{u === 'all' ? t('films.all') : USAGE_LABEL[u]()}</button>
          ))}
        </div>
        <Seg size="sm" value={format} ariaLabel={t('films.format')} options={(Object.keys(FILM_FORMATS) as FilmFormat[]).map((k) => [k, k])} onChange={(v) => setFormat(v as FilmFormat)} />
      </div>
      {mine.length > 0 && (
        <div class="templates-mine" data-mine>
          <h3 class="templates-sub">{t('films.mine')}</h3>
          <div class="templates-grid">
            {mine.map((m) => (
              <button key={m.id} class="template card interactive" disabled={busy} data-mine-id={m.id} title={t('films.use')} onClick={() => onUseMine?.(m)}>
                <span class="template-thumb" style={{ aspectRatio: `${m.width ?? 16} / ${m.height ?? 9}` }}>
                  {m.thumbnail ? <img src={`${api.fileUrl(m.id, m.thumbnail)}?v=${encodeURIComponent(m.modified)}`} alt="" loading="lazy" /> : <Icon name="film" />}
                </span>
                <span class="example-text"><b>{m.name}</b>{m.width && m.height ? <span class="faint mono">{m.width}×{m.height}{m.duration ? ` · ${t('films.seconds', { n: Math.round(m.duration) })}` : ''}</span> : null}</span>
              </button>
            ))}
          </div>
          <h3 class="templates-sub">{t('films.provided')}</h3>
        </div>
      )}
      <div class="templates-grid">
        {shown.map((f) => <Tile key={`${f.id}|${format}`} f={f} format={format} busy={busy} onUse={() => onUse(f, format)} />)}
      </div>
    </section>
  );
}

function Tile({ f, format, busy, onUse }: { f: FilmTemplate; format: FilmFormat; busy: boolean; onUse: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<'waiting' | 'still' | 'playing' | 'failed'>('waiting');
  const play = useRef<{ stop: boolean } | null>(null);
  const [w, h] = FILM_FORMATS[format], scale = Math.min(1, PREVIEW_W / Math.max(w, h));
  const seconds = filmSeconds(f);

  /** the renderer draws on a canvas of its own (closing it clears that canvas), each frame copied onto the tile's */
  const show = (from: HTMLCanvasElement) => {
    const el = canvas.current;
    if (!el) return;
    if (el.width !== from.width || el.height !== from.height) { el.width = from.width; el.height = from.height; }
    el.getContext('2d')!.drawImage(from, 0, 0);
  };
  /** the film drawn at its still once, the renderer closed after */
  const still = async () => {
    if (!canvas.current) return;
    const doc = await docOf(f, format, S.registry.peek()), work = document.createElement('canvas');
    const r = await Renderer.open(doc, S.registry.peek(), location.href, work, { compId: doc.root, scale });
    try { const at = f.still ?? seconds / 2; await r.renderComplete(at); r.render(at); show(work); } finally { r.dispose(true); }
  };
  // the still, once the tile is in view
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      stills = stills.then(() => still().then(() => setState((s) => (s === 'waiting' ? 'still' : s)), () => setState('failed')));
    }, { rootMargin: '120px' });
    seen.observe(el);
    return () => { seen.disconnect(); if (play.current) play.current.stop = true; };
  }, []);

  /** the film itself, looped, while the pointer is on the tile */
  const start = async () => {
    const el = canvas.current;
    if (!el || play.current) return;
    const run = { stop: false };
    play.current = run;
    try {
      // never two renderers on one canvas: a still being drawn finishes first
      await stills;
      const doc = await docOf(f, format, S.registry.peek());
      if (run.stop) return;
      const work = document.createElement('canvas'), r = await Renderer.open(doc, S.registry.peek(), location.href, work, { compId: doc.root, scale, lightEffects: true });
      setState('playing');
      const from = performance.now();
      try {
        while (!run.stop) {
          const at = ((performance.now() - from) / 1000) % seconds;
          await r.renderComplete(at);
          if (run.stop) break;
          r.render(at);
          show(work);
          await new Promise((ok) => requestAnimationFrame(ok));
        }
      } finally { r.dispose(true); }
      // back to the still where the hover ended
      await still();
      setState('still');
    } catch { setState('failed'); } finally { if (play.current === run) play.current = null; }
  };
  const stop = () => { if (play.current) play.current.stop = true; };

  return (
    <button ref={box} class="template card interactive" disabled={busy} data-film={f.id} data-state={state}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') start(); }} onPointerLeave={stop} onFocus={start} onBlur={stop}
      onClick={() => { stop(); onUse(); }} title={t('films.use')}>
      <span class="template-thumb" style={{ aspectRatio: `${w} / ${h}` }}>
        <canvas ref={canvas} aria-hidden="true" />
      </span>
      <span class="example-text">
        <b>{f.title()}</b>
        <span class="faint example-about">{f.description()}</span>
        <span class="faint mono">{format} · {t('films.seconds', { n: Math.round(seconds) })}</span>
      </span>
    </button>
  );
}
