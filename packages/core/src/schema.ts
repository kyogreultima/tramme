// Structure of the document, checked with zod and exported as JSON Schema
// (schema/tramme-1.schema.json) for tools and for the AI. Property values
// are left open here: their types come from the node schemas in the
// registry and are checked by validate.ts.

import { z } from 'zod';
import { BLEND_MODES } from './blend.ts';
import { SCHEMA_VERSION } from './types.ts';
import { AudioEffectSchema } from './audio-effects.ts';

const finite = z.number().refine(Number.isFinite, 'finite number expected');
const id = z.string().regex(/^[A-Za-z0-9_-]+$/, 'id: letters, digits, _ and - only');
const prop = z.unknown();

const token = z.strictObject({
  type: z.enum(['color', 'number', 'ease', 'string', 'vec2']),
  value: z.unknown(),
  description: z.string().optional(),
});

const asset = z.strictObject({
  type: z.enum(['image', 'font', 'audio', 'video', 'module', 'json', 'model', 'lut']),
  src: z.string().min(1),
  name: z.string().optional(),
  family: z.string().optional(),
  weight: z.string().optional(),
  style: z.string().optional(),
  box: z.tuple([finite, finite, finite, finite]).optional(),
  hash: z.string().optional(),
  madeBy: z.array(z.string()).optional(),
  proxy: z.string().optional(),
  clean: z.string().optional(),
  interpolated: z.string().optional(),
  of: z.string().optional(),
  range: z.tuple([finite, finite]).optional(),
  bin: z.string().min(1).optional(),
  live: z.strictObject({ url: z.string().min(1), at: z.string().min(1), read: z.record(z.string(), z.unknown()).optional() }).optional(),
  tags: z.array(z.string().min(1)).optional(),
  reference: z.literal(true).optional(),
  licence: z.string().min(1).optional(),
});

const transform = z.strictObject({
  anchor: prop.optional(), position: prop.optional(), scale: prop.optional(),
  rotation: prop.optional(), opacity: prop.optional(), depth: prop.optional(), rotationX: prop.optional(), rotationY: prop.optional(), skewX: prop.optional(), skewY: prop.optional(), orient: z.boolean().optional(),
});

const effect = z.strictObject({
  id,
  type: z.string().min(1),
  enabled: z.boolean().optional(),
  props: z.record(z.string(), prop).optional(),
});

const mask = z.strictObject({
  id,
  enabled: z.boolean().optional(),
  props: z.record(z.string(), prop).optional(),
});

const styleUse = z.strictObject({
  style: id,
  at: finite.optional(),
  map: z.record(z.string(), z.string()).optional(),
});

const style = z.strictObject({
  props: z.record(z.string(), prop),
  description: z.string().optional(),
});

const param = z.strictObject({
  type: z.string().min(1),
  targets: z.array(z.string().min(1)),
  default: z.unknown().optional(),
  options: z.array(z.string()).optional(),
  label: z.string().optional(),
  description: z.string().optional(),
});

const vec2 = z.tuple([finite, finite]);
const layout = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('grid'), columns: z.number().int().positive().optional(), spacing: vec2.optional() }),
  z.strictObject({ type: z.literal('list'), direction: z.enum(['horizontal', 'vertical']).optional(), spacing: finite.optional() }),
  z.strictObject({ type: z.literal('circle'), radius: finite.optional(), start: finite.optional(), sweep: finite.optional(), rotate: z.boolean().optional() }),
  z.strictObject({ type: z.literal('path'), path: z.strictObject({ v: z.array(vec2), i: z.array(vec2).optional(), o: z.array(vec2).optional(), closed: z.boolean().optional() }), rotate: z.boolean().optional() }),
  z.strictObject({ type: z.literal('points'), layer: id }),
  z.strictObject({ type: z.literal('spiral'), radius: finite.optional(), turns: finite.optional(), start: finite.optional(), rotate: z.boolean().optional() }),
  z.strictObject({ type: z.literal('scatter'), size: vec2.optional(), shape: z.enum(['box', 'ellipse']).optional(), layer: id.optional(), seed: finite.optional(), rotate: z.boolean().optional() }),
]);

const distribution = z.strictObject({
  count: z.union([z.number().int().nonnegative(), prop]).optional(),
  rows: id.optional(),
  layout,
  params: z.record(z.string(), z.unknown()).optional(),
  time: z.strictObject({
    mode: z.enum(['rank', 'angle', 'distance', 'noise']),
    amount: prop,
    from: z.enum(['first', 'last']).optional(),
    angle: finite.optional(),
    center: vec2.optional(),
    scale: finite.optional(),
    speed: finite.optional(),
    seed: prop.optional(),
    loop: z.boolean().optional(),
  }).optional(),
  step: z.strictObject({ offset: vec2.optional(), scale: prop.optional(), rotation: prop.optional(), opacity: prop.optional(), color: z.string().optional() }).optional(),
});

