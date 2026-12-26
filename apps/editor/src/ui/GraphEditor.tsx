// Graph editor: value curves of the selected layers' animated properties.
// A segment's ease is a cubic Bézier normalised to the segment (time and
// value), so its two handles are drawn in value space and dragging them
// rewrites the ease of that segment. Keys move in time and value. With a
// video or sound layer selected, speed presets write its speed curve around
// the playhead.

import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Evaluator, getAt, isShapedEase, modsOf, resolveTokens, sampleKeyframes, type Bezier, type EaseSpec, type Keyframe, type Op, type PropType } from '@tramme/core';
import { comp, commit, draft, cancelDraft, S, setTime, toast, viewDoc, uiTime } from '../state.ts';
import { freshCurveName, keepCurveOps } from '../curve-library.ts';
import { CurveLibrary, favouriteCurves } from './CurveLibrary.tsx';
import { assetData, previewReady } from '../preview.ts';
import { pluginHost } from '../plugins/index.ts';
import { plainRenderMessage, readyRenderer } from '../render-message.ts';
import { ensureDeclared, ensureSandboxDoc, moduleItemsOf } from '../plugins/sandbox-draw.ts';
import { fileProject, sameFileProject } from '../files.ts';
import { sandboxedDoc } from '../installed.ts';
import { prefs } from '../settings.ts';
import { animatedProps, keysOf, layerName, propPath, rulerLabel, snap, timecode } from '../model.ts';
import { boxedKeys, carriedCurve, frameTimes, handlesOf, keysBox, simplifyKeys, smoothEases, snapTime, speedSeries, valueRange, withHandle } from '../curve-view.ts';
import { bandOf, noBrowserMenu, NumberField } from './controls.tsx';
import { Icon } from './icons.tsx';
import { propLabel } from './Timeline.tsx';
import { m, t } from '../i18n/index.ts';
import { SPEED_PRESETS, speedKeys, type SpeedPreset } from '../speed.ts';

const hidden = signal<Set<string>>(new Set());
/** what the editor draws: the values, or their speed (plan L2.1); and the span framed on chosen keys, if any */
const graphMode = signal<'value' | 'speed'>('value');
const framed = signal<[number, number] | null>(null);
/** a property's keys copied to be laid on another (plan L2.4) */
const copiedCurve = signal<{ type: PropType; keys: Keyframe[] } | null>(null);
const COLORS = ['#ff7a7a', '#7ad67a', '#7aa8ff', '#f2b54d', '#e07a8e', '#4fd1c5'];

interface Channel { id: string; layer: string; prop: string; comp: number; type: PropType; keys: Keyframe[]; label: string; color: string; modified: boolean }

const PRESETS: [string, EaseSpec][] = [
  [t('common.linear'), 'linear'], [t('common.hold'), 'hold'], [t('curves.smooth'), [0.42, 0, 0.58, 1]], [t('common.in'), [0.42, 0, 1, 1]], [t('common.out'), [0, 0, 0.58, 1]],
];

const SPEED_LABEL: Record<SpeedPreset, string> = {
  rampIn: m('curves.speedRampIn'), rampOut: m('curves.speedRampOut'), hero: m('curves.speedHero'), bullet: m('curves.speedBullet'), slowFast: m('curves.speedSlowFast'),
};

/** the speed presets for the selected video and sound layers, written around the playhead */
function SpeedPresets({ empty }: { empty: boolean }) {
  const c = comp.value, compId = S.compId.value, now = uiTime.value;
  const media = S.selection.value.filter((id) => c.layers[id]?.type === 'video' || c.layers[id]?.type === 'audio');
  if (!media.length) return null;
  const apply = (preset: SpeedPreset) => {
    const ops: Op[] = media.map((id) => {
      const l = c.layers[id];
      return { op: 'add', path: propPath(compId, id, 'rate'), value: { $k: speedKeys(preset, now, l.in ?? 0, l.out ?? c.duration) } };
    });
    commit(t('curves.speedCurveName', { name: t(SPEED_LABEL[preset]) }), ops);
  };
  return (
    <div class={`graph-presets speed${empty ? ' alone' : ''}`}>
      <span class="faint" style={{ padding: '0 6px', alignSelf: 'center', fontSize: 11 }}>{t('curves.speed')}</span>
      {SPEED_PRESETS.map((p) => (
        <button key={p} class="btn sm ghost" title={t('curves.speedPresetHint', { name: t(SPEED_LABEL[p]) })} onClick={() => apply(p)}>{t(SPEED_LABEL[p])}</button>
      ))}
    </div>
  );
}

function bezierOf(spec: EaseSpec | undefined, tokens: Record<string, { type: string; value: unknown }>): Bezier | 'hold' {
  if (spec === undefined || spec === 'linear') return [1 / 3, 1 / 3, 2 / 3, 2 / 3];
  if (spec === 'hold') return 'hold';
  if (typeof spec === 'string') { const v = tokens[spec.slice(1)]?.value; return Array.isArray(v) ? (v as Bezier) : isShapedEase(v) ? 'hold' : [1 / 3, 1 / 3, 2 / 3, 2 / 3]; }
  // a spring, steps or points (plan L1) has no handles: drawn as it goes, changed from the library
  return Array.isArray(spec) ? spec : 'hold';
}

const num = (v: unknown, i: number) => (Array.isArray(v) ? Number(v[i]) : Number(v));

