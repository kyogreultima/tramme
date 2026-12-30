// Models in the OpenAI chat format (OpenAI, Gemini, OpenRouter, Z.AI through the
// server, Ollama or LM Studio on this machine). The conversation is kept in one
// form, the Messages API's (so the model can change during a conversation):
// it is translated for each request, and the streamed answer comes back as the
// same content blocks (text, tool calls). Gemini 3 signs its tool calls
// (extra_content.google.thought_signature) and wants each signature back with
// its call: it is kept on the tool_use block and sent to Gemini only.

import type { Usage } from '@tramme/assistant';
import type { Message } from './server.ts';

type Block = { type: string; [k: string]: any };

const NO_IMAGE = '[image this model cannot read]';
const SEEN_IMAGE = '[image seen earlier in the conversation]';

const imagePart = (b: Block) => ({ type: 'image_url', image_url: { url: `data:${b.source?.media_type ?? 'image/jpeg'};base64,${b.source?.data ?? ''}` } });
const textOf = (parts: Block[]) => parts.map((p) => p.text).join('\n');
/** text alone as a plain string: some local servers take nothing else */
const shape = (parts: Block[]) => (parts.every((p) => p.type === 'text') ? textOf(parts) : parts);

/** a call that Gemini did not sign (made by another model): the placeholder Gemini accepts for it */
const UNSIGNED = { google: { thought_signature: 'skip_thought_signature_validator' } };

export interface ChatOptions {
  /** false: the images replaced by a note */
  vision?: boolean;
  /** Gemini: the calls' signatures sent back */
  gemini?: boolean;
  /** the images of the messages before this one are replaced by a note (seen in an earlier turn) */
  imagesFrom?: number;
}

/** the conversation in the chat format */
export function toChat(messages: Message[], system: string, { vision = true, gemini = false, imagesFrom = 0 }: ChatOptions = {}): any[] {
  const out: any[] = [{ role: 'system', content: system }];
  for (const [index, m] of messages.entries()) {
    const old = index < imagesFrom;
    if (m.role === 'assistant') {
      const text = textOf(m.content.filter((b) => b.type === 'text'));
      const calls = m.content.filter((b) => b.type === 'tool_use').map((b) => ({
        id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
        ...(gemini ? { extra_content: b.extra_content ?? UNSIGNED } : {}),
      }));
      out.push({ role: 'assistant', content: text || (calls.length ? null : '…'), ...(calls.length ? { tool_calls: calls } : {}) });
      continue;
    }
    // a user message: tool results first (each its own message, right after the calls), then what the user wrote
    const parts: Block[] = [], shown: Block[] = [];
    for (const b of m.content) {
      if (b.type === 'tool_result') {
        const content: Block[] = typeof b.content === 'string' ? [{ type: 'text', text: b.content }] : b.content ?? [];
        const images = content.filter((c) => c.type === 'image');
        const text = textOf(content.filter((c) => c.type === 'text')) || (images.length ? 'Image below.' : '(empty)');
        out.push({ role: 'tool', tool_call_id: b.tool_use_id, content: b.is_error ? `Error: ${text}` : text });
        shown.push(...images);
      } else if (b.type === 'text') parts.push({ type: 'text', text: b.text });
      else if (b.type === 'image') parts.push(b);
    }
    // a tool message holds text only: the images it returned follow as a user message
    const all = [...(shown.length ? [{ type: 'text', text: 'Frames rendered by the tools:' }, ...shown] : []), ...parts];
    if (!all.length) continue;
    out.push({ role: 'user', content: shape(all.map((b) => (b.type !== 'image' ? b : old ? { type: 'text', text: SEEN_IMAGE } : vision ? imagePart(b) : { type: 'text', text: NO_IMAGE }))) });
  }
  return out;
}

/** the tools in the chat format */
export const chatTools = (specs: { name: string; description: string; input_schema: Record<string, unknown> }[]) =>
  specs.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));

/**
 * A streamed answer, read event by event: each event gives the text and
 * reasoning that came with it; at the end, the content blocks and the reason
 * it stopped (with the Messages API's names).
 */
/**
 * The arguments of a tool call as a small model writes them, mended (plan R11): a code fence around them, single
 * quotes, keys without quotes, a comma before a closing brace, braces left open at the end. Null when even the
 * mended text is not JSON.
 */
export function repairJson(text: string): unknown {
  try { return JSON.parse(text); } catch { /* mended below */ }
  let t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  // the object alone, when words come around it
  const start = t.search(/[{[]/);
  if (start > 0) t = t.slice(start);
  t = t.replace(/'([^'\\]*)'/g, (_, x: string) => JSON.stringify(x))
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false').replace(/\bNone\b/g, 'null');
  // braces and brackets left open
  const open: string[] = [];
  let inString = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inString) { if (c === '\\') i++; else if (c === '"') inString = false; continue; }
    if (c === '"') inString = true;
    else if (c === '{' || c === '[') open.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') open.pop();
  }
  if (inString) t += '"';
  t += open.reverse().join('');
  try { return JSON.parse(t); } catch { return null; }
}

/** the tool a misspelt name means: the same name in another case or with dashes, or one edit away; null when none */
export function closestTool(name: string, known: string[]): string | null {
  if (known.includes(name)) return name;
  const norm = (x: string) => x.toLowerCase().replace(/[-\s.]/g, '_');
  const same = known.find((k) => norm(k) === norm(name));
  if (same) return same;
  const dist = (a: string, b: string) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  const near = known.map((k) => [k, dist(norm(k), norm(name))] as const).sort((a, b) => a[1] - b[1])[0];
  return near && near[1] <= 2 ? near[0] : null;
}

