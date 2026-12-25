// A real turn made into a recording (plan E16, scripts/assistant/record-turn.ts): from a transcript of
// Claude Code, the calls of Tramme's tools with their answers, the document and the proposal, with no
// key, address or home folder left in it.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { scrub, type Turn } from './turns/replay.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');

describe('a recording from a transcript', () => {
  it('keeps the tool calls and their answers, the document and the proposal', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-record-'));
    const name = `record-test-${process.pid}`;
    const out = path.join(dir, `${name}.json`);
    try {
      const lines = [
        { type: 'user', message: { role: 'user', content: 'Un titre, merci (awa@example.com)' } },
        { type: 'assistant', message: { content: [{ type: 'text', text: 'Je regarde.' }, { type: 'tool_use', id: 'a', name: 'mcp__tramme__get_document', input: { path: '/compositions/main/duration' } }, { type: 'tool_use', id: 'b', name: 'Bash', input: { command: 'ls' } }] } },
        { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: [{ type: 'text', text: '6' }] }, { type: 'tool_result', tool_use_id: 'b', content: 'files' }] } },
        { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'c', name: 'mcp__tramme__read_file', input: { path: '/home/kyogre/secret.txt', key: 'sk-ant-abcdefghijklmnop' } }] } },
        { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'c', is_error: true, content: 'not a project file: /home/kyogre/secret.txt' }] } },
      ];
      fs.writeFileSync(path.join(dir, 't.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
      fs.writeFileSync(path.join(dir, 'doc.json'), JSON.stringify(newProject({ name: 'R', width: 64, height: 64, fps: 30, duration: 6 }).doc));
      fs.writeFileSync(path.join(dir, 'chat.json'), JSON.stringify([{ id: 'x', role: 'assistant', proposal: { id: 'p', label: 'Titre', count: 1, status: 'pending', lines: [], ops: [{ op: 'replace', path: '/compositions/main/duration', value: 4 }] } }]));
      const r = spawnSync(process.execPath, ['scripts/assistant/record-turn.ts', path.join(dir, 't.jsonl'), path.join(dir, 'doc.json'), path.join(dir, 'chat.json'), name, '--out', out], { cwd: ROOT, encoding: 'utf8' });
      expect(r.stderr).toBe('');
      const turn = JSON.parse(fs.readFileSync(out, 'utf8')) as Turn;
      expect(turn.source).toBe('recorded');
      expect(turn.prompt).toBe('Un titre, merci ([email])');
      expect(turn.calls.map((c) => [c.tool, c.result.text, !!c.result.isError])).toEqual([['get_document', '6', false], ['read_file', 'not a project file: /home/[user]/secret.txt', true]]);
      expect(JSON.stringify(turn)).not.toMatch(/sk-ant-|kyogre|example\.com/);
      expect(turn.ops).toEqual([{ op: 'replace', path: '/compositions/main/duration', value: 4 }]);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  it('takes out keys, tokens, addresses and home folders', () => {
    expect(scrub({ a: 'Bearer abcdefghijkl', b: ['token: 1234567890abc', 'C:\\Users\\aziz\\x'], c: 'sk_live_abcdefghijk' })).toEqual({ a: 'Bearer [token]', b: ['token: [secret]', 'C:\\Users/[user]\\x'], c: '[key]' });
  });
});
