// Formulas: a TeX subset laid out by the pack, glyph by glyph, in STIX Two
// Math (OFL). The parser reads fractions, scripts, roots, sums and integrals
// with their limits, small matrices, the Greek letters and the common
// operators; the layout walks the tree and places each glyph from the font's
// own table (glyphs.json, extracted once from the font), so a formula is a
// pure function of its props; the change between two formulas moves the
// symbols they share, the way a proof unfolds on a board. No MathJax, no
// network: the glyphs ship beside the pack.

// ── the parser ───────────────────────────────────────────────
/** the Greek letters the parser knows */
const GREEK = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};
const OPS = { cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', infty: '∞', to: '→', rightarrow: '→', leftarrow: '←', gets: '←', in: '∈', sum: '∑', prod: '∏', int: '∫', partial: '∂', nabla: '∇', cdots: '…', ldots: '…', R: 'ℝ', N: 'ℕ', Z: 'ℤ' };
/** the functions TeX sets upright as words (\sin x, \log n, \lim) */
const OPNAMES = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'sup', 'inf', 'det', 'dim', 'ker', 'deg', 'gcd', 'arg']);
/** the sets written \mathbb{R}, as their double-struck letters */
const BB = { R: 'ℝ', N: 'ℕ', Z: 'ℤ' };
/** a variable is set in the font's math italic, when it has one (TeX's way: x, not an upright x) */
const italicOf = (ch) => {
  const c = ch.codePointAt(0);
  if (c >= 97 && c <= 122) return c === 104 ? 'ℎ' : String.fromCodePoint(0x1d44e + c - 97);
  if (c >= 65 && c <= 90) return String.fromCodePoint(0x1d434 + c - 65);
  return ch;
};
const SYMS = { '%': '%', '&': '&', '#': '#', _: '_', '{': '{', '}': '}', $: '$' };

/**
 * A TeX subset into a tree. Read: `{a}` groups, `^` and `_` the scripts
 * (x^2, a_1, \sum_{i=1}^{n}), `\frac{a}{b}`, `\sqrt{a}`, the Greek letters,
 * the operators (`\cdot \times \le \ge \ne \infty \to`), and
 * `\begin{pmatrix}` with rows separated by `\\` and cells by `&`. An unknown
 * command throws, naming its position.
 */
