// The assistant on a small model (plan R11): short instructions and a few tools, and its calls mended.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SMALL_INSTRUCTIONS, SMALL_TOOLS, smallModel } from '@tramme/assistant';
import { callsInText, ChatReader, closestTool, repairJson } from '../src/ai/compat.ts';
import { ServerSession } from '../src/ai/server.ts';
import type { ToolRunner } from '../src/ai/tools.ts';
import { listClaude, unlistClaude } from './claude-listed.ts';

describe('which model is small', () => {
  it('reads the size in its name', () => {
    expect(smallModel('qwen2.5:7b')).toBe(true);
    expect(smallModel('llama3.1:8b-instruct')).toBe(true);
    expect(smallModel('gemma-3-27b-it')).toBe(true);
    expect(smallModel('qwen2.5-coder:32b')).toBe(false);
    expect(smallModel('llama3.3:70b')).toBe(false);
    expect(smallModel('gpt-5')).toBe(false);
    expect(smallModel('gpt-5', 'on')).toBe(true);
    expect(smallModel('qwen2.5:7b', 'off')).toBe(false);
  });
  it('gets short instructions', () => {
    expect(SMALL_INSTRUCTIONS.length).toBeLessThan(3000);
    for (const tool of ['get_document', 'list_nodes', 'propose_changes']) expect(SMALL_INSTRUCTIONS).toContain(tool);
  });
});

describe('a small model\'s calls, mended', () => {
  const known = SMALL_TOOLS;
  it('repairs the arguments', () => {
    expect(repairJson('{"label": "x", "ops": []}')).toEqual({ label: 'x', ops: [] });
    expect(repairJson("```json\n{label: 'Titre', ops: [{op: 'add', path: '/a', value: 1},],}\n```")).toEqual({ label: 'Titre', ops: [{ op: 'add', path: '/a', value: 1 }] });
    expect(repairJson('{"path": "/compositions/main", "deep": True')).toEqual({ path: '/compositions/main', deep: true });
    expect(repairJson('not json at all')).toBe(null);
  });
  it('reads a misspelt name as the tool it means', () => {
    expect(closestTool('propose_changes', known)).toBe('propose_changes');
    expect(closestTool('ProposeChanges', known)).toBe('propose_changes');
    expect(closestTool('propose-changes', known)).toBe('propose_changes');
    expect(closestTool('get_documnt', known)).toBe('get_document');
    expect(closestTool('delete_everything', known)).toBe(null);
  });
  it('takes calls written in the text', () => {
    const text = 'I will read it.\n<tool_call>{"name": "get_document", "arguments": {}}</tool_call>';
    expect(callsInText(text, known).map((c) => [c.name, c.input])).toEqual([['get_document', {}]]);
    expect(callsInText('```json\n{"name": "list_nodes", "arguments": "{\\"query\\": \\"chart\\"}"}\n```', known).map((c) => c.input)).toEqual([{ query: 'chart' }]);
    expect(callsInText('```json\n{"name": "rm_rf", "arguments": {}}\n```', known)).toEqual([]);
  });
  it('mends what the reader gathered', () => {
    const r = new ChatReader();
    r.push({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'propose-changes', arguments: "{label: 'Titre', ops: [" } }] } }] });
    r.push({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '{"op": "remove", "path": "/x"}' } }] }, finish_reason: 'tool_calls' }] });
    const { content, invalid } = r.result(known);
    expect(invalid.size).toBe(0);
    expect(content).toEqual([{ type: 'tool_use', id: 'c1', name: 'propose_changes', input: { label: 'Titre', ops: [{ op: 'remove', path: '/x' }] } }]);
    // without the tools offered, as before: not mended
    const raw = new ChatReader();
    raw.push({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'x', arguments: '{bad' } }] }, finish_reason: 'tool_calls' }] });
    expect(raw.result().invalid.has('c1')).toBe(true);
  });
});

describe('a turn on a small model', () => {
  beforeEach(() => listClaude());
  afterEach(() => { unlistClaude(); vi.unstubAllGlobals(); });
  it('offers only the tools it is given', async () => {
    const sent: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      const body = 'data: {"choices":[{"delta":{"content":"Done."},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
      return new Response(new Blob([body]).stream(), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }));
    const runner = { events: [], run: async () => ({ content: [] }) } as unknown as ToolRunner;
    for await (const _ of new ServerSession().turn('Bonjour', 'local:qwen2.5:7b', SMALL_INSTRUCTIONS, runner, new AbortController().signal, { target: { url: 'http://127.0.0.1:11434/v1' }, only: SMALL_TOOLS })) { /* drained */ }
    expect(sent[0].tools.map((x: any) => x.function.name).sort()).toEqual([...SMALL_TOOLS].sort());
    expect(sent[0].messages[0]).toEqual({ role: 'system', content: SMALL_INSTRUCTIONS });
  });
});

describe('the twenty tasks of the measure', () => {
  it('each reads the start and does not pass before the work', async () => {
    const fs = await import('node:fs'), path = await import('node:path');
    const spec = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../../../bench/small-tasks.json'), 'utf8'));
    expect(spec.tasks).toHaveLength(20);
    expect(new Set(spec.tasks.map((x: { id: string }) => x.id)).size).toBe(20);
    const c = { width: 1280, height: 720, duration: 6, background: '#000000', layers: spec.start.layers, order: spec.start.order };
    for (const task of spec.tasks) {
      const holds = new Function('c', '__answer', `return (${task.expect});`)(structuredClone(c), '');
      expect(!!holds, task.id).toBe(false);
    }
  });
});