/**
 * Tool calls written in the text by a model that has no tool calls of its own (plan R11): a <tool_call> block or a
 * fenced JSON object with a name and its arguments. Only names of known tools are taken.
 */
export function callsInText(text: string, known: string[]): { name: string; input: unknown; raw: string }[] {
  const out: { name: string; input: unknown; raw: string }[] = [];
  const blocks = [...text.matchAll(/<tool_call>([\s\S]*?)(?:<\/tool_call>|$)/g), ...text.matchAll(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/g)];
  for (const m of blocks) {
    const o = repairJson(m[1]) as { name?: unknown; arguments?: unknown; parameters?: unknown; input?: unknown } | null;
    if (!o || typeof o.name !== 'string') continue;
    const name = closestTool(o.name, known);
    if (!name) continue;
    const args = o.arguments ?? o.parameters ?? o.input ?? {};
    out.push({ name, input: typeof args === 'string' ? repairJson(args) ?? {} : args, raw: m[0] });
  }
  return out;
}

export class ChatReader {
  private text = '';
  private finish = '';
  private counted: Record<string, any> | null = null;
  private calls: { id: string; name: string; args: string; extra?: Record<string, any> }[] = [];

  push(ev: any): { text: string; reasoning: string } {
    if (ev.error) throw new Error(ev.error.message ?? String(ev.error));
    // the usage comes in the last event, which has no choice, or in the last one that has
    if (ev.usage && typeof ev.usage === 'object') this.counted = ev.usage;
    const choice = ev.choices?.[0];
    if (!choice) return { text: '', reasoning: '' };
    const d = choice.delta ?? {};
    // reasoning, for the models that show it (DeepSeek, OpenRouter, some local ones)
    const reasoning = typeof d.reasoning_content === 'string' ? d.reasoning_content : typeof d.reasoning === 'string' ? d.reasoning : '';
    const text = typeof d.content === 'string' ? d.content : '';
    this.text += text;
    for (const tc of d.tool_calls ?? []) {
      // the index says which call a piece belongs to; some servers send each call whole, without it
      let i = typeof tc.index === 'number' ? tc.index : tc.id ? this.calls.findIndex((c) => c?.id === tc.id) : this.calls.length - 1;
      if (i < 0) i = this.calls.length;
      const call = (this.calls[i] ??= { id: '', name: '', args: '' });
      if (tc.id) call.id = tc.id;
      if (tc.function?.name) call.name += tc.function.name;
      if (tc.function?.arguments) call.args += typeof tc.function.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc.function.arguments);
      // Gemini's signature of the call, to be sent back with it
      if (tc.extra_content && typeof tc.extra_content === 'object') call.extra = { ...call.extra, ...tc.extra_content };
    }
    if (choice.finish_reason) this.finish = choice.finish_reason;
    return { text, reasoning };
  }

  /** what the request cost, when the provider said (the stream_options asked for it); the cached share is where the provider puts it */
  usage(): Usage | null {
    const u = this.counted;
    if (!u) return null;
    const prompt = Number(u.prompt_tokens) || 0;
    const cached = Number(u.prompt_tokens_details?.cached_tokens ?? u.cached_tokens ?? u.prompt_cache_hit_tokens ?? u.cache_read_input_tokens) || 0;
    return { requests: 1, input: Math.max(0, prompt - cached), cacheRead: cached, cacheWrite: 0, cacheWrite1h: 0, output: Number(u.completion_tokens) || 0 };
  }

  /** the model said why it stopped (a stream cut short says nothing) */
  get finished() { return this.finish !== ''; }

  /**
   * The content blocks, why it stopped, and the calls whose arguments were not valid JSON. With `known` (the tools
   * offered), the calls are mended as a small model needs (plan R11): their arguments repaired, a misspelt name read
   * as the tool it means, and calls written in the text taken as calls.
   */
  result(known?: string[]): { content: Block[]; stop: string; invalid: Set<string> } {
    const content: Block[] = [];
    const invalid = new Set<string>();
    let text = this.text;
    const written = known && !this.calls.length ? callsInText(text, known) : [];
    for (const w of written) text = text.replace(w.raw, '').trim();
    if (text) content.push({ type: 'text', text });
    this.calls.filter(Boolean).forEach((c, i) => {
      const id = c.id || `call_${Date.now().toString(36)}_${i}`;
      let input: unknown = {};
      try { input = c.args ? JSON.parse(c.args) : {}; } catch {
        const mended = known ? repairJson(c.args) : null;
        if (mended && typeof mended === 'object') input = mended; else invalid.add(id);
      }
      const name = known ? closestTool(c.name, known) ?? c.name : c.name;
      content.push({ type: 'tool_use', id, name, input, ...(c.extra ? { extra_content: c.extra } : {}) });
    });
    written.forEach((w, i) => content.push({ type: 'tool_use', id: `call_${Date.now().toString(36)}_t${i}`, name: w.name, input: w.input && typeof w.input === 'object' ? w.input : {} }));
    const tools = content.some((b) => b.type === 'tool_use');
    // calls cut off by the length limit: their arguments are incomplete
    if (tools && this.finish === 'length') return { content, stop: 'max_tokens', invalid };
    return { content, stop: tools ? 'tool_use' : this.finish === 'length' ? 'max_tokens' : 'end_turn', invalid };
  }
}