export function parseTex(src) {
  const s = String(src ?? '');
  let i = 0;
  const fail = (why, at) => { throw new Error(`${why} at position ${at} of "${s}"`); };
  const word = () => { const m = /^[a-zA-Z]+/.exec(s.slice(i)); return m ? m[0] : ''; };

  // one thing, its scripts attached: a character, a command, a group, a matrix
  const atom = () => {
    while (s[i] === ' ') i++;
    if (i >= s.length || s[i] === '}' || s[i] === '&') return null;
    const at = i;
    let base;
    const ch = s[i];
    if (ch === '{') {
      i++;
      const items = list('}');
      if (s[i] !== '}') fail('a group without its closing brace', at);
      i++;
      base = items.length === 1 ? items[0] : { t: 'row', items };
    } else if (ch === '\\') {
      i++;
      const w = word();
      if (!w) {
        const one = s[i];
        if (one === undefined) fail('a command without its name', at);
        i++;
        if (SYMS[one]) base = { t: 'sym', ch: SYMS[one] };
        else fail(`unknown command "\\${one}"`, at);
      } else if (GREEK[w]) {
        i += w.length;
        base = { t: 'sym', ch: GREEK[w] };
      } else if (OPS[w] && w !== 'sum' && w !== 'prod' && w !== 'int') {
        i += w.length;
        base = { t: 'sym', ch: OPS[w] };
      } else if (w === 'sum' || w === 'prod' || w === 'int') {
        i += w.length;
        base = { t: 'big', ch: OPS[w] };
      } else if (w === 'frac' || w === 'dfrac' || w === 'tfrac') {
        i += w.length;
        base = { t: 'frac', a: need(at), b: need(at) };
      } else if (w === 'sqrt') {
        i += w.length;
        base = { t: 'sqrt', a: need(at) };
      } else if (w === 'vec' || w === 'overrightarrow') {
        // a vector's arrow over its letter, or over a whole segment's name (plan P10.2)
        i += w.length;
        base = { t: 'over', kind: w === 'vec' ? 'vec' : 'arrow', a: need(at) };
      } else if (w === 'boxed' || w === 'hl' || w === 'highlight') {
        // a term framed, or lit behind (plan P10.1)
        i += w.length;
        base = { t: 'mark', kind: w === 'boxed' ? 'boxed' : 'hl', a: need(at) };
      } else if (OPNAMES.has(w)) {
        // sin, log, lim: upright, as words, a thin space before what they apply to (plan P10.5)
        i += w.length;
        base = { t: 'row', items: [...w].map((c) => ({ t: 'sym', ch: c, upright: true })), op: true };
      } else if (w === 'text' || w === 'mathrm' || w === 'operatorname') {
        // upright words: the text as written, a space kept as a space
        i += w.length;
        while (s[i] === ' ') i++;
        if (s[i] !== '{') fail(`\\${w} without its braces`, at);
        const end = s.indexOf('}', i);
        if (end < 0) fail('a group without its closing brace', at);
        base = { t: 'row', items: [...s.slice(i + 1, end)].map((c) => ({ t: 'sym', ch: c, upright: true })) };
        i = end + 1;
      } else if (w === 'mathbb') {
        i += w.length;
        while (s[i] === ' ') i++;
        const m = /^\{([A-Z])\}/.exec(s.slice(i));
        if (!m || !BB[m[1]]) fail('\\mathbb knows R, N and Z', at);
        i += m[0].length;
        base = { t: 'sym', ch: BB[m[1]] };
      } else if (w === 'color' || w === 'textcolor') {
        // \color{accent}{a^2}: the group in a colour (a token name, a hex)
        i += w.length;
        while (s[i] === ' ') i++;
        const m = /^\{([#\w@-]+)\}/.exec(s.slice(i));
        if (!m) fail(`\\${w} without its colour`, at);
        i += m[0].length;
        const c = m[1].startsWith('#') || m[1].startsWith('@') ? m[1] : `@${m[1]}`;
        base = { t: 'color', c, a: need(at) };
      } else if (w === 'begin') {
        i += w.length;
        while (s[i] === ' ') i++;
        // the matrices and their delimiters (plan P10.2): ( ), [ ], | |, { } or none
        const env = /^\{(pmatrix|bmatrix|vmatrix|Bmatrix|matrix)\}/.exec(s.slice(i));
        if (!env) fail(`the matrices known are pmatrix, bmatrix, vmatrix, Bmatrix and matrix (found "${s.slice(i, i + 12)}…")`, at);
        const close = env[0];
        i += close.length;
        const rows = [];
        let cells = [[]];
        for (;;) {
          while (s[i] === ' ') i++;
          if (s.startsWith('\\end', i)) {
            i += 4;
            while (s[i] === ' ') i++;
            if (s.slice(i, i + close.length) !== close) fail(`a matrix without its \\end${close}`, at);
            i += close.length;
            break;
          }
          if (i >= s.length) fail(`a matrix without its \\end${close}`, at);
          if (s[i] === '&') { i++; cells.push([]); continue; }
          if (s.startsWith('\\\\', i)) { i += 2; rows.push(cells); cells = [[]]; continue; }
          const a = atom();
          if (!a) fail('a matrix cell that reads nothing', at);
          cells[cells.length - 1].push(a);
        }
        rows.push(cells);
        base = { t: 'matrix', rows, delims: { pmatrix: '()', bmatrix: '[]', vmatrix: '||', Bmatrix: '{}', matrix: '' }[env[1]] };
      } else {
        fail(`unknown command "\\${w}"`, at);
      }
    } else if (ch === '^' || ch === '_') {
      fail(`a ${ch === '^' ? 'superscript' : 'subscript'} with nothing under it`, at);
    } else {
      const cp = s.codePointAt(i);
      const n = cp > 0xffff ? 2 : 1;
      i += n;
      const ch = s.slice(at, at + n);
      // a hyphen is the minus sign in a formula
      base = { t: 'sym', ch: ch === '-' ? '−' : ch };
    }
    return base;
  };
  const need = (at) => {
    const a = atom();
    if (!a) fail('an argument missing', at);
    return a;
  };
  const list = (until) => {
    const items = [];
    for (;;) {
      let node = atom();
      if (!node) return items;
      // the scripts attach to what they follow; a big operator's are its limits
      while (s[i] === '^' || s[i] === '_') {
        const kind = s[i] === '^' ? 'sup' : 'sub';
        i++;
        const arg = need(i - 1);
        if (node.t === 'big' || node.t === 'script') node[kind] = arg;
        else node = { t: 'script', base: node, [kind]: arg };
      }
      void until;
      items.push(node);
    }
  };
  const out = list('');
  return out.length === 1 ? out[0] : { t: 'row', items: out };
}

// ── the layout ───────────────────────────────────────────────
const FONTUP = 1000;
/** a script's size against its base's (TeX's script style: 70 %, then 50 % for a script's script) */
const SCRIPT = 0.7;
/** the gap between a matrix's columns, in ems (TeX's: twice \arraycolsep, about an em) */
const COLSEP = 1;
/** where a root's content starts, in ems from the radical's left */
const RADICAL = 0.86;
/** a big operator's size in display style: an integral twice the type, a sum one and a half times */
const BIG = { '\u222B': 2 };

/**
 * The tree placed: one entry per glyph, its pen position in px (the baseline
 * at y 0), its scale, and an id stable per symbol (`a#1`, the first `a` of
 * the formula), so two layouts of near formulas match their symbols. Pure
 * and deterministic: the same tree and size give the same places.
 */
export function layout(node, size, glyphs) {
  const scale = size / (glyphs.upem || FONTUP);
  const G = glyphs.glyphs ?? {};
  const placed = [];
  const marks = [];
  const seen = {};
  let colour = null;
  // the term a glyph belongs to (plan P10.1): the top-level row split at its + − = and the like
  let term = 0;
  // how many fractions the walk is inside: the first keeps full-size parts, those inside it do not
  let fracDepth = 0;
  // the glyph a symbol draws with: a variable in math italic when the font has it, \text upright
  const glyphOf = (n) => (n.upright ? n.ch : G[italicOf(n.ch)] ? italicOf(n.ch) : n.ch);
  const sym = (ch, x, y, sc, key = ch) => {
    const g = G[ch];
    if (!g) return 0.55 * size;
    // the id names the symbol as written (a, not its italic), so two formulas match their a's
    const id = `${key}#${(seen[key] = (seen[key] ?? 0) + 1)}`;
    placed.push({ glyph: ch, x: +x.toFixed(2), y: +y.toFixed(2), scale: +(sc * scale).toFixed(4), id, term, ...(colour ? { color: colour } : {}) });
    return g.adv * sc * scale;
  };
  const width = (n, k, sc) => {
    if (n.t === 'sym') { const g = G[glyphOf(n)]; return g ? g.adv * sc * scale : 0.55 * size; }
    if (n.t === 'color') return width(n.a, k, sc);
    if (n.t === 'mark') return width(n.a, k, sc) + markPad(n) * 2;
    if (n.t === 'over') return width(n.a, k, sc);
    if (n.t === 'row') return n.items.reduce((w, it, j) => w + width(it, k, sc), 0) + gapsOf(n.items, sc).reduce((a, b) => a + b, 0);
    if (n.t === 'script') return Math.max(width(n.base, k, sc) + (n.sup ? width(n.sup, k, SCRIPT * sc) : 0), width(n.base, k, sc) + (n.sub ? width(n.sub, k, SCRIPT * sc) : 0));
    if (n.t === 'frac') { const f = fracScale(sc); fracDepth++; const w = Math.max(width(n.a, k, f), width(n.b, k, f)); fracDepth--; return w + 0.24 * size; }
    if (n.t === 'sqrt') return RADICAL * size + width(n.a, k, sc) + 0.12 * size;
    if (n.t === 'big') return bigWidth(n, k, sc);
    if (n.t === 'matrix') {
      const cols = Math.max(...n.rows.map((r) => Math.max(1, r.length)));
      const colW = [];
      for (let c = 0; c < cols; c++) colW.push(Math.max(0.2 * size, ...n.rows.map((r) => (r[c] ? width({ t: 'row', items: r[c] }, k, sc) : 0))));
      return colW.reduce((a, b) => a + b, 0) + (cols - 1) * COLSEP * size + (n.delims === '' ? 0.2 : 0.9) * size;
    }
    return 0;
  };
  // the top of the ink of the glyphs placed from `from` on, in px (y down); the baseline's x-height when none
  const inkTop = (from, y, sc) => {
    let top = y - 0.45 * size * sc;
    for (const q of placed.slice(from)) {
      if (q.rule) { top = Math.min(top, q.y - 0.06 * size); continue; }
      const b = G[q.glyph]?.bounds;
      if (b) top = Math.min(top, q.y + b[1] * q.scale * (q.stretch ?? 1));
    }
    return top;
  };
  const walk = (n, x, y, k, sc) => {
    if (n.t === 'sym') { sym(glyphOf(n), x, y, sc, n.ch); return width(n, k, sc); }
    if (n.t === 'color') { const before = colour; colour = n.c; const w = walk(n.a, x, y, k, sc); colour = before; return w; }
    if (n.t === 'mark') {
      // the glyphs inside, then the box round them: their ink's extent, padded
      const pad = markPad(n), from = placed.length;
      const w = walk(n.a, x + pad, y, k, sc);
      const inside = placed.slice(from);
      let top = y - 0.7 * size * sc, bottom = y + 0.2 * size * sc;
      for (const q of inside) {
        if (q.rule) { top = Math.min(top, q.y - 0.06 * size); bottom = Math.max(bottom, q.y + 0.06 * size); continue; }
        const b = G[q.glyph]?.bounds;
        if (b) { top = Math.min(top, q.y + b[1] * q.scale); bottom = Math.max(bottom, q.y + b[3] * q.scale); }
      }
      const v = 0.14 * size;
      marks.push({ kind: n.kind, from, to: placed.length, x: +x.toFixed(2), y: +(top - v).toFixed(2), w: +(w + pad * 2).toFixed(2), h: +(bottom - top + v * 2).toFixed(2), id: `${n.kind}#${marks.filter((m) => m.kind === n.kind).length + 1}`, term, ...(colour ? { color: colour } : {}) });
      return w + pad * 2;
    }
    if (n.t === 'over') {
      // the arrow over the letter (\vec), or a line over the segment's name ending in the arrow's head (\overrightarrow)
      const from = placed.length, w = walk(n.a, x, y, k, sc), top = inkTop(from, y, sc), arrow = G['\u2192'];
      if (!arrow) return w;
      const s2 = 0.55 * sc * scale, head = arrow.adv * s2, gap = 0.08 * size;
      const ay = top - gap - arrow.bounds[3] * s2;
      const id = (key) => `${key}#${(seen[key] = (seen[key] ?? 0) + 1)}`;
      if (n.kind === 'vec' || w <= head * 1.1) placed.push({ glyph: '\u2192', x: +(x + (w - head) / 2 + 0.04 * size * sc).toFixed(2), y: +ay.toFixed(2), scale: +s2.toFixed(4), id: id('vec'), term, ...(colour ? { color: colour } : {}) });
      else {
        // the shaft as a rule up to the head, the head the arrow's own glyph at the end
        const shaftY = ay + ((arrow.bounds[1] + arrow.bounds[3]) / 2) * s2;
        placed.push({ glyph: '\u2500', x: +x.toFixed(2), y: +(shaftY + 0.03 * size).toFixed(2), scale: +scale.toFixed(4), id: id('overline'), rule: +(w - head * 0.6).toFixed(2), thin: true, term, ...(colour ? { color: colour } : {}) });
        placed.push({ glyph: '\u2192', x: +(x + w - head).toFixed(2), y: +ay.toFixed(2), scale: +s2.toFixed(4), id: id('vec'), term, ...(colour ? { color: colour } : {}) });
      }
      return w;
    }
    if (n.t === 'row' && k === 0 && n === node) {
      // the top-level row: a new term at each + − = between terms
      let w = 0;
      const gaps = gapsOf(n.items, sc);
      n.items.forEach((it, j) => { if (j > 0 && it.t === 'sym' && TERM_BREAKS.has(it.ch)) term++; w += gaps[j]; w += walk(it, x + w, y, 1, sc); });
      return w;
    }
    if (n.t === 'row') { let w = 0; const gaps = gapsOf(n.items, sc); n.items.forEach((it, j) => { w += gaps[j]; w += walk(it, x + w, y, k, sc); }); return w; }
    if (n.t === 'script') {
      const wBase = walk(n.base, x, y, k, sc);
      let w = wBase;
      // TeX's shifts (plan P10.5): a superscript up 0.413 em in the formula's own size, 0.363 lower down; a subscript
      // down 0.15 em, 0.247 when a superscript stands over it
      if (n.sup) w = Math.max(w, wBase + walk(n.sup, x + wBase, y - (sc >= 0.99 ? 0.413 : 0.363) * size * sc, k, SCRIPT * sc));
      if (n.sub) w = Math.max(w, wBase + walk(n.sub, x + wBase, y + (n.sup ? 0.247 : 0.15) * size * sc, k, SCRIPT * sc));
      return w;
    }
    if (n.t === 'frac') {
      // a fraction at the top of the formula keeps its parts at full size (display style), one inside another goes to
      // the script size; TeX's shifts for the numerator and the denominator in each (plan P10.5)
      const f = fracScale(sc), top = fracDepth === 0 && sc >= 0.99;
      fracDepth++;
      const wa = width(n.a, k, f), wb = width(n.b, k, f), wMax = Math.max(wa, wb);
      walk(n.a, x + 0.12 * size + (wMax - wa) / 2, y - (top ? 0.677 : 0.394) * size * sc, k, f);
      walk(n.b, x + 0.12 * size + (wMax - wb) / 2, y + (top ? 0.686 : 0.345) * size * sc + (top ? 0 : 0.2 * size * f), k, f);
      fracDepth--;
      // the bar, drawn by the node as a rule: a placed marker the renderer reads
      placed.push({ glyph: '\u2500', x: +x.toFixed(2), y: +(y - 0.26 * size).toFixed(2), scale: +(scale).toFixed(4), id: `bar#${placed.filter((p) => p.glyph === '\u2500').length + 1}`, rule: wMax + 0.24 * size, ...(colour ? { color: colour } : {}) });
      return wMax + 0.24 * size;
    }
    if (n.t === 'sqrt') {
      // the content first, then the radical over it: its bar clear of the content's ink (a square under a root
      // raises the bar, plan P10.5), the sign stretched from just under the baseline up to the bar
      const g = G['\u221A'];
      const id = g ? `\u221A#${(seen['\u221A'] = (seen['\u221A'] ?? 0) + 1)}` : null;
      const at = placed.length;
      const from = placed.length;
      const w = walk(n.a, x + RADICAL * size, y, k, sc);
      const barY = Math.min(y - 0.74 * size * sc, inkTop(from, y, sc) - 0.12 * size * sc), bottom = y + 0.2 * size * sc;
      if (g) {
        const s0 = sc * scale, gh = Math.abs(g.bounds[3] - g.bounds[1]) * s0 || 1, mid = ((g.bounds[1] + g.bounds[3]) / 2) * s0;
        placed.splice(at, 0, { glyph: '\u221A', x: +x.toFixed(2), y: +((barY + bottom) / 2 - mid).toFixed(2), scale: +s0.toFixed(4), id, stretch: +((bottom - barY) / gh).toFixed(4), term, ...(colour ? { color: colour } : {}) });
      }
      // the overbar, a rule over the content
      placed.push({ glyph: '\u2500', x: +(x + (RADICAL - 0.1) * size).toFixed(2), y: +(barY + 0.03 * size).toFixed(2), scale: +scale.toFixed(4), id: `bar#${placed.filter((p) => p.glyph === '\u2500').length + 1}`, rule: w + 0.14 * size, term, ...(colour ? { color: colour } : {}) });
      return RADICAL * size + w + 0.12 * size;
    }
    if (n.t === 'big') {
      const big = BIG[n.ch] ?? 1.5;
      const w = bigWidth(n, k, sc);
      if (n.ch === '\u222B') {
        // the integral keeps its scripts at its side, the lower one tucked under its slant (plan P10.5)
        const g = symWidth(n.ch, sc * big);
        // TeX's display integral: twice the size, centred on the axis, its limits at its top right and bottom left
        if (n.sup) walk(n.sup, x + g - 0.05 * size, y - 1.155 * size * sc, k, SCRIPT * sc);
        if (n.sub) walk(n.sub, x + g - 0.45 * size, y + 0.875 * size * sc, k, SCRIPT * sc);
        sym(n.ch, x, y + 0.25 * size * sc, sc * big);
        return w;
      }
      // a sum centred on the axis, its limits further off as TeX sets them in display style (plan P10.5)
      sym(n.ch, x + (w - symWidth(n.ch, sc * big)) / 2, y + 0.125 * size * sc, sc * big);
      if (n.sup) walk(n.sup, x + w / 2 - width(n.sup, k, SCRIPT * sc) / 2, y - 1.26 * size * sc, k, SCRIPT * sc);
      if (n.sub) walk(n.sub, x + w / 2 - width(n.sub, k, SCRIPT * sc) / 2, y + 1.17 * size * sc, k, SCRIPT * sc);
      return w;
    }
    if (n.t === 'matrix') {
      // the columns measured, the rows spaced, parens stretched at the sides
      const cols = Math.max(...n.rows.map((r) => r.length));
      const colW = [], rowH = [];
      const cellW = n.rows.map((r) => r.map((c) => width({ t: 'row', items: c }, k, sc)));
      for (let c = 0; c < cols; c++) colW.push(Math.max(0.2 * size, ...cellW.map((r) => r[c] ?? 0)));
      const hRow = 1.35 * size;
      const totalW = colW.reduce((a, b) => a + b, 0) + (cols - 1) * COLSEP * size;
      const totalH = n.rows.length * hRow;
      // the cells start after the left delimiter's room (none for a bare matrix)
      const lead = n.delims === '' ? 0.1 * size : 0.45 * size;
      n.rows.forEach((r, ri) => {
        let cx = x + lead + (totalW - colW.reduce((a, b) => a + b, 0) - (cols - 1) * COLSEP * size) / 2;
        r.forEach((c, ci) => {
          const w = width({ t: 'row', items: c }, k, sc);
          walk({ t: 'row', items: c }, cx + (colW[ci] - w) / 2, y - totalH / 2 + hRow * (ri + 0.62), k, sc);
          cx += colW[ci] + COLSEP * size;
        });
      });
      // the delimiters, stretched over the rows about their middle (the renderer stretches a glyph about its own middle)
      if (n.delims === '') return totalW + 0.2 * size;
      const top = y - totalH / 2 + 0.14 * size, bottom = y + totalH / 2 - 0.31 * size, mid = (top + bottom) / 2;
      for (const [ch, px] of [[n.delims[0], x], [n.delims[1], x + lead + totalW + 0.1 * size]]) {
        const g = G[ch];
        if (!g) continue;
        const gh = Math.abs(g.bounds[3] - g.bounds[1]) * scale || 1;
        placed.push({ glyph: ch, x: +px.toFixed(2), y: +(mid - ((g.bounds[1] + g.bounds[3]) / 2) * scale).toFixed(2), scale: +scale.toFixed(4), id: `${ch}#${placed.filter((p) => p.glyph === ch).length + 1}`, stretch: +(((bottom - top) * 1.12) / gh).toFixed(4) });
      }
      return totalW + 0.9 * size;
    }
    return 0;
  };
  const symWidth = (ch, sc) => { const g = G[ch]; return g ? g.adv * sc * scale : 0.55 * size; };
  // a big operator's room: its glyph, and its limits above and below (a sum) or beside (an integral) (plan P10.5)
  function bigWidth(n, k, sc) {
    const g = symWidth(n.ch, sc * (BIG[n.ch] ?? 1.5)), sup = n.sup ? width(n.sup, k, SCRIPT * sc) : 0, sub = n.sub ? width(n.sub, k, SCRIPT * sc) : 0;
    if (n.ch === '\u222B') return g + Math.max(sup - 0.05 * size, sub - 0.45 * size, 0) + (n.sup || n.sub ? 0.08 * size : 0);
    return Math.max(g, sup, sub);
  }
  const markPad = (n) => (n.kind === 'boxed' ? 0.25 : 0.08) * size;
  // the size of a fraction's parts: full at the formula's top, the script size inside another fraction or a script
  function fracScale(sc) { return fracDepth === 0 && sc >= 0.99 ? sc : sc * SCRIPT; }
  // TeX's spaces between the atoms of a row (plan P10.5): thick round a relation, medium round a binary sign, thin
  // after an operator's name or a comma; none in scripts, where TeX leaves them out
  function gapsOf(items, sc) {
    if (sc < 0.8) return items.map(() => 0);
    const cls = items.map(classOf);
    // a binary sign with nothing to bind on its left (−x, a = −1) is an ordinary symbol, as in TeX
    for (let j = 0; j < cls.length; j++) if (cls[j] === 'bin' && (j === 0 || ['bin', 'rel', 'open', 'punct', 'op'].includes(cls[j - 1]) || ['rel', 'close', 'punct'].includes(cls[j + 1]))) cls[j] = 'ord';
    const mu = size / 18;
    return cls.map((b, j) => {
      if (j === 0) return 0;
      const a = cls[j - 1];
      if ((a === 'rel') !== (b === 'rel') && a !== 'open' && b !== 'close' && a !== 'punct') return 5 * mu;
      if ((a === 'bin' || b === 'bin') && a !== 'open' && b !== 'close') return 4 * mu;
      if (a === 'punct' || (a === 'op' && ['ord', 'op', 'open'].includes(b)) || (b === 'op' && ['ord', 'close'].includes(a))) return 3 * mu;
      return 0;
    });
  }
  const w = walk(node, 0, 0, 0, 1);
  return { placed, width: w, marks, terms: term + 1 };
}

const BIN = new Set(['+', '−', '±', '∓', '×', '·', '⋅', '÷', '∘']), REL = new Set(['=', '<', '>', '≤', '≥', '≠', '≈', '→', '←', '∈', '≡', '∝', '∼', ':']);
/** what kind of atom TeX takes a node for: the spacing between two follows from their kinds */
function classOf(n) {
  if (!n) return 'ord';
  if (n.t === 'big' || (n.t === 'row' && n.op)) return 'op';
  if (n.t === 'script') return n.base?.t === 'big' || n.base?.op ? 'op' : classOf(n.base) === 'close' ? 'close' : 'ord';
  if (n.t === 'color' || n.t === 'mark') return classOf(n.a);
  if (n.t !== 'sym') return 'ord';
  if (BIN.has(n.ch)) return 'bin';
  if (REL.has(n.ch)) return 'rel';
  if ('([{'.includes(n.ch)) return 'open';
  if (')]}'.includes(n.ch)) return 'close';
  if (n.ch === ',' || n.ch === ';') return 'punct';
  return 'ord';
}

/** the signs that end one term and start the next (plan P10.1) */
const TERM_BREAKS = new Set(['+', '−', '=', '±', '∓', '<', '>', '≤', '≥', '≠', '≈', '→']);

/**
 * When each of a change's symbols moves (plan P10.1): one term after another, in the order they stand in the formula
 * the change arrives at, each term's move taking 60 % of the change. `f` is the change's progress, `t` the term.
 */
export function termProgress(f, t, terms) {
  const n = Math.max(1, terms), start = n > 1 ? (t / (n - 1)) * 0.4 : 0;
  return easeOut((f - start) / 0.6);
}

/** the formulas a layer steps through: its TeX, then each line of its steps (plan P10.1) */
export const formulasOf = (p) => [p.tex, ...String(p.steps ?? '').split('\n').map((x) => x.trim()).filter(Boolean)];

/** where a layer stands in its steps: the formula it leaves, the one it goes to, and how far, from `step` (0 = the first) */
export function stepAt(count, step) {
  if (count < 2) return { from: 0, to: 0, f: 0 };
  const s2 = Math.min(count - 1, Math.max(0, Number(step) || 0));
  const from = Math.min(count - 2, Math.floor(s2));
  return { from, to: from + 1, f: s2 - from };
}

/**
 * The symbols two layouts share, paired by their stable ids: the a's with
 * the a's, the b's with the b's — the pairs the change animation rides.
 */
export function matchSymbols(a, b) {
  const at = new Map();
  a.placed.forEach((p, i) => { if (!at.has(p.id)) at.set(p.id, i); });
  const out = [];
  b.placed.forEach((p, j) => {
    const i = at.get(p.id);
    if (i !== undefined) out.push([i, j]);
  });
  return out;
}

const easeOut = (p) => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);

/** one contour of a glyph, its Béziers drawn from the relative tangents (the closing segment included) */
function traceContour(ctx, c) {
  const v = c.v, n = v.length;
  if (n < 2) return;
  const zero = [0, 0];
  const seg = (a, b) => {
    const o = c.o?.[a] ?? zero, inn = c.i?.[b] ?? zero;
    if (!o[0] && !o[1] && !inn[0] && !inn[1]) ctx.lineTo(v[b][0], v[b][1]);
    else ctx.bezierCurveTo(v[a][0] + o[0], v[a][1] + o[1], v[b][0] + inn[0], v[b][1] + inn[1], v[b][0], v[b][1]);
  };
  ctx.moveTo(v[0][0], v[0][1]);
  for (let k = 0; k < n - 1; k++) seg(k, k + 1);
  if (c.closed) { seg(n - 1, 0); ctx.closePath(); }
}

/** one placed glyph filled: a stretched one (a radical, a matrix's delimiters) grown about its own middle */
function fillGlyph(ctx, glyphs, g, color) {
  const def = glyphs.glyphs[g.glyph];
  if (!def) return;
  ctx.save();
  ctx.translate(g.x, g.y);
  if (g.stretch && g.stretch !== 1) { const mid = ((def.bounds[1] + def.bounds[3]) / 2) * (g.scale || 1); ctx.translate(0, mid); ctx.scale(1, g.stretch); ctx.translate(0, -mid); }
  ctx.scale(g.scale || 1, -(g.scale || 1));
  ctx.fillStyle = color;
  ctx.globalAlpha = g.alpha ?? 1;
  // the contours of a glyph filled together, so the counter of an o stays a hole
  ctx.beginPath();
  for (const path of def.v) traceContour(ctx, path);
  ctx.fill('nonzero');
  ctx.restore();
}

/** the laid-out formula, memoised: the same TeX, size and table give the same layout (a node draws it every frame) */
const laidCache = new Map();
function laidOut(tex, size, glyphs) {
  const key = `${size}\u0000${tex}`;
  let byTable = laidCache.get(glyphs);
  if (!byTable) { byTable = new Map(); laidCache.set(glyphs, byTable); if (laidCache.size > 4) laidCache.delete(laidCache.keys().next().value); }
  if (!byTable.has(key)) { if (byTable.size > 32) byTable.clear(); byTable.set(key, layout(parseTex(tex), size, glyphs)); }
  return byTable.get(key);
}

const formula = {
  type: 'math.formula', title: 'Formula', category: 'Math',
  description: 'a TeX formula drawn glyph by glyph in STIX Two Math, written on in reading order, changing into another with its shared symbols moving',
  ai: { when: 'an explainer\'s formula: a² + b² = c² written on, rearranged into c = √(a² + b²) with the symbols moving to their places (fill "to" and key the progress); the fractions, roots, sums and small matrices it reads', avoid: 'a formula nobody reads at that size (24 px at least on a 1080-high frame), more than one formula on screen, a formula on screen for less than its reading time (slower than text), symbols the model invented without computing' },
  props: {
    tex: { type: 'string', default: 'a^2 + b^2 = c^2', label: 'TeX', animatable: false, description: 'the subset the pack parses: \\frac{}{}, \\sqrt{}, ^, _, \\sum, \\int, \\begin{pmatrix} (bmatrix, vmatrix, Bmatrix, matrix), \\vec{}, \\overrightarrow{}, \\text{}, \\color{accent}{}, \\hl{} (a term lit), \\boxed{}, \\mathbb{R}, the Greek letters, \\cdot \\times \\le \\ge \\ne \\infty \\to' },
    to: { type: 'string', default: '', label: 'Changes into', animatable: false, description: 'the formula it becomes: the symbols both share move, the others leave and arrive, over the progress' },
    steps: { type: 'string', default: '', label: 'Steps', animatable: false, description: 'the formulas that follow the TeX, one a line: the derivation it steps through, term by term, over the step' },
    step: { type: 'number', default: 0, min: 0, step: 0.001, label: 'Step', description: '0 shows the TeX, 1 the first step, 1.5 halfway from the first step to the second' },
    glyphs: { type: 'asset', assetType: 'json', default: null, nullable: true, packFile: 'glyphs.json', label: 'Glyphs', animatable: false, description: 'the font\'s glyph table, copied into the project by the formula tool' },
    progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: 'the writing on, or the change' },
    size: { type: 'number', default: 64, min: 12, unit: 'px', label: 'Size' },
    colours: { type: 'json', shape: 'keyvalue', items: { type: 'color', default: '@accent' }, default: {}, label: 'Colours', animatable: false, description: '{ "a": "@accent", "c": "#C2503C" }: the symbols named, coloured' },
    fill: { type: 'paint', default: '@text', label: 'Ink' },
    accent: { type: 'paint', default: '@accent', label: 'Accent', description: 'the colour of \\color{accent} and of "@accent" in the colours' },
    accent2: { type: 'paint', default: '@accent', label: 'Second accent', description: 'the colour of \\color{accent2}' },
  },
  bounds(p, host) {
    const size = p.size ?? 64;
    let w = Math.max(120, String(p.tex ?? '').length * size * 0.6);
    try {
      const glyphs = p.glyphs ? host?.asset?.(p.glyphs) : null;
      if (glyphs?.glyphs) w = Math.max(laidOut(p.tex, size, glyphs).width, p.to ? laidOut(p.to, size, glyphs).width : 0);
    } catch { /* the estimate */ }
    return { x: -w / 2, y: -size * 1.1, w, h: size * 2.2 };
  },
  render: {
    canvas2d(ctx, p, host) {
      // no glyph table yet: the preview asks for it (the engine's NothingChosen, which a pack cannot import; plan C6)
      if (!p.glyphs) throw Object.assign(new Error('no glyph table chosen'), { failure: 'choose', what: 'file', prop: 'glyphs' });
      let glyphs = null;
      try { glyphs = p.glyphs ? host.asset(p.glyphs) : null; } catch { glyphs = null; }
      if (!glyphs?.glyphs) return;
      const size = p.size;
      const ink = typeof p.fill === 'string' ? p.fill : '#F4F5F7';
      // a symbol's colour: \color in the TeX, else the colours map by the symbol as written, else the ink
      // a token named in the TeX or the map reads through the node's own paints (the tokens resolve there)
      const named = (c) => (c === '@accent' ? p.accent : c === '@accent2' ? p.accent2 : c.startsWith('@') ? ink : c);
      const colorOf = (g) => {
        if (typeof g.color === 'string') return named(g.color);
        const ch = String(g.id ?? '').split('#')[0];
        return p.colours && typeof p.colours[ch] === 'string' ? named(p.colours[ch]) : ink;
      };
      const drawGlyph = (g) => fillGlyph(ctx, glyphs, g, colorOf(g));
      const drawRule = (g) => {
        ctx.fillStyle = colorOf(g);
        ctx.globalAlpha = g.alpha ?? 1;
        ctx.fillRect(g.x, g.y - size * 0.03, g.rule || size * 0.5, Math.max(1.5, size * (g.thin ? 0.04 : 0.055)));
        ctx.globalAlpha = 1;
      };
      // a mark (plan P10.1): a lit band behind its term, or a frame round it
      const drawMark = (m, alpha) => {
        if (alpha <= 0) return;
        ctx.save();
        ctx.globalAlpha = alpha;
        const r = Math.min(m.h / 2, size * 0.18);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(m.x, m.y, m.w, m.h, r); else ctx.rect(m.x, m.y, m.w, m.h);
        if (m.kind === 'hl') { ctx.globalAlpha = alpha * 0.32; ctx.fillStyle = typeof m.color === 'string' ? named(m.color) : p.accent; ctx.fill(); }
        else { ctx.strokeStyle = typeof m.color === 'string' ? named(m.color) : ink; ctx.lineWidth = Math.max(1.5, size * 0.05); ctx.stroke(); }
        ctx.restore();
      };
      const drawOne = (g, u) => {
        if (g.rule) { if (u > 0.3) drawRule({ ...g, rule: (g.rule || 0) * Math.min(1, (u - 0.3) / 0.7) }); return; }
        if (u >= 1) { drawGlyph(g); return; }
        if (u > 0.55) drawGlyph({ ...g, alpha: Math.min(1, (u - 0.55) / 0.45) });
      };
      // the formulas: its TeX and its steps, or its TeX and the one it changes into
      const list = p.to ? [p.tex, p.to] : formulasOf(p);
      const at = p.to ? { from: 0, to: 1, f: p.progress } : stepAt(list.length, p.step);
      const writing = !p.to && (list.length < 2 || at.f <= 0 && at.from === 0);
      const A = laidOut(list[writing ? Math.min(list.length - 1, Math.round(Number(p.step) || 0)) : at.from], size, glyphs);
      // the formula centred on the layer: its width (or the change's, sliding from one to the other)
      const B = writing ? null : laidOut(list[at.to], size, glyphs);
      const f = writing ? 0 : at.f;
      ctx.save();
      ctx.translate(-(B ? A.width + (B.width - A.width) * easeOut(f) : A.width) / 2, 0);
      if (writing) {
        // the writing on, in reading order; a mark comes with the last of its glyphs
        const count = A.placed.length + 1;
        const uOf = (i) => Math.min(1, Math.max(0, (p.progress * count - i) / 1.4));
        for (const m of A.marks ?? []) drawMark(m, m.to > m.from ? uOf(m.to - 1) : 1);
        A.placed.forEach((g, i) => drawOne(g, uOf(i)));
      } else {
        // the change: the shared symbols slide term by term, the rest fades and arrives; marks fade over
        const pairs = matchSymbols(A, B);
        const gone = A.placed.map((_, i) => !pairs.some((pr) => pr[0] === i));
        const fresh = B.placed.map((_, j) => !pairs.some((pr) => pr[1] === j));
        const e = easeOut(f);
        const sameMarks = new Set((A.marks ?? []).filter((m) => (B.marks ?? []).some((n) => n.id === m.id)).map((m) => m.id));
        for (const m of A.marks ?? []) if (!sameMarks.has(m.id)) drawMark(m, 1 - e);
        for (const m of B.marks ?? []) {
          const was = sameMarks.has(m.id) ? A.marks.find((x) => x.id === m.id) : null, u = termProgress(f, m.term ?? 0, B.terms);
          drawMark(was ? { ...m, x: was.x + (m.x - was.x) * u, y: was.y + (m.y - was.y) * u, w: was.w + (m.w - was.w) * u, h: was.h + (m.h - was.h) * u } : m, was ? 1 : e);
        }
        for (const [i, j] of pairs) {
          const a = A.placed[i], b = B.placed[j], u = termProgress(f, b.term ?? 0, B.terms);
          drawOne({ ...b, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }, 1);
        }
        for (let i = 0; i < A.placed.length; i++) if (gone[i]) drawOne({ ...A.placed[i], alpha: 1 - Math.min(1, e * 2) }, 1);
        const newCount = Math.max(1, fresh.filter(Boolean).length);
        let k = 0;
        for (let j = 0; j < B.placed.length; j++) if (fresh[j]) {
          const u = Math.min(1, Math.max(0, (e - 0.5) * 2 * newCount - k));
          k++;
          if (u > 0) drawOne({ ...B.placed[j], alpha: Math.min(1, u * 2) }, 1);
        }
      }
      ctx.restore();
    },
  },
};

// ── the variation table ──────────────────────────────────────
const ARROW_UP = new Set(['/', '\\nearrow', '↗', 'up']), ARROW_DOWN = new Set(['\\', '\\searrow', '↘', 'down']);
const SIGNS = new Set(['+', '-', '−', '0', '||', '']);

/**
 * A variation table written as rows (plan P10.2): `x: -\infty, 1, +\infty` first, then sign rows between and at
 * the values (`f'(x): -, 0, +`, the ends left out or written empty), and variation rows that alternate a value at
 * each x and an arrow between (`f(x): +\infty, \searrow, -2, \nearrow, +\infty`; / and \\ work too). Each entry
 * is TeX. A row's kind is read from what it holds.
 */
export function parseVariations(text) {
  const rows = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((line, k) => {
    const at = line.indexOf(':');
    if (at < 0) throw new Error(`row ${k + 1}: "label: entries" (found "${line}")`);
    return { label: line.slice(0, at).trim(), cells: line.slice(at + 1).split(',').map((c) => c.trim()) };
  });
  if (!rows.length) throw new Error('the table has no row');
  const n = rows[0].cells.length;
  if (n < 2) throw new Error('the first row needs two values of x at least');
  return {
    n,
    rows: rows.map((r, k) => {
      if (k === 0) return { kind: 'x', label: r.label, cells: r.cells.map((c, i) => ({ tex: c, slot: i * 2 })) };
      if (r.cells.some((c) => ARROW_UP.has(c) || ARROW_DOWN.has(c))) {
        if (r.cells.length !== 2 * n - 1) throw new Error(`row ${k + 1} ("${r.label}"): a variation row has ${2 * n - 1} entries, a value at each x and an arrow between (found ${r.cells.length})`);
        return { kind: 'var', label: r.label, cells: r.cells.map((c, i) => ({ tex: c, slot: i, arrow: i % 2 ? (ARROW_UP.has(c) ? 'up' : ARROW_DOWN.has(c) ? 'down' : null) : undefined })) };
      }
      if (r.cells.every((c) => SIGNS.has(c)) && (r.cells.length === 2 * n - 1 || r.cells.length === 2 * n - 3)) {
        const cells = r.cells.length === 2 * n - 3 ? ['', ...r.cells, ''] : r.cells;
        return { kind: 'sign', label: r.label, cells: cells.map((c, i) => ({ tex: c === '-' ? '−' : c, slot: i })).filter((c) => c.tex !== '') };
      }
      if (r.cells.length === n) return { kind: 'values', label: r.label, cells: r.cells.map((c, i) => ({ tex: c, slot: i * 2 })) };
      throw new Error(`row ${k + 1} ("${r.label}"): ${n} values, ${2 * n - 3} signs between, or ${2 * n - 1} entries with arrows (found ${r.cells.length})`);
    }),
  };
}

/**
 * The table placed: the labels in a first column, the values of x spread across, each row's entries at their slot
 * (a value under its x, a sign between two), a variation row's values high or low by its arrows, the arrows from one
 * value to the next. Every entry laid out as a formula. Pure.
 */
export function variationLayout(text, size, glyphs) {
  const t = parseVariations(text);
  const laid = (tex) => (tex ? layout(parseTex(tex), size, glyphs) : { placed: [], width: 0 });
  const rows = t.rows.map((r) => ({ ...r, label: laid(r.label), cells: r.cells.map((c) => ({ ...c, laid: c.arrow !== undefined ? null : laid(c.tex) })) }));
  const labelW = Math.max(...rows.map((r) => r.label.width)) + size * 1.2;
  const widest = Math.max(size, ...rows.flatMap((r) => r.cells.filter((c) => c.laid).map((c) => c.laid.width)));
  const gap = widest + size * 1.4, pad = widest / 2 + size * 0.7;
  const xOf = (slot) => labelW + pad + (slot / 2) * gap;
  const w = Math.round(labelW + pad * 2 + (t.n - 1) * gap);
  let y = 0;
  const out = rows.map((r) => {
    const h = r.kind === 'var' ? size * 3.4 : size * 1.7, top = y;
    y += h;
    const base = top + h / 2 + size * 0.3;
    const cells = [], arrows = [];
    // a variation row: each value high after a fall's end or before a rise... its level from the arrows either side
    const levelOf = (i) => {
      const before = r.cells[i - 1]?.arrow, after = r.cells[i + 1]?.arrow;
      if (after === 'down' || before === 'up') return 'high';
      if (after === 'up' || before === 'down') return 'low';
      return 'mid';
    };
    const yOf = (lvl) => (lvl === 'high' ? top + size * 1.05 : lvl === 'low' ? top + h - size * 0.45 : base);
    for (const c of r.cells) {
      if (c.arrow !== undefined) continue;
      const lvl = r.kind === 'var' ? levelOf(c.slot) : 'mid';
      cells.push({ slot: c.slot, tex: c.tex, laid: c.laid, x: +(xOf(c.slot) - c.laid.width / 2).toFixed(2), y: +yOf(lvl).toFixed(2), level: lvl });
    }
    if (r.kind === 'var') for (const c of r.cells) {
      if (!c.arrow) continue;
      const a = cells.find((q) => q.slot === c.slot - 1), b = cells.find((q) => q.slot === c.slot + 1);
      if (!a || !b) continue;
      const mid = (q) => q.y - size * 0.3;
      arrows.push({ slot: c.slot, dir: c.arrow, x0: +(a.x + a.laid.width + size * 0.35).toFixed(2), y0: +(c.arrow === 'up' ? a.y - size * 0.15 : mid(a) + size * 0.4).toFixed(2), x1: +(b.x - size * 0.35).toFixed(2), y1: +(c.arrow === 'up' ? mid(b) + size * 0.4 : b.y - size * 0.25 - size * 0.4).toFixed(2) });
    }
    return { kind: r.kind, top: +top.toFixed(2), h: +h.toFixed(2), label: r.label, labelX: +((labelW - r.label.width) / 2).toFixed(2), labelY: +base.toFixed(2), cells, arrows };
  });
  return { n: t.n, w, h: Math.round(y), labelW: Math.round(labelW), rows: out, slots: 2 * t.n - 1 };
}

const variations = {
  type: 'math.variations', title: 'Variation table', category: 'Math',
  description: 'a variation table: the values of x across, the signs of the derivative between them, the arrows of the function\'s variations, revealed from left to right',
  ai: { when: 'a function studied in class: where its derivative is positive or negative, where it rises and falls, its limits and extrema', avoid: 'values the model did not compute (a wrong table teaches the wrong thing), more than five values of x' },
  props: {
    rows: { type: 'string', default: 'x: -\\infty, 1, +\\infty\nf\'(x): -, 0, +\nf(x): +\\infty, \\searrow, -2, \\nearrow, +\\infty', label: 'Rows', animatable: false, description: 'one row a line, "label: entries": x first, then signs (-, 0, +, || between and at the values) and variations (a value at each x, \\nearrow or \\searrow between)' },
    glyphs: { type: 'asset', assetType: 'json', default: null, nullable: true, packFile: 'glyphs.json', label: 'Glyphs', animatable: false, description: 'the font\'s glyph table, copied into the project by the formula tool' },
    progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: 'the table revealed from left to right' },
    size: { type: 'number', default: 40, min: 12, unit: 'px', label: 'Size' },
    fill: { type: 'paint', default: '@text', label: 'Ink' },
    accent: { type: 'paint', default: '@accent', label: 'Accent', description: 'the colour of the arrows' },
  },
  bounds(p, host) {
    const size = p.size ?? 40;
    let w = size * 12, h = size * 7;
    try { const glyphs = p.glyphs ? host?.asset?.(p.glyphs) : null; if (glyphs?.glyphs) { const L = variationLayout(p.rows, size, glyphs); w = L.w; h = L.h; } } catch { /* the estimate */ }
    return { x: -w / 2, y: -h / 2, w, h };
  },
  render: {
    canvas2d(ctx, p, host) {
      if (!p.glyphs) throw Object.assign(new Error('no glyph table chosen'), { failure: 'choose', what: 'file', prop: 'glyphs' });
      let glyphs = null;
      try { glyphs = host.asset(p.glyphs); } catch { glyphs = null; }
      if (!glyphs?.glyphs) return;
      const size = p.size, ink = typeof p.fill === 'string' ? p.fill : '#F4F5F7', accent = typeof p.accent === 'string' ? p.accent : ink;
      const L = variationLayout(p.rows, size, glyphs);
      const pr = Math.min(1, Math.max(0, p.progress ?? 1));
      // the frame first, then each slot from the left: a slot's entries and arrows as the progress reaches it
      const frame = Math.min(1, pr / 0.15), slotU = (slot) => Math.min(1, Math.max(0, ((pr - 0.15) / 0.85) * L.slots - slot));
      ctx.save();
      ctx.translate(-L.w / 2, -L.h / 2);
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1, size * 0.04);
      ctx.globalAlpha = frame;
      ctx.beginPath();
      ctx.rect(0, 0, L.w, L.h);
      ctx.moveTo(L.labelW, 0); ctx.lineTo(L.labelW, L.h);
      for (const r of L.rows.slice(1)) { ctx.moveTo(0, r.top); ctx.lineTo(L.w, r.top); }
      ctx.stroke();
      ctx.globalAlpha = 1;
      const paint = (laid, x, y, alpha, color = ink) => {
        for (const g of laid.placed) {
          if (g.rule) { ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.fillRect(x + g.x, y + g.y - size * 0.03, g.rule, Math.max(1.5, size * 0.055)); ctx.globalAlpha = 1; continue; }
          fillGlyph(ctx, glyphs, { ...g, x: x + g.x, y: y + g.y, alpha }, color);
        }
      };
      for (const r of L.rows) {
        if (frame > 0) paint(r.label, r.labelX, r.labelY, frame);
        for (const c of r.cells) { const u = slotU(c.slot); if (u > 0) paint(c.laid, c.x, c.y, Math.min(1, u * 1.5)); }
        for (const a of r.arrows) {
          const u = slotU(a.slot);
          if (u <= 0) continue;
          // the arrow drawn on from its start, its head once it is there
          const x1 = a.x0 + (a.x1 - a.x0) * u, y1 = a.y0 + (a.y1 - a.y0) * u;
          ctx.strokeStyle = accent;
          ctx.lineWidth = Math.max(1.5, size * 0.06);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x0, a.y0); ctx.lineTo(x1, y1);
          if (u >= 1) {
            const ang = Math.atan2(a.y1 - a.y0, a.x1 - a.x0), hl = size * 0.32;
            for (const d of [-0.45, 0.45]) { ctx.moveTo(a.x1, a.y1); ctx.lineTo(a.x1 - hl * Math.cos(ang + d), a.y1 - hl * Math.sin(ang + d)); }
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    },
  },
};

// ── the geometry ─────────────────────────────────────────────
const NUM = '(-?\\d+(?:\\.\\d+)?)';
const PT = new RegExp(`^\\(\\s*${NUM}\\s*,\\s*${NUM}\\s*\\)$`);

/**
 * A figure written one line each (plan P10.3): points `A = (0, 0)`, a point that moves `C = (1, 3) -> (3, 1)`, points
 * made from others (`M = mid A B`, `P = on A B 0.25`, `H = foot C A B`, `I = cross A B C D`), and what is drawn:
 * `segment A B`, `line A B`, `ray A B`, `circle A B` (centred on A, through B), `circle O 2`, `polygon A B C`,
 * `angle B A C` (the arc at A), `right A H C` (a right angle at H). Every part follows its points: move C and the
 * foot, the circle and the angle follow. `motion` (0 to 1) says how far the moving points have gone.
 */
export function parseGeometry(text) {
  const defs = [], draws = [], names = new Set();
  String(text ?? '').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean).forEach((line, k) => {
    const where = `line ${k + 1}`;
    const need = (id) => { if (!names.has(id)) throw new Error(`${where}: "${id}" is not a point defined above`); return id; };
    const def = /^([A-Za-z][\w']*)\s*=\s*(.+)$/.exec(line);
    if (def) {
      const [, id, rest] = def;
      const move = rest.split('->').map((x) => x.trim());
      const at = PT.exec(move[0]);
      if (at) {
        const to = move[1] ? PT.exec(move[1]) : null;
        if (move[1] && !to) throw new Error(`${where}: "${move[1]}" is not a point (x, y)`);
        defs.push({ id, kind: 'at', from: [+at[1], +at[2]], to: to ? [+to[1], +to[2]] : null });
      } else {
        const w = rest.split(/\s+/);
        const arity = { mid: 2, on: 3, foot: 3, cross: 4 }[w[0]];
        if (!arity || w.length !== arity + 1) throw new Error(`${where}: a point is (x, y), "mid A B", "on A B 0.5", "foot C A B" or "cross A B C D" (found "${rest}")`);
        const args = w.slice(1);
        if (w[0] === 'on') { need(args[0]); need(args[1]); if (!Number.isFinite(+args[2])) throw new Error(`${where}: "on A B t" takes a number`); }
        else args.forEach(need);
        defs.push({ id, kind: w[0], args });
      }
      names.add(id);
      draws.push({ kind: 'point', args: [id], line: k + 1 });
      return;
    }
    const w = line.split(/\s+/), arity = { segment: 2, line: 2, ray: 2, circle: 2, polygon: -3, angle: 3, right: 3 }[w[0]];
    if (arity === undefined) throw new Error(`${where}: "${line}" is neither a point nor a part (segment, line, ray, circle, polygon, angle, right)`);
    const args = w.slice(1);
    if (arity < 0 ? args.length < -arity : args.length !== arity) throw new Error(`${where}: "${w[0]}" takes ${arity < 0 ? `${-arity} points or more` : `${arity} points`}`);
    if (w[0] === 'circle' && !names.has(args[1]) && Number.isFinite(+args[1])) need(args[0]);
    else args.forEach(need);
    draws.push({ kind: w[0], args, line: k + 1 });
  });
  if (!defs.length) throw new Error('the figure has no point');
  return { defs, draws };
}

/** the figure's points where `motion` puts them, each made from those above it */
export function geometryPoints(fig, motion = 0) {
  const P = {};
  const m = Math.min(1, Math.max(0, motion));
  for (const d of fig.defs) {
    const a = (i) => P[d.args[i]];
    if (d.kind === 'at') P[d.id] = d.to ? [d.from[0] + (d.to[0] - d.from[0]) * m, d.from[1] + (d.to[1] - d.from[1]) * m] : d.from;
    else if (d.kind === 'mid') P[d.id] = [(a(0)[0] + a(1)[0]) / 2, (a(0)[1] + a(1)[1]) / 2];
    else if (d.kind === 'on') { const t = +d.args[2]; P[d.id] = [a(0)[0] + (a(1)[0] - a(0)[0]) * t, a(0)[1] + (a(1)[1] - a(0)[1]) * t]; }
    else if (d.kind === 'foot') {
      const [c, p, q] = [a(0), a(1), a(2)], dx = q[0] - p[0], dy = q[1] - p[1], len = dx * dx + dy * dy || 1;
      const t = ((c[0] - p[0]) * dx + (c[1] - p[1]) * dy) / len;
      P[d.id] = [p[0] + dx * t, p[1] + dy * t];
    } else if (d.kind === 'cross') {
      const [p1, p2, p3, p4] = [a(0), a(1), a(2), a(3)];
      const den = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
      if (Math.abs(den) < 1e-9) P[d.id] = [NaN, NaN];
      else {
        const t = ((p1[0] - p3[0]) * (p3[1] - p4[1]) - (p1[1] - p3[1]) * (p3[0] - p4[0])) / den;
        P[d.id] = [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
      }
    }
  }
  return P;
}

/**
 * The figure in px: the view fitted to every point's path and every circle (y up, as on paper), each part's
 * geometry at this motion, in the order written. Lines and rays run to the view's edge.
 */
export function geometryLayout(text, motion, w, h) {
  const fig = parseGeometry(text);
  // the view: every point at both ends of its move, and the circles' extents
  const ends = [geometryPoints(fig, 0), geometryPoints(fig, 1), geometryPoints(fig, motion)];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = ([x, y], r = 0) => { if (!Number.isFinite(x) || !Number.isFinite(y)) return; x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r); };
  for (const P of ends) {
    for (const v of Object.values(P)) grow(v);
    for (const d of fig.draws) if (d.kind === 'circle') { const c = P[d.args[0]], r = P[d.args[1]] ? Math.hypot(P[d.args[1]][0] - c[0], P[d.args[1]][1] - c[1]) : +d.args[1]; grow(c, r); }
  }
  const span = Math.max(x1 - x0, y1 - y0, 1e-6), margin = span * 0.12;
  const k = Math.min(w / (x1 - x0 + margin * 2 || 1), h / (y1 - y0 + margin * 2 || 1));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const toPx = ([x, y]) => [(x - cx) * k, -(y - cy) * k];
  const P = geometryPoints(fig, motion), at = (id) => toPx(P[id]);
  const reach = Math.hypot(w, h);
  const parts = fig.draws.map((d) => {
    const [a, b, c] = d.args.map((id) => (P[id] ? at(id) : null));
    if (d.kind === 'point') return { kind: 'point', name: d.args[0], at: a };
    if (d.kind === 'segment') return { kind: 'path', pts: [a, b] };
    if (d.kind === 'polygon') return { kind: 'path', pts: [...d.args.map(at), at(d.args[0])] };
    if (d.kind === 'line' || d.kind === 'ray') {
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, ux = (dx / len) * reach, uy = (dy / len) * reach;
      return { kind: 'path', pts: d.kind === 'line' ? [[a[0] - ux, a[1] - uy], [a[0] + ux, a[1] + uy]] : [a, [a[0] + ux, a[1] + uy]] };
    }
    if (d.kind === 'circle') return { kind: 'circle', at: a, r: b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : +d.args[1] * k };
    // an angle's arc at its middle point, from the first ray to the second the short way round; a right angle's square
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const a1 = Math.atan2(v1[1], v1[0]); let a2 = Math.atan2(v2[1], v2[0]);
    let sweep = a2 - a1; while (sweep > Math.PI) sweep -= Math.PI * 2; while (sweep < -Math.PI) sweep += Math.PI * 2;
    // the same size everywhere in the figure, smaller only on a short side
    const arm = Math.min(Math.hypot(...v1), Math.hypot(...v2)), r = Math.min(arm * 0.45, reach * 0.045);
    if (d.kind === 'angle') return { kind: 'arc', at: b, r, from: a1, sweep };
    const u1 = v1.map((x) => (x / (Math.hypot(...v1) || 1)) * r * 0.6), u2 = v2.map((x) => (x / (Math.hypot(...v2) || 1)) * r * 0.6);
    return { kind: 'path', pts: [[b[0] + u1[0], b[1] + u1[1]], [b[0] + u1[0] + u2[0], b[1] + u1[1] + u2[1]], [b[0] + u2[0], b[1] + u2[1]]] };
  });
  return { parts, scale: k, points: Object.fromEntries(Object.keys(P).map((id) => [id, at(id)])) };
}

const geometryNode = {
  type: 'math.geometry', title: 'Geometry', category: 'Math',
  description: 'a figure of points, segments, lines, circles and angles defined from each other, drawn in order, its parts following when a point moves',
  ai: { when: 'a geometry construction that moves: a triangle and its altitude, a circle through a point, a midpoint, a moving point whose construction follows', avoid: 'a figure the model did not check; more than a dozen parts on screen' },
  props: {
    figure: { type: 'string', default: 'A = (0, 0)\nB = (4, 0)\nC = (1, 3) -> (3, 2.5)\npolygon A B C\nH = foot C A B\nsegment C H\nright C H B', label: 'Figure', animatable: false, description: 'one line each: points "A = (0, 0)", a moving point "C = (1, 3) -> (3, 1)", "M = mid A B", "H = foot C A B", "I = cross A B C D", "P = on A B 0.5"; parts "segment A B", "line A B", "ray A B", "circle A B", "circle O 2", "polygon A B C", "angle B A C", "right A H C"' },
    glyphs: { type: 'asset', assetType: 'json', default: null, nullable: true, packFile: 'glyphs.json', label: 'Glyphs', animatable: false, description: 'the font\'s glyph table, copied into the project by the formula tool' },
    progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: 'the figure drawn on, part by part, in the order written' },
    motion: { type: 'number', default: 0, min: 0, max: 1, step: 0.001, label: 'Motion', description: 'how far the moving points have gone, from their first place (0) to their last (1)' },
    size: { type: 'vec2', default: [800, 600], unit: 'px', label: 'Size' },
    labelSize: { type: 'number', default: 36, min: 12, unit: 'px', label: 'Label size' },
    fill: { type: 'paint', default: '@text', label: 'Ink' },
    accent: { type: 'paint', default: '@accent', label: 'Accent', description: 'the colour of the moving points and of the angles' },
  },
  bounds(p) { const [w, h] = p.size ?? [800, 600]; return { x: -w / 2, y: -h / 2, w, h }; },
  render: {
    canvas2d(ctx, p, host) {
      let glyphs = null;
      try { glyphs = p.glyphs ? host.asset(p.glyphs) : null; } catch { glyphs = null; }
      const [w, h] = p.size ?? [800, 600], ink = typeof p.fill === 'string' ? p.fill : '#F4F5F7', accent = typeof p.accent === 'string' ? p.accent : ink;
      const L = geometryLayout(p.figure, p.motion ?? 0, w, h);
      const fig = parseGeometry(p.figure);
      const moving = new Set(fig.defs.filter((d) => d.kind === 'at' && d.to).map((d) => d.id));
      const n = L.parts.length, pr = Math.min(1, Math.max(0, p.progress ?? 1));
      const uOf = (i) => Math.min(1, Math.max(0, pr * n * 1.15 - i * 1.15 + 0.15));
      const lw = Math.max(1.5, Math.min(w, h) * 0.006), dot = Math.max(3, Math.min(w, h) * 0.011);
      ctx.save();
      // the parts drawn on in order, clipped to the layer's box (a line runs to the edge)
      ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h); ctx.clip();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      L.parts.forEach((part, i) => {
        const u = uOf(i);
        if (u <= 0 || part.kind === 'point') return;
        ctx.strokeStyle = part.kind === 'arc' ? accent : ink;
        ctx.lineWidth = lw;
        ctx.beginPath();
        if (part.kind === 'path') {
          // drawn on along its length
          const segs = part.pts.slice(1).map((q, j) => Math.hypot(q[0] - part.pts[j][0], q[1] - part.pts[j][1]));
          let left = segs.reduce((a, b) => a + b, 0) * u;
          ctx.moveTo(...part.pts[0]);
          for (let j = 0; j < segs.length && left > 0; j++) {
            const f = Math.min(1, left / (segs[j] || 1)), a = part.pts[j], b = part.pts[j + 1];
            ctx.lineTo(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
            left -= segs[j];
          }
        } else if (part.kind === 'circle') ctx.arc(part.at[0], part.at[1], Math.max(0, part.r), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * u);
        else if (part.kind === 'arc') ctx.arc(part.at[0], part.at[1], part.r, part.from, part.from + part.sweep * u, part.sweep < 0);
        ctx.stroke();
      });
      // the points over the lines, each with its name beside it, away from the figure's middle
      const names = Object.keys(L.points);
      const centre = names.reduce((acc, id) => [acc[0] + L.points[id][0] / names.length, acc[1] + L.points[id][1] / names.length], [0, 0]);
      L.parts.forEach((part, i) => {
        if (part.kind !== 'point') return;
        const u = uOf(i);
        if (u <= 0 || !Number.isFinite(part.at[0])) return;
        ctx.globalAlpha = Math.min(1, u * 1.5);
        ctx.fillStyle = moving.has(part.name) ? accent : ink;
        ctx.beginPath(); ctx.arc(part.at[0], part.at[1], dot, 0, Math.PI * 2); ctx.fill();
        if (glyphs?.glyphs) {
          const laid = laidOut(part.name, p.labelSize ?? 36, glyphs);
          let dx = part.at[0] - centre[0], dy = part.at[1] - centre[1];
          const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
          const off = (p.labelSize ?? 36) * 0.75, lx = part.at[0] + dx * off - laid.width / 2, ly = part.at[1] + dy * off + (p.labelSize ?? 36) * 0.32;
          for (const g of laid.placed) if (!g.rule) fillGlyph(ctx, glyphs, { ...g, x: lx + g.x, y: ly + g.y, alpha: Math.min(1, u * 1.5) }, ink);
        }
        ctx.globalAlpha = 1;
      });
      ctx.restore();
    },
  },
};

// ── the graph of a function ──────────────────────────────────
const FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, ln: Math.log, log: Math.log10, sqrt: Math.sqrt, abs: Math.abs, asin: Math.asin, acos: Math.acos, atan: Math.atan, floor: Math.floor };
const CONSTS = { pi: Math.PI, e: Math.E };

