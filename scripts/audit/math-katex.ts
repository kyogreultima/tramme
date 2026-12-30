// The math pack's layout set beside KaTeX's (MIT, a dev dependency only), formula by formula (plan P10.5): the
// width of each, and where each symbol both draw stands, in ems from the formula's first symbol. KaTeX lays out in
// display style, as the pack does (limits above and below, full-size fractions). The symbols are matched in reading
// order by what they are (the pack's italic x is KaTeX's x), in each one's em (KaTeX sets its type at 1.21 times the
// page's); what one draws as a picture (KaTeX's radical, its
// fraction bars) is left out of the positions and counts only in the widths.
//   node scripts/audit/math-katex.ts [--json out.json] [--sheet out.png] [--only sum] [--debug]
import fs from 'node:fs';
import path from 'node:path';
import { launch } from '../../packages/cli/src/browser.ts';
import { layout, parseTex } from '../../plugins/math.js';

const ROOT = path.resolve(import.meta.dirname, '../..');

/** sixty formulas the pack's subset writes, of every kind it reads */
export const FORMULAS: string[] = [
  'a^2 + b^2 = c^2', 'E = mc^2', 'x + y = z', 'a - b', 'f(x) = 2x + 1', 'y = ax^2 + bx + c', 'x_1 + x_2', 'x_i^2', 'a \\cdot b', 'a \\times b',
  '\\frac{a}{b}', '\\frac{1}{2}', '\\frac{x + 1}{x - 1}', '\\frac{a}{b} + \\frac{c}{d}', '\\frac{dy}{dx}', '\\frac{\\pi}{4}', 'x = \\frac{-b}{2a}', '\\frac{1}{x^2}', '2^{n+1}', 'e^{i\\pi} + 1 = 0',
  '\\sqrt{2}', '\\sqrt{x + 1}', '\\sqrt{a^2 + b^2}', 'c = \\sqrt{a^2 + b^2}', '\\sum_{i=1}^{n} i', '\\sum_{k=0}^{n} x_k', '\\int_{0}^{1} x dx', '\\int_{a}^{b} f(x) dx', '\\alpha + \\beta = \\gamma', '\\Delta x',
  '\\sin \\theta', '\\lambda \\mu', '\\pi r^2', '2 \\pi r', '\\Omega', 'a \\le b', 'x \\ge 0', 'a \\ne b', 'x \\approx 3.14', 'n \\to \\infty',
  'x \\in \\mathbb{R}', 'n \\in \\mathbb{N}', '\\text{area} = l w', '\\pm 1', 'a \\pm b', '(a + b)^2', 'a^2 + 2ab + b^2', '(x - 1)(x + 1)', 'x^2 - 1', 'f(x) = x^3',
  '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', '\\begin{bmatrix} 1 & 0 \\\\ 0 & 1 \\end{bmatrix}', '\\vec{v}', '\\vec{F} = m \\vec{a}', 'y_n = y_{n-1} + 1', '\\partial f', '\\nabla f', '3x + 2 = 11', 'x = 3', 'a_{n} = a_1 + (n-1)r',
];

/** what a placed glyph is, as KaTeX writes it: the pack's math italic back to its letter */
const letterOf = (g: { glyph: string; id: string }) => g.id.split('#')[0];

interface Box { ch: string; x: number; y: number }
export interface Row { tex: string; width: [number, number]; ratio: number; dx: number; dy: number; matched: number; of: number }

