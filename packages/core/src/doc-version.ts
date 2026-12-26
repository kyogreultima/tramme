// A document saved by a later Tramme (plan E11). Such a document either says so (a schema after this
// one, "tramme/2") or carries settings this version does not know: either way this version opens it
// read-only, because editing it here would refuse every change (the document does not pass this
// version's checks) and writing it back could drop what it cannot read.

import { DocSchema } from './schema.ts';
import { isShapedEase, shapedIssue } from './eases.ts';
import { LEGACY_SCHEMA_VERSIONS, SCHEMA_VERSION } from './types.ts';

const number = (schema: string) => Number(/^tramme\/(\d+)$/.exec(schema)?.[1] ?? NaN);

interface ZodIssueLike { code: string; path: PropertyKey[]; keys?: string[]; errors?: ZodIssueLike[][] }

/** the settings (as paths) this version does not know, found in a union's branches too */
function unknownKeys(issues: ZodIssueLike[], at: PropertyKey[] = [], out = new Set<string>()): Set<string> {
  for (const i of issues) {
    const path = [...at, ...i.path];
    if (i.code === 'unrecognized_keys') for (const k of i.keys ?? []) out.add('/' + [...path, k].map(String).join('/'));
    // a union: what no branch knows is unknown (a key one branch knows is a mistake, not a later setting)
    if (i.code === 'invalid_union' && i.errors?.length) {
      const per = i.errors.map((branch) => unknownKeys(branch, path));
      for (const k of per[0]) if (per.every((s) => s.has(k))) out.add(k);
    }
  }
  return out;
}

/** what in this document comes from a later version of Tramme: its schema, or the paths of the settings this version does not know. Empty: this version reads all of it */
export function fromLaterVersion(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object') return [];
  const schema = String((raw as { schema?: unknown }).schema ?? '');
  if (schema !== SCHEMA_VERSION && !LEGACY_SCHEMA_VERSIONS.includes(schema) && number(schema) > number(SCHEMA_VERSION)) return ['/schema'];
  const parsed = DocSchema.safeParse(raw);
  return [...(parsed.success ? [] : unknownKeys(parsed.error.issues as unknown as ZodIssueLike[])), ...laterCurves(raw)];
}

/** the curves of a later version (plan L1): a keyframe's ease, or a curve token, shaped in a way this version does not know */
function laterCurves(raw: unknown): string[] {
  const out: string[] = [];
  const isLater = (e: unknown) => isShapedEase(e) && !!shapedIssue(e as unknown as Record<string, unknown>)?.later;
  const walk = (v: unknown, path: string, depth: number) => {
    if (!v || typeof v !== 'object' || depth > 40) return;
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${path}/${i}`, depth + 1)); return; }
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.$k)) o.$k.forEach((k, i) => { if (k && typeof k === 'object' && isLater((k as { ease?: unknown }).ease)) out.push(`${path}/$k/${i}/ease`); });
    if (o.type === 'ease' && 'value' in o && isLater(o.value)) out.push(`${path}/value`);
    for (const [k, x] of Object.entries(o)) if (k !== '$k') walk(x, `${path}/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`, depth + 1);
  };
  walk(raw, '', 0);
  return out;
}
