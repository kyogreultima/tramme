// Tramme for other agents (plan R13), end to end: `tramme mcp <folder>` started as an MCP server on stdin and stdout,
// an MCP client opens the project, reads it, changes it (an invalid change refused, the document left as it was),
// checks it, and, where Chrome is found, draws a frame of it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { CHROME } from '../../cli/src/browser.ts';
import { inside, partOf } from '../src/project-mcp.ts';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'tramme-mcp-'));
const doc = {
  schema: 'tramme/1', meta: { title: 'MCP' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'Main', width: 320, height: 180, fps: 30, duration: 2, background: '#101010', layers: {}, order: [] } },
};
fs.writeFileSync(path.join(folder, 'document.tramme.json'), JSON.stringify(doc));
const said = (r: any) => r.content.map((c: any) => c.text).join('\n');

describe('the project server for other agents', () => {
  let client: Client;
  beforeAll(async () => {
    client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(ROOT, 'packages/cli/src/main.ts'), 'mcp'], cwd: ROOT, stderr: 'ignore' }));
  }, 60_000);
  afterAll(async () => { await client?.close(); fs.rmSync(folder, { recursive: true, force: true }); });

  it('keeps to the project folder', () => {
    expect(inside('/p', 'renders/a.png')).toBe('/p/renders/a.png');
    expect(() => inside('/p', '../etc/passwd')).toThrow(/outside the project/);
    expect(partOf({ a: { 'b/c': 1 } }, '/a/b~1c')).toBe(1);
  });

  it('opens, reads, changes, refuses, checks', async () => {
    expect((await client.listTools()).tools.map((x) => x.name).sort()).toEqual(['apply_changes', 'check', 'get_document', 'list_nodes', 'open_project', 'render', 'render_still']);
    expect(said(await client.callTool({ name: 'get_document', arguments: {} }))).toMatch(/no project open/);
    expect(said(await client.callTool({ name: 'open_project', arguments: { folder } }))).toMatch(/the main one "main" 320×180, 2 s, 0 layers/);
    expect(JSON.parse(said(await client.callTool({ name: 'get_document', arguments: { path: '/compositions/main/width' } })))).toBe(320);
    expect(said(await client.callTool({ name: 'list_nodes', arguments: { query: 'shape.rect' } }))).toMatch(/shape\.rect/);
    const add = await client.callTool({ name: 'apply_changes', arguments: { label: 'A title', ops: [
      { op: 'add', path: '/compositions/main/layers/title', value: { type: 'text', transform: { position: [160, 90] }, props: { text: 'Hello', size: 24, color: '#ffffff' } } },
      { op: 'add', path: '/compositions/main/order/-', value: 'title' },
    ] } });
    expect(said(add)).toBe('Applied "A title": 2 operation(s).');
    const wrong = await client.callTool({ name: 'apply_changes', arguments: { label: 'Wrong', ops: [{ op: 'add', path: '/compositions/main/layers/x', value: { type: 'no.such.node' } }, { op: 'add', path: '/compositions/main/order/-', value: 'x' }] } });
    expect(wrong.isError).toBe(true);
    expect(said(wrong)).toMatch(/not applied/);
    expect(Object.keys(JSON.parse(fs.readFileSync(path.join(folder, 'document.tramme.json'), 'utf8')).compositions.main.layers)).toEqual(['title']);
    expect(said(await client.callTool({ name: 'check', arguments: {} }))).toMatch(/warning|note|issue/i);
  }, 120_000);

  it.skipIf(!CHROME)('draws a frame under renders/', async () => {
    const r = await client.callTool({ name: 'render_still', arguments: { t: [1] } });
    expect(r.isError).toBeFalsy();
    const pngs = fs.readdirSync(path.join(folder, 'renders/stills')).filter((f) => f.endsWith('.png'));
    expect(pngs).toHaveLength(1);
  }, 180_000);
});