/**
 * A function of x read without eval (plan P10.4): numbers, x, + − × ÷ and ^ (right to left), brackets, the functions
 * sin cos tan exp ln log sqrt abs asin acos atan floor, the constants pi and e, and a product written without its
 * sign (2x, 3(x+1), x sin x). Returns the function; an error names where the text stops making sense.
 */
export function parseExpr(src) {
  const text = String(src ?? '').replace(/\*\*/g, '^').replace(/·|×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  const tokens = [];
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^(\d+(\.\d*)?|\.\d+)/.exec(text.slice(i));
    if (num) { tokens.push({ t: 'num', v: +num[0], at: i }); i += num[0].length; continue; }
    const word = /^[a-zA-Z]+/.exec(text.slice(i));
    if (word) {
      // a run of letters: a function's name, a constant, or x's (xx is x times x)
      let w = word[0], j = i;
      while (w) {
        const name = Object.keys(FUNCS).concat(Object.keys(CONSTS)).sort((a, b) => b.length - a.length).find((n) => w.startsWith(n));
        if (name) { tokens.push(FUNCS[name] ? { t: 'fn', v: name, at: j } : { t: 'num', v: CONSTS[name], at: j }); w = w.slice(name.length); j += name.length; }
        else if (w[0] === 'x') { tokens.push({ t: 'x', at: j }); w = w.slice(1); j++; }
        else throw new Error(`"${w}" at position ${j}: the names known are x, ${Object.keys(FUNCS).join(', ')}, pi and e`);
      }
      i += word[0].length;
      continue;
    }
    if ('+-*/^()'.includes(c)) { tokens.push({ t: c, at: i }); i++; continue; }
    throw new Error(`"${c}" at position ${i} is not part of a formula of x`);
  }
  let k = 0;
  const peek = () => tokens[k];
  const fail = (why) => { throw new Error(`${why} at position ${peek()?.at ?? text.length} of "${text}"`); };
  // expr := term (± term)*; term := unary ((×|÷|implicit) unary)*; unary := −unary | power; power := atom (^ unary)?
  const expr = () => { let a = term(); while (peek()?.t === '+' || peek()?.t === '-') { const op = tokens[k++].t, b = term(), l = a; a = op === '+' ? (x) => l(x) + b(x) : (x) => l(x) - b(x); } return a; };
  const startsAtom = (tk) => tk && (tk.t === 'num' || tk.t === 'x' || tk.t === 'fn' || tk.t === '(');
  const term = () => {
    let a = unary();
    for (;;) {
      const tk = peek();
      if (tk?.t === '*' || tk?.t === '/') { k++; const b = unary(), l = a; a = tk.t === '*' ? (x) => l(x) * b(x) : (x) => l(x) / b(x); }
      else if (startsAtom(tk)) { const b = power(), l = a; a = (x) => l(x) * b(x); }
      else return a;
    }
  };
  const unary = () => { if (peek()?.t === '-') { k++; const a = unary(); return (x) => -a(x); } if (peek()?.t === '+') { k++; return unary(); } return power(); };
  const power = () => { const a = atom(); if (peek()?.t === '^') { k++; const b = unary(); return (x) => Math.pow(a(x), b(x)); } return a; };
  const atom = () => {
    const tk = tokens[k++];
    if (!tk) fail('the formula ends too soon');
    if (tk.t === 'num') return () => tk.v;
    if (tk.t === 'x') return (x) => x;
    if (tk.t === '(') { const a = expr(); if (peek()?.t !== ')') fail('a bracket left open'); k++; return a; }
    if (tk.t === 'fn') {
      const f = FUNCS[tk.v];
      // sin(x), or sin x: the function of what follows, a power on the function's name squaring its value (sin^2 x)
      if (peek()?.t === '^') { k++; const pw = unary(), a = power(); return (x) => Math.pow(f(a(x)), pw(x)); }
      const a = power();
      return (x) => f(a(x));
    }
    k--;
    fail(`"${tk.t}" where a number, x or a bracket was expected`);
  };
  const f = expr();
  if (k < tokens.length) fail('more after the formula');
  return f;
}

