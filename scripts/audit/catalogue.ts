// The whole catalogue drawn: every layer, effect and preset of the editor and its packs.
//   node scripts/audit/catalogue.ts sheet   a contact sheet, one tile each, with what is empty or in error
//   node scripts/audit/catalogue.ts fuzz    every setting at its ends, every option, hard texts
//   node scripts/audit/catalogue.ts rules   the same frame drawn after others, at half size, on the processor
// Options: --only fx.   --part 0/4 (parts can run side by side)   --out folder
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { docOf, H, NEEDS, openAuditPage, said, units, W, type Unit } from './units.ts';

const mode = process.argv[2] ?? 'sheet', flag = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? undefined : process.argv[i + 1]; };
const only = flag('only'), [part, parts] = (flag('part') ?? '0/1').split('/').map(Number), out = path.resolve(flag('out') ?? path.join(os.tmpdir(), 'tramme-audit'));
fs.mkdirSync(out, { recursive: true });

const page = await openAuditPage(), { call, pixels } = page;
const gap = (a: Buffer, b: Buffer) => { let sum = 0, big = 0, worst = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; if (d > 40) big++; if (d > worst) worst = d; } return { mean: sum / a.length, big: (100 * big) / a.length, worst }; };

const mine = units.filter((u) => !only || u.name.includes(only)).filter((_, i) => i % parts === part);
let failed = 0;
const report = (u: Unit, what: string) => { failed++; console.log(`${u.kind} ${u.name}${u.pack ? ` (${u.pack})` : ''}: ${what}`); };

if (mode === 'sheet') {
  // a tile each, at 1.6 s; empty: under 0.02 % of the picture differs from the background (or from the picture without the effect)
  const plain = async (d: any) => { await call('open', d, { raster: 'gpu' }); return call('still', 1.6); };
  const void0 = await pixels((await plain(docOf({ kind: 'preset', name: '-', def: { layer: { type: 'group', children: [] } } }))).url), bare = await pixels((await plain(docOf({ kind: 'preset', name: '-', def: {} }))).url);
  const tiles: any[] = [], cols = 6, tw = 320, th = 180;
  for (const [k, u] of mine.entries()) {
    let note = '', tile: Buffer | null = null;
    try {
      const r = await plain(docOf(u)), px = await pixels(r.url), g = gap(px, u.kind === 'node' || u.def.layer ? void0 : bare);
      tile = await sharp(px, { raw: { width: W, height: H, channels: 3 } }).resize(tw, th).png().toBuffer();
      note = r.errors.length ? r.errors.join(' / ') : g.worst < 12 ? 'nothing to see' : '';
    } catch (e) { note = said(e); }
    if (note) report(u, note);
    const left = (k % cols) * (tw + 4), top = Math.floor(k / cols) * (th + 24);
    if (tile) tiles.push({ input: tile, left, top });
    tiles.push({ input: Buffer.from(`<svg width="${tw}" height="20"><text x="4" y="14" font-size="12" fill="${note ? '#ff7a6b' : '#fff'}" font-family="sans-serif">${`${u.name} ${note}`.replace(/[<&]/g, ' ').slice(0, 52)}</text></svg>`), left, top: top + th });
  }
  const file = path.join(out, `catalogue-${part}.jpg`);
  await sharp({ create: { width: cols * (tw + 4), height: Math.max(1, Math.ceil(mine.length / cols)) * (th + 24), channels: 3, background: '#333' } }).composite(tiles).jpeg({ quality: 86 }).toFile(file);
  console.log(`${mine.length} drawn, ${file}`);
}

if (mode === 'fuzz') {
  const LONG = 'Le renard brun saute par-dessus le chien paresseux et recommence pour voir si le texte tient '.repeat(3);
  const values = (d: any): [string, unknown][] => {
    const v: [string, unknown][] = d.nullable ? [['null', null]] : [];
    if (d.type === 'number') { const a = Math.abs(d.default) || 30, lo = d.min ?? -3 * a, hi = d.max ?? 6 * a; v.push(['min', lo], ['max', hi], ['zero', Math.max(lo, 0)]); if (d.animatable !== false) v.push(['animated', { $k: [{ t: 0, v: lo }, { t: 3, v: hi }] }]); }
    else if (d.type === 'vec2') v.push(['0,0', [0, 0]], ['big', [3000, 2000]], ['negative', [-50, -30]]);
    else if (d.type === 'string' || d.type === 'text') v.push(['empty', ''], ['long', LONG], ['lines', 'un\ndeux\n\nquatre'], ['hard', '👩‍👩‍👧 مرحبا नमस्ते e\u0301'], ['marks', '<a href="x">&amp; "q" \\ {} $1 %']);
    else if (d.type === 'enum') for (const o of d.options ?? []) v.push([String(o), o]);
    else if (d.type === 'bool') v.push(['true', true], ['false', false]);
    else if (d.type === 'color' || d.type === 'paint') v.push(['clear', 'rgba(0,0,0,0)'], ['token', '@accent']);
    else if (d.type === 'json') v.push(['empty', Array.isArray(d.default) ? [] : {}]);
    return v;
  };
  let cases = 0;
  for (const u of mine.filter((x) => x.kind !== 'preset' && !NEEDS.has(x.name))) {
    const list: [string, Record<string, unknown>][] = [['default', {}]], found = new Map<string, string[]>();
    for (const [k, d] of Object.entries<any>(u.def.props)) for (const [n, v] of values(d)) list.push([`${k}=${n}`, { [k]: v }]);
    for (const [n, props] of list) {
      cases++;
      let msgs: string[] = [];
      try { await call('open', docOf(u, props), { raster: 'gpu' }); for (const t of [0, 0.7, 1.9]) msgs.push(...(await call('still', t)).errors); } catch (e) { msgs = [said(e)]; }
      for (const m of new Set(msgs)) found.set(m, [...(found.get(m) ?? []), n]);
    }
    for (const [m, n] of found) report(u, `${m}  <= ${n.slice(0, 6).join(', ')}${n.length > 6 ? ` … (${n.length})` : ''}`);
  }
  console.log(`${cases} cases`);
}

if (mode === 'rules') {
  const at = 1.6;
  for (const u of mine.filter((x) => !NEEDS.has(x.name))) {
    try {
      const d = docOf(u), shot = async (opts: any, w = W, h = H) => { await call('open', d, opts); return pixels((await call('still', at)).url, w, h); };
      const first = await shot({ raster: 'gpu' });
      for (const t of [3.1, 0.2, 2.4]) await call('still', t);
      const again = gap(first, await pixels((await call('still', at)).url)), cpu = gap(first, await shot({ raster: 'cpu' }));
      const small = await sharp(first, { raw: { width: W, height: H, channels: 3 } }).resize(W / 2, H / 2).raw().toBuffer(), half = gap(small, await shot({ raster: 'gpu', scale: 0.5 }, W / 2, H / 2));
      if (again.worst > 2) report(u, `not the same picture after others: mean ${again.mean.toFixed(2)}, worst ${again.worst}`);
      if (cpu.mean > 1.2 || cpu.big > 0.8) report(u, `the processor and the graphics card differ: mean ${cpu.mean.toFixed(2)}, ${cpu.big.toFixed(1)} % of large gaps`);
      if (half.mean > 2.2 || half.big > 1.2) report(u, `another look at half size: mean ${half.mean.toFixed(2)}, ${half.big.toFixed(1)} % of large gaps`);
    } catch (e) { report(u, said(e)); }
  }
}

await page.close();
console.log(`${mode}: ${mine.length} of ${units.length}, ${failed} to look at`);
process.exit(failed ? 1 : 0);