/** the longest run of symbols the two share, in order (a dynamic programme on the two strings) */
function pairUp(a: Box[], b: Box[]): [Box, Box][] {
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i].ch === b[j].ch ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: [Box, Box][] = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i].ch === b[j].ch) { out.push([a[i], b[j]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  return out;
}

/** the pack's symbols: each one's middle across its advance, and the middle of its font box up and down, in ems */
function ours(tex: string, glyphs: any): { boxes: Box[]; width: number; laid: any } {
  const size = 100, laid = layout(parseTex(tex), size, glyphs), up = glyphs.upem || 1000;
  const boxes = laid.placed.filter((g: any) => !g.rule && !g.stretch).map((g: any) => {
    const def = glyphs.glyphs[g.glyph], rel = (g.scale * up) / size;
    return { ch: letterOf(g), x: (g.x + (def.adv * g.scale) / 2) / size, y: (g.y - 0.25 * size * rel) / size };
  });
  return { boxes, width: laid.width / size, laid };
}

/** a placed glyph as SVG path data, for the sheet */
function svgOf(laid: any, glyphs: any, size: number): string {
  const parts: string[] = [];
  for (const g of laid.placed) {
    if (g.rule) { parts.push(`<rect x="${g.x}" y="${g.y - size * 0.03}" width="${g.rule}" height="${Math.max(1.5, size * 0.055)}"/>`); continue; }
    const def = glyphs.glyphs[g.glyph];
    if (!def) continue;
    const d = def.v.map((c: any) => {
      const v = c.v, n = v.length, seg = (a: number, b: number) => { const o = c.o?.[a] ?? [0, 0], i = c.i?.[b] ?? [0, 0]; return `C${v[a][0] + o[0]} ${v[a][1] + o[1]} ${v[b][0] + i[0]} ${v[b][1] + i[1]} ${v[b][0]} ${v[b][1]}`; };
      let s = `M${v[0][0]} ${v[0][1]}`;
      for (let k = 0; k < n - 1; k++) s += seg(k, k + 1);
      return c.closed ? `${s}${seg(n - 1, 0)}Z` : s;
    }).join('');
    const mid = ((def.bounds[1] + def.bounds[3]) / 2) * g.scale;
    const stretch = g.stretch && g.stretch !== 1 ? `translate(0 ${mid}) scale(1 ${g.stretch}) translate(0 ${-mid}) ` : '';
    parts.push(`<path transform="translate(${g.x} ${g.y}) ${stretch}scale(${g.scale} ${-g.scale})" d="${d}"/>`);
  }
  return parts.join('');
}

/** both layouts of every formula, compared; with a sheet of both side by side when asked */
export async function compareWithKatex(formulas = FORMULAS, sheet?: string, debug = false): Promise<{ rows: Row[]; mean: { ratio: number; dx: number; dy: number } }> {
  const glyphs = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/math/glyphs.json'), 'utf8'));
  const katexDir = path.join(ROOT, 'node_modules/katex/dist');
  const html = path.join(fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'math-katex-')), 'page.html');
  fs.writeFileSync(html, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="file://${katexDir}/katex.min.css"><script src="file://${katexDir}/katex.min.js"></script>
<style>body{margin:24px;font:14px sans-serif;background:#fff} td{padding:8px 20px;vertical-align:middle;border-bottom:1px solid #ddd} .k{font-size:39.67px}</style><table id="t"></table>`);
  const { browser, page } = await launch();
  try {
    await page.goto(`file://${html}`);
    const measured = await page.evaluate(async (list: string[]) => {
      // every formula drawn once first, so that the fonts it uses load before anything is measured
      const warm = document.createElement('div');
      for (const tex of list) (window as any).katex.render(tex, warm.appendChild(document.createElement('div')), { displayMode: true, throwOnError: true });
      document.body.append(warm);
      await (document as any).fonts.ready;
      warm.remove();
      const out: { boxes: { ch: string; x: number; y: number }[]; width: number }[] = [];
      for (const tex of list) {
        const el = document.createElement('div');
        el.style.cssText = 'position:absolute;left:0;top:0;font-size:100px;white-space:nowrap';
        document.body.append(el);
        (window as any).katex.render(tex, el, { displayMode: true, throwOnError: true, output: 'html' });
        const base = el.querySelector('.katex-html')!.getBoundingClientRect();
        // KaTeX sets its type at 1.21 em of the page's: its em is that size, not the container's
        const em = parseFloat(getComputedStyle(el.querySelector('.katex')!).fontSize) || 100;
        const boxes: { ch: string; x: number; y: number }[] = [];
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          const text = node.textContent ?? '';
          for (let i = 0; i < text.length; i++) {
            if (!text[i].trim() || text[i] === '\u200b') continue;
            const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1);
            const rect = r.getBoundingClientRect();
            if (!rect.width) continue;
            boxes.push({ ch: text[i], x: (rect.left + rect.width / 2 - base.left) / em, y: (rect.top + rect.height / 2) / em });
          }
        }
        out.push({ boxes, width: base.width / em });
        el.remove();
      }
      return out;
    }, formulas);
    const rows: Row[] = formulas.map((tex, k) => {
      const o = ours(tex, glyphs), kx = measured[k];
      // both in left-to-right order: KaTeX's page writes a fraction's denominator before its numerator
      // (in columns a third of an em wide, top to bottom inside one: a fraction's numerator before its denominator)
      const byX = (l: Box[]) => [...l].sort((p, q) => Math.floor(p.x * 3) - Math.floor(q.x * 3) || p.y - q.y);
      const pairs = pairUp(byX(o.boxes), byX(kx.boxes));
      if (debug) console.log(tex, JSON.stringify(pairs.map(([a, b]) => [a.ch, +(a.x - pairs[0][0].x).toFixed(2), +(b.x - pairs[0][1].x).toFixed(2), +(a.y - pairs[0][0].y).toFixed(2), +(b.y - pairs[0][1].y).toFixed(2)])));
      const [a0, b0] = pairs[0] ?? [{ x: 0, y: 0 }, { x: 0, y: 0 }];
      const dx = pairs.length ? pairs.reduce((s, [a, b]) => s + Math.abs((a.x - a0.x) - (b.x - b0.x)), 0) / pairs.length : 0;
      const dy = pairs.length ? pairs.reduce((s, [a, b]) => s + Math.abs((a.y - a0.y) - (b.y - b0.y)), 0) / pairs.length : 0;
      const r3 = (x: number) => Math.round(x * 1000) / 1000;
      return { tex, width: [r3(o.width), r3(kx.width)], ratio: r3(o.width / (kx.width || 1)), dx: r3(dx), dy: r3(dy), matched: pairs.length, of: Math.max(o.boxes.length, kx.boxes.length) };
    });
    if (sheet) {
      // the sheet: the pack's drawing as SVG beside KaTeX's, both at an em of 48 px (KaTeX's 1.21 taken out), one a row
      const cells = formulas.map((tex) => {
        const o = ours(tex, glyphs), s = 48, L = layout(parseTex(tex), s, glyphs);
        return `<tr><td>${tex.replace(/</g, '&lt;')}</td><td><svg width="${Math.ceil(L.width) + 20}" height="${s * 3}" viewBox="-10 ${-s * 1.8} ${Math.ceil(L.width) + 20} ${s * 3}">${svgOf(L, glyphs, s)}</svg></td><td class="k" data-tex="${encodeURIComponent(tex)}"></td></tr>`;
        void o;
      }).join('');
      await page.evaluate((rowsHtml: string) => {
        document.getElementById('t')!.innerHTML = '<tr><th>TeX</th><th>Tramme</th><th>KaTeX</th></tr>' + rowsHtml;
        for (const td of document.querySelectorAll('td.k')) (window as any).katex.render(decodeURIComponent((td as HTMLElement).dataset.tex!), td, { displayMode: true, throwOnError: true });
      }, cells);
      // the page as tall as the table, so the shot holds every row
      const tall = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
      await page.setViewport({ width: 1400, height: tall, deviceScaleFactor: 1 });
      await page.screenshot({ path: sheet as `${string}.png` });
    }
    const mean = (f: (r: Row) => number) => Math.round((rows.reduce((s, r) => s + f(r), 0) / rows.length) * 1000) / 1000;
    return { rows, mean: { ratio: mean((r) => Math.abs(1 - r.ratio)), dx: mean((r) => r.dx), dy: mean((r) => r.dy) } };
  } finally {
    await browser.close();
  }
}

if (import.meta.main) {
  const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const only = arg('--only');
  const out = await compareWithKatex(only ? FORMULAS.filter((f) => f.includes(only)) : FORMULAS, arg('--sheet'), process.argv.includes('--debug'));
  for (const r of out.rows) console.log(`${r.ratio.toFixed(2)}  dx ${r.dx.toFixed(3)}  dy ${r.dy.toFixed(3)}  ${r.matched}/${r.of}  ${r.tex}`);
  console.log(`mean |1 − width ratio| ${out.mean.ratio}, mean dx ${out.mean.dx} em, mean dy ${out.mean.dy} em, over ${out.rows.length} formulas`);
  if (arg('--json')) fs.writeFileSync(arg('--json')!, JSON.stringify(out, null, 1));
}