export function GraphEditor() {
  const c = comp.value, doc = viewDoc.value, now = uiTime.value, compId = S.compId.value;
  const projectId = S.project.value?.id, docUrl = S.docUrl.value;
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 600, h: 240 });
  const [band, setBand] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(host.current!);
    return () => ro.disconnect();
  }, []);

  // channels of the selected layers' numeric animated props
  const reg = S.registry.value;
  const channels: Channel[] = [];
  let ci = 0;
  for (const id of S.selection.value) {
    const l = c.layers[id];
    if (!l) continue;
    for (const [prop, keys] of animatedProps(l)) {
      const def = prop.startsWith('transform.') ? { type: prop === 'transform.rotation' || prop === 'transform.opacity' ? 'number' : 'vec2' } : reg.hasNode(l.type) ? reg.node(l.type).props[prop] : null;
      if (!def || (def.type !== 'number' && def.type !== 'vec2')) continue;
      const dims = def.type === 'vec2' ? 2 : 1;
      for (let k = 0; k < dims; k++) {
        channels.push({
          id: `${id}|${prop}|${k}`, layer: id, prop, comp: k, type: def.type as PropType, keys,
          label: `${S.selection.value.length > 1 ? layerName(id, l) + ' · ' : ''}${propLabel(l.type, prop)}${dims > 1 ? (k ? ' Y' : ' X') : ''}`,
          color: COLORS[ci++ % COLORS.length],
          modified: !!modsOf(getAt(doc, propPath(compId, id, prop))),
        });
      }
    }
  }
  const shown = channels.filter((ch) => !hidden.value.has(ch.id));
  const props = new Set(shown.map((ch) => `${ch.layer}|${ch.prop}`));
  const normalized = props.size > 1;

  // view ranges
  const allT = shown.flatMap((ch) => ch.keys.map((k) => k.t));
  let ta = allT.length ? Math.min(...allT) : 0, tb = allT.length ? Math.max(...allT) : c.duration;
  if (tb - ta < 0.2) { ta -= 0.5; tb += 0.5; }
  // modifiers keep moving after the last key (springs settle, loops repeat): show the whole composition
  if (shown.some((ch) => ch.modified)) { ta = 0; tb = c.duration; }
  const tp = (tb - ta) * 0.08; ta = Math.max(0, ta - tp); tb = Math.min(c.duration, tb + tp);
  // framed on the chosen keys (plan L2.1)
  if (framed.value) [ta, tb] = framed.value;
  const speed = graphMode.value === 'speed';
  const isolated = prefs.value.sandboxPreview || sandboxedDoc(doc), ready = previewReady.value;
  const ev = useMemo(() => new Evaluator(doc, reg, { data: assetData, allowExpressions: !isolated }), [doc, reg, isolated]);
  const pathN = Math.min(300, Math.max(40, Math.round((size.w - 72) / 3)));
  const addresses = [...new Set(shown.filter((ch) => ch.modified).map((ch) => `${ch.layer}.${ch.prop}`))];
  const seriesKey = JSON.stringify([ta, tb, pathN, addresses]);
  const [remote, setRemote] = useState<{ doc: typeof doc; projectId: string; docUrl: string; key: string; values: Map<string, Map<string, unknown>>; error?: string } | null>(null);
  const currentRemote = remote?.doc === doc && remote.projectId === projectId && remote.docUrl === docUrl && remote.key === seriesKey ? remote : null;
  useEffect(() => {
    // the preview still loading: the curves wait for it (ready changes) and say nothing
    if (!isolated || !ready || !addresses.length) return;
    const project = fileProject();
    let live = true;
    const timer = setTimeout(() => { void (async () => {
      try {
        const renderer = readyRenderer();
        const base = new URL(project.docUrl, location.href).href;
        const host = pluginHost(base);
        await ensureDeclared(host, moduleItemsOf(doc, base));
        if (!live || !sameFileProject(project)) return;
        ensureSandboxDoc(host, { doc, docUrl: base, loaded: (id) => { try { return renderer.assets.get(id); } catch { return null; } } });
        const times = [...new Set([
          ...Array.from({ length: 121 }, (_, i) => ta + ((tb - ta) * i) / 120),
          ...Array.from({ length: pathN + 1 }, (_, i) => ta + ((tb - ta) * i) / pathN),
        ])];
        const values = new Map<string, Map<string, unknown>>();
        for (let i = 0; i < addresses.length; i += 8) {
          const chunk = addresses.slice(i, i + 8);
          const rows = await host.evaluateSeries(chunk, times, compId);
          if (!live || !sameFileProject(project)) return;
          for (let j = 0; j < chunk.length; j++) values.set(chunk[j], new Map(times.map((time, k) => [time.toFixed(9), rows[j]?.[k]])));
        }
        if (live && sameFileProject(project)) setRemote({ doc, projectId: project.id, docUrl: project.docUrl, key: seriesKey, values });
      } catch (e) {
        if (live && sameFileProject(project)) setRemote({ doc, projectId: project.id, docUrl: project.docUrl, key: seriesKey, values: new Map(), error: (e as Error).message });
      }
    })(); }, 40);
    return () => { live = false; clearTimeout(timer); };
  }, [doc, compId, seriesKey, isolated, ready, projectId, docUrl]);
  const finalValue = (ch: Channel, tt: number) => {
    try {
      const value = isolated ? currentRemote?.values.get(`${ch.layer}.${ch.prop}`)?.get(tt.toFixed(9)) : ev.value(`${ch.layer}.${ch.prop}`, tt, compId);
      return num(value, ch.comp);
    } catch { return NaN; }
  };
  const range = (ch: Channel): [number, number] => {
    const vs: number[] = [];
    for (let i = 0; i <= 120; i++) {
      const tt = ta + ((tb - ta) * i) / 120;
      vs.push(num(sampleKeyframes(ch.type, ch.keys, tt, doc.tokens), ch.comp));
      if (ch.modified) { const f = finalValue(ch, tt); if (Number.isFinite(f)) vs.push(f); }
    }
    for (const k of ch.keys) vs.push(num(resolveTokens(ch.type, k.v, doc.tokens), ch.comp));
    let a = Math.min(...vs), b = Math.max(...vs);
    if (b - a < 1e-6) { a -= 1; b += 1; }
    return [a, b];
  };
  const ranges = new Map(shown.map((ch) => [ch.id, range(ch)]));
  let va = Math.min(...[...ranges.values()].map((r) => r[0]), 0), vb = Math.max(...[...ranges.values()].map((r) => r[1]), 1);
  if (!shown.length) { va = 0; vb = 1; }
  if (!normalized && shown.length) { va = Math.min(...[...ranges.values()].map((r) => r[0])); vb = Math.max(...[...ranges.values()].map((r) => r[1])); }
  const vp = (vb - va) * 0.12; va -= vp; vb += vp;

  // the top kept clear of the bar of curves that floats there, so the highest key and its box stay in reach
  const padL = 16, padR = 56, padT = 48, padB = 22;
  const W = size.w, H = size.h;
  const X = (time: number) => padL + ((time - ta) / (tb - ta)) * (W - padL - padR);
  const Tm = (x: number) => ta + ((x - padL) / (W - padL - padR)) * (tb - ta);
  const norm = (ch: Channel, v: number) => { if (!normalized) return v; const [a, b] = ranges.get(ch.id)!; return (v - a) / (b - a); };
  const denorm = (ch: Channel, n: number) => { if (!normalized) return n; const [a, b] = ranges.get(ch.id)!; return a + n * (b - a); };
  const nva = normalized ? -0.12 : va, nvb = normalized ? 1.12 : vb;
  const Y = (v: number) => padT + (1 - (v - nva) / (nvb - nva)) * (H - padT - padB);
  const V = (y: number) => nva + (1 - (y - padT) / (H - padT - padB)) * (nvb - nva);

  /** the final motion, modifiers included, as the engine renders it */
  const finalPath = (ch: Channel) => {
    const n = pathN;
    let d = '';
    for (let i = 0; i <= n; i++) {
      const tt = ta + ((tb - ta) * i) / n;
      const f = finalValue(ch, tt);
      if (!Number.isFinite(f)) return '';
      d += `${i ? 'L' : 'M'}${X(tt).toFixed(1)},${Y(norm(ch, f)).toFixed(1)}`;
    }
    return d;
  };
  const path = (ch: Channel) => {
    const n = Math.max(40, Math.round((W - padL - padR) / 3));
    let d = '';
    for (let i = 0; i <= n; i++) {
      const tt = ta + ((tb - ta) * i) / n;
      const v = norm(ch, num(sampleKeyframes(ch.type, ch.keys, tt, doc.tokens), ch.comp));
      d += `${i ? 'L' : 'M'}${X(tt).toFixed(1)},${Y(v).toFixed(1)}`;
    }
    return d;
  };

  // ── speed (plan L2.1) ──────────────────────────────────────
  const markerTimes = (c.markers ?? []).map((mk) => mk.t);
  const pxPerSecond = (W - padL - padR) / (tb - ta);
  /** each property shown once, its speed over the view */
  const speedProps = [...new Map(shown.map((ch) => [`${ch.layer}|${ch.prop}`, ch])).values()].map((ch) => {
    const n = Math.max(40, Math.round((W - padL - padR) / 3));
    const series = speedSeries((tt) => sampleKeyframes(ch.type, ch.keys, tt, doc.tokens) as number | number[], ta, tb, n);
    const max = Math.max(1e-6, ...series.map((x) => x.v));
    return { ch, series, max, at: (tt: number) => speedSeries((u) => sampleKeyframes(ch.type, ch.keys, u, doc.tokens) as number | number[], tt, tt, 1)[0].v };
  });
  const speedTop = Math.max(1e-6, ...speedProps.map((x) => x.max)) * 1.12;
  const many = speedProps.length > 1;
  const YS = (v: number, max: number) => padT + (1 - (many ? v / (max * 1.12) : v / speedTop)) * (H - padT - padB);
  /** a key moved in time only, as the speed view shows it */
  const dragKeyTime = (e: PointerEvent, ch: Channel, i: number) => {
    e.stopPropagation();
    S.keys.value = [`${ch.layer}|${ch.prop}|${i}`];
    const svg = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(), keys0 = rawKeys(ch);
    let ops: Op[] = [];
    const move = (ev: PointerEvent) => {
      const nt = snapTime(Tm(ev.clientX - svg.left), c.fps, markerTimes, pxPerSecond);
      ops = [{ op: 'replace', path: keysPath(ch), value: keys0.map((k, j) => (j === i ? { ...k, t: +Math.max(0, nt).toFixed(5) } : k)).sort((a, b) => a.t - b.t) }];
      draft(ops);
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (ops.length) commit(t('curves.editKeyframe'), ops); else cancelDraft(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  /** the view framed on the chosen keys, or back on all of them */
  const frameChosen = () => {
    const times = S.keys.peek().map((kid) => { const [layer, prop, idx] = kid.split('|'); return keysOf(getAt(S.doc.peek(), propPath(compId, layer, prop)))?.[Number(idx)]?.t; }).filter((x): x is number => x !== undefined);
    framed.value = frameTimes(times, c.duration);
  };

  // ── edits ──────────────────────────────────────────────────
  const keysPath = (ch: Channel) => `${propPath(compId, ch.layer, ch.prop)}/$k`;
  const rawKeys = (ch: Channel) => keysOf(getAt(S.doc.peek(), propPath(compId, ch.layer, ch.prop))) ?? ch.keys;

  /** a lasso over the background selects the keys it touches (Shift: added, Ctrl/Cmd: flipped); a click sets the time */
  const bgDown = (e: PointerEvent) => {
    if (e.target !== e.currentTarget || e.button !== 0 || e.pointerType === 'touch') return;
    const el = e.currentTarget as SVGElement;
    const svg = el.getBoundingClientRect();
    const x0 = e.clientX, y0 = e.clientY, adding = e.shiftKey, toggling = e.ctrlKey || e.metaKey;
    const base = adding || toggling ? S.keys.peek() : [];
    const picked = (ids: string[]) => {
      const out = new Set(base);
      for (const id of ids) toggling && out.has(id) ? out.delete(id) : out.add(id);
      return [...out];
    };
    let banding = false;
    const move = (ev: PointerEvent) => {
      if (!banding && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      banding = true;
      const { band, ids } = bandOf(el, { clientX: x0, clientY: y0 }, ev, 'rect.key[data-key]', 'data-key');
      S.keys.value = picked(ids);
      setBand({ x: band.l - svg.left, y: band.t - svg.top, w: band.r - band.l, h: band.b - band.t });
    };
    const up = (ev: PointerEvent) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      setBand(null);
      if (banding) return;
      S.keys.value = [];
      setTime(snap(Tm(ev.clientX - svg.left), c.fps));
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };

  const dragKey = (e: PointerEvent, ch: Channel, i: number) => {
    e.stopPropagation();
    const kid = `${ch.layer}|${ch.prop}|${i}`;
    S.keys.value = [kid];
    const svg = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
    const keys0 = rawKeys(ch);
    const v0 = resolveTokens(ch.type, keys0[i].v, doc.tokens);
    let ops: Op[] = [];
    const move = (ev: PointerEvent) => {
      const x = ev.clientX - svg.left, y = ev.clientY - svg.top;
      let nt = snapTime(Tm(x), c.fps, markerTimes, pxPerSecond), nv = denorm(ch, V(y));
      if (ev.shiftKey) { if (Math.abs(ev.movementX) > Math.abs(ev.movementY)) nv = num(v0, ch.comp); else nt = keys0[i].t; }
      const v = ch.type === 'vec2' ? (v0 as number[]).map((x0, k) => (k === ch.comp ? +nv.toFixed(3) : x0)) : +nv.toFixed(4);
      const next = keys0.map((k, j) => (j === i ? { ...k, t: +Math.max(0, nt).toFixed(5), v } : k)).sort((a, b) => a.t - b.t);
      ops = [{ op: 'replace', path: keysPath(ch), value: next }];
      draft(ops);
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      if (ops.length) { commit(t('curves.editKeyframe'), ops); S.keys.value = []; } else cancelDraft();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };

  /** the chosen segment whose handles are numbers (plan L2.2): the first chosen key that starts a Bézier or a straight segment */
  const chosenSegment = (() => {
    for (const kid of S.keys.value) {
      const [layer, prop, idx] = kid.split('|'), i = Number(idx), keys = keysOf(getAt(S.doc.peek(), propPath(compId, layer, prop)));
      if (!keys || i >= keys.length - 1) continue;
      const bz = bezierOf(keys[i].ease, doc.tokens);
      if (bz !== 'hold') return { layer, prop, i, bz, key: keys[i] };
    }
    return null;
  })();
  /** a handle of the chosen segment set by its length and angle */
  const setHandle = (which: 0 | 1, length: number, angle: number) => {
    const sg = chosenSegment;
    if (!sg) return;
    commit(t('curves.segmentCurve'), [{ op: 'replace', path: `${propPath(compId, sg.layer, sg.prop)}/$k/${sg.i}`, value: { ...sg.key, ease: withHandle(sg.bz, which, length, angle) } }]);
  };
  const [readout, setReadout] = useState<{ x: number; y: number; length: number; angle: number } | null>(null);

  // ── smoothing, simplifying, a curve carried to another property (plan L2.4) ──
  /** the properties of the chosen keys, each once, with the indices chosen */
  const chosenProps = () => {
    const out = new Map<string, { layer: string; prop: string; idx: Set<number>; type: PropType }>();
    for (const kid of S.keys.peek()) {
      const [layer, prop, idx] = kid.split('|'), ch = channels.find((x) => x.layer === layer && x.prop === prop);
      if (!ch) continue;
      const e = out.get(`${layer}|${prop}`) ?? { layer, prop, idx: new Set<number>(), type: ch.type };
      e.idx.add(Number(idx)); out.set(`${layer}|${prop}`, e);
    }
    return [...out.values()];
  };
  const keysAt = (layer: string, prop: string) => keysOf(getAt(S.doc.peek(), propPath(compId, layer, prop))) ?? [];
  /** a value as numbers, tokens resolved */
  const nums = (type: PropType, v: unknown) => { const r = resolveTokens(type, v, doc.tokens); return Array.isArray(r) ? r.map(Number) : [Number(r)]; };
  const smoothChosen = () => {
    const ops: Op[] = [];
    for (const cp of chosenProps()) {
      const keys = keysAt(cp.layer, cp.prop), vals = keys.map((k) => nums(cp.type, k.v));
      // a point goes forward along its path: its distances; a number keeps its sign
      const along = cp.type === 'vec2' ? vals.reduce<number[]>((acc, v, i) => [...acc, i ? acc[i - 1] + Math.hypot(...v.map((x, q) => x - vals[i - 1][q])) : 0], []) : vals.map((v) => v[0]);
      const eases = smoothEases(keys.map((k) => k.t), along);
      const next = keys.map((k, i) => (i < keys.length - 1 && (cp.idx.has(i) || cp.idx.has(i + 1)) ? { ...k, ease: eases[i] } : k));
      ops.push({ op: 'replace', path: `${propPath(compId, cp.layer, cp.prop)}/$k`, value: next });
    }
    if (ops.length) commit(t('curves.smoothed'), ops);
  };
  const simplifyChosen = () => {
    const props = chosenProps().length ? chosenProps() : [...new Map(shown.map((ch) => [`${ch.layer}|${ch.prop}`, { layer: ch.layer, prop: ch.prop, idx: new Set<number>(), type: ch.type }])).values()];
    const ops: Op[] = [];
    let gone = 0;
    for (const cp of props) {
      const keys = keysAt(cp.layer, cp.prop);
      const [lo, hi] = valueRange(keys.map((k) => nums(cp.type, k.v)));
      const tol = Math.max(...lo.map((a, i) => (hi[i] - a) * 0.005), 1e-3);
      const at = (ks: Keyframe[], tt: number) => nums(cp.type, sampleKeyframes(cp.type, ks, tt, doc.tokens));
      const kept = simplifyKeys(keys, (trial, tt) => { const a = at(trial, tt), b = at(keys, tt); return Math.max(...a.map((x, i) => Math.abs(x - b[i]))); }, tol);
      if (kept.length < keys.length) { gone += keys.length - kept.length; ops.push({ op: 'replace', path: `${propPath(compId, cp.layer, cp.prop)}/$k`, value: kept }); }
    }
    if (ops.length) { commit(t('curves.simplified'), ops); S.keys.value = []; }
    toast(gone ? t('curves.keysRemoved', { n: gone }) : t('curves.nothingToRemove'), 'info', 1500);
  };
  const copyCurve = () => {
    const [cp] = chosenProps();
    if (!cp) return;
    copiedCurve.value = { type: cp.type, keys: structuredClone(keysAt(cp.layer, cp.prop)) };
    toast(t('curves.curveCopied'), 'info', 1500);
  };
  const pasteCurve = () => {
    const src = copiedCurve.peek(), [cp] = chosenProps();
    if (!src || !cp) return;
    if (cp.type !== src.type) { toast(t('curves.otherKindOfValue'), 'error'); return; }
    const target = keysAt(cp.layer, cp.prop), from = valueRange(src.keys.map((k) => nums(src.type, k.v))), to = target.length ? valueRange(target.map((k) => nums(cp.type, k.v))) : null;
    const value = carriedCurve(src.keys.map((k) => ({ ...k, v: resolveTokens(src.type, k.v, doc.tokens) })), S.time.peek(), from, to).map((k) => ({ ...k, v: src.type === 'number' ? (k.v as number[])[0] ?? k.v : k.v }));
    commit(t('curves.curvePasted'), [{ op: 'replace', path: `${propPath(compId, cp.layer, cp.prop)}/$k`, value }]);
  };

  // ── the box around chosen keys (plan L2.3) ─────────────────
  /** the chosen keys as the view draws them: one point per shown channel of each key */
  const boxPoints = speed ? [] : shown.flatMap((ch) => ch.keys.map((k, i) => ({ ch, i, kid: `${ch.layer}|${ch.prop}|${i}`, t: k.t, v: norm(ch, num(resolveTokens(ch.type, k.v, doc.tokens), ch.comp)) }))).filter((pt) => S.keys.value.includes(pt.kid));
  const boxed = new Set(boxPoints.map((pt) => pt.kid)).size > 1 ? keysBox(boxPoints) : null;
  /** a drag of the box: inside it moves, a side stretches the time, the top or the bottom amplifies (Alt: from the middle) */
  const dragBox = (e: PointerEvent, part: 'body' | 'left' | 'right' | 'top' | 'bottom') => {
    e.stopPropagation();
    if (!boxed) return;
    const svg = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(), b = boxed, pts = boxPoints;
    const x0 = e.clientX, y0 = e.clientY;
    let ops: Op[] = [];
    const move = (ev: PointerEvent) => {
      const dt = Tm(ev.clientX - svg.left) - Tm(x0 - svg.left), dn = V(ev.clientY - svg.top) - V(y0 - svg.top);
      const span = b.t1 - b.t0, vspan = b.v1 - b.v0, mid = (b.v0 + b.v1) / 2;
      const o = part === 'body' ? { dt: Math.round(dt * c.fps) / c.fps, dv: dn }
        : part === 'left' ? { stretch: span > 0 ? Math.max(0.05, (span - dt) / span) : 1, tAt: b.t1 }
        : part === 'right' ? { stretch: span > 0 ? Math.max(0.05, (span + dt) / span) : 1, tAt: b.t0 }
        : part === 'top' ? (ev.altKey ? { amplify: vspan > 0 ? (vspan / 2 + dn) / (vspan / 2) : 1, vAt: mid } : { amplify: vspan > 0 ? (vspan + dn) / vspan : 1, vAt: b.v0 })
        : (ev.altKey ? { amplify: vspan > 0 ? (vspan / 2 - dn) / (vspan / 2) : 1, vAt: mid } : { amplify: vspan > 0 ? (vspan - dn) / vspan : 1, vAt: b.v1 });
      const moved = boxedKeys(pts, o);
      // each property's keys written once, every component of a key from its own channel
      const byProp = new Map<string, { ch: Channel; keys: Keyframe[] }>();
      pts.forEach((pt, j) => {
        const id = `${pt.ch.layer}|${pt.ch.prop}`;
        if (!byProp.has(id)) byProp.set(id, { ch: pt.ch, keys: rawKeys(pt.ch).map((k) => ({ ...k })) });
        const entry = byProp.get(id)!, k = entry.keys[pt.i], value = +denorm(pt.ch, moved[j].v).toFixed(4);
        k.t = +snap(moved[j].t, c.fps).toFixed(5);
        k.v = pt.ch.type === 'vec2' ? (resolveTokens('vec2', k.v, doc.tokens) as number[]).map((x, q) => (q === pt.ch.comp ? value : x)) : value;
      });
      ops = [...byProp.values()].map(({ ch, keys }) => ({ op: 'replace', path: keysPath(ch), value: keys.sort((x, y) => x.t - y.t) }) as Op);
      draft(ops);
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (ops.length) commit(t('curves.boxEdit'), ops); else cancelDraft(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };

  const dragHandle = (e: PointerEvent, ch: Channel, i: number, which: 0 | 1) => {
    e.stopPropagation();
    const svg = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
    const keys0 = rawKeys(ch);
    const a = keys0[i], b = keys0[i + 1];
    const va0 = norm(ch, num(resolveTokens(ch.type, a.v, doc.tokens), ch.comp)), vb0 = norm(ch, num(resolveTokens(ch.type, b.v, doc.tokens), ch.comp));
    const dv = Math.abs(vb0 - va0) > 1e-9 ? vb0 - va0 : (nvb - nva) * 0.25;
    const bz = bezierOf(a.ease, doc.tokens);
    if (bz === 'hold') return;
    let ops: Op[] = [];
    const move = (ev: PointerEvent) => {
      const x = ev.clientX - svg.left, y = ev.clientY - svg.top;
      const nx = Math.min(1, Math.max(0, (Tm(x) - a.t) / (b.t - a.t)));
      const ny = (V(y) - va0) / dv;
      const next: Bezier = which === 0 ? [nx, ny, bz[2], bz[3]] : [bz[0], bz[1], nx, ny];
      const r = next.map((q) => +q.toFixed(3)) as Bezier;
      ops = [{ op: 'replace', path: `${keysPath(ch)}/${i}`, value: { ...a, ease: r } }];
      // its length and angle shown while it moves (plan L2.2)
      setReadout({ x, y, ...handlesOf(r)[which] });
      draft(ops);
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      setReadout(null);
      if (ops.length) commit(t('curves.segmentCurve'), ops); else cancelDraft();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };

  const [library, setLibrary] = useState<HTMLElement | null>(null);
  /** the curve of the first chosen key that starts a segment */
  const chosenEase = (): EaseSpec | undefined => {
    for (const kid of S.keys.peek()) {
      const [layer, prop, idx] = kid.split('|'), keys = keysOf(getAt(S.doc.peek(), propPath(compId, layer, prop)));
      if (keys && Number(idx) < keys.length - 1) return keys[Number(idx)].ease ?? 'linear';
    }
    return undefined;
  };
  /** the chosen keys' curve kept in the project as a token, the keys then naming it */
  const keepCurve = (spec: EaseSpec) => {
    if (typeof spec === 'string' && spec.startsWith('@')) { toast(t('curves.alreadyKept', { name: spec.slice(1) }), 'info'); return; }
    const d = S.doc.peek(), name = freshCurveName(d, t('curves.keptName'));
    commit(t('curves.keepInProject'), keepCurveOps(d, name, spec));
    applyEase(`@${name}`);
    toast(t('curves.kept', { name }), 'info', 1500);
  };
  const applyEase = (spec: EaseSpec) => {
    const ops: Op[] = [];
    for (const kid of S.keys.peek()) {
      const [layer, prop, idx] = kid.split('|');
      const keys = keysOf(getAt(S.doc.peek(), propPath(compId, layer, prop)));
      const i = Number(idx);
      if (!keys || i >= keys.length - 1) continue;
      const { ease: _, ...rest } = keys[i];
      ops.push({ op: 'replace', path: `${propPath(compId, layer, prop)}/$k/${i}`, value: spec === 'linear' ? rest : { ...rest, ease: spec } });
    }
    if (ops.length) commit(t('common.curve'), ops);
  };

  // grid
  const tStep = [1 / c.fps, 0.1, 0.25, 0.5, 1, 2, 5, 10].find((s) => (s / (tb - ta)) * (W - padL - padR) > 60) ?? 10;
  const vSpan = nvb - nva;
  const vStep = Math.pow(10, Math.floor(Math.log10(vSpan / 4)));
  const vStep2 = [1, 2, 5].map((m) => m * vStep).find((s) => vSpan / s <= 6) ?? vStep * 10;
  const selKeys = new Set(S.keys.value);
  const sel1 = S.keys.value.length > 0;

  return (
    <div class="graph" ref={host} onContextMenu={noBrowserMenu}>
      {channels.length === 0 ? (
        <><div class="empty" style={{ height: '100%' }}><Icon name="curve" />{t('curves.selectAnAnimatedLayer')}</div><SpeedPresets empty /></>
      ) : (
        <>
          {isolated && currentRemote?.error && <div class="hint" style={{ position: 'absolute', top: 4, right: 8, zIndex: 2 }}>{t('curves.isolatedUnavailable', { error: plainRenderMessage(currentRemote.error) })}</div>}
          <svg onPointerDown={bgDown}>
            {band && <rect class="lasso" x={band.x} y={band.y} width={band.w} height={band.h} />}
            {Array.from({ length: Math.floor((tb - ta) / tStep) + 2 }, (_, i) => Math.ceil(ta / tStep) * tStep + i * tStep).filter((x) => x <= tb).map((x) => (
              <g key={`t${x}`}><line class="grid" x1={X(x)} y1={padT} x2={X(x)} y2={H - padB} /><text class="glabel" x={X(x) + 3} y={H - 7}>{rulerLabel(x, c.fps)}</text></g>
            ))}
            {!normalized && Array.from({ length: Math.floor(vSpan / vStep2) + 2 }, (_, i) => Math.ceil(nva / vStep2) * vStep2 + i * vStep2).filter((v) => v <= nvb).map((v) => (
              <g key={`v${v}`}><line class={`grid${Math.abs(v) < 1e-9 ? ' zero' : ''}`} x1={padL} y1={Y(v)} x2={W - padR} y2={Y(v)} /><text class="glabel" x={W - 6} y={Y(v) + 3} text-anchor="end">{+v.toFixed(3)}</text></g>
            ))}
            {normalized && !speed && [0, 1].map((v) => <line key={v} class="grid zero" x1={padL} y1={Y(v)} x2={W - padR} y2={Y(v)} />)}
            {speed && <g class="speed-view">
              <line class="grid zero" x1={padL} y1={YS(0, 1)} x2={W - padR} y2={YS(0, 1)} />
              {!many && <text class="glabel" x={W - 6} y={padT + 10} text-anchor="end">{t('curves.perSecond', { n: +speedTop.toFixed(1) })}</text>}
              {speedProps.map(({ ch, series, max }) => <path key={ch.id} class="curve speed" data-speed={`${ch.layer}|${ch.prop}`} d={series.map((x, i) => `${i ? 'L' : 'M'}${X(x.t).toFixed(1)},${YS(x.v, max).toFixed(1)}`).join('')} stroke={ch.color} />)}
              {speedProps.map(({ ch, max, at }) => ch.keys.map((k, i) => { const x = X(k.t), y = YS(at(k.t), max), kid = `${ch.layer}|${ch.prop}|${i}`; return <rect key={`${ch.id}.s${i}`} class={`key${selKeys.has(kid) ? ' selected' : ''}`} data-key={kid} x={x - 4.5} y={y - 4.5} width={9} height={9} transform={`rotate(45 ${x} ${y})`} onPointerDown={(e) => dragKeyTime(e as unknown as PointerEvent, ch, i)} />; }))}
            </g>}
            {!speed && shown.map((ch) => <path key={ch.id} class="curve" d={path(ch)} stroke={ch.color} opacity={ch.modified ? 0.45 : 1} />)}
            {!speed && shown.filter((ch) => ch.modified).map((ch) => <path key={`${ch.id}.f`} class="curve" d={finalPath(ch)} stroke={ch.color} stroke-dasharray="4 3" />)}
            {boxed && (() => {
              const x0 = X(boxed.t0) - 8, x1 = X(boxed.t1) + 8, y0 = Y(boxed.v1) - 8, y1 = Y(boxed.v0) + 8, e = 5;
              return <g class="key-box">
                <rect class="key-box-body" x={x0} y={y0} width={x1 - x0} height={y1 - y0} onPointerDown={(ev) => dragBox(ev as unknown as PointerEvent, 'body')} />
                <rect class="key-box-side x" data-side="left" x={x0 - e} y={y0} width={2 * e} height={y1 - y0} onPointerDown={(ev) => dragBox(ev as unknown as PointerEvent, 'left')} />
                <rect class="key-box-side x" data-side="right" x={x1 - e} y={y0} width={2 * e} height={y1 - y0} onPointerDown={(ev) => dragBox(ev as unknown as PointerEvent, 'right')} />
                <rect class="key-box-side y" data-side="top" x={x0} y={y0 - e} width={x1 - x0} height={2 * e} onPointerDown={(ev) => dragBox(ev as unknown as PointerEvent, 'top')} />
                <rect class="key-box-side y" data-side="bottom" x={x0} y={y1 - e} width={x1 - x0} height={2 * e} onPointerDown={(ev) => dragBox(ev as unknown as PointerEvent, 'bottom')} />
              </g>;
            })()}
            {!speed && shown.map((ch) => ch.keys.map((k, i) => {
              const kid = `${ch.layer}|${ch.prop}|${i}`;
              const x = X(k.t), y = Y(norm(ch, num(resolveTokens(ch.type, k.v, doc.tokens), ch.comp)));
              const next = ch.keys[i + 1];
              const bz = next ? bezierOf(k.ease, doc.tokens) : 'hold';
              const handles = next && bz !== 'hold' && (selKeys.has(kid) || selKeys.has(`${ch.layer}|${ch.prop}|${i + 1}`)) ? (() => {
                const y2v = norm(ch, num(resolveTokens(ch.type, next.v, doc.tokens), ch.comp));
                const y1v = norm(ch, num(resolveTokens(ch.type, k.v, doc.tokens), ch.comp));
                const dv = Math.abs(y2v - y1v) > 1e-9 ? y2v - y1v : (nvb - nva) * 0.25;
                const h1 = [X(k.t + bz[0] * (next.t - k.t)), Y(y1v + bz[1] * dv)], h2 = [X(k.t + bz[2] * (next.t - k.t)), Y(y1v + bz[3] * dv)];
                return <g>
                  <line class="handle-line" x1={x} y1={y} x2={h1[0]} y2={h1[1]} />
                  <line class="handle-line" x1={X(next.t)} y1={Y(y2v)} x2={h2[0]} y2={h2[1]} />
                  <circle class="handle" cx={h1[0]} cy={h1[1]} r={4} onPointerDown={(e) => dragHandle(e as unknown as PointerEvent, ch, i, 0)} />
                  <circle class="handle" cx={h2[0]} cy={h2[1]} r={4} onPointerDown={(e) => dragHandle(e as unknown as PointerEvent, ch, i, 1)} />
                </g>;
              })() : null;
              return <g key={`${ch.id}.${i}`}>
                {handles}
                <rect class={`key${selKeys.has(kid) ? ' selected' : ''}`} data-key={kid} x={x - 4.5} y={y - 4.5} width={9} height={9} transform={`rotate(45 ${x} ${y})`}
                  onPointerDown={(e) => dragKey(e as unknown as PointerEvent, ch, i)} onDblClick={() => setTime(k.t)}>
                  <title>{`${timecode(k.t, c.fps)} · ${JSON.stringify(k.v)}`}</title>
                </rect>
              </g>;
            }))}
            <line class="playhead" x1={X(now)} y1={0} x2={X(now)} y2={H} stroke="var(--text)" stroke-width={1.5} />
            {readout && <text class="handle-readout" x={readout.x + 10} y={readout.y - 8}>{`${readout.length} % · ${readout.angle}°`}</text>}
          </svg>
          <div class="graph-side">
            <div class="graph-modes" role="group" aria-label={t('curves.view')}>
              <button class={speed ? '' : 'on'} aria-pressed={!speed} onClick={() => { graphMode.value = 'value'; }}>{t('curves.valueView')}</button>
              <button class={speed ? 'on' : ''} aria-pressed={speed} data-mode="speed" onClick={() => { graphMode.value = 'speed'; }}>{t('curves.speedView')}</button>
            </div>
            <div class="graph-tools" role="group" aria-label={t('curves.keyTools')}>
              <button data-tool="smooth" disabled={!sel1} onClick={smoothChosen}>{t('curves.smoothKeys')}</button>
              <button data-tool="simplify" disabled={!shown.length} onClick={simplifyChosen}>{t('curves.simplify')}</button>
              <button data-tool="copyCurve" disabled={!sel1} onClick={copyCurve}>{t('curves.copyCurve')}</button>
              <button data-tool="pasteCurve" disabled={!sel1 || !copiedCurve.value} onClick={pasteCurve}>{t('curves.pasteCurve')}</button>
            </div>
            <button class="graph-frame" disabled={!framed.value && !sel1} onClick={() => { if (framed.value) framed.value = null; else frameChosen(); }}>{framed.value ? t('curves.showAll') : t('curves.frameChosen')}</button>
            {channels.map((ch) => (
              <button key={ch.id} class={hidden.value.has(ch.id) ? '' : 'on'} onClick={() => { const s = new Set(hidden.value); s.has(ch.id) ? s.delete(ch.id) : s.add(ch.id); hidden.value = s; }}>
                <i style={{ background: hidden.value.has(ch.id) ? 'transparent' : ch.color, boxShadow: `inset 0 0 0 1.5px ${ch.color}` }} />{ch.label}
              </button>
            ))}
            {normalized && <div class="faint" style={{ fontSize: 10, padding: '4px 8px 2px' }}>{t('curves.normalizedValues')}</div>}
          </div>
          {!speed && chosenSegment && <div class="handle-fields" role="group" aria-label={t('curves.handles')}>
              {([0, 1] as const).map((w) => { const h = handlesOf(chosenSegment.bz)[w]; return (
                <span key={w} class="handle-field" data-handle={w}>
                  <span class="faint">{w ? t('curves.handleIn') : t('curves.handleOut')}</span>
                  <NumberField value={h.length} step={1} min={0} max={100} unit="%" onCommit={(v) => setHandle(w, v, h.angle)} />
                  <NumberField value={h.angle} step={1} min={-89} max={89} unit="°" onCommit={(v) => setHandle(w, h.length, v)} />
                </span>
              ); })}
            </div>}
          <div class="graph-presets">
            {[...PRESETS, ...favouriteCurves().map((f) => [`${t(f.family)} ${t(f.label)}`, f.spec] as [string, EaseSpec]), ...Object.entries(doc.tokens).filter(([, tk]) => tk.type === 'ease').map(([n]) => [n, `@${n}`] as [string, EaseSpec])].map(([label, spec]) => (
              <button key={label} class="btn sm ghost" disabled={!sel1} title={sel1 ? t('curves.applyNameToThe', { name: label }) : t('curves.selectAKeyframe')} onClick={() => applyEase(spec)}>{label}</button>
            ))}
            {/* the library of curves (plan L1.3): every named curve, springs and steps, CSS in and out, a curve kept in the project */}
            <button class="btn sm ghost graph-library" title={t('curves.library')} onClick={(e) => setLibrary(library ? null : (e.currentTarget as HTMLElement))}><Icon name="curve" size={12} /> {t('curves.library')}</button>
            {library && <CurveLibrary anchor={library} onClose={() => setLibrary(null)} chosen={chosenEase()} apply={(spec) => { if (sel1) applyEase(spec); else toast(t('curves.selectAKeyframe'), 'info'); }} keep={keepCurve} />}
          </div>
          <SpeedPresets empty={false} />
        </>
      )}
    </div>
  );
}

