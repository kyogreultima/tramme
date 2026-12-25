// A real turn of the assistant made into a recording (plan E16), from the transcript Claude Code
// keeps of it (a bench run leaves them in out/bench/<series>/<brief>-<n>/): each call of one of
// Tramme's tools (mcp__tramme__*) with its input and what it answered, the document the turn began
// on, and the proposal it ended on (from the conversation the editor saved). Keys, tokens, addresses
// and home folders are taken out. apps/editor/test/assistant-replay.test.ts plays it again.
//   node scripts/assistant/record-turn.ts <transcript.jsonl> <document at the start> <conversation .json> <name> [--prompt "..."] [--out file]

import fs from 'node:fs';
import path from 'node:path';
import { scrub, type Turn, type TurnCall } from '../../apps/editor/test/turns/replay.ts';

const [transcript, docFile, chatFile, name] = process.argv.slice(2);
if (!transcript || !docFile || !chatFile || !name) throw new Error('usage: record-turn.ts <transcript.jsonl> <document> <conversation .json> <name> [--prompt "..."]');
const i = process.argv.indexOf('--prompt');

const uses = new Map<string, { tool: string; input: Record<string, unknown> }>();
const calls: TurnCall[] = [];
let prompt = i > 0 ? process.argv[i + 1] : '';
for (const line of fs.readFileSync(transcript, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const entry = JSON.parse(line);
  const content = entry.message?.content;
  if (!Array.isArray(content)) { if (!prompt && entry.type === 'user' && typeof content === 'string') prompt = content; continue; }
  for (const block of content) {
    if (block.type === 'tool_use' && typeof block.name === 'string' && block.name.startsWith('mcp__tramme__')) uses.set(block.id, { tool: block.name.slice('mcp__tramme__'.length), input: block.input ?? {} });
    if (block.type === 'tool_result' && uses.has(block.tool_use_id)) {
      const use = uses.get(block.tool_use_id)!;
      const text = typeof block.content === 'string' ? block.content : (block.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('\n');
      calls.push({ ...use, result: { text, ...(block.is_error ? { isError: true } : {}) } });
    }
  }
}
const chat = JSON.parse(fs.readFileSync(chatFile, 'utf8'));
const items: { proposal?: { ops?: unknown[] } }[] = Array.isArray(chat) ? chat : chat.items ?? [];
const ops = items.map((x) => x.proposal?.ops).filter(Boolean).at(-1) ?? [];
const turn = scrub<Turn>({ name, source: 'recorded', prompt, doc: JSON.parse(fs.readFileSync(docFile, 'utf8')), calls, ops: ops as Turn['ops'] });
const o = process.argv.indexOf('--out');
const out = o > 0 ? path.resolve(process.argv[o + 1]) : path.join(import.meta.dirname, '../../apps/editor/test/turns', `${name}.json`);
fs.writeFileSync(out, JSON.stringify(turn, null, 1) + '\n');
console.log(`${path.relative(process.cwd(), out)}: ${calls.length} calls, a proposal of ${ops.length} operations`);
