// Turns of the assistant played again without a model (plan E16). A recording is a turn's tool calls
// as the model made them, with what each tool answered, and the proposal the turn ended on: played
// again through today's tools (the editor's ToolRunner), each answer and the proposal must come out the
// same, so a tool can be changed without paying for a trial. The pictures a tool drew (a still, a
// sheet) are not drawn again here: the film the proposal makes is drawn and compared by the test.
// Recordings hold no key and nothing personal (scrub, used by scripts/assistant/record-turn.ts).

import type { Op, TrammeDoc } from '@tramme/core';

export interface TurnCall { tool: string; input: Record<string, unknown>; result: { text: string; isError?: boolean } }
export interface Turn {
  name: string;
  /** recorded: from a real turn's transcript; scripted: calls written as a model makes them, answers recorded */
  source: 'recorded' | 'scripted';
  /** what the person asked, as the turn began */
  prompt: string;
  /** the document as the turn began */
  doc: TrammeDoc;
  calls: TurnCall[];
  /** the proposal the turn ended on */
  ops: Op[];
  /** the film the proposal makes, drawn: time → a small picture's file (beside the recording) */
  pictures?: Record<string, string>;
}

/** the tools that answer with a picture: played from the recording, not drawn again in a page with no graphics */
export const PICTURE_TOOLS = new Set(['render_still', 'render_sheet', 'media_frame']);

/** what in a tool's answer changes from one run to the next and is not the tool's work: none today, kept as the one place to say it */
export const steady = (text: string) => text;

/** keys, tokens, addresses and home folders taken out of what a recording keeps */
export function scrub<T>(value: T): T {
  const clean = (s: string) => s
    .replace(/sk-ant-[A-Za-z0-9_-]{8,}/g, '[key]')
    .replace(/\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{8,}/g, '[key]')
    .replace(/\bBearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer [token]')
    .replace(/\b(api[_-]?key|token|secret|password)(["']?\s*[:=]\s*["']?)[^\s"',}]{6,}/gi, '$1$2[secret]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/(\/Users|\/home|C:\\\\Users|C:\\Users)[\\/][^\\/\s"']+/g, '$1/[user]');
  const walk = (v: unknown): unknown => typeof v === 'string' ? clean(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v;
  return walk(value) as T;
}