/** a round step for an axis of this span: 1, 2 or 5 times a power of ten, about `count` steps across */
export function tickStep(span, count = 6) {
  const raw = Math.abs(span) / count, p10 = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  return [1, 2, 5, 10].map((m) => m * p10).find((s2) => s2 >= raw) ?? 10 * p10;
}

/**
 * The graph placed in a box w × h (y up, as on paper): the curve sampled, broken where the function is undefined or
 * leaps; the y range read from the curve when not given; the axes, the ticks, the tangent at a point, the area between
 * two bounds. Pure.
 */
export function plotLayout(p, w, h) {
  const f = parseExpr(p.expr);
  const x0 = Number.isFinite(p.xMin) ? p.xMin : -5, x1 = Number.isFinite(p.xMax) && p.xMax > x0 ? p.xMax : x0 + 10;
  const N = 400, xs = Array.from({ length: N + 1 }, (_, i) => x0 + ((x1 - x0) * i) / N), ys = xs.map((x) => f(x));
  let y0 = p.yMin, y1 = p.yMax;
  if (!(Number.isFinite(y0) && Number.isFinite(y1) && y1 > y0)) {
    // the curve's range, its far tails trimmed (a pole would flatten everything), the x axis kept in view
    const ok = ys.filter(Number.isFinite).sort((a, b) => a - b);
    const lo = ok.length ? ok[Math.floor(ok.length * 0.02)] : -1, hi = ok.length ? ok[Math.ceil(ok.length * 0.98) - 1] : 1;
    y0 = Math.min(lo, 0); y1 = Math.max(hi, 0);
    if (y1 - y0 < 1e-9) { y0 -= 1; y1 += 1; }
    const m = (y1 - y0) * 0.08; y0 -= m; y1 += m;
  }
  const X = (x) => ((x - x0) / (x1 - x0) - 0.5) * w, Y = (y) => -((y - y0) / (y1 - y0) - 0.5) * h;
  // the curve in runs, a new run where it is undefined or leaps across most of the box
  const runs = [];
  let run = [];
  xs.forEach((x, i) => {
    const y = ys[i];
    const leap = run.length && Math.abs(Y(y) - run[run.length - 1][1]) > h * 0.9;
    if (!Number.isFinite(y) || leap) { if (run.length > 1) runs.push(run); run = []; if (!Number.isFinite(y)) return; }
    run.push([+X(x).toFixed(2), +Math.max(-h * 4, Math.min(h * 4, Y(y))).toFixed(2), x]);
  });
  if (run.length > 1) runs.push(run);
  const sx = tickStep(x1 - x0, Math.max(3, Math.round(w / 140))), sy = tickStep(y1 - y0, Math.max(3, Math.round(h / 110)));
  const ticks = (a, b, st) => { const out = []; for (let v = Math.ceil(a / st) * st; v <= b + 1e-9; v += st) if (Math.abs(v) > st * 1e-6) out.push(+v.toFixed(10)); return out; };
  const axisY = Math.min(h / 2, Math.max(-h / 2, Y(0))), axisX = Math.min(w / 2, Math.max(-w / 2, X(0)));
  const out = { X, Y, runs, x0, x1, y0, y1, axisX, axisY, xTicks: ticks(x0, x1, sx).map((v) => ({ v, at: X(v) })), yTicks: ticks(y0, y1, sy).map((v) => ({ v, at: Y(v) })) };
  // the tangent: the slope by a central difference, a line through the point across the box
  if (Number.isFinite(p.tangentAt) && p.tangentAt >= x0 && p.tangentAt <= x1) {
    const a = p.tangentAt, d = (x1 - x0) * 1e-5, ya = f(a), m = (f(a + d) - f(a - d)) / (2 * d);
    if (Number.isFinite(ya) && Number.isFinite(m)) {
      const half = (x1 - x0) * 0.18;
      out.tangent = { x: a, y: ya, slope: m, at: [X(a), Y(ya)], from: [X(a - half), Y(ya - m * half)], to: [X(a + half), Y(ya + m * half)] };
    }
  }
  // the area between the curve and the x axis from one bound to the other, as a polygon
  if (Number.isFinite(p.areaFrom) && Number.isFinite(p.areaTo) && p.areaTo !== p.areaFrom) {
    const a = Math.max(x0, Math.min(p.areaFrom, p.areaTo)), b = Math.min(x1, Math.max(p.areaFrom, p.areaTo)), M = 160;
    const pts = [];
    for (let i = 0; i <= M; i++) { const x = a + ((b - a) * i) / M, y = f(x); if (Number.isFinite(y)) pts.push([X(x), Math.max(-h, Math.min(h, Y(y)))]); }
    let sum = 0;
    for (let i = 0; i < M; i++) { const xa = a + ((b - a) * i) / M, xb = a + ((b - a) * (i + 1)) / M, ya = f(xa), yb = f(xb); if (Number.isFinite(ya) && Number.isFinite(yb)) sum += ((ya + yb) / 2) * (xb - xa); }
    out.area = { from: a, to: b, pts: [[X(a), axisY], ...pts, [X(b), axisY]], value: sum };
  }
  return out;
}

