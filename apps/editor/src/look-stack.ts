// A colour look on a layer (plan F9.3): its effects named after it (look-noir-grade, look-noir-film…), so the
// layer knows which look it wears and how much of it. A look is put on at an amount (0 to 1): the grade mixed
// with the picture as it was, the film texture and the vignette scaled. Putting a look on again replaces it
// where it was, never stacks it twice; the same look on every video and image layer of the film is one change.

import { pointer, type Effect, type Layer, type Op, type PresetType, type Registry, type TrammeDoc } from '@tramme/core';
import { freshId } from './model.ts';

/** the settings an amount scales, by effect (the grade's own mix is its strength) */
const SCALED: Record<string, string[]> = { 'fx.film': ['halation', 'bloom', 'grain'], 'fx.vignette': ['amount'] };

/** the colour looks this vocabulary knows (the editor's and the plugins'), by name */
export function colourLooks(reg: Registry): Map<string, PresetType> {
  return new Map(reg.listPresets().map((x) => x.preset).filter((p) => p.category === 'panel.colourLooks' && p.effects?.length).map((p) => [p.name, p]));
}

/** a look's effects at this amount, their ids after the look's name and free among `taken` */
export function lookStack(preset: PresetType, amount: number, reg: Registry, taken: Record<string, unknown>): Effect[] {
  return (preset.effects ?? []).map((e) => {
    const props: Record<string, unknown> = { ...structuredClone(e.props ?? {}) };
    if (e.type === 'fx.grade') props.strength = amount;
    for (const k of SCALED[e.type] ?? []) props[k] = +(Number(props[k] ?? reg.effect(e.type).props[k].default) * amount).toFixed(4);
    const id = freshId(taken, `${preset.name}-${e.type.slice(3)}`);
    taken[id] = true;
    return { id, type: e.type, props } as Effect;
  });
}

/** the looks a layer wears: each with the places of its effects and its amount */
export function appliedLooks(layer: Layer | undefined, looks: Map<string, PresetType>): { name: string; at: number[]; amount: number }[] {
  const out = new Map<string, { name: string; at: number[]; amount: number }>();
  const names = [...looks.keys()].sort((a, b) => b.length - a.length);
  (layer?.effects ?? []).forEach((e, i) => {
    const name = names.find((n) => e.id.startsWith(`${n}-`) && /^(grade|film|vignette)\d*$/.test(e.id.slice(n.length + 1)));
    if (!name) return;
    const one = out.get(name) ?? { name, at: [], amount: 1 };
    one.at.push(i);
    out.set(name, one);
  });
  for (const one of out.values()) one.amount = amountOf(layer!, one, looks.get(one.name)!);
  return [...out.values()];
}

/** how much of its look a layer's effects carry: the grade's strength, else a scaled setting against the look's own */
function amountOf(layer: Layer, one: { at: number[] }, preset: PresetType): number {
  for (const i of one.at) {
    const e = layer.effects![i], p = (e.props ?? {}) as Record<string, unknown>;
    if (e.type === 'fx.grade') return typeof p.strength === 'number' ? p.strength : 1;
  }
  for (const i of one.at) {
    const e = layer.effects![i], own = preset.effects?.find((x) => x.type === e.type)?.props ?? {};
    for (const k of SCALED[e.type] ?? []) if (Number(own[k])) return Math.max(0, Math.min(1, Number((e.props ?? {})[k] ?? 0) / Number(own[k])));
  }
  return 1;
}

/** takes a look off a layer (its effects removed, last first) */
export function withoutLookOps(doc: TrammeDoc, compId: string, id: string, name: string, looks: Map<string, PresetType>): Op[] {
  const layer = doc.compositions[compId]?.layers[id], one = appliedLooks(layer, looks).find((x) => x.name === name);
  if (!one) return [];
  return [...one.at].sort((a, b) => b - a).map((i) => ({ op: 'remove', path: pointer('compositions', compId, 'layers', id, 'effects', String(i)) }) as Op);
}

/** puts a look on these layers at an amount: where the layer already wears it, its effects replaced in place, else added after its own */
export function putLookOps(doc: TrammeDoc, compId: string, ids: readonly string[], preset: PresetType, amount: number, reg: Registry): Op[] {
  const looks = colourLooks(reg).set(preset.name, preset), ops: Op[] = [];
  for (const id of ids) {
    const layer = doc.compositions[compId]?.layers[id];
    if (!layer) continue;
    const effects = layer.effects ?? [], had = appliedLooks(layer, looks).find((x) => x.name === preset.name);
    const taken: Record<string, unknown> = Object.fromEntries(effects.filter((_, i) => !had?.at.includes(i)).map((e) => [e.id, true]));
    const stack = lookStack(preset, amount, reg, taken), path = pointer('compositions', compId, 'layers', id, 'effects');
    if (!layer.effects) { ops.push({ op: 'add', path, value: stack }); continue; }
    if (had) {
      const first = Math.min(...had.at);
      ops.push(...[...had.at].sort((a, b) => b - a).map((i) => ({ op: 'remove', path: `${path}/${i}` }) as Op));
      stack.forEach((e, k) => ops.push({ op: 'add', path: `${path}/${first + k}`, value: e }));
    } else ops.push(...stack.map((e) => ({ op: 'add', path: `${path}/-`, value: e }) as Op));
  }
  return ops;
}

/** sets how much of a look a layer shows (0 to 1), its effects changed in place */
export function lookAmountOps(doc: TrammeDoc, compId: string, id: string, name: string, amount: number, reg: Registry): Op[] {
  const looks = colourLooks(reg), preset = looks.get(name), layer = doc.compositions[compId]?.layers[id];
  const one = appliedLooks(layer, looks).find((x) => x.name === name);
  if (!preset || !layer || !one) return [];
  const fresh = lookStack(preset, amount, reg, {});
  return one.at.flatMap((i) => {
    const e = layer.effects![i], made = fresh.find((x) => x.type === e.type);
    if (!made) return [];
    const keys = e.type === 'fx.grade' ? ['strength'] : SCALED[e.type] ?? [];
    return keys.map((k) => ({ op: 'add', path: pointer('compositions', compId, 'layers', id, 'effects', String(i), 'props', k), value: (made.props as Record<string, unknown>)[k] }) as Op);
  });
}

/** the same look, at the same amount, on every video and image layer of the film, in every composition: one change */
export function lookEverywhereOps(doc: TrammeDoc, preset: PresetType, amount: number, reg: Registry): Op[] {
  return Object.entries(doc.compositions).flatMap(([compId, c]) =>
    putLookOps(doc, compId, Object.keys(c.layers).filter((id) => c.layers[id].type === 'video' || c.layers[id].type === 'image'), preset, amount, reg));
}