/** a colour label of the editor: #RRGGBB */
const hex6 = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const marker = z.strictObject({
  id,
  t: finite,
  label: z.string().optional(),
  kind: z.string().optional(),
  duration: finite.optional(),
  color: hex6.optional(),
  note: z.string().optional(),
});

const layer = z.strictObject({
  type: z.string().min(1),
  track: id.optional(),
  link: id.optional(),
  name: z.string().optional(),
  in: finite.optional(),
  out: finite.optional(),
  visible: z.boolean().optional(),
  locked: z.boolean().optional(),
  clip: id.optional(),
  blend: z.enum(BLEND_MODES).optional(),
  transform: transform.optional(),
  props: z.record(z.string(), prop).optional(),
  effects: z.array(effect).optional(),
  effectsMix: z.number().min(0).max(1).optional(),
  masks: z.array(mask).optional(),
  children: z.array(id).optional(),
  params: z.record(z.string(), prop).optional(),
  overrides: z.record(z.string(), prop).optional(),
  styles: z.array(styleUse).optional(),
  distribute: distribution.optional(),
  markers: z.array(marker).optional(),
  color: hex6.optional(),
  note: z.string().optional(),
  shy: z.boolean().optional(),
});


const sequenceTrack = z.strictObject({
  id,
  name: z.string().optional(),
  color: hex6.optional(),
  folder: z.string().min(1).optional(),
  kind: z.enum(['video', 'audio']),
  locked: z.boolean().optional(),
  hidden: z.boolean().optional(),
  muted: z.boolean().optional(),
  magnetic: z.boolean().optional(),
  volume: prop.optional(),
  volumeBlocks: z.array(z.strictObject({ id, keys: z.array(z.strictObject({ t: finite, v: finite })).length(4) })).optional(),
  duckUnder: id.optional(),
  pan: z.number().min(-1).max(1).optional(),
  bus: z.boolean().optional(),
  to: id.optional(),
  effects: z.array(AudioEffectSchema).optional(),
  height: finite.optional(),
});

const composition = z.strictObject({
  name: z.string(),
  kind: z.literal('sequence').optional(),
  tracks: z.array(sequenceTrack).optional(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().positive(),
  duration: z.number().positive(),
  background: prop.optional(),
  motionBlur: z.strictObject({ samples: prop, shutter: prop }).optional(),
  camera: z.strictObject({ pan: prop.optional(), zoom: prop.optional(), perspective: prop.optional(), focus: prop.optional(), blur: prop.optional() }).optional(),
  markers: z.array(marker).optional(),
  fitContent: z.boolean().optional(),
  effects: z.array(effect).optional(),
  sound: z.strictObject({ loudness: prop.optional(), room: prop.optional(), tempo: z.number().min(20).max(300).nullable().optional() }).optional(),
  layers: z.record(id, layer),
  order: z.array(id),
  params: z.record(id, param).optional(),
  guides: z.strictObject({ x: z.array(finite).optional(), y: z.array(finite).optional(), locked: z.boolean().optional() }).optional(),
  layoutGrid: z.strictObject({ columns: z.number().int().min(1).max(48).optional(), gutter: z.number().min(0).optional(), margin: z.number().min(0).optional(), step: z.number().min(0).optional() }).optional(),
  linked: id.optional(),
  cover: id.optional(),
});

const label = z.string().max(200).optional();
/** a template's fields (plan S2) */
const templateField = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), layer: id, prop: z.string().optional(), comp: id.optional(), label, max: z.number().int().min(1).max(2000).optional() }),
  z.strictObject({ kind: z.literal('image'), asset: id, label, fit: z.enum(['cover', 'contain']).optional() }),
  z.strictObject({ kind: z.literal('logo'), asset: id, label }),
  z.strictObject({ kind: z.literal('music'), asset: id, label }),
  z.strictObject({ kind: z.literal('color'), token: id, label }),
  z.strictObject({ kind: z.literal('duration'), label, min: z.number().positive().optional(), max: z.number().positive().optional() }),
]);

export const DocSchema = z.strictObject({
  $schema: z.string().optional(),
  schema: z.literal(SCHEMA_VERSION),
  meta: z.looseObject({ title: z.string(), description: z.string().optional(), fields: z.array(templateField).max(200).optional() }),
  tokens: z.record(id, token),
  assets: z.record(id, asset),
  styles: z.record(id, style).optional(),
  compositions: z.record(id, composition),
  root: id,
  plugins: z.array(id).optional(),
});

export function documentJsonSchema() {
  return z.toJSONSchema(DocSchema, { target: 'draft-2020-12' });
}