const plotNode = {
  type: 'math.plot', title: 'Function graph', category: 'Math',
  description: 'the graph of a function of x on its axes, drawn on from the left, with a tangent that can slide along it and the area under it between two bounds',
  ai: { when: 'a lesson on a function: its shape, a tangent at a point (the derivative), the area under it (the integral)', avoid: 'a function the model did not check; a range that hides what matters' },
  props: {
    expr: { type: 'string', default: 'x^2/4 - 1', label: 'Function', animatable: false, description: 'f(x) without eval: + − × ÷ ^, brackets, sin cos tan exp ln log sqrt abs, pi, e; "2x" multiplies' },
    xMin: { type: 'number', default: -5, label: 'x from', animatable: false },
    xMax: { type: 'number', default: 5, label: 'x to', animatable: false },
    yMin: { type: 'number', default: null, nullable: true, label: 'y from', animatable: false, description: 'empty: read from the curve' },
    yMax: { type: 'number', default: null, nullable: true, label: 'y to', animatable: false, description: 'empty: read from the curve' },
    progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: 'the axes, then the curve drawn on from the left' },
    tangentAt: { type: 'number', default: null, nullable: true, label: 'Tangent at', description: 'the x where the tangent touches; keyed, it slides along the curve; empty: none' },
    areaFrom: { type: 'number', default: null, nullable: true, label: 'Area from', animatable: false },
    areaTo: { type: 'number', default: null, nullable: true, label: 'Area to', description: 'keyed from the first bound, the area grows' },
    glyphs: { type: 'asset', assetType: 'json', default: null, nullable: true, packFile: 'glyphs.json', label: 'Glyphs', animatable: false, description: 'the font\'s glyph table, copied into the project by the formula tool' },
    size: { type: 'vec2', default: [900, 560], unit: 'px', label: 'Size' },
    labelSize: { type: 'number', default: 24, min: 10, unit: 'px', label: 'Label size' },
    fill: { type: 'paint', default: '@text', label: 'Ink' },
    accent: { type: 'paint', default: '@accent', label: 'Accent', description: 'the colour of the curve, its tangent and its area' },
  },
  bounds(p) { const [w, h] = p.size ?? [900, 560]; return { x: -w / 2, y: -h / 2, w, h }; },
  render: {
    canvas2d(ctx, p, host) {
      let glyphs = null;
      try { glyphs = p.glyphs ? host.asset(p.glyphs) : null; } catch { glyphs = null; }
      const [w, h] = p.size ?? [900, 560], ink = typeof p.fill === 'string' ? p.fill : '#F4F5F7', accent = typeof p.accent === 'string' ? p.accent : ink;
      const L = plotLayout(p, w, h);
      const pr = Math.min(1, Math.max(0, p.progress ?? 1)), axes = Math.min(1, pr / 0.2), curve = Math.min(1, Math.max(0, (pr - 0.2) / 0.8));
      const lw = Math.max(1, Math.min(w, h) * 0.003), ts = p.labelSize ?? 24;
      ctx.save();
      ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h); ctx.clip();
      // the area first, under everything
      if (L.area && curve > 0) {
        ctx.globalAlpha = 0.28 * curve;
        ctx.fillStyle = accent;
        ctx.beginPath();
        L.area.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
      }
      // the axes and their ticks
      ctx.globalAlpha = axes;
      ctx.strokeStyle = ink; ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(-w / 2, L.axisY); ctx.lineTo(w / 2, L.axisY);
      ctx.moveTo(L.axisX, h / 2); ctx.lineTo(L.axisX, -h / 2);
      for (const t of L.xTicks) { ctx.moveTo(t.at, L.axisY - ts * 0.25); ctx.lineTo(t.at, L.axisY + ts * 0.25); }
      for (const t of L.yTicks) { ctx.moveTo(L.axisX - ts * 0.25, t.at); ctx.lineTo(L.axisX + ts * 0.25, t.at); }
      ctx.stroke();
      if (glyphs?.glyphs) {
        const label = (v, x, y, align) => {
          const laid = laidOut(String(v).replace('-', '−'), ts, glyphs);
          const lx = align === 'center' ? x - laid.width / 2 : align === 'right' ? x - laid.width : x;
          for (const g of laid.placed) if (!g.rule) fillGlyph(ctx, glyphs, { ...g, x: lx + g.x, y: y + g.y, alpha: axes }, ink);
        };
        for (const t of L.xTicks) label(t.v, t.at, L.axisY + ts * 1.25, 'center');
        for (const t of L.yTicks) label(t.v, L.axisX - ts * 0.45, t.at + ts * 0.32, 'right');
      }
      ctx.globalAlpha = 1;
      // the curve, drawn on from the left
      if (curve > 0) {
        const xEnd = L.x0 + (L.x1 - L.x0) * curve;
        ctx.strokeStyle = accent; ctx.lineWidth = lw * 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        for (const run of L.runs) {
          let started = false;
          for (const [x, y, xv] of run) { if (xv > xEnd) break; if (started) ctx.lineTo(x, y); else { ctx.moveTo(x, y); started = true; } }
        }
        ctx.stroke();
      }
      // the tangent and its point, once the curve has reached it
      if (L.tangent && curve > 0 && L.tangent.x <= L.x0 + (L.x1 - L.x0) * curve + 1e-9) {
        ctx.strokeStyle = ink; ctx.lineWidth = lw * 1.6;
        ctx.beginPath(); ctx.moveTo(...L.tangent.from); ctx.lineTo(...L.tangent.to); ctx.stroke();
        ctx.fillStyle = accent;
        ctx.beginPath(); ctx.arc(...L.tangent.at, lw * 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    },
  },
};

