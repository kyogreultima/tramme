// Authoring tools: what a plugin offers the assistant besides render-time
// nodes. A tool runs at authoring time, in the editor, never during a render:
// it may analyse media, run a model or lay out a whole dressing, and saves
// what it computes as project files the render reads. It changes the document
// only by returning operations, which join the assistant's pending proposal
// (validated, previewed, undoable).

import type { Op } from './ops.ts';
import type { Rect, Registry } from './registry.ts';
import type { Fitted } from './text-fit.ts';
import type { Transcript } from './transcript.ts';
import type { Token, TrammeDoc } from './types.ts';

/** notes for the assistant on a node, effect, modifier or tool: when to reach for it */
export interface AiNotes {
  /** what it is good for, when to use it */
  when?: string;
  /** misuses, values that look bad */
  avoid?: string;
  /** an example: props, an input, a layer */
  example?: unknown;
}

/** a JSON Schema (draft 2020-12), as tools declare their input */
export type JsonSchema = Record<string, unknown>;

/** what a tool sees and can use while it runs */
export interface ToolContext {
  /** the document as the assistant sees it: the user's, with the pending proposal applied (read only) */
  doc: TrammeDoc;
  /** the composition the user is on */
  compId: string;
  /** the editor's current time (s) */
  time: number;
  /** ids of the selected layers */
  selection: string[];
  /** the document's vocabulary: built-in nodes and its plugins */
  registry: Registry;
  /** absolute URL of an asset's file */
  assetUrl(id: string): string;
  /** a text file of the project, or null when there is none */
  readText(path: string): Promise<string | null>;
  /**
   * a file of the project under assets/ as it is (a picture, a sound, a font),
   * or null when there is none: read through the editor, so a plugin in its
   * sandbox reaches it without network access; absent in the command line
   */
  readFile?(path: string): Promise<Blob | null>;
  /**
   * a data file that ships beside a pack of the editor (`plugins/<pack>/`),
   * read at authoring time from the editor's own origin; offered only to a
   * plugin whose meta.id is a shipped pack's (`tramme/<pack>`), absent in the
   * command line. The data is never copied into the project.
   */
  packFile?(path: string): Promise<string>;
  /**
   * A text sized and broken to a width (plan C1): balanced lines, then smaller down to `min`, then an
   * ellipsis; measured as the engine draws text where the host can, estimated otherwise. Absent in
   * older hosts: a tool then keeps its own estimate.
   */
  fitText?(text: string, o: { width: number; lines?: number; max: number; min: number; weight?: number; tracking?: number; font?: string | null }): Fitted;
  /** where text is safe in the composition the tool works on, or in a frame of the size given (title safe, or clear of the platforms' interface in a vertical frame) */
  safeArea?(width?: number, height?: number): Rect;
  /** a colour that stands out from `against` (a colour or `@token`; the composition's background when absent) by `ratio`: the first named colour token that does, another colour token, `fallback`, or white or near-black (readableColor) */
  readableColor?(names: string[], ratio: number, fallback: string, against?: string): string;
  /** a number as people write it (« 12,5 », « 1 200 », « −3 », « 12 % », « 3,2 M ») or null (readNumber) */
  readNumber?(text: string, options?: { decimalComma?: boolean }): { value: number; unit: string } | null;
  /** the files of the project (path, bytes), the ones the document does not reference included (documents brought in) */
  files(): Promise<{ path: string; size: number }[]>;
  /** the files of a web scene's folder (scenes/<id>), whatever their type; absent in the command line */
  folderFiles?(folder: string): Promise<{ path: string; size: number }[]>;
  /** absolute URL of a file of the project */
  fileUrl(path: string): string;
  /** writes a file under assets/ (data the tool computed) or a plugin under plugins/ (.js, .mjs) and returns its path; a new file is declared as an asset by the tool's operations */
  writeFile(path: string, data: Blob | string): Promise<string>;
  /** a still of a composition at time t (pending proposal included), as a JPEG data URL by default */
  renderStill(t: number, compId?: string, format?: 'image/jpeg' | 'image/png'): Promise<string>;
  /** the transcript of a sound or video asset, or of a transcript asset; when missing, the user is asked to make it (unless ask is false), and it throws when it is not made */
  transcript(assetId: string, opts?: { ask?: boolean }): Promise<Transcript>;
  /** aborted when the user stops the turn: a long analysis should stop too */
  signal: AbortSignal;
  /** how far a long tool is (done of total, in any unit, and the step it is at): shown on its activity line */
  progress?(done: number, total: number, step?: string): void;
  /** a request an installed plugin declared it makes (meta.permissions): to one of its network origins, or to one of its provider routes (/api/<route>/…, with the user's keys added on the way, never seen); refused otherwise, and absent for a plugin that declares none */
  fetch?(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | ArrayBuffer }): Promise<Response>;
}

