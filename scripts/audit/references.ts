// The reference pictures: every layer, effect and preset of the catalogue, every transition at
// its middle and three frames of each example, at 320 × 180, kept as lossless WebP in
// packages/cli/test/references/ and drawn again by packages/cli/test/references.test.ts.
//   node scripts/audit/references.ts accept [--only fx.] [--add]   draw them again and keep them (pnpm audit:accept),
//                                                          with a sheet of what changed, before and after
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { pictureDiff, pictureSsim, type Pixels } from '../../packages/core/src/index.ts';
import { BG, docOf, NEEDS, openAuditPage, timeOf, TRANSITIONS, transitionDoc, units, type AuditPage } from './units.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
export const REFERENCES = path.join(ROOT, 'packages/cli/test/references');
export const RW = 320, RH = 180;
/** two pictures are the same when their structure is (SSIM) and almost no pixel is far off: a graphics card and the processor's engine do not give the same last bits */
export const SAME = { ssim: 0.985, off: 0.005, far: 24 };

export interface Case { name: string; what: string; t: number; doc: () => any; base?: string }

const file = (s: string) => s.replace(/[^a-zA-Z0-9.-]+/g, '-');

/** everything a reference can be made of, by name */
export function cases(): Case[] {
  const list: Case[] = [];
  for (const u of units) {
    if (NEEDS.has(u.name)) continue;
    list.push({ name: file(`${u.kind}-${u.name}`), what: `${u.kind} ${u.name}${u.pack ? ` (${u.pack})` : ''}`, t: timeOf(u), doc: () => docOf(u) });
  }
  for (const kind of TRANSITIONS) list.push({ name: file(`transition-${kind}`), what: `transition ${kind}, at its middle`, t: 1.5, doc: () => transitionDoc(kind) });
  for (const ex of fs.readdirSync(path.join(ROOT, 'examples')).sort()) {
    const docFile = path.join(ROOT, 'examples', ex, 'document.tramme.json');
    if (!fs.existsSync(docFile)) continue;
    const doc = JSON.parse(fs.readFileSync(docFile, 'utf8')), d = doc.compositions[doc.root].duration;
    for (const k of [0.2, 0.5, 0.8]) list.push({ name: file(`example-${ex}-${k * 10}`), what: `example ${ex} at ${(d * k).toFixed(2)} s`, t: Math.round(d * k * 30) / 30, doc: () => JSON.parse(fs.readFileSync(docFile, 'utf8')), base: `/examples/${ex}/document.tramme.json` });
  }
  return list;
}

/** the names kept as references (index.json): what draws something */
export const kept = (): string[] => JSON.parse(fs.readFileSync(path.join(REFERENCES, 'index.json'), 'utf8'));

/** a case drawn, as RGBA at the size of the references, with what the page said */
export async function draw(page: AuditPage, c: Case): Promise<{ pixels: Pixels; errors: string[] }> {
  const doc = c.doc(), comp = doc.compositions[doc.root];
  // the examples at a third of their size (their films are 1080p): the reference is smaller still
  await page.call('open', doc, { raster: 'gpu', ...(c.base ? { base: c.base, scale: Math.min(1, (RW * 2) / comp.width) } : {}) });
  const r = await page.call('still', c.t);
  const raw = await sharp(Buffer.from(r.url.split(',')[1], 'base64')).flatten({ background: BG }).resize(RW, RH, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
  return { pixels: { data: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.length), width: RW, height: RH }, errors: r.errors };
}

/** a reference read back */
export async function readReference(name: string): Promise<Pixels> {
  const raw = await sharp(path.join(REFERENCES, `${name}.webp`)).ensureAlpha().raw().toBuffer();
  return { data: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.length), width: RW, height: RH };
}

/** how far a drawing is from its reference */
export function measure(expected: Pixels, got: Pixels) {
  const d = pictureDiff(expected, got, { threshold: SAME.far, diff: true });
  const ssim = pictureSsim(expected, got);
  return { ssim, off: d.over, same: ssim > SAME.ssim && d.over < SAME.off, diff: d.image! };
}