// ── the tool ─────────────────────────────────────────────────
const GLYPHS_PATH = 'assets/math/glyphs.json';

/** the glyph table's asset in the project, added once (its id; the ops that add it pushed onto `ops`) */
async function glyphAsset(ctx, glyphs, ops) {
  let gid = Object.entries(ctx.doc.assets).find(([, x]) => x.type === 'json' && x.src === GLYPHS_PATH)?.[0];
  if (!gid) {
    const path = await ctx.writeFile(GLYPHS_PATH, JSON.stringify(glyphs));
    gid = 'math-glyphs';
    for (let n = 2; ctx.doc.assets[gid]; n++) gid = `math-glyphs-${n}`;
    ops.push({ op: 'add', path: '/assets/' + gid, value: { type: 'json', src: path, name: 'Math glyphs' } });
  }
  return gid;
}

const variationTool = {
  name: 'variation-table', title: 'Show a variation table',
  description: 'a variation table (the values of x, the signs of the derivative, the arrows of the variations), written as rows of TeX, revealed from left to right',
  input: {
    type: 'object',
    properties: {
      rows: { type: 'array', items: { type: 'string' }, title: 'Rows', description: '["x: -\\infty, 1, +\\infty", "f\'(x): -, 0, +", "f(x): +\\infty, \\searrow, -2, \\nearrow, +\\infty"]' },
      size: { type: 'number', title: 'Size', description: 'the em in px; 24 at least on a 1080-high frame' },
      seconds: { type: 'number', title: 'Seconds' },
    },
    required: ['rows'],
  },
  ai: { when: 'a function\'s study in a lesson: its derivative\'s sign and its variations, computed first', avoid: 'values not computed; more than five values of x' },
  async run({ rows, size, seconds }, ctx) {
    const comp = ctx.doc.compositions[ctx.compId];
    const portrait = comp.height > comp.width;
    const floor = Math.round((portrait ? 28 / 1920 : 24 / 1080) * comp.height);
    const text = (Array.isArray(rows) ? rows : String(rows ?? '').split('\n')).map((r) => String(r).trim()).filter(Boolean).join('\n');
    let glyphs;
    try { glyphs = JSON.parse(await ctx.packFile('glyphs.json')); } catch { glyphs = null; }
    if (!glyphs?.glyphs) throw new Error('the font\'s glyph table is missing beside the pack');
    let em = Math.max(floor, Math.round(size ?? (portrait ? 40 : 44)));
    // the table fits the frame: smaller type if it is too wide, never under the floor
    let L = variationLayout(text, em, glyphs);
    const room = Math.min(comp.width * 0.88 / L.w, comp.height * 0.8 / L.h);
    if (room < 1) { em = Math.max(floor, Math.floor(em * room)); L = variationLayout(text, em, glyphs); }
    const ops = [];
    const gid = await glyphAsset(ctx, glyphs, ops);
    const dur = Math.max(3, Math.min(20, seconds ?? 1.5 + L.slots * 0.7));
    const cid = 'variations-' + Date.now().toString(36);
    const layer = {
      type: 'math.variations', name: 'Variation table', in: 0.2, out: dur,
      transform: { position: [Math.round(comp.width / 2), Math.round(comp.height / 2)] },
      props: { rows: text, glyphs: gid, size: em, fill: ctx.doc.tokens?.text?.type === 'color' ? '@text' : '#F4F5F7', progress: { $k: [{ t: 0.2, v: 0 }, { t: Math.round((0.2 + Math.min(dur * 0.6, L.slots * 0.6)) * 1000) / 1000, v: 1 }] } },
    };
    ops.push({ op: 'add', path: '/compositions/' + cid, value: { name: 'Variation table', width: comp.width, height: comp.height, fps: comp.fps ?? 30, duration: dur, background: comp.background, layers: { t: layer }, order: ['t'] } });
    return { ops, label: 'Variation table', text: `A variation table of ${L.n} values of x and ${L.rows.length - 1} rows at ${em} px, revealed from left to right over ${L.slots} columns, on screen ${dur.toFixed(1)} s.${em === floor && room < 1 ? ' It is at the smallest size that reads: fewer values of x would let it grow.' : ''}` };
  },
};

