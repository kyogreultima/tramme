// Tramme for other agents (plan R13): an MCP server on stdin and stdout that opens a project folder, reads it,
// changes it, checks it and renders it, with the editor's limits. A change is a JSON Patch the editor would take:
// applied to the document, validated against the vocabulary (the project's plugins included), written only when
// valid. Checking and rendering go through the command line (`tramme check`, `still`, `render`), which never runs
// a project's code outside the browser's sandbox. Nothing leaves the project's folder: a path that points out of it
// is refused, and no file is written but the document and the renders asked for, under renders/.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { applyOps, type Op, type TrammeDoc } from '@tramme/core';
import { z } from 'zod';

export interface ProjectMcpOptions {
  /** the project folder opened at start (open_project changes it) */
  folder?: string;
  /** how to run the command line: the program and its first arguments (node and main.ts) */
  cli: string[];
}

const DOCUMENT = 'document.tramme.json';
/** the most a tool answers in text, so a film's whole document never floods the agent */
const MOST = 60_000;
const text = (t: string, isError = false) => ({ content: [{ type: 'text' as const, text: t.length > MOST ? `${t.slice(0, MOST)}\n… (cut at ${MOST} characters: read a part with get_document { path })` : t }], ...(isError ? { isError: true } : {}) });

/** a path inside the folder, or an error: nothing out of the project is read or written */
export function inside(folder: string, rel: string): string {
  const full = path.resolve(folder, rel);
  if (full !== folder && !full.startsWith(folder + path.sep)) throw new Error(`${rel} is outside the project`);
  return full;
}

/** the part of a document a JSON Pointer names */
export function partOf(doc: unknown, pointer: string): unknown {
  if (!pointer || pointer === '/') return doc;
  let v: unknown = doc;
  for (const raw of pointer.split('/').slice(1)) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (v === null || typeof v !== 'object' || !(key in (v as Record<string, unknown>))) throw new Error(`nothing at ${pointer}`);
    v = (v as Record<string, unknown>)[key];
  }
  return v;
}

/** the command line run on the project: what it printed, and whether it succeeded */
export function runCli(cli: string[], args: string[], cwd: string, timeoutMs = 10 * 60_000): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(cli[0], [...cli.slice(1), ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (b) => { out += b; });
    child.stderr.on('data', (b) => { out += b; });
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, out: out.trim() }); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, out: e.message }); });
  });
}

/** the server, its tools over the folder; `serve` connects it to stdin and stdout */
export function projectMcp(opts: ProjectMcpOptions) {
  let folder = opts.folder ? path.resolve(opts.folder) : '';
  const need = () => { if (!folder) throw new Error('no project open: call open_project { folder } first'); return folder; };
  const docFile = () => path.join(need(), DOCUMENT);
  const read = (): TrammeDoc => JSON.parse(fs.readFileSync(docFile(), 'utf8'));
  const cli = (args: string[]) => runCli(opts.cli, args, need());
  const tool = <S extends z.ZodRawShape>(name: string, description: string, shape: S, run: (input: z.infer<z.ZodObject<S>>) => Promise<ReturnType<typeof text>>) =>
    server.registerTool(name, { description, inputSchema: shape }, (async (input: z.infer<z.ZodObject<S>>) => { try { return await run(input); } catch (e) { return text((e as Error).message, true); } }) as never);
  const server = new McpServer({ name: 'tramme-project', version: '1.0.0' });

  tool('open_project', 'Opens a Tramme project folder (the one holding document.tramme.json); the other tools work on it.', { folder: z.string() }, async ({ folder: f }) => {
    const full = path.resolve(f);
    if (!fs.existsSync(path.join(full, DOCUMENT))) throw new Error(`${f} holds no ${DOCUMENT}`);
    folder = full;
    const d = read(), c = d.compositions[d.root];
    return text(`Opened ${path.basename(full)}: ${Object.keys(d.compositions).length} composition(s), the main one "${d.root}" ${c?.width}×${c?.height}, ${c?.duration} s, ${Object.keys(c?.layers ?? {}).length} layers.`);
  });
  tool('get_document', 'The document (JSON), or the part a JSON Pointer names (e.g. /compositions/main/layers/title).', { path: z.string().optional() }, async ({ path: p }) => text(JSON.stringify(partOf(read(), p ?? ''), null, 1)));
  tool('list_nodes', 'The vocabulary of the project: node and effect types with their properties (plugins included). With query, only the lines that name it.', { query: z.string().optional() }, async ({ query }) => {
    const r = await cli(['nodes', docFile()]);
    if (!r.ok) throw new Error(r.out);
    const lines = r.out.split('\n');
    return text(query ? lines.filter((l) => l.toLowerCase().includes(query.toLowerCase())).join('\n') || `nothing names "${query}"` : r.out);
  });
  tool('apply_changes', 'Changes the document with JSON Patch operations (RFC 6902) on JSON Pointer paths, as the editor does: applied, validated, written only when valid. A label says what the change is.', {
    label: z.string(), ops: z.array(z.object({ op: z.enum(['add', 'remove', 'replace', 'move', 'copy', 'test']), path: z.string(), value: z.unknown().optional(), from: z.string().optional() }).passthrough()).min(1),
  }, async ({ label, ops }) => {
    const before = fs.readFileSync(docFile(), 'utf8');
    const next = applyOps(JSON.parse(before), ops as Op[]).doc;
    fs.writeFileSync(docFile(), JSON.stringify(next, null, 2));
    const checked = await cli(['validate', docFile()]);
    if (!checked.ok) { fs.writeFileSync(docFile(), before); throw new Error(`not applied, the document would not be valid:\n${checked.out}`); }
    return text(`Applied "${label}": ${ops.length} operation(s).`);
  });
  tool('check', 'The quality checks of a composition (readability, safe zone, timing, motion, the defects of the bench), folded by cause.', { comp: z.string().optional() }, async ({ comp }) => {
    const r = await cli(['check', docFile(), ...(comp ? ['--comp', comp] : [])]);
    return text(r.out || (r.ok ? 'no issue' : 'the check failed'), !r.ok && !r.out);
  });
  tool('render_still', 'Draws frames of the composition to PNG files under renders/ of the project; answers their paths.', { t: z.array(z.number().min(0)).min(1).max(12) }, async ({ t: times }) => {
    const out = inside(need(), 'renders/stills');
    const r = await cli(['still', docFile(), '--t', times.join(','), '--out', out]);
    if (!r.ok) throw new Error(r.out);
    return text(r.out);
  });
  tool('render', 'Renders the composition to a film under renders/ of the project (mp4, webm, mov, gif); answers its path and what it took.', { format: z.enum(['mp4', 'webm', 'mov', 'gif']).optional(), name: z.string().regex(/^[\w-]{1,60}$/).optional() }, async ({ format = 'mp4', name = 'film' }) => {
    const out = inside(need(), `renders/${name}.${format}`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const r = await cli(['render', docFile(), '--format', format, '--out', out]);
    if (!r.ok) throw new Error(r.out);
    return text(r.out);
  });
  return { server, serve: async () => { await server.connect(new StdioServerTransport()); } };
}
