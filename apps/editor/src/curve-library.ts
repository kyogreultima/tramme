// The library of curves (plan L1.3): the named curves by family, springs and steps, as the curve editor offers them; a
// curve written as CSS (cubic-bezier(), steps(), linear()) and read back; a curve kept in the project as a token.

import { EASE_PRESETS, type EaseFamily, type EaseSpec, type EaseWay, type Op, type TrammeDoc } from '@tramme/core';
import { m } from './i18n/index.ts';

export interface CurveEntry { id: string; family: string; label: string; spec: EaseSpec }

const FAMILY: Record<EaseFamily | 'spring' | 'steps', string> = {
  back: m('curves.family_back'), anticipate: m('curves.family_anticipate'), expo: m('curves.family_expo'), circ: m('curves.family_circ'),
  bounce: m('curves.family_bounce'), elastic: m('curves.family_elastic'), spring: m('curves.family_spring'), steps: m('curves.family_steps'),
};
const WAY: Record<EaseWay, string> = { in: m('common.in'), out: m('common.out'), inOut: m('curves.inOut') };

/** every curve of the library, by family; each with its id (family.way), what the favourites keep */
export const CURVE_LIBRARY: CurveEntry[] = [
  ...(Object.keys(EASE_PRESETS) as EaseFamily[]).flatMap((f) => (Object.keys(WAY) as EaseWay[]).map((w) => ({ id: `${f}.${w}`, family: FAMILY[f], label: WAY[w], spec: EASE_PRESETS[f][w] }))),
  { id: 'spring.soft', family: FAMILY.spring, label: m('curves.springSoft'), spec: { spring: { bounce: 0.15 } } },
  { id: 'spring.bouncy', family: FAMILY.spring, label: m('curves.springBouncy'), spec: { spring: { bounce: 0.45 } } },
  { id: 'spring.quick', family: FAMILY.spring, label: m('curves.springQuick'), spec: { spring: { bounce: 0.25, duration: 0.5 } } },
  { id: 'steps.4', family: FAMILY.steps, label: '4', spec: { steps: 4 } },
  { id: 'steps.8', family: FAMILY.steps, label: '8', spec: { steps: 8 } },
  { id: 'steps.12', family: FAMILY.steps, label: '12', spec: { steps: 12 } },
];

const r = (x: number) => String(Math.round(x * 1000) / 1000);

/** a curve as CSS writes it: cubic-bezier(), steps(), linear(); null for what CSS has no word for (a spring, a token) */
export function cssOfEase(spec: EaseSpec | undefined): string | null {
  if (spec === undefined || spec === 'linear') return 'linear';
  if (spec === 'hold') return 'steps(1, jump-end)';
  if (Array.isArray(spec)) return `cubic-bezier(${spec.map(r).join(', ')})`;
  if (typeof spec === 'string') return null;
  if ('steps' in spec) return `steps(${spec.steps}, jump-${spec.jump ?? 'end'})`;
  if ('points' in spec) return `linear(${spec.points.map(r).join(', ')})`;
  return null;
}

/** a curve read from CSS (cubic-bezier(), steps(), linear(), ease names); null when it is not one */
export function easeOfCss(text: string): EaseSpec | null {
  const s = text.trim().replace(/;$/, '').trim();
  const named: Record<string, EaseSpec> = { linear: 'linear', ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1], 'step-start': { steps: 1, jump: 'start' }, 'step-end': 'hold' };
  if (named[s]) return named[s];
  const nums = (x: string) => x.split(',').map((v) => Number(v.trim()));
  let mm = /^cubic-bezier\(([^)]*)\)$/.exec(s);
  if (mm) {
    const v = nums(mm[1]);
    return v.length === 4 && v.every(Number.isFinite) && v[0] >= 0 && v[0] <= 1 && v[2] >= 0 && v[2] <= 1 ? (v as [number, number, number, number]) : null;
  }
  mm = /^steps\(\s*(\d+)\s*(?:,\s*(jump-start|jump-end|jump-both|jump-none|start|end))?\s*\)$/.exec(s);
  if (mm) {
    const n = Number(mm[1]), j = (mm[2] ?? 'end').replace('jump-', '') as 'start' | 'end' | 'both' | 'none';
    return n >= 1 ? (j === 'end' ? { steps: n } : { steps: n, jump: j }) : null;
  }
  mm = /^linear\(([^)]*)\)$/.exec(s);
  if (mm) {
    // positions given in % are not kept: the points are taken evenly spaced
    const v = mm[1].split(',').map((x) => Number(x.trim().split(/\s+/)[0]));
    return v.length >= 2 && v.length <= 256 && v.every(Number.isFinite) ? { points: v } : null;
  }
  return null;
}

/** a token's name for a curve kept in the project, free in this document */
export function freshCurveName(doc: TrammeDoc, base: string): string {
  const clean = base.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'curve';
  let name = clean, i = 2;
  while (doc.tokens[name]) name = `${clean}-${i++}`;
  return name;
}

/** a curve kept in the project as a token, and the keys given it by name */
export function keepCurveOps(doc: TrammeDoc, name: string, spec: EaseSpec): Op[] {
  return [{ op: 'add', path: `/tokens/${name}`, value: { type: 'ease', value: spec } }];
}