const geometryTool = {
  name: 'geometry', title: 'Draw a figure',
  description: 'a geometry figure written one line each (points, midpoints, feet, segments, lines, circles, angles), drawn on in order, a moving point carrying its construction with it',
  input: {
    type: 'object',
    properties: {
      figure: { type: 'array', items: { type: 'string' }, title: 'Figure', description: '["A = (0, 0)", "B = (4, 0)", "C = (1, 3) -> (3, 2.5)", "polygon A B C", "H = foot C A B", "segment C H", "right C H B"]' },
      seconds: { type: 'number', title: 'Seconds' },
    },
    required: ['figure'],
  },
  ai: { when: 'a construction drawn step by step: then a point moved to show what stays true', avoid: 'coordinates not checked; a figure crowded past a dozen parts' },
  async run({ figure, seconds }, ctx) {
    const comp = ctx.doc.compositions[ctx.compId];
    const text = (Array.isArray(figure) ? figure : String(figure ?? '').split('\n')).map((r) => String(r).trim()).filter(Boolean).join('\n');
    const fig = parseGeometry(text);
    let glyphs;
    try { glyphs = JSON.parse(await ctx.packFile('glyphs.json')); } catch { glyphs = null; }
    if (!glyphs?.glyphs) throw new Error('the font\'s glyph table is missing beside the pack');
    const ops = [];
    const gid = await glyphAsset(ctx, glyphs, ops);
    const moves = fig.defs.some((d) => d.kind === 'at' && d.to);
    const draw = Math.max(1.5, fig.draws.length * 0.45);
    const dur = Math.max(3, Math.min(30, seconds ?? 0.2 + draw + (moves ? 3.2 : 1.5)));
    const r3 = (x) => Math.round(x * 1000) / 1000;
    const side = Math.round(Math.min(comp.width, comp.height) * 0.8);
    const portrait = comp.height > comp.width;
    const cid = 'geometry-' + Date.now().toString(36);
    const layer = {
      type: 'math.geometry', name: 'Figure', in: 0.2, out: dur,
      transform: { position: [Math.round(comp.width / 2), Math.round(comp.height / 2)] },
      props: {
        figure: text, glyphs: gid, size: portrait ? [side, Math.round(side * 1.2)] : [Math.round(side * 1.4), side], labelSize: Math.max(24, Math.round(comp.height * 0.033)),
        fill: ctx.doc.tokens?.text?.type === 'color' ? '@text' : '#F4F5F7',
        progress: { $k: [{ t: 0.2, v: 0 }, { t: r3(0.2 + draw), v: 1 }] },
        ...(moves ? { motion: { $k: [{ t: r3(0.2 + draw + 0.5), v: 0, ease: [0.45, 0, 0.55, 1] }, { t: r3(0.2 + draw + 2.7), v: 1 }] } } : {}),
      },
    };
    ops.push({ op: 'add', path: '/compositions/' + cid, value: { name: 'Figure', width: comp.width, height: comp.height, fps: comp.fps ?? 30, duration: dur, background: comp.background, layers: { g: layer }, order: ['g'] } });
    return { ops, label: 'Figure', text: `A figure of ${fig.defs.length} points and ${fig.draws.filter((d) => d.kind !== 'point').length} parts, drawn on in ${draw.toFixed(1)} s${moves ? ', then its moving points carried to their last place, the construction following' : ''}; on screen ${dur.toFixed(1)} s.` };
  },
};

const plotTool = {
  name: 'plot', title: 'Plot a function',
  description: 'the graph of a function of x, drawn on, with a tangent sliding from one x to another and the area under the curve between two bounds filling in',
  input: {
    type: 'object',
    properties: {
      expr: { type: 'string', title: 'Function', description: '"x^2/4 - 1", "sin(x)", "exp(-x^2)"' },
      xMin: { type: 'number', title: 'x from' }, xMax: { type: 'number', title: 'x to' },
      tangentFrom: { type: 'number', title: 'Tangent from', description: 'the x where the tangent first touches' },
      tangentTo: { type: 'number', title: 'Tangent to', description: 'the x it slides to (the same: it stays)' },
      areaFrom: { type: 'number', title: 'Area from' }, areaTo: { type: 'number', title: 'Area to' },
      seconds: { type: 'number', title: 'Seconds' },
    },
    required: ['expr'],
  },
  ai: { when: 'a function\'s graph on its axes: its curve, then its derivative as a sliding tangent, or its integral as an area', avoid: 'a function not checked; bounds outside the range shown' },
  async run({ expr, xMin = -5, xMax = 5, tangentFrom, tangentTo, areaFrom, areaTo, seconds }, ctx) {
    const comp = ctx.doc.compositions[ctx.compId];
    parseExpr(expr);
    if (!(xMax > xMin)) throw new Error('"x to" must be past "x from"');
    let glyphs;
    try { glyphs = JSON.parse(await ctx.packFile('glyphs.json')); } catch { glyphs = null; }
    if (!glyphs?.glyphs) throw new Error('the font\'s glyph table is missing beside the pack');
    const ops = [];
    const gid = await glyphAsset(ctx, glyphs, ops);
    const r3 = (x) => Math.round(x * 1000) / 1000;
    const draw = 2.4, hasT = Number.isFinite(tangentFrom), hasA = Number.isFinite(areaFrom) && Number.isFinite(areaTo);
    let t = 0.2 + draw + 0.4;
    const tKeys = hasT ? [{ t: r3(t), v: tangentFrom, ease: [0.45, 0, 0.55, 1] }, { t: r3(t + (Number.isFinite(tangentTo) && tangentTo !== tangentFrom ? 3 : 0.01)), v: Number.isFinite(tangentTo) ? tangentTo : tangentFrom }] : null;
    if (hasT) t += 3.4;
    const aKeys = hasA ? [{ t: r3(t), v: areaFrom }, { t: r3(t + 1.6), v: areaTo }] : null;
    if (hasA) t += 2;
    const dur = Math.max(4, Math.min(30, seconds ?? t + 1.2));
    const portrait = comp.height > comp.width, w = Math.round(comp.width * (portrait ? 0.86 : 0.7)), h = Math.round(comp.height * (portrait ? 0.45 : 0.72));
    const cid = 'plot-' + Date.now().toString(36);
    const layer = {
      type: 'math.plot', name: `y = ${String(expr).slice(0, 20)}`, in: 0.2, out: dur,
      transform: { position: [Math.round(comp.width / 2), Math.round(comp.height / 2)] },
      props: {
        expr: String(expr), xMin, xMax, glyphs: gid, size: [w, h], labelSize: Math.max(18, Math.round(comp.height * 0.024)),
        fill: ctx.doc.tokens?.text?.type === 'color' ? '@text' : '#F4F5F7',
        progress: { $k: [{ t: 0.2, v: 0 }, { t: r3(0.2 + draw), v: 1 }] },
        ...(tKeys ? { tangentAt: { $k: tKeys } } : {}),
        ...(aKeys ? { areaFrom, areaTo: { $k: aKeys } } : {}),
      },
    };
    ops.push({ op: 'add', path: '/compositions/' + cid, value: { name: 'Plot', width: comp.width, height: comp.height, fps: comp.fps ?? 30, duration: dur, background: comp.background, layers: { p: layer }, order: ['p'] } });
    const A = hasA ? plotLayout({ expr, xMin, xMax, areaFrom, areaTo }, w, h).area : null;
    return { ops, label: 'Plot', text: `The graph of ${expr} for x from ${xMin} to ${xMax}, drawn on in ${draw} s${hasT ? `, then its tangent from x = ${tangentFrom}${Number.isFinite(tangentTo) && tangentTo !== tangentFrom ? ` sliding to x = ${tangentTo}` : ''}` : ''}${A ? `, then the area from ${areaFrom} to ${areaTo} filling in (about ${A.value.toFixed(3)}, by the trapezoid rule)` : ''}; on screen ${dur.toFixed(1)} s.` };
  },
};

const formulaTool = {
  name: 'formula', title: 'Show a formula',
  description: 'a TeX formula laid out in STIX Two Math, written on or changing into a second one, the font\'s glyph table copied into the project so it draws the same everywhere',
  input: {
    type: 'object',
    properties: {
      tex: { type: 'string', title: 'TeX', description: '"a^2 + b^2 = c^2", "\\frac{a}{b}", "\\sum_{i=1}^{n} x_i"' },
      to: { type: 'string', title: 'Changes into', description: 'the formula it becomes: the shared symbols move to their places' },
      steps: { type: 'array', items: { type: 'string' }, title: 'Steps', description: 'the formulas that follow, in order: a derivation stepped through term by term, each step held long enough to read' },
      size: { type: 'number', title: 'Size', description: 'the em in px; 24 at least on a 1080-high frame' },
      seconds: { type: 'number', title: 'Seconds', description: 'from the symbol count by default (a formula is slower than text)' },
    },
    required: ['tex'],
  },
  ai: { when: 'a formula the film reads out: written on symbol by symbol, or rearranged (fill "to") the way a proof unfolds on a board; the tool copies the font\'s glyphs into the project', avoid: 'a formula the voice does not explain, more than one on screen, a size under 24 px, symbols invented without computing (a wrong formula is worse than none)' },
  async run({ tex, to = '', steps = [], size, seconds }, ctx) {
    const comp = ctx.doc.compositions[ctx.compId];
    const portrait = comp.height > comp.width;
    const floor = Math.round((portrait ? 28 / 1920 : 24 / 1080) * comp.height);
    const em = Math.max(floor, Math.round(size ?? (portrait ? 44 : 56)));
    let glyphs;
    try { glyphs = JSON.parse(await ctx.packFile('glyphs.json')); } catch { glyphs = null; }
    if (!glyphs?.glyphs) throw new Error('the font\'s glyph table is missing beside the pack');
    // the formula must parse before anything is written
    const tree = parseTex(tex);
    if (to) parseTex(to);
    const later = (Array.isArray(steps) ? steps : []).map((x) => String(x ?? '').trim()).filter(Boolean);
    if (later.length && to) throw new Error('a formula takes either "to" or "steps", not both');
    later.forEach((x, k) => { try { parseTex(x); } catch (e) { throw new Error(`step ${k + 1}: ${e.message}`); } });
    const laid = layout(tree, em, glyphs);
    // a symbol the shipped font does not carry would leave a hole: said before anything is written
    const missing = [...new Set([tex, to, ...later].filter(Boolean).flatMap((x) => [...String(x).replace(/\\[a-zA-Z]+/g, '')]).filter((c) => /\S/.test(c) && !'{}^_&\\'.includes(c) && !glyphs.glyphs[c] && !glyphs.glyphs[c === '-' ? '−' : c]))];
    if (missing.length) throw new Error(`the formula's font has no glyph for ${missing.map((c) => `"${c}"`).join(', ')} — write it another way`);
    const symbols = laid.placed.filter((g) => !g.rule).length;
    // a derivation: the first written on, then each step a change, held as long as reading it takes
    const write = Math.max(1, Math.min(6, symbols * 0.2));
    const holds = later.map((x) => Math.max(1.2, 0.8 + layout(parseTex(x), em, glyphs).placed.filter((g) => !g.rule).length * 0.12));
    const CHANGE = 1.1;
    const stepped = 0.2 + write + 0.8 + holds.reduce((acc, h) => acc + CHANGE + h, 0);
    const dur = later.length ? Math.min(60, seconds ?? stepped) : Math.max(2.5, Math.min(14, seconds ?? 2 + symbols * 0.35));
    const r3 = (x) => Math.round(x * 1000) / 1000;
    const stepKeys = [];
    if (later.length) {
      let t = 0.2 + write + 0.8;
      stepKeys.push({ t: r3(t), v: 0 });
      later.forEach((_, k) => { stepKeys.push({ t: r3(t + CHANGE), v: k + 1 }); t += CHANGE + holds[k]; if (k + 1 < later.length) stepKeys.push({ t: r3(t), v: k + 1 }); });
    }
    // the glyph table rides with the project, once: the node reads it as an asset, every formula the same one
    const ops = [];
    const gid = await glyphAsset(ctx, glyphs, ops);
    const accent = ctx.doc.tokens?.accent?.type === 'color' ? '@accent' : '#2EC4B6';
    const cid = 'formula-' + Date.now().toString(36);
    const layer = {
      type: 'math.formula', name: String(tex).slice(0, 24), in: 0.2, out: dur,
      transform: { position: [Math.round(comp.width / 2), Math.round(comp.height / 2)] },
      props: {
        tex, glyphs: gid, size: em,
        fill: ctx.doc.tokens?.text?.type === 'color' ? '@text' : '#F4F5F7',
        ...(to ? { to } : {}),
        ...(later.length ? { steps: later.join('\n'), step: { $k: stepKeys } } : {}),
        progress: { $k: [{ t: 0.2, v: 0 }, { t: later.length ? r3(0.2 + write) : Math.round(0.2 + dur * 0.55 * 1000) / 1000, v: 1 }] },
      },
    };
    ops.push({ op: 'add', path: '/compositions/' + cid, value: { name: 'Formula · ' + String(tex).slice(0, 24), width: comp.width, height: comp.height, fps: comp.fps ?? 30, duration: dur, background: comp.background, layers: { f: layer }, order: ['f'] } });
    return {
      ops, label: 'Formula',
      text: symbols + ' symbols at ' + em + ' px (the floor at this format is ' + floor + ' px), on screen ' + dur.toFixed(1) + ' s' + (later.length ? `, written on, then stepped through ${later.length} step${later.length > 1 ? 's' : ''} term by term (the "step" property: 1 is the first step)` : to ? ', changing into "' + to + '" — the shared symbols move, the others leave and arrive' : ', written on in reading order') + '. The glyph table is an asset of the project (' + Object.keys(glyphs.glyphs).length + ' glyphs from STIX Two Math); colour a symbol with the colours map ("a": "' + accent + '").',
    };
  },
};