export interface ToolOutput {
  /** what the tool found or did, for the assistant */
  text?: string;
  /** what the user reads when they run it from the / menu, in their language (text by default) */
  notice?: string;
  /** pictures shown to the assistant and the user (data URLs) */
  images?: { url: string; caption?: string }[];
  /** changes to the document, added to the pending proposal */
  ops?: Op[];
  /** title of those changes (the tool's title by default) */
  label?: string;
  /** assets whose files the tool rewrote: loaded again */
  reload?: string[];
}

export interface ToolType<I = any> {
  /** unique in the project: letters, digits, '_', '-', '.' */
  name: string;
  title?: string;
  /** what it does, for the assistant */
  description: string;
  /** JSON Schema of the input object */
  input?: JsonSchema;
  ai?: AiNotes;
  run(input: I, ctx: ToolContext): ToolOutput | string | void | Promise<ToolOutput | string | void>;
}

/**
 * A workflow: instructions the assistant follows when the user picks it in
 * the chat (/name). It brings know-how rather than a function: the steps,
 * tools and taste for one kind of result.
 */
export interface PromptType {
  /** unique in the project, same rule as tools */
  name: string;
  title?: string;
  /** what it produces, shown in the menu */
  description: string;
  /** the instructions given to the assistant, with what the user wrote after the command */
  prompt: string;
}

/**
 * A style kit: a motion language as design tokens (colours, curves, pace),
 * applied to a document by the kit tool. Recipes and dressings read these
 * tokens, so a film keeps one look. Usual names: plate (background), ink
 * (text), accent, accent2 (colours); enter, exit (curves); pace (seconds of
 * an entrance), stagger (seconds between siblings).
 */
export interface KitType {
  name: string;
  title?: string;
  description: string;
  tokens: Record<string, Token>;
  /** the kit's typeface: a font file (woff2) the kit tool brings into the project as a font asset, so the film also keeps one voice */
  font?: { family: string; url: string; weight?: string };
  /** which film the kit's own tokens make: a light one (a pale plate) or a dark one (plan F15); light when it says none */
  scheme?: 'light' | 'dark';
  /** the tokens that change for the kit's other version: dark when it is light, light when it is dark (usually the plate, the ink, the accents) */
  other?: Record<string, Token>;
  /**
   * What goes with the kit beyond its tokens (plan F15): the transition the recipes cut with (wipe, circle, bars or
   * flash), the background surface it can lay under a film (a surface kind), and two sounds of the library by id: the
   * one a cut takes, and a music bed. The kit tool keeps them as string tokens (kitTransition, kitBackground, kitCut,
   * kitBed) that the tools read as their defaults.
   */
  with?: { transition?: string; background?: string; cut?: string; bed?: string };
}

export const TOOL_NAME = /^[A-Za-z][\w.-]{0,63}$/;

/** a tool's result in one shape (a string is its text) */
export function toolOutput(r: unknown): ToolOutput {
  if (r === undefined || r === null) return {};
  if (typeof r === 'string') return { text: r };
  if (typeof r !== 'object') return { text: String(r) };
  const o = r as Record<string, unknown>;
  const out: ToolOutput = {};
  if (typeof o.text === 'string') out.text = o.text;
  if (typeof o.notice === 'string') out.notice = o.notice;
  if (typeof o.label === 'string') out.label = o.label;
  if (Array.isArray(o.ops)) out.ops = o.ops as Op[];
  if (Array.isArray(o.reload)) out.reload = o.reload.filter((x): x is string => typeof x === 'string');
  if (Array.isArray(o.images)) {
    out.images = o.images
      .filter((i): i is { url: string; caption?: unknown } => !!i && typeof (i as { url?: unknown }).url === 'string')
      .map((i) => ({ url: i.url, ...(typeof i.caption === 'string' ? { caption: i.caption } : {}) }));
  }
  return out;
}

const typeOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const fits = (v: unknown, type: string) => { const t = typeOf(v); return t === type || (type === 'number' && t === 'integer'); };

/** an object or a list as plain text: "key: value" lines, items joined */
function asText(v: unknown): string {
  if (Array.isArray(v)) return v.map(asText).join('; ');
  if (v && typeof v === 'object') return Object.entries(v).map(([k, x]) => `${k}: ${asText(x)}`).join('\n');
  return String(v);
}

/**
 * An input with the slips whose meaning is plain put right, against the
 * tool's schema (top-level properties only), and what was put right, one line
 * each: an object or a list given where a text is wanted becomes that text, a
 * single value where a list is wanted becomes a list of one, a number or a
 * yes/no written as text becomes one, an option in another case takes the
 * schema's, a number past a bound is brought to it. Anything else is left for
 * toolInputIssues to refuse.
 */
