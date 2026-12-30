// @vitest-environment happy-dom
// When a turn fails (plan R7), with a fake provider: a key refused, a quota reached, the network cut, a provider
// down, an answer cut, a tool failing three times; each told in three sentences (what happened, what is kept, what
// to do), the provider's words after them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerSession } from '../src/ai/server.ts';
import type { ToolRunner } from '../src/ai/tools.ts';
import { cutByClosing, failureAction, failureKind, failureText, turnRunning } from '../src/ai/failure-text.ts';
import { listClaude, unlistClaude } from './claude-listed.ts';

function sse(events: object[]): Response {
  const text = events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
  return new Response(new Blob([text]).stream(), { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
const call = (id: string) => sse([
  { type: 'message_start', message: { id: 'm', role: 'assistant', content: [] } },
  { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id, name: 'evaluate', input: {} } },
  { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"address":"x.opacity"}' } },
  { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'tool_use' } }, { type: 'message_stop' },
]);
const cut = () => sse([
  { type: 'message_start', message: { id: 'm', role: 'assistant', content: [] } },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Here is the plan, first' } },
  { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'max_tokens' } }, { type: 'message_stop' },
]);
const refused = (status: number, message: string) => () => new Response(JSON.stringify({ type: 'error', error: { type: 'error', message } }), { status });

/** the provider answers these, in turn; then what the turn ended on: its error, or what it threw */
async function failing(...answers: (() => Response)[]): Promise<string> {
  vi.stubGlobal('fetch', vi.fn(async () => { const next = answers.shift(); if (!next) throw new TypeError('Failed to fetch'); return next(); }));
  const runner = { events: [], run: async () => ({ content: [{ type: 'text', text: 'no layer x' }], isError: true }) } as unknown as ToolRunner;
  try {
    for await (const ev of new ServerSession().turn('Make it brighter', 'claude-opus-5-5', 'system', runner, new AbortController().signal)) if (ev.type === 'error') return ev.message;
    return '';
  } catch (e) { return (e as Error).message; }
}
const sentences = (text: string) => text.split('\n\n')[0].split(/(?<=[.!?])\s+/).filter(Boolean);

beforeEach(() => { listClaude(); vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 }); });
afterEach(() => { unlistClaude(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('a turn that fails', () => {
  it('tells a key refused', async () => {
    const m = await failing(refused(401, 'invalid x-api-key'));
    expect(failureKind(m)).toBe('key');
    const text = failureText(m, { proposal: false, queued: 0 });
    expect(sentences(text)).toHaveLength(3);
    expect(text).toMatch(/Settings › Assistant/);
    expect(text).toMatch(/invalid x-api-key/);
  });
  it('tells a quota reached', async () => {
    const m = await failing(refused(400, 'Your credit balance is too low to access the Anthropic API.'));
    expect(failureKind(m)).toBe('quota');
    expect(failureAction(failureKind(m))).toBe('again');
  });
  it('tells the network cut', async () => {
    const m = await failing();
    expect(failureKind(m)).toBe('network');
    expect(failureText(m, { proposal: true, queued: 0 })).toMatch(/waiting proposal is kept/);
  }, 30_000);
  it('tells a provider down', async () => {
    const down = refused(529, 'Overloaded');
    const m = await failing(down, down, down, down);
    expect(failureKind(m)).toBe('down');
    expect(failureText(m, { proposal: false, queued: 2 })).toMatch(/2 waiting messages/);
  }, 30_000);
  it('tells an answer cut, and offers to go on', async () => {
    const m = await failing(cut);
    expect(failureKind(m)).toBe('cut');
    expect(failureAction('cut')).toBe('goOn');
  });
  it('stops a tool failing three times', async () => {
    const m = await failing(() => call('a'), () => call('b'), () => call('c'), () => call('d'));
    expect(failureKind(m)).toBe('tool');
    const text = failureText(m, { proposal: false, queued: 0 });
    expect(sentences(text)).toHaveLength(3);
    expect(text).toMatch(/evaluate failed three times/);
    expect(failureAction('tool')).toBe(null);
  });
  it('offers again a turn cut by the page closing, once', () => {
    const ended = turnRunning('p1', 'c1', 'Make it brighter');
    // the same page still running it: not cut
    expect(cutByClosing('p1', 'c1')).toBe(null);
    vi.advanceTimersByTime(0);
    const r = JSON.parse(localStorage.getItem('tramme.turn')!); localStorage.setItem('tramme.turn', JSON.stringify({ ...r, at: Date.now() - 60_000 }));
    expect(cutByClosing('p1', 'other')).toBe(null);
    expect(cutByClosing('p1', 'c1')).toBe('Make it brighter');
    expect(cutByClosing('p1', 'c1')).toBe(null);
    ended();
  });
});