// ── the check ────────────────────────────────────────────────
const formulaLegibility = {
  name: 'formula-legibility', title: 'Formula legibility',
  description: 'type under its size for the format (24 px on a 1080-high frame, 28 in 9:16), a formula on screen for less than its reading time (slower than text)',
  run(ctx) {
    const out = [];
    const portrait = ctx.comp.height > ctx.comp.width;
    const floor = Math.round((portrait ? 28 / 1920 : 24 / 1080) * ctx.comp.height);
    const seen = new Set();
    for (const sample of ctx.samples) {
      for (const placed of sample.layers) {
        if (placed.node.type !== 'math.formula' || placed.opacity < 0.5 || seen.has(placed.id)) continue;
        seen.add(placed.id);
        const name = placed.layer.name ?? placed.id;
        const size = Number(placed.props.size) || 0;
        if (size && size < floor) out.push({ check: 'formula-legibility', severity: 'warning', message: name + ': the formula is ' + Math.round(size) + ' px — under ' + floor + ' px at this format it cannot be read; set it to ' + floor + ' px or more' });
        const l = placed.layer, span = (l.out ?? ctx.comp.duration) - (l.in ?? 0);
        const symbols = String(placed.props.tex ?? '').length;
        const read = 1.6 + symbols * 0.3;
        if (span > 0 && span < read) out.push({ check: 'formula-legibility', severity: 'warning', message: name + ': on screen ' + span.toFixed(1) + ' s — reading it wants about ' + read.toFixed(1) + ' s; a formula is slower than text' });
      }
    }
    return out;
  },
};

export const meta = { id: 'tramme/math', name: 'math', version: '1.5.0', description: 'Formulas: a TeX subset laid out glyph by glyph in STIX Two Math, written on or changing like a proof on a board', api: 1 };
export const nodes = [formula, variations, geometryNode, plotNode];
export const tools = [formulaTool, variationTool, geometryTool, plotTool];
export const checks = [formulaLegibility];
export const messages = {
  fr: {
    "Accent": "Accent",
    "the colour of \\color{accent} and of \"@accent\" in the colours": "la couleur de \\color{accent} et de « @accent » dans les couleurs",
    "Second accent": "Second accent",
    "the colour of \\color{accent2}": "la couleur de \\color{accent2}",
    "\"a^2 + b^2 = c^2\", \"\\frac{a}{b}\", \"\\sum_{i=1}^{n} x_i\"": "« a^2 + b^2 = c^2 », « \\frac{a}{b} », « \\sum_{i=1}^{n} x_i »",
    'Formula': 'Formule', 'Show a formula': 'Montrer une formule', 'Formula legibility': 'Lisibilité d’une formule',
    'TeX': 'TeX', 'Changes into': 'Devient', 'Glyphs': 'Glyphes', 'Progress': 'Progression', 'Size': 'Corps', 'Colours': 'Couleurs', 'Ink': 'Encre',
    'Seconds': 'Secondes', 'Steps': 'Étapes', 'Step': 'Étape',
    'Function graph': 'Graphe de fonction', 'Plot a function': 'Tracer une fonction', 'Function': 'Fonction', 'x from': 'x de', 'x to': 'x à', 'y from': 'y de', 'y to': 'y à',
    'Tangent at': 'Tangente en', 'Area from': 'Aire de', 'Area to': 'Aire jusqu’à', 'Tangent from': 'Tangente depuis', 'Tangent to': 'Tangente jusqu’à',
    'the graph of a function of x on its axes, drawn on from the left, with a tangent that can slide along it and the area under it between two bounds': 'le graphe d’une fonction de x sur ses axes, tracé depuis la gauche, avec une tangente qui peut glisser le long de la courbe et l’aire sous la courbe entre deux bornes',
    'f(x) without eval: + − × ÷ ^, brackets, sin cos tan exp ln log sqrt abs, pi, e; "2x" multiplies': 'f(x) sans eval : + − × ÷ ^, parenthèses, sin cos tan exp ln log sqrt abs, pi, e ; « 2x » multiplie',
    'empty: read from the curve': 'vide : lu sur la courbe',
    'the axes, then the curve drawn on from the left': 'les axes, puis la courbe tracée depuis la gauche',
    'the x where the tangent touches; keyed, it slides along the curve; empty: none': 'le x où la tangente touche ; animé, elle glisse le long de la courbe ; vide : aucune',
    'keyed from the first bound, the area grows': 'animé depuis la première borne, l’aire grandit',
    'the colour of the curve, its tangent and its area': 'la couleur de la courbe, de sa tangente et de son aire',
    'the graph of a function of x, drawn on, with a tangent sliding from one x to another and the area under the curve between two bounds filling in': 'le graphe d’une fonction de x, tracé, avec une tangente qui glisse d’un x à un autre et l’aire sous la courbe entre deux bornes qui se remplit',
    '"x^2/4 - 1", "sin(x)", "exp(-x^2)"': '« x^2/4 - 1 », « sin(x) », « exp(-x^2) »',
    'the x where the tangent first touches': 'le x où la tangente touche d’abord',
    'the x it slides to (the same: it stays)': 'le x jusqu’où elle glisse (le même : elle reste)',
    'Geometry': 'Géométrie', 'Draw a figure': 'Tracer une figure', 'Figure': 'Figure', 'Motion': 'Mouvement', 'Label size': 'Taille des noms',
    'a figure of points, segments, lines, circles and angles defined from each other, drawn in order, its parts following when a point moves': 'une figure de points, segments, droites, cercles et angles définis les uns par les autres, tracée dans l’ordre, ses éléments suivant quand un point bouge',
    'one line each: points "A = (0, 0)", a moving point "C = (1, 3) -> (3, 1)", "M = mid A B", "H = foot C A B", "I = cross A B C D", "P = on A B 0.5"; parts "segment A B", "line A B", "ray A B", "circle A B", "circle O 2", "polygon A B C", "angle B A C", "right A H C"': 'une ligne chacun : des points « A = (0, 0) », un point qui bouge « C = (1, 3) -> (3, 1) », « M = mid A B » (milieu), « H = foot C A B » (pied de la perpendiculaire), « I = cross A B C D » (intersection), « P = on A B 0.5 » ; des éléments « segment A B », « line A B » (droite), « ray A B » (demi-droite), « circle A B », « circle O 2 », « polygon A B C », « angle B A C », « right A H C » (angle droit)',
    'the figure drawn on, part by part, in the order written': 'la figure tracée élément par élément, dans l’ordre écrit',
    'how far the moving points have gone, from their first place (0) to their last (1)': 'le chemin fait par les points qui bougent, de leur première place (0) à la dernière (1)',
    'the colour of the moving points and of the angles': 'la couleur des points qui bougent et des angles',
    'a geometry figure written one line each (points, midpoints, feet, segments, lines, circles, angles), drawn on in order, a moving point carrying its construction with it': 'une figure de géométrie écrite une ligne par élément (points, milieux, pieds, segments, droites, cercles, angles), tracée dans l’ordre, un point qui bouge emportant sa construction',
    '["A = (0, 0)", "B = (4, 0)", "C = (1, 3) -> (3, 2.5)", "polygon A B C", "H = foot C A B", "segment C H", "right C H B"]': '[« A = (0, 0) », « B = (4, 0) », « C = (1, 3) -> (3, 2.5) », « polygon A B C », « H = foot C A B », « segment C H », « right C H B »]',
    'Variation table': 'Tableau de variation', 'Show a variation table': 'Montrer un tableau de variation', 'Rows': 'Lignes',
    'a variation table: the values of x across, the signs of the derivative between them, the arrows of the function\'s variations, revealed from left to right': 'un tableau de variation : les valeurs de x en travers, le signe de la dérivée entre elles, les flèches de variation de la fonction, révélé de gauche à droite',
    'one row a line, "label: entries": x first, then signs (-, 0, +, || between and at the values) and variations (a value at each x, \\nearrow or \\searrow between)': 'une ligne par rangée, « nom : valeurs » : x d’abord, puis les signes (-, 0, +, || entre les valeurs et sur elles) et les variations (une valeur sous chaque x, \\nearrow ou \\searrow entre)',
    'the table revealed from left to right': 'le tableau révélé de gauche à droite',
    'the colour of the arrows': 'la couleur des flèches',
    'a variation table (the values of x, the signs of the derivative, the arrows of the variations), written as rows of TeX, revealed from left to right': 'un tableau de variation (les valeurs de x, le signe de la dérivée, les flèches de variation), écrit en lignes de TeX, révélé de gauche à droite',
    '["x: -\\infty, 1, +\\infty", "f\'(x): -, 0, +", "f(x): +\\infty, \\searrow, -2, \\nearrow, +\\infty"]': '[« x: -\\infty, 1, +\\infty », « f\'(x): -, 0, + », « f(x): +\\infty, \\searrow, -2, \\nearrow, +\\infty »]',
    'the formulas that follow the TeX, one a line: the derivation it steps through, term by term, over the step': 'les formules qui suivent le TeX, une par ligne : le calcul qu’elle parcourt, terme par terme, au fil de l’étape',
    '0 shows the TeX, 1 the first step, 1.5 halfway from the first step to the second': '0 montre le TeX, 1 la première étape, 1,5 la moitié du chemin entre la première étape et la deuxième',
    'the formulas that follow, in order: a derivation stepped through term by term, each step held long enough to read': 'les formules qui suivent, dans l’ordre : un calcul parcouru terme par terme, chaque étape tenue le temps de la lire',
    'the subset the pack parses: \\frac{}{}, \\sqrt{}, ^, _, \\sum, \\int, \\begin{pmatrix} (bmatrix, vmatrix, Bmatrix, matrix), \\vec{}, \\overrightarrow{}, \\text{}, \\color{accent}{}, \\hl{} (a term lit), \\boxed{}, \\mathbb{R}, the Greek letters, \\cdot \\times \\le \\ge \\ne \\infty \\to': 'le sous-ensemble que le pack lit : \\frac{}{}, \\sqrt{}, ^, _, \\sum, \\int, \\begin{pmatrix} (bmatrix, vmatrix, Bmatrix, matrix), \\vec{}, \\overrightarrow{}, \\text{}, \\color{accent}{}, \\hl{} (un terme surligné), \\boxed{}, \\mathbb{R}, les lettres grecques, \\cdot \\times \\le \\ge \\ne \\infty \\to',
    'the formula it becomes: the symbols both share move, the others leave and arrive, over the progress': 'la formule qu’elle devient : les symboles partagés glissent, les autres partent et arrivent, sur la progression',
    'the font\'s glyph table, copied into the project by the formula tool': 'la table de glyphes de la police, copiée dans le projet par l’outil formule',
    'the writing on, or the change': 'l’écriture, ou le changement',
    '{ "a": "@accent", "c": "#C2503C" }: the symbols named, coloured': '{ « a » : « @accent », « c » : « #C2503C » } : les symboles nommés, colorés',
    'a TeX formula drawn glyph by glyph in STIX Two Math, written on in reading order, changing into another with its shared symbols moving': 'une formule TeX dessinée glyphe par glyphe en STIX Two Math, écrite dans l’ordre de lecture, changeant en une autre avec ses symboles partagés qui glissent',
    'the em in px; 24 at least on a 1080-high frame': 'le corps en px ; 24 au moins sur un cadre de 1080 de haut',
    'from the symbol count by default (a formula is slower than text)': 'd’après le nombre de symboles par défaut (une formule est plus lente que le texte)',
    'the formula it becomes: the shared symbols move to their places': 'la formule qu’elle devient : les symboles partagés rejoignent leur place',
    'a TeX formula laid out in STIX Two Math, written on or changing into a second one, the font\'s glyph table copied into the project so it draws the same everywhere': 'une formule TeX disposée en STIX Two Math, écrite ou changeant en une seconde, la table de glyphes de la police copiée dans le projet pour qu’elle se dessine pareil partout',
    'type under its size for the format (24 px on a 1080-high frame, 28 in 9:16), a formula on screen for less than its reading time (slower than text)': 'du texte sous sa taille pour le format (24 px sur un cadre de 1080 de haut, 28 en 9:16), une formule à l’écran moins de son temps de lecture (plus lente que le texte)',
  },
};
