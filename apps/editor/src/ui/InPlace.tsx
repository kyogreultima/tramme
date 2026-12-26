// A nested composition opened in place (plan L12.2): the composition holding the instance drawn faintly around it, at
// its place and its time, and that time shown beside the transport's.

import { batch, computed, effect } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { nestedTime, staticValue, type NestedTiming, type TrammeDoc } from '@tramme/core';
import { t } from '../i18n/index.ts';
import { timecode } from '../model.ts';
import { editorEvaluator } from '../evaluator.ts';
import { assetData } from '../preview.ts';
import { S, select, setTime } from '../state.ts';
import { innerToParent, invert, parentTimeOf } from '../nesting.ts';
import { Stills } from '../frames.ts';
import { geometry } from './geometry.ts';
import { Icon } from './icons.tsx';

/** the instance's local time at time `t` of the composition holding it */
export function innerAt(doc: TrammeDoc, parent: string, layer: string) {
  const ev = editorEvaluator(doc, S.registry.peek(), { data: assetData }), inner = staticValue(doc.compositions[parent]?.layers[layer]?.props?.comp);
  const duration = typeof inner === 'string' ? doc.compositions[inner]?.duration ?? 0 : 0, from = doc.compositions[parent]?.layers[layer]?.in ?? 0;
  return (pt: number): number | null => {
    const L = ev.layerAt(layer, pt, parent);
    return L ? nestedTime(L.props as unknown as NestedTiming, pt, from, duration) : null;
  };
}

/** an instance's composition opened, the one holding it kept around it; the playhead on the same moment inside */
export function openInPlace(layer: string) {
  const doc = S.doc.peek(), parent = S.compId.peek(), inner = staticValue(doc.compositions[parent]?.layers[layer]?.props?.comp);
  if (typeof inner !== 'string' || !doc.compositions[inner]) return;
  const at = innerAt(doc, parent, layer)(S.time.peek());
  batch(() => { S.compId.value = inner; S.inPlace.value = { parent, layer }; });
  select([]);
  if (at !== null) setTime(Math.max(0, Math.min(doc.compositions[inner].duration, at)));
}

// another composition shown, or the instance gone: no longer in place
effect(() => {
  const at = S.inPlace.value, doc = S.doc.value, id = S.compId.value;
  if (!at) return;
  const inner = staticValue(doc.compositions[at.parent]?.layers[at.layer]?.props?.comp);
  if (inner !== id) S.inPlace.value = null;
});

/** the time of the composition holding the instance now (null when not in place, or when the instance never shows this moment) */
export const parentTime = computed(() => {
  const at = S.inPlace.value, doc = S.doc.value, now = S.time.value;
  if (!at) return null;
  // a plain instance (a start, a speed, no loop or remap): the time read back at once; otherwise looked for frame by frame
  const c = doc.compositions[at.parent], l = c?.layers[at.layer], p = l?.props ?? {};
  const start = staticValue(p.start) ?? 0, speed = staticValue(p.speed) ?? 1, plain = (staticValue(p.remap) ?? null) === null && staticValue(p.loop) !== true;
  if (c && l && plain && typeof start === 'number' && typeof speed === 'number' && speed > 0) {
    const pt = (l.in ?? 0) + (now - start) / speed;
    return pt >= (l.in ?? 0) - 1e-6 && pt < (l.out ?? c.duration) ? +(Math.round(pt * c.fps) / c.fps).toFixed(4) : null;
  }
  return parentTimeOf(doc, at.parent, at.layer, now, innerAt(doc, at.parent, at.layer));
});

/** the time of the composition holding the instance, beside the transport's, and the way back to it at that time */
export function ParentTime() {
  const at = S.inPlace.value, pt = parentTime.value;
  if (!at) return null;
  const c = S.doc.value.compositions[at.parent];
  return (
    <button class="parent-time mono" data-parent-time title={t('nesting.backToParent', { name: c?.name ?? at.parent })}
      onClick={() => { batch(() => { S.inPlace.value = null; S.compId.value = at.parent; }); select([at.layer]); if (pt !== null) setTime(pt); }}>
      <Icon name="comp" size={12} />{c?.name ?? at.parent} {pt === null ? '—' : timecode(pt, c?.fps ?? 30)}
    </button>
  );
}

const stills = { r: null as Stills | null };

/** the composition holding the instance, drawn faintly around the one opened in place (the instance itself left out), at its place */
export function ParentAround({ width, height }: { width: number; height: number }) {
  const at = S.inPlace.value, pt = parentTime.value, doc = S.doc.value;
  const [pic, setPic] = useState<{ url: string; key: string } | null>(null);
  const key = at && pt !== null ? `${at.parent}|${at.layer}|${pt}|${S.version.value}` : '';
  useEffect(() => {
    if (!at || pt === null) { setPic(null); return; }
    let live = true;
    const timer = setTimeout(() => {
      const c = doc.compositions[at.parent];
      if (!c) return;
      // the instance hidden: what shows around it is the rest of the picture
      const shown: TrammeDoc = { ...doc, compositions: { ...doc.compositions, [at.parent]: { ...c, layers: { ...c.layers, [at.layer]: { ...c.layers[at.layer], visible: false } } } } };
      stills.r ??= new Stills();
      void stills.r.still(shown, pt, at.parent, Math.min(960, c.width), 0.8).then((url) => { if (live) setPic({ url, key }); }).catch(() => {});
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [key]);
  if (!at || pt === null || !pic) return null;
  const c = doc.compositions[at.parent];
  const g = geometry((x) => editorEvaluator(doc, S.registry.peek(), { data: assetData }).layerAt(x, pt, at.parent), c, at.layer, pt);
  const back = g && invert(innerToParent(g.matrix, width, height));
  if (!c || !back) return null;
  return (
    <g class="parent-around" pointer-events="none" data-parent-around>
      <mask id="parent-around-hole"><rect x={-1e5} y={-1e5} width={2e5} height={2e5} fill="white" /><rect x={0} y={0} width={width} height={height} fill="black" /></mask>
      <image href={pic.url} x={0} y={0} width={c.width} height={c.height} preserveAspectRatio="none" mask="url(#parent-around-hole)"
        transform={`matrix(${back.a}, ${back.b}, ${back.c}, ${back.d}, ${back.e}, ${back.f})`} />
    </g>
  );
}