export const webp = (p: Pixels) => sharp(Buffer.from(p.data.buffer, p.data.byteOffset, p.data.length), { raw: { width: p.width, height: p.height, channels: 4 } }).removeAlpha().webp({ lossless: true, effort: 6 }).toBuffer();
export const png = (p: Pixels | Uint8ClampedArray) => { const q = 'data' in p ? p.data : p; return sharp(Buffer.from(q.buffer, q.byteOffset, q.length), { raw: { width: RW, height: RH, channels: 4 } }).png().toBuffer(); };

/** keep the drawings as the references, and a sheet of what changed */
async function accept(only?: string) {
  fs.mkdirSync(REFERENCES, { recursive: true });
  const before = fs.existsSync(path.join(REFERENCES, 'index.json')) ? new Set(kept()) : new Set<string>();
  const page = await openAuditPage(), names: string[] = [], changed: { name: string; was?: Buffer; now: Buffer }[] = [];
  const empty = (p: Pixels) => { let worst = 0; const bg = [0x0e, 0x0f, 0x12]; for (let i = 0; i < p.data.length; i += 4) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(p.data[i + c] - bg[c])); return worst < 12; };
  try {
    for (const c of cases()) {
      if (only && !c.name.includes(only)) { if (before.has(c.name)) names.push(c.name); continue; }
      // with --only, the references kept are drawn again; a new one is made only with --add (the set stays chosen)
      if (only && !before.has(c.name) && !process.argv.includes('--add')) continue;
      let drawn: Awaited<ReturnType<typeof draw>>;
      try { drawn = await draw(page, c); } catch (e) { console.log(`${c.what}: ${(e as Error).message.split('\n')[0]}`); continue; }
      const { pixels, errors } = drawn;
      // nothing drawn, or an error: no reference (the sheet of `pnpm audit:sheet` says why)
      if (errors.length || empty(pixels)) { if (errors.length) console.log(`${c.what}: ${errors.join(' / ')}`); continue; }
      const target = path.join(REFERENCES, `${c.name}.webp`);
      const was = fs.existsSync(target) ? await readReference(c.name) : null;
      if (!was || !measure(was, pixels).same) changed.push({ name: c.name, was: was ? await png(was) : undefined, now: await png(pixels) });
      fs.writeFileSync(target, await webp(pixels));
      names.push(c.name);
    }
  } finally { await page.close(); }
  for (const f of fs.readdirSync(REFERENCES)) if (f.endsWith('.webp') && !names.includes(f.slice(0, -5))) fs.rmSync(path.join(REFERENCES, f));
  fs.writeFileSync(path.join(REFERENCES, 'index.json'), JSON.stringify(names.sort(), null, 1) + '\n');
  const size = fs.readdirSync(REFERENCES).reduce((n, f) => n + fs.statSync(path.join(REFERENCES, f)).size, 0);
  console.log(`${names.length} references, ${(size / 1e6).toFixed(2)} MB, ${changed.length} new or changed`);
  if (changed.length) {
    const sheet = path.join(os.tmpdir(), 'tramme-references-accepted.jpg'), tiles: any[] = [];
    for (const [k, c] of changed.entries()) {
      const top = k * (RH + 24);
      if (c.was) tiles.push({ input: c.was, left: 0, top });
      tiles.push({ input: c.now, left: RW + 4, top });
      tiles.push({ input: Buffer.from(`<svg width="${2 * RW + 4}" height="20"><text x="4" y="14" font-size="12" fill="#fff" font-family="sans-serif">${c.name.replace(/[<&]/g, ' ')}: ${c.was ? 'before, after' : 'new'}</text></svg>`), left: 0, top: top + RH });
    }
    await sharp({ create: { width: 2 * RW + 4, height: changed.length * (RH + 24), channels: 3, background: '#333' } }).composite(tiles).jpeg({ quality: 86 }).toFile(sheet);
    console.log(`before and after: ${sheet}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--only');
  if (process.argv[2] !== 'accept') { console.log('usage: node scripts/audit/references.ts accept [--only name]'); process.exit(1); }
  await accept(i < 0 ? undefined : process.argv[i + 1]);
}