export function repairToolInput(schema: JsonSchema | undefined, input: unknown): { input: unknown; repaired: string[] } {
  if (!schema || typeOf(input) !== 'object') return { input, repaired: [] };
  const props = (schema.properties ?? {}) as Record<string, JsonSchema>;
  const out: Record<string, unknown> = { ...(input as Record<string, unknown>) }, repaired: string[] = [];
  for (const [k, v] of Object.entries(out)) {
    const p = props[k];
    if (!p || v === undefined) continue;
    const types = p.type === undefined ? [] : Array.isArray(p.type) ? (p.type as string[]) : [p.type as string];
    let fixed = v;
    if (types.length && !types.some((t) => fits(v, t))) {
      const want = types[0], got = typeOf(v);
      if (want === 'string' && (got === 'object' || got === 'array')) fixed = asText(v);
      else if (want === 'array' && got !== 'null') fixed = [v];
      else if ((want === 'number' || want === 'integer') && got === 'string' && (v as string).trim() !== '' && Number.isFinite(Number(v))) fixed = want === 'integer' ? Math.round(Number(v)) : Number(v);
      else if (want === 'boolean' && (v === 'true' || v === 'false')) fixed = v === 'true';
      if (fixed !== v) repaired.push(`${k}: ${got} given, taken as ${want}`);
    }
    if (Array.isArray(p.enum) && typeof fixed === 'string' && !p.enum.includes(fixed)) {
      const same = p.enum.find((e) => typeof e === 'string' && e.toLowerCase() === (fixed as string).trim().toLowerCase());
      if (same !== undefined) { repaired.push(`${k}: "${fixed}" taken as "${same}"`); fixed = same; }
    }
    if (typeof fixed === 'number') {
      const n = fixed;
      if (typeof p.minimum === 'number' && n < p.minimum) { repaired.push(`${k}: ${n} brought up to ${p.minimum}`); fixed = p.minimum; }
      if (typeof p.maximum === 'number' && n > p.maximum) { repaired.push(`${k}: ${n} brought down to ${p.maximum}`); fixed = p.maximum; }
    }
    out[k] = fixed;
  }
  return { input: out, repaired };
}

/**
 * What is wrong with an input, against the tool's schema: required keys,
 * types, enums and number bounds of the top-level properties. Deeper checks
 * are the tool's own business.
 */
export function toolInputIssues(schema: JsonSchema | undefined, input: unknown): string[] {
  if (typeOf(input) !== 'object') return ['the input must be an object'];
  if (!schema) return [];
  const value = input as Record<string, unknown>;
  const props = (schema.properties ?? {}) as Record<string, JsonSchema>;
  const issues: string[] = [];
  for (const k of (schema.required ?? []) as string[]) if (value[k] === undefined) issues.push(`${k}: required`);
  for (const [k, v] of Object.entries(value)) {
    const p = props[k];
    if (!p) { if (schema.additionalProperties === false) issues.push(`${k}: unknown`); continue; }
    if (v === undefined) continue;
    const types = p.type === undefined ? [] : Array.isArray(p.type) ? (p.type as string[]) : [p.type as string];
    if (types.length && !types.some((t) => fits(v, t))) { issues.push(`${k}: ${types.join(' or ')} expected`); continue; }
    if (Array.isArray(p.enum) && !p.enum.includes(v)) issues.push(`${k}: one of ${p.enum.map((e) => JSON.stringify(e)).join(', ')}`);
    if (typeof v === 'number') {
      if (typeof p.minimum === 'number' && v < p.minimum) issues.push(`${k}: at least ${p.minimum}`);
      if (typeof p.maximum === 'number' && v > p.maximum) issues.push(`${k}: at most ${p.maximum}`);
    }
  }
  return issues;
}

/**
 * An error a tool says to both of its readers (plan R1): the model reads `message`, precise and in English; the person
 * reads the interface's sentence for `code`, in their language, filled with `values` and saying what to do.
 */
export class ToolError extends Error {
  readonly code: string;
  readonly values: Record<string, string | number>;
  constructor(code: string, message: string, values: Record<string, string | number> = {}) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
    this.values = values;
  }
}

/** the code and values of a tool's error, when it is one (across bundles, by its shape) */
export function toolErrorOf(e: unknown): { code: string; values: Record<string, string | number> } | null {
  if (!e || typeof e !== 'object' || (e as Error).name !== 'ToolError' || typeof (e as ToolError).code !== 'string') return null;
  return { code: (e as ToolError).code, values: { ...((e as ToolError).values ?? {}) } };
}
