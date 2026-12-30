// Charts: bar, line and donut, drawn from a JSON data set of the project or
// from inline values, animated with a staggered reveal. A chart is a pure
// function of t: the same data and time always draw the same picture. The
// `chart` tool lays one out in the composition, in its colours; the
// chart-readability check says when a chart is too dense to read.

const FONT = (p, host, size, weight = 600) => {
  let family = '';
  if (p.font) { try { family = `"${host.asset(p.font)}", `; } catch { family = ''; } }
  return `${weight} ${size}px ${family}system-ui, sans-serif`;
};

/** the rows of a data set and its columns: a table brought in ({ columns, rows }, plan P1), a list of rows, or { series } */
export function tableOf_(raw) {
  if (raw && Array.isArray(raw.rows) && Array.isArray(raw.columns)) return { rows: raw.rows, columns: raw.columns };
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.series) ? raw.series : null;
  if (!list) return { rows: [], columns: [] };
  const rows = list.map((d) => (typeof d === 'number' ? { label: '', value: d } : Array.isArray(d) ? { label: String(d[0] ?? ''), value: Number(d[1]) } : d && typeof d === 'object' ? d : {}));
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const columns = keys.map((key) => ({ key, type: rows.every((r) => r[key] === undefined || r[key] === null || typeof r[key] === 'number') && rows.some((r) => typeof r[key] === 'number') ? 'number' : 'string' }));
  return { rows, columns };
}

const OPS = { '=': (a, b) => a === b, '!=': (a, b) => a !== b, '>': (a, b) => a > b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, '<=': (a, b) => a <= b };
/** whether a row passes a filter: clauses joined by « ; », each « column = value », « column > 100 », « column ~ part of the words » */
export function rowPasses(row, filter) {
  for (const clause of String(filter ?? '').split(';')) {
    const m = /^\s*(.+?)\s*(<=|>=|!=|=|<|>|~)\s*(.*?)\s*$/.exec(clause);
    if (!clause.trim() || !m) continue;
    const key = Object.keys(row).find((k) => k.toLowerCase() === m[1].toLowerCase());
    const cell = key === undefined ? undefined : row[key];
    if (m[2] === '~') { if (!String(cell ?? '').toLowerCase().includes(m[3].toLowerCase())) return false; continue; }
    const wanted = m[3].replace(/^"(.*)"$/, '$1'), n = Number(wanted.replace(/\s/g, '').replace(',', '.'));
    const pass = typeof cell === 'number' && wanted !== '' && Number.isFinite(n) ? OPS[m[2]](cell, n) : OPS[m[2]](String(cell ?? '').toLowerCase(), wanted.toLowerCase());
    if (!pass) return false;
  }
  return true;
}

/**
 * A data set as [{ label, value }] (plan P3): its label column and its value column (chosen, or the first words and
 * the first numbers after them), its rows filtered, the same labels grouped and summed, sorted, the first n kept and
 * the rest summed under one « Others » bar. A row whose value is empty is left out: no nought is drawn for it.
 */
export function bindTable(raw, p = {}) {
  const { rows, columns } = tableOf_(raw);
  if (!rows.length) return [];
  const named = (k) => columns.find((c) => c.key.toLowerCase() === String(k ?? '').toLowerCase());
  const label = named(p.labelColumn) ?? named('label') ?? columns.find((c) => c.type === 'string' || c.type === 'date');
  const after = label ? columns.indexOf(label) : -1;
  const value = named(p.valueColumn) ?? named('value') ?? columns.find((c, i) => c.type === 'number' && i > after) ?? columns.find((c) => c.type === 'number');
  if (!value) return [];
  let out = rows.filter((r) => rowPasses(r, p.filter)).map((r) => ({ label: label ? String(r[label.key] ?? '') : '', value: typeof r[value.key] === 'number' ? r[value.key] : r[value.key] === null || r[value.key] === undefined || r[value.key] === '' ? NaN : Number(r[value.key]) }))
    .filter((d) => Number.isFinite(d.value));
  if (p.group) {
    const sums = new Map();
    for (const d of out) sums.set(d.label, (sums.get(d.label) ?? 0) + d.value);
    out = [...sums].map(([l, v]) => ({ label: l, value: Number(v.toPrecision(15)) }));
  }
  const order = new Intl.Collator(undefined, { numeric: true });
  if (p.sort === 'down') out = out.slice().sort((a, b) => b.value - a.value);
  else if (p.sort === 'up') out = out.slice().sort((a, b) => a.value - b.value);
  else if (p.sort === 'label') out = out.slice().sort((a, b) => order.compare(a.label, b.label));
  const top = Math.floor(Number(p.top) || 0);
  if (top > 0 && out.length > top) {
    const rest = out.slice(top);
    out = out.slice(0, top);
    if (p.others !== false) out.push({ label: String(p.othersLabel || 'Others'), value: Number(rest.reduce((a, d) => a + d.value, 0).toPrecision(15)), others: true });
  }
  return out;
}

/** the data as [{ label, value }]: the json `data` asset when there is one, the inline values otherwise, bound as the layer says (plan P3) */
export function seriesOf(p, host) {
  let raw = p.values;
  if (p.data) { try { raw = host.asset(p.data); } catch { raw = p.values; } }
  // a date label written as the project's language writes a day, once sorted and grouped by its own value (plan P5.1)
  return bindTable(raw, p).map((d) => ({ ...d, label: formatLabel(d.label, host?.lang) }));
}

/**
 * How a chart writes its numbers (plan P5.1), in the project's language: as they are (1 234,5), short (1,2 M),
 * in a currency (12,50 €), as a percent of what they say (21,5 %), each with its unit; decimals as asked, else as
 * few as the number needs.
 */
export function formatNumber(v, o = {}) {
  if (!Number.isFinite(v)) return '';
  const lang = o.lang || 'en', d = Number.isFinite(o.decimals) && o.decimals >= 0 ? o.decimals : undefined;
  const auto = (x) => (Number.isInteger(x) ? 0 : Math.abs(x) >= 10 ? 1 : 2);
  let text;
  try {
    if (o.format === 'compact') text = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: d ?? 1 }).format(v);
    else if (o.format === 'money' || o.format === 'currency') text = new Intl.NumberFormat(lang, { style: 'currency', currency: o.currency || 'EUR', minimumFractionDigits: d, maximumFractionDigits: d ?? 2 }).format(v);
    else if (o.format === 'percentage' || o.format === 'percent') text = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: d ?? auto(v) }).format(v / 100);
    else text = new Intl.NumberFormat(lang, { maximumFractionDigits: d ?? auto(v), minimumFractionDigits: d ?? 0 }).format(v);
  } catch { text = String(Math.round(v * 100) / 100); }
  return o.unit ? `${text}\u202f${o.unit}` : text;
}

/** a label that is a date (YYYY-MM-DD), written as the project's language writes a day; any other label as it is */
export function formatLabel(l, lang = 'en') {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(l ?? ''));
  if (!m) return String(l ?? '');
  try { return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(+m[1], +m[2] - 1, +m[3])); } catch { return String(l); }
}

/** the number writer of a layer: its format, unit, currency and decimals, in the project's language */
const numberer = (p, host) => (v) => formatNumber(v, { format: p.numberFormat, unit: p.unit, currency: p.currency, decimals: p.decimals, lang: host?.lang });

/** how the numbers of a chart are written (plan P5.1) */
const NUMBERS = {
  numberFormat: { type: 'enum', default: 'plain', options: ['plain', 'compact', 'money', 'percentage'], label: 'Numbers', group: 'Numbers', animatable: false, description: 'as they are (1 234,5), short (1,2 M), in a currency, or as a percent of what they say' },
  currency: { type: 'string', default: 'EUR', label: 'Currency', group: 'Numbers', animatable: false, description: 'its three letters: EUR, USD, XOF…' },
  unit: { type: 'string', default: '', label: 'Unit', group: 'Numbers', animatable: false, description: 'written after each number: km, kg, h…' },
  decimals: { type: 'number', default: -1, min: -1, max: 6, step: 1, label: 'Decimals', group: 'Numbers', animatable: false, description: '-1: as few as each number needs' },
};

/**
 * How the labels under n slots stand apart (plan P5.2): flat when the widest fits its slot, tilted at 45° when
 * they do not and the slots are wide enough for a tilted line, every k-th one otherwise; and the height they need.
 */
export function labelPlan(widths, slot, size, most = Infinity) {
  const widest = Math.max(0, ...widths);
  if (widest <= slot * 0.94) return { tilt: false, every: 1, room: size * 1.4 };
  if (slot >= size * 1.15) return { tilt: true, every: 1, room: Math.min(most, widest * Math.SQRT1_2 + size) };
  const every = Math.ceil((size * 1.15) / slot);
  return { tilt: true, every, room: Math.min(most, widest * Math.SQRT1_2 + size) };
}

/** a label under a slot: flat and centred, or tilted at 45° ending at the slot's centre; cut with an ellipsis past its room */
function axisLabel(ctx, text, x, y, plan, room) {
  let shown = String(text);
  if (ctx.measureText(shown).width > room) { while (shown.length > 1 && ctx.measureText(`${shown}…`).width > room) shown = shown.slice(0, -1); shown = `${shown}…`; }
  if (!plan.tilt) { ctx.textAlign = 'center'; ctx.fillText(shown, x, y); return; }
  ctx.save(); ctx.translate(x, y - ctx.measureText('M').width * 0.6); ctx.rotate(-Math.PI / 4); ctx.textAlign = 'right'; ctx.fillText(shown, 0, 0); ctx.restore();
}

/**
 * The labels of a ring set outside it (plan P5.2): each beside its slice's middle, on the side the slice faces,
 * pushed apart on that side so that no two overlap, then kept inside the box; a leader line from the slice to each.
 */
export function outsideLabels(mids, r, gap, half) {
  const items = mids.map((a, i) => ({ i, a, side: Math.cos(a) >= 0 ? 1 : -1, y: Math.sin(a) * r * 1.12 }));
  for (const side of [1, -1]) {
    const list = items.filter((x) => x.side === side).sort((x, y) => x.y - y.y);
    for (let k = 1; k < list.length; k++) list[k].y = Math.max(list[k].y, list[k - 1].y + gap);
    const over = list.length ? list[list.length - 1].y - (half - gap / 2) : 0;
    if (over > 0) for (const x of list) x.y -= over;
    for (let k = list.length - 2; k >= 0; k--) list[k].y = Math.min(list[k].y, list[k + 1].y - gap);
  }
  return items.sort((x, y) => x.i - y.i).map((x) => ({ side: x.side, y: x.y, x: x.side * r * 1.22, from: [Math.cos(x.a) * r, Math.sin(x.a) * r], elbow: [Math.cos(x.a) * r * 1.1, x.y] }));
}

/** the marks a chart can carry over its data (plan P5.3) */
const MARKS = {
  goal: { type: 'number', default: null, nullable: true, label: 'Goal', group: 'Marks', animatable: false, description: 'a dashed line at this value, named; empty: none' },
  goalLabel: { type: 'string', default: 'Goal', label: 'Name of the goal', group: 'Marks', animatable: false },
  showMean: { type: 'bool', default: false, label: 'Mean', group: 'Marks', animatable: false, description: 'a line at the mean of the values drawn, with its value' },
  bandFrom: { type: 'number', default: null, nullable: true, label: 'Zone from', group: 'Marks', animatable: false, description: 'a coloured zone between two values; empty: none' },
  bandTo: { type: 'number', default: null, nullable: true, label: 'Zone to', group: 'Marks', animatable: false },
  bandColor: { type: 'color', default: '#FFD166', label: 'Zone colour', group: 'Marks', animatable: false },
  note: { type: 'json', default: null, nullable: true, label: 'Note', group: 'Marks', animatable: false, description: '{ "at": a label or a place from 1, "text": "…" }: a note hooked to that point with a line' },
};

/** where a mark goes on a chart: the value it stands at, or null for none; a note's point by its label or its place (from 1) */
export function marksOf(p, values, labels) {
  const out = [];
  const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));
  const finite = values.filter(Number.isFinite);
  if (Number.isFinite(num(p.bandFrom)) && Number.isFinite(num(p.bandTo)) && num(p.bandTo) !== num(p.bandFrom)) out.push({ kind: 'band', from: Math.min(num(p.bandFrom), num(p.bandTo)), to: Math.max(num(p.bandFrom), num(p.bandTo)) });
  if (Number.isFinite(num(p.goal))) out.push({ kind: 'goal', value: num(p.goal), label: p.goalLabel || 'Goal' });
  if (p.showMean && finite.length) out.push({ kind: 'mean', value: Number((finite.reduce((a, b) => a + b, 0) / finite.length).toPrecision(12)) });
  const n = p.note;
  if (n && typeof n === 'object' && n.text) {
    const i = typeof n.at === 'number' ? n.at - 1 : labels.findIndex((l) => String(l).toLowerCase() === String(n.at ?? '').toLowerCase());
    if (i >= 0 && i < values.length && Number.isFinite(values[i])) out.push({ kind: 'note', index: i, value: values[i], text: String(n.text) });
  }
  return out;
}

/**
 * The marks drawn on a chart's plot: `at(v)` the place across of a value, `point(i, v)` the place of data point i,
 * `span` the plot's two ends along, `horizontal` when values run left to right.
 */
function drawMarks(ctx, marks, { at, point, span, horizontal, size, fmt, band = '#FFD166', ink = 'rgba(235,235,235,0.95)' }) {
  for (const m of marks) {
    ctx.save();
    if (m.kind === 'band') {
      const a = at(m.from), b = at(m.to);
      ctx.globalAlpha = 0.2; ctx.fillStyle = band;
      if (horizontal) ctx.fillRect(Math.min(a, b), span[0], Math.abs(b - a), span[1] - span[0]); else ctx.fillRect(span[0], Math.min(a, b), span[1] - span[0], Math.abs(b - a));
    } else if (m.kind === 'goal' || m.kind === 'mean') {
      const c = at(m.value);
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.5, size * 0.1); ctx.setLineDash(m.kind === 'goal' ? [size * 0.6, size * 0.4] : [size * 0.15, size * 0.3]);
      ctx.beginPath(); if (horizontal) { ctx.moveTo(c, span[0]); ctx.lineTo(c, span[1]); } else { ctx.moveTo(span[0], c); ctx.lineTo(span[1], c); } ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = ink; ctx.font = ctx.font.replace(/\d+(\.\d+)?px/, `${Math.round(size * 0.85)}px`);
      const text = `${m.kind === 'goal' ? m.label : '⌀'} ${fmt(m.value)}`;
      if (horizontal) { ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(text, c + size * 0.3, span[0]); } else { ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText(text, span[1], c - size * 0.2); }
    } else if (m.kind === 'note') {
      const [x, y] = point(m.index, m.value);
      const tx = x + (horizontal ? size * 1.5 : size * 1.2), ty = horizontal ? y - size * 1.4 : y - size * 2.2;
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1, size * 0.07);
      ctx.beginPath(); ctx.arc(x, y, size * 0.25, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y - size * 0.25); ctx.lineTo(tx - size * 0.2, ty + size * 0.4); ctx.stroke();
      ctx.font = ctx.font.replace(/\d+(\.\d+)?px/, `${Math.round(size * 0.9)}px`); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const width = ctx.measureText(m.text).width;
      ctx.fillStyle = 'rgba(14,20,32,0.85)'; ctx.fillRect(tx - size * 0.3, ty - size * 0.25, width + size * 0.6, size * 1.3);
      ctx.fillStyle = ink; ctx.fillText(m.text, tx, ty + size * 0.4);
    }
    ctx.restore();
  }
}

/** the relative luminance of a hex colour (WCAG) */
const luminance = (c) => {
  const m = /^#?([0-9a-f]{6})/i.exec(String(c));
  if (!m) return 0.5;
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
};
/** the contrast of two colours (WCAG: 1 to 21) */
export const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((u, v) => v - u); return (x + 0.05) / (y + 0.05); };
/** the ink that reads on a colour: black or white, whichever contrasts more with it (plan P5.4) */
export const inkOn = (bg) => (contrast(bg, '#000000') >= contrast(bg, '#FFFFFF') ? '#000000' : '#FFFFFF');

/** six looks for a chart (plan P5.4): its corners, grid, weight, its bars filled or drawn round, its colours */
export const STYLES = {
  plain: { corner: 0.012, grid: 0.25, weight: 600, outline: false, colours: ['#2EC4B6', '#FF6B6B', '#FFD166', '#4D96FF', '#9B5DE5', '#F15BB5', '#00BBF9', '#FB8500'] },
  soft: { corner: 0.05, grid: 0.12, weight: 500, outline: false, colours: ['#8FD9D1', '#F7A8A8', '#FBE3A1', '#A9C8F5', '#CDB4F0', '#F5B3D8', '#9EE0F7', '#FCC48A'] },
  bold: { corner: 0, grid: 0.35, weight: 800, outline: false, colours: ['#00A896', '#E63946', '#F4A100', '#1D4ED8', '#7B2CBF', '#D81B60', '#0096C7', '#E85D04'] },
  minimal: { corner: 0, grid: 0, weight: 500, outline: false, colours: ['#2EC4B6', '#8A93A3', '#B5BCC8', '#5D6673', '#D3D8E0', '#3D4450', '#A0A8B5', '#6C7480'] },
  outline: { corner: 0.02, grid: 0.2, weight: 600, outline: true, colours: ['#2EC4B6', '#FF6B6B', '#FFD166', '#4D96FF', '#9B5DE5', '#F15BB5', '#00BBF9', '#FB8500'] },
  project: { corner: 0.012, grid: 0.25, weight: 600, outline: false, colours: null },
};
/** a layer's look: its style, the corners and gradient it asks for, the colours it draws in (the project's for « project ») */
export function lookOf(p, host) {
  const st = STYLES[p.style] ?? STYLES.plain;
  const colours = (Array.isArray(p.colors) && p.colors.length ? p.colors : null) ?? (st.colours ?? (host?.palette?.length ? host.palette : STYLES.plain.colours));
  return { ...st, corner: p.corner >= 0 ? null : st.corner, cornerPx: p.corner >= 0 ? p.corner : null, colours, colour: (i) => colours[i % colours.length] };
}
/** a bar filled in a look: rounded, as a gradient, drawn round, or showing a picture */
function fillBar(ctx, x, y, w, h, colour, look, p, u, picture) {
  if (w <= 0 || h <= 0) return;
  const r = Math.min(w / 2, h / 2, look.cornerPx ?? u * look.corner);
  ctx.beginPath(); if (r > 0.5) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
  if (picture) {
    ctx.save(); ctx.clip();
    const s2 = Math.max(w / picture.width, h / picture.height);
    ctx.drawImage(picture, x + (w - picture.width * s2) / 2, y + (h - picture.height * s2) / 2, picture.width * s2, picture.height * s2);
    ctx.restore();
    return;
  }
  if (look.outline) { ctx.strokeStyle = colour; ctx.lineWidth = Math.max(2, u * 0.006); ctx.stroke(); return; }
  if (p.gradient && typeof colour === 'string' && colour.startsWith('#')) {
    const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, colour); g.addColorStop(1, `${colour.slice(0, 7)}55`);
    ctx.fillStyle = g;
  } else ctx.fillStyle = colour;
  ctx.fill();
}
/** the picture a layer puts in its bars, once loaded; null without one */
const pictureOf = (p, host) => { if (!p.image) return null; try { return host.asset(p.image) ?? null; } catch { return null; } };

/** how a chart looks (plan P5.4) */
const LOOK = {
  style: { type: 'enum', default: 'plain', options: ['plain', 'soft', 'bold', 'minimal', 'outline', 'project'], label: 'Style', group: 'Look', animatable: false, description: 'its corners, its grid, its weight and its colours; « project »: the project\'s colours' },
  corner: { type: 'number', default: -1, min: -1, unit: 'px', label: 'Corners', group: 'Look', animatable: false, description: '-1: the style\'s own' },
  gradient: { type: 'bool', default: false, label: 'Gradient', group: 'Look', animatable: false, description: 'each bar fading towards its foot' },
  image: { type: 'asset', assetType: 'image', default: null, nullable: true, label: 'Picture in the bars', group: 'Look', animatable: false, description: 'a picture showing through each bar' },
};

/** the scale's top: v rounded up to a readable grid (370 -> 400) */
export function niceMax(v) {
  if (!(v > 0)) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * pow >= v) return m * pow;
  return 10 * pow;
}

/** the x of each of n bars, their slot and width, in a w-wide plot */
export function barSlots(w, n, fill = 0.62) {
  const slot = w / Math.max(1, n);
  return { slot, barW: slot * fill, x: (i) => i * slot + (slot - slot * fill) / 2 };
}

/** the points of a line across a w×h plot, top at max */
export function linePoints(w, h, values, max) {
  const n = values.length;
  if (!n) return [];
  const span = Math.max(1, max);
  return values.map((v, i) => [n === 1 ? w / 2 : (i * w) / (n - 1), h - (Math.max(0, v) / span) * h]);
}

/** each slice's angles of a donut, from -90°, in radians, biggest shares first kept in order */
export function donutArcs(values) {
  const total = values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  let a = -Math.PI / 2;
  return values.map((v) => {
    const sweep = (Math.max(0, v) / total) * Math.PI * 2;
    const arc = { a0: a, a1: a + sweep, share: Math.max(0, v) / total };
    a += sweep;
    return arc;
  });
}

const fmt = (v) => (Number.isInteger(v) ? String(v) : (Math.round(v * 10) / 10).toString());

/** the reveal of bar i: 0..1 eased, staggered by index */
const barProgress = (t, i, stagger) => ease_(Math.min(1, Math.max(0, (t - i * stagger) / 0.7)));
const ease_ = (t) => 1 - Math.pow(1 - t, 3);
/** a number rolling up as its shape grows (plan P6): whole numbers stay whole on the way */
const rolled = (v, g) => (g >= 1 ? v : Number.isInteger(v) ? Math.round(v * g) : v * g);

const DATA = { type: 'asset', assetType: 'json', default: null, nullable: true, label: 'Data set', animatable: false, description: 'a JSON file of the project: a table brought in, a list of { label, value } (or { series: […] }); empty: the values below' };
/** how a chart reads its table (plan P3): the columns, the rows kept, their order, the first n and the rest as « Others » */
const BINDING = {
  labelColumn: { type: 'string', format: 'column', columnsOf: 'data', default: '', label: 'Label column', group: 'Data', animatable: false, description: 'the column of the names; empty: the first column of words' },
  valueColumn: { type: 'string', format: 'column', columnsOf: 'data', default: '', label: 'Value column', group: 'Data', animatable: false, description: 'the column of the numbers drawn; empty: the first column of numbers after the names' },
  filter: { type: 'string', default: '', label: 'Filter', group: 'Data', animatable: false, description: 'the rows kept: « Région = Bretagne », « Ventes > 1000 », « Nom ~ part of the words », several joined by « ; »' },
  group: { type: 'bool', default: false, label: 'Group same names', group: 'Data', animatable: false, description: 'the rows of the same name summed into one' },
  sort: { type: 'enum', default: 'none', options: ['none', 'down', 'up', 'label'], label: 'Order', group: 'Data', animatable: false, description: 'as the table has them, biggest first, smallest first, or by name' },
  top: { type: 'number', default: 0, min: 0, step: 1, label: 'Keep the first', group: 'Data', animatable: false, description: '0: every row; otherwise the first n, the rest summed as one' },
  others: { type: 'bool', default: true, label: 'Rest as one', group: 'Data', animatable: false, description: 'the rows past the first n summed under one name' },
  othersLabel: { type: 'string', default: 'Others', label: 'Name of the rest', group: 'Data', animatable: false },
};

const barNode = {
  type: 'chart.bar', title: 'Bar chart', category: 'Charts',
  ai: { when: 'comparing a few figures (revenue by quarter, votes by candidate); sort the data by value, keep it under 9 categories, name each bar in one or two words', avoid: 'more than 9 categories, long labels, a log scale nobody reads' },
  props: {
    data: DATA,
    ...BINDING,
    values: { type: 'json', default: [{ label: 'Q1', value: 32 }, { label: 'Q2', value: 51 }, { label: 'Q3', value: 44 }, { label: 'Q4', value: 68 }], label: 'Values', animatable: false, description: '[{ label, value }, …] used when there is no data set' },
    orientation: { type: 'enum', default: 'vertical', options: ['vertical', 'horizontal'], label: 'Orientation', animatable: false },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Bars' },
    toDonut: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Into a donut', group: 'Motion', description: '0: bars, 1: a donut of the same values; keyframe it to turn one into the other' },
    max: { type: 'number', default: 0, min: 0, label: 'Scale to', animatable: false, description: '0: the data\'s own maximum, rounded to a readable grid' },
    showValues: { type: 'bool', default: true, label: 'Values', animatable: false },
    showGrid: { type: 'bool', default: true, label: 'Grid', animatable: false },
    labelSize: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Label size', animatable: false, description: '0: from the chart\'s size' },
    size: { type: 'vec2', default: [900, 500], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  path({ size: [w, h] }) { const s = new Path2D(); s.rect(-w / 2, -h / 2, w, h); return s; },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const moving = movingSeries(p, host, 'zero'), data = moving.data;
      if (!data.length) return;
      const [w, h] = p.size;
      if (w <= 0 || h <= 0) return;
      const u = Math.min(w, h);
      const labelSize = p.labelSize || Math.round(u * 0.042);
      const t = host.t - (host.layerIn ?? 0);
      const stagger = data.length > 12 ? 0.03 : 0.09;
      const topOf = (list) => niceMax(Math.max(...list.map((d) => d.value), 0));
      const max = p.max > 0 ? p.max : moving.k > 0 ? lerp_(topOf(moving.from), topOf(moving.to), moving.k) : topOf(data);
      const rank = revealRank(p.order, data.map((d) => d.label)), grown = (i) => barProgress(t, rank[i], stagger);
      const dim = (d) => d.weight * focusAlpha(p.focus, d.label, p.focusAmount);
      const values = data.map((d) => Math.max(0, d.value));
      const look = lookOf(p, host), picture = pictureOf(p, host);
      // the layer's origin is its centre: draw in the chart's own 0..w × 0..h box, moved there
      ctx.save();
      ctx.translate(-w / 2, -h / 2);
      ctx.font = FONT(p, host, labelSize);
      ctx.textBaseline = 'alphabetic';
      // a label no wider than its room, ending in an ellipsis, measured as drawn (the host's fitText; plan C1)
      const clip = (text, room) => (host.fitText && ctx.measureText(text).width > room ? host.fitText(text, { width: Math.max(room, labelSize), lines: 1, max: labelSize, min: labelSize, measure: (s2) => ctx.measureText(s2).width }).text : text);

      if (p.orientation === 'horizontal') {
        const labelW = Math.min(w * 0.32, Math.max(...data.map((d) => d.label.length), 3) * labelSize * 0.62);
        const plotW = w - labelW - u * 0.06, plotH = h, row = plotH / Math.max(1, moving.n), barH = row * 0.6;
        if (p.showGrid && look.grid > 0) {
          ctx.strokeStyle = `rgba(128,128,128,${look.grid})`; ctx.lineWidth = 1;
          for (const v of ticks(0, max, 4)) { if (v > max + 1e-9) continue; const x = labelW + (plotW * v) / max; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, plotH); ctx.stroke(); ctx.fillStyle = 'rgba(128,128,128,0.8)'; ctx.textAlign = 'center'; ctx.fillText(fmt(v), x, plotH + labelSize * 0.9); }
        }
        data.forEach((d, i) => {
          const y = d.at * row + (row - barH) / 2, g = grown(i);
          ctx.globalAlpha = dim(d);
          ctx.fillStyle = 'rgba(128,128,128,0.9)', ctx.textAlign = 'right';
          ctx.fillText(clip(d.label, labelW - u * 0.015), labelW - u * 0.015, y + barH / 2 + labelSize * 0.35);
          const bw = (Math.max(0, d.value) / max) * plotW * g;
          fillBar(ctx, labelW, y, Math.max(1, bw), barH, p.style === 'project' && host.palette?.length ? host.palette[0] : p.fill, look, p, u, picture);
          // the number rolls up with its bar (plan P6)
          if (p.showValues && g > 0.05) { ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.textAlign = 'left'; ctx.fillText(fmt(rolled(d.shown, g)), labelW + bw + u * 0.012, y + barH / 2 + labelSize * 0.35); }
          ctx.globalAlpha = 1;
        });
        drawMarks(ctx, marksOf(p, data.map((d) => d.value), data.map((d) => d.label)), { band: p.bandColor, at: (v) => labelW + (Math.max(0, v) / max) * plotW, point: (i, v) => [labelW + (Math.max(0, v) / max) * plotW, data[i].at * row + row / 2], span: [0, plotH], horizontal: true, size: labelSize, fmt });
        ctx.restore();
        return;
      }

      // labels flat, tilted or every k-th, and the room they need under the bars (plan P5.2)
      const plan = labelPlan(data.map((d) => ctx.measureText(d.label).width), w / data.length, labelSize, h * 0.32);
      const plotH = h - (p.showGrid ? labelSize * 1.6 : 0) - plan.room, baseline = h - plan.room;
      const { slot, barW, x } = barSlots(w, moving.n);
      // bars into a donut (plan P6): each bar's outline slides onto its slice
      const ring = ease_(Math.max(0, Math.min(1, Number(p.toDonut) || 0)));
      if (ring > 0) {
        const arcs = donutArcs(data.map((d) => Math.max(0, d.value) * d.weight)), K = 24;
        const r1 = Math.max(0, u / 2 - u * 0.06), r0 = r1 * (1 - 0.32);
        data.forEach((d, i) => {
          const bh = (Math.max(0, d.value) / max) * plotH * grown(i);
          const a = rectOutline(x(d.at), baseline - bh, barW, Math.max(1, bh), K), b = sliceOutline(w / 2, h / 2, r0, r1, arcs[i].a0, arcs[i].a1, K);
          ctx.beginPath(); a.forEach(([ax, ay], j) => { const px = lerp_(ax, b[j][0], ring), py = lerp_(ay, b[j][1], ring); if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py); }); ctx.closePath();
          ctx.globalAlpha = dim(d) * (1 - ring); ctx.fillStyle = p.style === 'project' && host.palette?.length ? host.palette[0] : p.fill; ctx.fill();
          ctx.globalAlpha = dim(d) * ring; ctx.fillStyle = p.style && p.style !== 'plain' ? look.colour(i) : sliceColor(i, data.length); ctx.fill();
          ctx.globalAlpha = 1;
        });
        // the axis fades, the shares come in where the slices land
        ctx.globalAlpha = Math.max(0, 1 - ring * 2);
        data.forEach((d, i) => { if (Math.round(d.at) % plan.every === 0) { ctx.fillStyle = 'rgba(128,128,128,0.9)'; axisLabel(ctx, d.label, x(d.at) + barW / 2, baseline + labelSize, plan, slot * 0.94); } });
        ctx.globalAlpha = Math.max(0, (ring - 0.6) / 0.4);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.95)';
        data.forEach((d, i) => { if (arcs[i].share < 0.06) return; const mid = (arcs[i].a0 + arcs[i].a1) / 2, lr = (r0 + r1) / 2; ctx.fillText(`${d.label} ${formatNumber(arcs[i].share * 100, { format: 'percentage', decimals: 0, lang: host.lang })}`, w / 2 + Math.cos(mid) * lr, h / 2 + Math.sin(mid) * lr); });
        ctx.globalAlpha = 1;
        ctx.restore();
        return;
      }
      if (p.showGrid && look.grid > 0) {
        ctx.strokeStyle = `rgba(128,128,128,${look.grid})`; ctx.lineWidth = 1;
        for (const v of ticks(0, max, 4)) { if (v > max + 1e-9) continue; const y = baseline - (plotH * v) / max; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); ctx.fillStyle = 'rgba(128,128,128,0.8)'; ctx.textAlign = 'left'; ctx.fillText(fmt(v), 0, y - u * 0.012); }
      }
      const every = plan.every;
      data.forEach((d, i) => {
        const g = grown(i), bx = x(d.at), bh = (Math.max(0, d.value) / max) * plotH * g;
        ctx.globalAlpha = dim(d);
        fillBar(ctx, bx, baseline - bh, barW, Math.max(1, bh), p.style === 'project' && host.palette?.length ? host.palette[0] : p.fill, look, p, u, picture);
        if (p.showValues && g > 0.05) { ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.textAlign = 'center'; ctx.fillText(fmt(rolled(d.shown, g)), bx + barW / 2, baseline - bh - u * 0.02); }
        if (Math.round(d.at) % every === 0) { ctx.fillStyle = 'rgba(128,128,128,0.9)'; axisLabel(ctx, d.label, bx + barW / 2, baseline + labelSize, plan, plan.tilt ? (plan.room - labelSize) / Math.SQRT1_2 : slot * 0.94); }
        ctx.globalAlpha = 1;
      });
      drawMarks(ctx, marksOf(p, data.map((d) => d.value), data.map((d) => d.label)), { band: p.bandColor, at: (v) => baseline - (Math.max(0, v) / max) * plotH, point: (i, v) => [x(data[i].at) + barW / 2, baseline - (Math.max(0, v) / max) * plotH], span: [0, w], horizontal: false, size: labelSize, fmt });
      ctx.restore();
    },
  },
};

const lineNode = {
  type: 'chart.line', title: 'Line chart', category: 'Charts',
  ai: { when: 'a value over time (a price, an audience, a temperature): a rise or a fall is the story, so crop the scale to it and let the line draw itself', avoid: 'more than 3 lines on one chart; a scale from 0 when the story is the shape of the curve' },
  props: {
    data: DATA,
    ...BINDING,
    values: { type: 'json', default: [12, 18, 15, 26, 34, 30, 45], label: 'Values', animatable: false, description: 'numbers only, left to right; the labels of a line chart are written as text layers' },
    smooth: { type: 'enum', default: 'smooth', options: ['smooth', 'straight'], label: 'Curve', animatable: false },
    area: { type: 'bool', default: true, label: 'Fill under', animatable: false },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Line' },
    max: { type: 'number', default: 0, min: 0, label: 'Scale to', animatable: false, description: '0: the data\'s own maximum, rounded to a readable grid' },
    dots: { type: 'bool', default: true, label: 'Dots', animatable: false },
    zoomFrom: { type: 'number', default: 0, min: 0, label: 'Show from', group: 'Motion', description: 'the first point shown, from 1; 0: the start; keyframe it to zoom on a period' },
    zoomTo: { type: 'number', default: 0, min: 0, label: 'Show to', group: 'Motion', description: 'the last point shown; 0: the end' },
    live: { type: 'bool', default: false, label: 'Live point', group: 'Motion', animatable: false, description: 'the last point beats; with « Next values » holding one more point, it slides in' },
    drawFor: { type: 'number', default: 1.1, min: 0.2, unit: 's', label: 'Draw over', animatable: false },
    size: { type: 'vec2', default: [900, 420], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  path({ size: [w, h] }) { const s = new Path2D(); s.rect(-w / 2, -h / 2, w, h); return s; },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const moving = movingSeries(p, host, 'neighbour'), data = moving.data.filter((d) => d.weight > 0.001);
      if (!data.length) return;
      const [w, h] = p.size;
      if (w <= 0 || h <= 0) return;
      const u = Math.min(w, h);
      const t = host.t - (host.layerIn ?? 0);
      const topOf = (list) => niceMax(Math.max(...list.map((d) => d.value), 0));
      const max = p.max > 0 ? p.max : moving.k > 0 ? lerp_(topOf(moving.from), topOf(moving.to), moving.k) : topOf(data);
      // the period shown (plan P6): places from 1, 0 for the ends; the points outside slide off the plot
      const last = Math.max(0, moving.n - 1), z0 = p.zoomFrom > 0 ? Math.min(last, p.zoomFrom - 1) : 0, z1 = p.zoomTo > 0 ? Math.max(z0 + 0.001, Math.min(last, p.zoomTo - 1)) : last;
      const baseY = h - u * 0.06, xOf = (at) => (z1 > z0 ? ((at - z0) / (z1 - z0)) * w : w / 2);
      const pts = data.map((d) => [xOf(d.at), baseY - (Math.max(0, d.value) / Math.max(1e-9, max)) * baseY]);
      const revealed = Math.min(1, t / Math.max(0.001, p.drawFor));
      // the layer's origin is its centre: draw in the chart's own 0..w × 0..h box, moved there
      ctx.save();
      ctx.translate(-w / 2, -h / 2);

      ctx.save();
      // the draw-on: the line is clipped to the fraction of the width its progress covers
      ctx.beginPath(); ctx.rect(0, 0, w * revealed, h); ctx.clip();
      ctx.globalAlpha = focusAlpha(p.focus, 'line', p.focusAmount);
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      if (p.smooth === 'smooth') {
        for (let i = 1; i < pts.length; i++) {
          const mx = (pts[i - 1][0] + pts[i][0]) / 2, my = (pts[i - 1][1] + pts[i][1]) / 2;
          ctx.quadraticCurveTo(pts[i - 1][0], pts[i - 1][1], mx, my);
        }
        ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      } else for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
      if (p.area) {
        ctx.save();
        ctx.lineTo(pts[pts.length - 1][0], h - u * 0.06); ctx.lineTo(pts[0][0], h - u * 0.06); ctx.closePath();
        ctx.globalAlpha = 0.16; ctx.fillStyle = p.fill; ctx.fill();
        ctx.restore();
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        if (p.smooth === 'smooth') {
          for (let i = 1; i < pts.length; i++) { const mx = (pts[i - 1][0] + pts[i][0]) / 2, my = (pts[i - 1][1] + pts[i][1]) / 2; ctx.quadraticCurveTo(pts[i - 1][0], pts[i - 1][1], mx, my); }
          ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
        } else for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
      }
      ctx.strokeStyle = p.fill; ctx.lineWidth = Math.max(2, u * 0.008); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
      if (p.dots) {
        ctx.fillStyle = p.fill;
        pts.forEach(([x, y], i) => {
          const at = pts.length === 1 ? 1 : i / (pts.length - 1);
          if (revealed >= at) { ctx.beginPath(); ctx.arc(x, y, Math.max(2.5, u * 0.011), 0, Math.PI * 2); ctx.fill(); }
        });
      }
      // a live point (plan P6): the last one beats
      if (p.live && revealed >= 1) {
        const [lx, ly] = pts[pts.length - 1], beat = (t % 1.2) / 1.2;
        ctx.globalAlpha = 1 - beat; ctx.strokeStyle = p.fill; ctx.lineWidth = Math.max(1.5, u * 0.005);
        ctx.beginPath(); ctx.arc(lx, ly, Math.max(2.5, u * 0.011) * (1 + beat * 3), 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      ctx.font = FONT(p, host, u * 0.042); drawMarks(ctx, marksOf(p, data.map((d) => d.value), data.map((d) => d.label)), { band: p.bandColor, at: (v) => (h - u * 0.06) - (Math.max(0, v) / Math.max(1, max)) * (h - u * 0.06), point: (i) => pts[i], span: [0, w], horizontal: false, size: u * 0.042, fmt });
      // the last value, when the line is fully drawn
      if (revealed >= 1) { ctx.font = FONT(p, host, u * 0.055, 800); ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.textAlign = pts[pts.length - 1][0] > w - u * 0.12 ? 'right' : 'left'; ctx.fillText(fmt(data[data.length - 1].shown), Math.min(w - u * 0.01, pts[pts.length - 1][0] + u * 0.015), pts[pts.length - 1][1] - u * 0.03); }
      ctx.restore();
    },
  },
};

const donutNode = {
  type: 'chart.donut', title: 'Donut chart', category: 'Charts',
  ai: { when: 'parts of a whole (shares, budget lines): 2 to 5 slices, biggest first from 12 o\'clock, the percents on the big slices', avoid: 'more than 6 slices; a donut for values that do not sum to a whole' },
  props: {
    data: DATA,
    ...BINDING,
    values: { type: 'json', default: [{ label: 'Direct', value: 46 }, { label: 'Search', value: 27 }, { label: 'Social', value: 17 }, { label: 'Other', value: 10 }], label: 'Values', animatable: false, description: '[{ label, value }, …]' },
    thickness: { type: 'number', default: 0.16, min: 0.04, max: 0.5, step: 0.01, unit: 'x', label: 'Thickness', animatable: false, description: 'of the radius' },
    innerLabel: { type: 'string', default: '', label: 'Centre text', animatable: false },
    showPercents: { type: 'bool', default: true, label: 'Percents', animatable: false },
    labels: { type: 'enum', default: 'inside', options: ['inside', 'outside', 'none'], label: 'Labels', animatable: false, description: 'the percents in the slices, or the names and percents outside with a line to each (every slice, the small ones too)' },
    size: { type: 'vec2', default: [520, 520], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  path({ size: [w, h] }) { const s = new Path2D(); s.rect(-w / 2, -h / 2, w, h); return s; },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const data = movingSeries(p, host, 'zero').data;
      if (!data.length) return;
      const [w, h] = p.size;
      const u = Math.min(w, h);
      const t = host.t - (host.layerIn ?? 0);
      const arcs = donutArcs(data.map((d) => Math.max(0, d.value)));
      const rank = revealRank(p.order, data.map((d) => d.label));
      const outside = p.labels === 'outside';
      const r = Math.max(0, Math.min(w, h) / 2 - u * (outside ? 0.26 : 0.06)), thickness = r * Math.max(0, Math.min(2, p.thickness));
      const pct = (share) => formatNumber(share * 100, { format: 'percentage', decimals: share < 0.1 ? 1 : 0, lang: host.lang });
      const stagger = 0.18;
      ctx.lineCap = 'butt';
      data.forEach((d, i) => {
        const { a0, share } = arcs[i];
        const sweep = (arcs[i].a1 - a0) * ease_(Math.min(1, Math.max(0, (t - rank[i] * stagger) / 0.6)));
        if (sweep <= 0) return;
        ctx.globalAlpha = d.weight * focusAlpha(p.focus, d.label, p.focusAmount);
        // each slice in its own turn of the palette: the accent first, then its tints
        ctx.strokeStyle = p.style && p.style !== 'plain' ? lookOf(p, host).colour(i) : sliceColor(i, data.length);
        ctx.lineWidth = thickness;
        ctx.beginPath(); ctx.arc(0, 0, r - thickness / 2, a0, a0 + sweep); ctx.stroke();
        if (p.labels !== 'outside' && p.labels !== 'none' && p.showPercents && share >= 0.06 && (t - rank[i] * stagger) > 0.45) {
          const mid = a0 + (arcs[i].a1 - a0) / 2, lr = r - thickness / 2;
          ctx.font = FONT(p, host, u * 0.055, 800);
          ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(pct(share), Math.cos(mid) * lr, Math.sin(mid) * lr);
        }
        ctx.globalAlpha = 1;
      });
      if (outside && t > 0.6) {
        const size = Math.max(10, u * 0.042), spots = outsideLabels(arcs.map((a) => (a.a0 + a.a1) / 2), r, size * 1.35, h / 2 - size);
        ctx.font = FONT(p, host, size, 600); ctx.textBaseline = 'middle'; ctx.lineWidth = Math.max(1, u * 0.003);
        spots.forEach((s2, i) => {
          ctx.strokeStyle = 'rgba(160,160,160,0.8)'; ctx.beginPath(); ctx.moveTo(...s2.from); ctx.lineTo(...s2.elbow); ctx.lineTo(s2.x - s2.side * size * 0.3, s2.y); ctx.stroke();
          ctx.fillStyle = 'rgba(230,230,230,0.95)'; ctx.textAlign = s2.side > 0 ? 'left' : 'right';
          ctx.fillText(p.showPercents ? `${data[i].label} ${pct(arcs[i].share)}` : data[i].label, s2.x, s2.y);
        });
      }
      if (p.innerLabel) { ctx.font = FONT(p, host, u * 0.085, 800); ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.innerLabel, 0, 0); }
    },
  },
};

// ── P6: data in motion ───────────────────────────────────────
const lerp_ = (a, b, k) => a + (b - a) * k;
/**
 * A data set on its way to another (plan P6), at k from 0 to 1, matched by label: a value slides to its new one, an item
 * moves to its new place (`at`, fractional), one that leaves fades out (`weight`), one that comes fades in from nothing,
 * or, with enter 'neighbour', from the point before it (a line growing a new point). `shown` is the number to write,
 * whole while both ends are whole, so a counter rolls like one.
 */
export function tweenSeries(from, to, k, enter = 'zero') {
  const whole = (d) => ({ ...d, shown: d.value });
  if (!to || !(k > 0)) return from.map((d, i) => ({ ...whole(d), at: i, weight: 1 }));
  if (k >= 1) return to.map((d, i) => ({ ...whole(d), at: i, weight: 1 }));
  const key = (d) => String(d.label);
  const toAt = new Map(to.map((d, i) => [key(d), i])), fromAt = new Map(from.map((d, i) => [key(d), i]));
  const roll = (a, b) => { const v = lerp_(a, b, k); return { value: v, shown: Number.isInteger(a) && Number.isInteger(b) ? Math.round(v) : v }; };
  const out = [];
  from.forEach((d, i) => {
    const j = toAt.get(key(d));
    if (j === undefined) out.push({ ...d, ...roll(d.value, enter === 'zero' ? 0 : d.value), at: i, weight: 1 - k });
    else out.push({ ...d, ...roll(d.value, to[j].value), at: lerp_(i, j, k), weight: 1 });
  });
  to.forEach((d, j) => {
    if (fromAt.has(key(d))) return;
    const before = enter === 'neighbour' && j > 0 ? fromAt.get(key(to[j - 1])) : undefined;
    if (before !== undefined) out.push({ ...d, ...roll(from[before].value, d.value), at: lerp_(before, j, k), weight: 1 });
    else out.push({ ...d, ...roll(0, d.value), at: j, weight: k });
  });
  return out.sort((a, b) => a.at - b.at);
}
/** a chart's data at this frame: its values, on their way to the next ones while `change` runs (plan P6) */
function movingSeries(p, host, enter) {
  const from = seriesOf(p, host);
  const k = ease_(Math.max(0, Math.min(1, Number(p.change) || 0)));
  if (!(k > 0) || (!p.thenValues && !p.thenData)) return { data: tweenSeries(from, null, 0), n: from.length, k: 0, from, to: from };
  const to = seriesOf({ ...p, values: p.thenValues ?? p.values, data: p.thenData ?? null }, host);
  return { data: tweenSeries(from, to, k, enter), n: lerp_(from.length, to.length, k), k, from, to };
}
/** where an item comes in a reveal told in the order of a story (plan P6): its place in `order` (labels or places from 1), the rest after, in theirs */
export function revealRank(order, labels) {
  const list = Array.isArray(order) ? order : [];
  if (!list.length) return labels.map((_, i) => i);
  const rank = labels.map((l, i) => { const at = list.findIndex((o) => (typeof o === 'number' ? o - 1 === i : String(o).toLowerCase() === String(l).toLowerCase())); return at; });
  let next = list.length;
  return rank.map((r) => (r >= 0 ? r : next++));
}
/** how much an item steps back while another is put forward (plan P6): 1 for the one in focus or with none, down to 0.2 */
export const focusAlpha = (focus, name, amount) => (!focus || String(focus).toLowerCase() === String(name).toLowerCase() ? 1 : 1 - 0.8 * Math.max(0, Math.min(1, Number(amount) || 0)));

/** a closed outline, k points to each of its four sides: a bar's rectangle, or a ring's slice (plan P6: bars into a donut) */
export function rectOutline(x, y, w, h, k) {
  const out = [];
  for (let i = 0; i < k; i++) out.push([x + (w * i) / k, y]);
  for (let i = 0; i < k; i++) out.push([x + w, y + (h * i) / k]);
  for (let i = 0; i < k; i++) out.push([x + w - (w * i) / k, y + h]);
  for (let i = 0; i < k; i++) out.push([x, y + h - (h * i) / k]);
  return out;
}
export function sliceOutline(cx, cy, r0, r1, a0, a1, k) {
  const out = [];
  for (let i = 0; i < k; i++) { const a = a0 + ((a1 - a0) * i) / k; out.push([cx + Math.cos(a) * r1, cy + Math.sin(a) * r1]); }
  for (let i = 0; i < k; i++) { const r = r1 - ((r1 - r0) * i) / k; out.push([cx + Math.cos(a1) * r, cy + Math.sin(a1) * r]); }
  for (let i = 0; i < k; i++) { const a = a1 - ((a1 - a0) * i) / k; out.push([cx + Math.cos(a) * r0, cy + Math.sin(a) * r0]); }
  for (let i = 0; i < k; i++) { const r = r0 + ((r1 - r0) * i) / k; out.push([cx + Math.cos(a0) * r, cy + Math.sin(a0) * r]); }
  return out;
}

/** the props that set data in motion (plan P6) */
const MOTION = {
  thenValues: { type: 'json', default: null, nullable: true, label: 'Next values', group: 'Motion', animatable: false, description: 'the data the chart moves to while « Change » runs from 0 to 1; matched by label' },
  thenData: { type: 'asset', assetType: 'json', default: null, nullable: true, label: 'Next data set', group: 'Motion', animatable: false },
  change: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Change', group: 'Motion', description: '0: the values, 1: the next ones; keyframe it to move from one to the other' },
  order: { type: 'json', default: null, nullable: true, label: 'Reveal order', group: 'Motion', animatable: false, description: 'labels or places from 1, in the order the story shows them; empty: left to right' },
  focus: { type: 'string', default: '', label: 'Put forward', group: 'Motion', animatable: false, description: 'a label (or a series) to keep bright while the rest steps back' },
  focusAmount: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'Step back', group: 'Motion', description: 'how far the rest steps back; keyframe it from 0' },
};

// the slices' turns: the accent, then tints of it, so a chart reads as one family
function sliceColor(i, n) {
  const hue = 174, hue2 = 205, hue3 = 16;
  const set = [`hsl(${hue} 68% 48%)`, `hsl(${hue2} 62% 52%)`, `hsl(${hue3} 76% 55%)`, `hsl(${hue} 45% 62%)`, `hsl(${hue2} 40% 68%)`, `hsl(${hue} 30% 74%)`];
  return set[i % set.length];
}


// ── 1.1: CSV, ranks, ticks ───────────────────────────────────
/** a CSV into rows of string fields: the separator (`,` `;` or a tab) sniffed from the first line, quoted fields with doubled quotes kept whole */
export function parseCsv(text) {
  const src = String(text ?? '').replace(/\r\n?/g, '\n');
  const first = src.split('\n', 1)[0] ?? '';
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let q = false;
  for (const ch of first) {
    if (ch === '"') q = !q;
    else if (!q && ch in counts) counts[ch]++;
  }
  const sep = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ',';
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQ) {
      if (ch === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === sep) { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); field = ''; rows.push(row); row = []; }
    else field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** a CSV field as a number: `1,5` reads as 1.5 (a decimal comma; a `;` file always has one) */
export function csvNumber(field) {
  const s = String(field ?? '').trim();
  if (/^-?\d+,\d+$/.test(s)) return parseFloat(s.replace(',', '.'));
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : NaN;
}

/** each period's ranking: the values of the period alone, ties broken by name, entries arriving and leaving allowed */
export function ranksOver(table) {
  return (table ?? []).map(({ period, values }) => {
    const names = Object.keys(values ?? {});
    names.sort((a, b) => (values[b] ?? -Infinity) - (values[a] ?? -Infinity) || (a < b ? -1 : 1));
    const rank = {};
    names.forEach((n, i) => { rank[n] = i + 1; });
    return { period, rank };
  });
}

/** the readable ticks of an axis: 0 to a nice top, a step of 1, 2, 2.5 or 5 times a power of ten */
export function ticks(min, max, count = 5) {
  const top = niceMax(Math.max(1e-9, max));
  const raw = (top - min) / Math.max(1, count);
  const pow = Math.pow(10, Math.floor(Math.log10(Math.max(1e-9, raw))));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  const out = [];
  for (let v = min; v <= top + step * 0.001; v += step) out.push(+v.toFixed(6));
  return out;
}

/** the labels of a scatter kept apart: right of the point when it fits, left when it does not */
export function labelSides(points) {
  const placed = [];
  return points.map((p) => {
    const near = placed.some((q) => Math.hypot(q[0] - p.x, q[1] - p.y) < 0.075);
    const side = near && !placed.some((q) => Math.hypot(q[0] - p.x, q[1] - p.y) < 0.075 && q[2] === -1) ? -1 : 1;
    placed.push([p.x, p.y, side]);
    return side;
  });
}

const chartTool = {
  name: 'chart', title: 'Add a chart',
  description: 'a bar, line, donut, race, scatter or function chart from a JSON data set of the project or from a CSV (separators, quotes and decimal commas read), sized and placed in the composition, with an optional title above it',
  input: {
    type: 'object',
    properties: {
      data: { type: 'string', format: 'asset', assetType: 'json', title: 'Data set' },
      kind: { enum: ['bar', 'line', 'donut', 'race', 'scatter', 'function', 'candles', 'price'], title: 'Kind', description: 'bar by default; a race takes a table of periods by entries, a function the sampled points, candles a list of { o, h, l, c }, a price a list of numbers' },
      title: { type: 'string', title: 'Title', description: 'a line above the chart, when the chart needs one' },
      orientation: { enum: ['vertical', 'horizontal'], title: 'Bar orientation' },
      points: { type: 'array', title: 'Points', items: { type: 'array', items: { type: 'number' } }, description: 'a function only: [[x, y], …] sampled from x = 0 to 1 — computed, never guessed' },
      entries: { type: 'integer', title: 'Entries', description: 'a race only: how many race at once (12 at most in 9:16, 20 in 16:9)' },
    },
  },
  async run({ data, kind = 'bar', title, orientation, points, entries }, ctx) {
    // a function chart takes its points; every other kind reads a data set of the project
    const a = data ? ctx.doc.assets[data] : null;
    if (kind !== 'function' && (!a || a.type !== 'json')) throw new Error(`${data ?? 'data'}: a JSON or CSV asset of the project is expected (a list of { label, value }, a table for a race)`);
    const c = ctx.doc.compositions[ctx.compId];
    const u = Math.min(c.width, c.height);
    const portrait = c.height > c.width;
    const cap = portrait ? 12 : 20;
    let props, note = '', count = 0;
    if (kind === 'race') {
      // the data set: a CSV text (separators, quotes, decimal commas), or the JSON table itself
      let text = null;
      if (a.src) { try { text = await ctx.readText(a.src); } catch { text = null; } }
      // numbers as people write them (« 1 200 », « 12 % », « −3 », « 3,2 M ») where the host reads them, a comma decimal in a ; file (plan C9)
      const semi = typeof text === 'string' && text.split('\n')[0].includes(';');
      const number = ctx.readNumber ? (f) => ctx.readNumber(String(f ?? ''), { decimalComma: semi })?.value ?? NaN : csvNumber;
      let table = tableOf(typeof text === 'string' ? text : [], number);
      if (!table.length && typeof text === 'string') {
        try { const j = JSON.parse(text); if (Array.isArray(j)) table = j.filter((r) => r?.values); } catch { /* neither csv nor a json table */ }
      }
      if (!table.length) throw new Error(`${data}: a race takes a CSV (first row of names, first cell the period) or a JSON list of { period, values }`);
      const names = [...new Set(table.flatMap(({ values }) => Object.keys(values ?? {})))];
      count = names.length;
      const best = new Map(names.map((n) => [n, Math.max(0, ...table.map(({ values }) => Number(values?.[n]) || 0))]));
      const keep = names.sort((x, y) => (best.get(y) ?? 0) - (best.get(x) ?? 0)).slice(0, Math.min(entries ?? cap, cap));
      const cut = names.length - keep.length;
      const filtered = table.map(({ period, values }) => ({ period, values: Object.fromEntries(keep.filter((n) => values?.[n] !== undefined).map((n) => [n, values[n]])) }));
      props = { table: filtered, entries: keep.length };
      if (cut) note = ` ${cut} of ${names.length} entries left out — the ${keep.length} that ever led race.`;
    } else if (kind === 'function') {
      const pts = (points ?? []).map(([x, y]) => [Number(x), Number(y)]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
      if (pts.length < 2) throw new Error('a function chart takes points: [[x, y], …] sampled from x = 0 to 1 (computed, never guessed)');
      props = { points: pts };
    } else if (kind === 'scatter') {
      // the points of the data set: [{ name, x, y }] or { points: [...] }
      let raw = null;
      try { raw = JSON.parse((await ctx.readText(a.src)) ?? 'null'); } catch { raw = null; }
      const list = (Array.isArray(raw) ? raw : raw?.points ?? []).filter((d) => d && Number.isFinite(Number(d.x)) && Number.isFinite(Number(d.y)));
      if (!list.length) throw new Error(`${data}: a scatter takes a list of { name, x, y }`);
      props = { values: list.map((d) => ({ name: String(d.name ?? d.label ?? ''), x: Number(d.x), y: Number(d.y), ...(Number.isFinite(Number(d.size)) ? { size: Number(d.size) } : {}) })) };
      count = list.length;
    } else props = { data };
    const size = kind === 'donut' ? [Math.round(u * 0.52), Math.round(u * 0.52)] : [Math.round(c.width * 0.76), Math.round(c.height * (portrait ? 0.38 : 0.5))];
    if (kind === 'race' || kind === 'scatter' || kind === 'function') { size[0] = Math.round(c.width * 0.8); size[1] = Math.round(c.height * (portrait ? 0.5 : 0.62)); }
    const taken = { ...c.layers };
    const base = `chart-${kind}-${data ?? 'curve'}`.replace(/[^a-z0-9-]/g, '-').slice(0, 60);
    let cid = base, k = 2;
    while (cid in taken) cid = `${base}-${k++}`;
    const ops = [], order = [...c.order];
    const accent = ctx.doc.tokens?.accent?.type === 'color';
    props.size = size;
    if (kind === 'bar' && orientation) props.orientation = orientation;
    if (kind !== 'donut' && kind !== 'candles' && accent) props.fill = '@accent';
    // a race runs over the composition: a period a second at least, the last one held
    if (kind === 'race' && props.table.length > 1) {
      const end = Math.max(1.6, Math.min(c.duration - 0.8, 0.4 + (props.table.length - 1) * Math.max(1, (c.duration - 1.2) / (props.table.length - 1))));
      props.progress = { $k: [{ t: 0.4, v: 0 }, { t: +end.toFixed(3), v: 1 }] };
      if ((end - 0.4) / (props.table.length - 1) < 1) note += ` The composition gives each period less than a second: lengthen it to ${Math.ceil(props.table.length + 1.2)} s.`;
    }
    ops.push({ op: 'add', path: `/compositions/${ctx.compId}/layers/${cid}`, value: { type: `chart.${kind}`, name: title ?? `${kind} chart`, transform: { position: [Math.round(c.width / 2), Math.round(c.height / 2)] }, props } });
    order.push(cid);
    if (title) {
      const tid = `${cid}-title`;
      ops.push({ op: 'add', path: `/compositions/${ctx.compId}/layers/${tid}`, value: { type: 'text', name: 'Chart title', in: 0, transform: { position: [c.width / 2, Math.round(c.height * (portrait ? 0.12 : 0.16))] }, props: { text: title, size: Math.round(u * 0.05), weight: 800, align: 'center', color: ctx.doc.tokens?.text?.type === 'color' ? '@text' : '#FFFFFF' } } });
      order.push(tid);
    }
    ops.push({ op: 'replace', path: `/compositions/${ctx.compId}/order`, value: order });
    return {
      ops, label: title ?? `${kind} chart`,
      text: `A ${kind} chart${count ? ` of ${count} entries` : ` of ${data}`} (${size[0]}×${size[1]})${title ? `, titled "${title}"` : ''}.${note} ${kind === 'race' ? `It runs on the layer's progress, keyed over the composition: the bars slide to their ranks, the period large behind.` : kind === 'function' ? 'The curve draws itself; the dot travels with the "at" property, a tangent on demand.' : ''} Edit the data in the inspector.`,
    };
  },
};

const chartCheck = {
  name: 'chart-readability', title: 'Chart readability',
  description: 'a chart with too many categories, labels too long for their bars, overlapping labels on a scatter, or more than 12 entries racing in 9:16, is a chart nobody reads',
  texts: ['{name}: {n} categories is a lot — group the small ones into "other"'],
  run(ctx) {
    const out = [];
    const portrait = ctx.comp.height > ctx.comp.width;
    const seen = new Set();
    for (const sample of ctx.samples) {
      for (const placed of sample.layers) {
        if (!placed.node.type.startsWith('chart.') || seen.has(placed.id)) continue;
        seen.add(placed.id);
        const values = Array.isArray(placed.props.values) ? placed.props.values : null;
        if (placed.node.type === 'chart.race') {
          const entries = Number(placed.props.entries) || 0;
          if (portrait && entries > 12) out.push({ check: 'chart-readability', severity: 'warning', message: `${name(placed)}: ${entries} entries racing in 9:16 — 12 at most, or the bars turn to lines` });
          const table = Array.isArray(placed.props.table) ? placed.props.table : [];
          const periods = table.length;
          if (periods && (placed.props.progress === undefined || placed.props.progress === 1) && periods > 1) out.push({ check: 'chart-readability', severity: 'info', t: sample.t, message: `${name(placed)}: the race shows its last period only — key the layer's progress over the composition to run it` });
          continue;
        }
        if (placed.node.type === 'chart.scatter') {
          const pts = (Array.isArray(placed.props.values) ? placed.props.values : (placed.props.values?.points ?? []));
          if (placed.props.labels !== false && pts.length > 1) {
            const close = [];
            for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
              if (Math.hypot((Number(pts[i].x) || 0) - (Number(pts[j].x) || 0), (Number(pts[i].y) || 0) - (Number(pts[j].y) || 0)) < Math.max(Number(placed.props.xMax) || 100, Number(placed.props.yMax) || 100) * 0.075) close.push([pts[i].name, pts[j].name]);
            }
            if (close.length) out.push({ check: 'chart-readability', severity: 'warning', message: `${name(placed)}: the labels of ${close.slice(0, 2).map((p) => p.join(' and ')).join(', ')} collide — label only the points the voice names` });
          }
          continue;
        }
        if (placed.props.data || !values) continue; // a data set: its shape is not in the document
        if (values.length > 9) out.push({ check: 'chart-readability', severity: 'warning', message: `${name(placed)}: ${values.length} categories is a lot — group the small ones into "other"` });
        const longest = values.reduce((a, d) => Math.max(a, String(d?.label ?? '').length), 0);
        const [w] = placed.props.size ?? [];
        if (longest > 16 && w && w / values.length < longest * 10) out.push({ check: 'chart-readability', severity: 'info', message: `${name(placed)}: the labels are long for their bars — shorten them or turn the chart` });
        if (values.every((d) => !(Number(d?.value) > 0))) out.push({ check: 'chart-readability', severity: 'info', message: `${name(placed)}: every value is 0 — the chart will draw nothing` });
      }
    }
    return out;
  },
};
const name = (placed) => placed.layer.name ?? placed.id;



// ── 1.1: the race, the scatter and the function ─────────────
const lerp = (a, b, u) => a + (b - a) * u;

/** a race's table from a CSV (first row of names, first cell the period) or a JSON list of { period, values } */
export function tableOf(raw, number = csvNumber) {
  if (Array.isArray(raw)) return raw.filter((r) => r && typeof r === 'object' && r.values);
  if (typeof raw !== 'string') return [];
  const rows = parseCsv(raw).filter((r) => r.some((f) => String(f).trim()));
  if (rows.length < 2) return [];
  const names = rows[0].slice(1).map((n) => String(n).trim());
  return rows.slice(1).map((r) => ({
    period: String(r[0] ?? '').trim(),
    values: Object.fromEntries(names.map((n, k) => [n, number(r[k + 1])]).filter(([, v]) => Number.isFinite(v))),
  }));
}

const raceNode = {
  type: 'chart.race', title: 'Race chart', category: 'Charts',
  ai: { when: 'a ranking over time (market shares, medals, populations): the bars slide to their new rank while the values roll; keep the leaders in view and let the tool cut the tail', avoid: 'more than 12 entries racing in 9:16 (20 at most in 16:9), a period on screen for less than a second, values so close the ranks swap every period' },
  props: {
    table: { type: 'json', default: [{ period: '2000', values: { Alpha: 30, Beta: 24, Gamma: 18 } }, { period: '2001', values: { Alpha: 34, Beta: 31, Gamma: 22, Delta: 12 } }, { period: '2002', values: { Alpha: 39, Beta: 38, Gamma: 27, Delta: 20 } }], label: 'Table', animatable: false, description: '[{ period, values: { name: value } }, …] — the chart tool builds it from a CSV' },
    progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: '0: the first period; key it to run the race' },
    entries: { type: 'number', default: 10, step: 1, min: 3, max: 20, label: 'Entries', description: 'how many race at once (12 at most in 9:16)' },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Bars' },
    ink: { type: 'paint', default: '@text', label: 'Text colour' },
    size: { type: 'vec2', default: [900, 560], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  path({ size: [w, h] }) { const s = new Path2D(); s.rect(-w / 2, -h / 2, w, h); return s; },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const table = Array.isArray(p.table) ? p.table : [];
      if (table.length < 1) return;
      const [w, h] = p.size;
      if (w <= 0 || h <= 0) return;
      const u = Math.min(w, h);
      const ranks = ranksOver(table);
      const names = [...new Set(table.flatMap(({ values }) => Object.keys(values ?? {})))];
      const best = new Map(names.map((n) => [n, Math.max(0, ...table.map(({ values }) => Number(values?.[n]) || 0))]));
      const shown = names.sort((a, b) => (best.get(b) ?? 0) - (best.get(a) ?? 0)).slice(0, Math.max(3, Math.round(p.entries ?? 10)));
      const max = niceMax(Math.max(1, ...table.flatMap(({ values }) => Object.values(values ?? {}).map(Number))));
      const fu = Math.min(1, Math.max(0, p.progress)) * (table.length - 1);
      const k = Math.min(table.length - 2, Math.floor(fu)), blend = table.length < 2 ? 0 : fu - k;
      const valueAt = (n, i) => Number(table[Math.max(0, Math.min(table.length - 1, i))]?.values?.[n]) || 0;
      const rankAt = (n, i) => ranks[Math.max(0, Math.min(ranks.length - 1, i))]?.rank?.[n] ?? (shown.length + 1);
      const rows = shown.length, rowH = (h - u * 0.14) / rows;
      ctx.save();
      ctx.translate(-w / 2, -h / 2);
      // the period, large, behind the bars
      ctx.font = FONT(p, host, Math.round(u * 0.12), 800);
      ctx.fillStyle = p.ink; ctx.globalAlpha = 0.16;
      ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(String(table[Math.round(fu)]?.period ?? ''), w - u * 0.02, h - u * 0.03);
      ctx.globalAlpha = 1;
      ctx.font = FONT(p, host, Math.round(u * 0.034));
      ctx.textBaseline = 'alphabetic';
      const labelW = Math.min(w * 0.26, Math.max(...shown.map((n) => n.length), 4) * u * 0.021);
      const plotW = w - labelW - u * 0.14;
      shown.forEach((n, i) => {
        const v = lerp(valueAt(n, k), valueAt(n, k + 1), blend);
        const r0 = Math.min(rankAt(n, k), rows + 0.5), r1 = Math.min(rankAt(n, k + 1), rows + 0.5);
        const y = lerp((r0 - 1) * rowH, (r1 - 1) * rowH, blend) + rowH * 0.18;
        const bw = (v / max) * plotW;
        const lead = rankAt(n, blend > 0.5 ? k + 1 : k) === 1;
        ctx.fillStyle = lead ? p.fill : sliceColor(3, rows);
        ctx.globalAlpha = lead ? 1 : 0.78;
        ctx.beginPath(); ctx.roundRect(labelW, y, Math.max(1, bw), rowH * 0.64, Math.min(rowH * 0.32, u * 0.01)); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.ink; ctx.globalAlpha = 0.7;
        ctx.textAlign = 'right';
        ctx.fillText(n, labelW - u * 0.012, y + rowH * 0.58);
        ctx.globalAlpha = 1;
        ctx.textAlign = 'left';
        ctx.font = FONT(p, host, Math.round(u * 0.03), 800);
        ctx.fillText(fmt(v), labelW + bw + u * 0.012, y + rowH * 0.58);
        ctx.font = FONT(p, host, Math.round(u * 0.034));
      });
      ctx.restore();
    },
  },
};

const scatterNode = {
  type: 'chart.scatter', title: 'Scatter', category: 'Charts',
  ai: { when: 'two measures together (spend against reach, years against life): the points move between the periods and their trails tell where they came from; label only the points the voice names', avoid: 'more than 30 points, labels on every point (they collide — the check says so), a story the axes do not tell' },
  props: {
    values: { type: 'json', default: [{ name: 'Alpha', x: 20, y: 30 }, { name: 'Beta', x: 55, y: 62 }, { name: 'Gamma', x: 80, y: 40 }], label: 'Points', animatable: false, description: '[{ name, x, y, size? }]' },
    periods: { type: 'json', shape: 'list', items: { period: { type: 'string', default: '' }, points: { type: 'json', default: {} } }, default: null, nullable: true, label: 'Over time', animatable: false, description: '[{ period, points: { name: { x, y } } }, …]: the points travel between the periods with the progress' },
    progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: '0: the first period; key it to move the points' },
    labels: { type: 'bool', default: true, label: 'Labels', animatable: false },
    trails: { type: 'bool', default: true, label: 'Trails', animatable: false },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Points' },
    ink: { type: 'paint', default: '@text', label: 'Text colour' },
    xMax: { type: 'number', default: 0, min: 0, label: 'X to', animatable: false, description: '0: the data\'s own maximum' },
    yMax: { type: 'number', default: 0, min: 0, label: 'Y to', animatable: false },
    size: { type: 'vec2', default: [900, 560], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  path({ size: [w, h] }) { const s = new Path2D(); s.rect(-w / 2, -h / 2, w, h); return s; },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const [w, h] = p.size;
      if (w <= 0 || h <= 0) return;
      const u = Math.min(w, h);
      const axisW = u * 0.07, axisH = u * 0.07;
      const plotW = w - axisW * 1.2, plotH = h - axisH * 1.2;
      const raw = Array.isArray(p.values) ? { points: p.values } : (p.values ?? {});
      const periods = Array.isArray(p.periods) ? p.periods : null;
      const lastPoints = periods ? Object.values(periods[periods.length - 1]?.points ?? {}) : (raw.points ?? []);
      const xTop = p.xMax > 0 ? p.xMax : niceMax(Math.max(1, ...lastPoints.map((d) => Number(d?.x) || 0)));
      const yTop = p.yMax > 0 ? p.yMax : niceMax(Math.max(1, ...lastPoints.map((d) => Number(d?.y) || 0)));
      const X = (x) => axisW + (x / xTop) * plotW, Y = (y) => plotH - (y / yTop) * plotH + axisH * 0.2;
      ctx.save();
      ctx.translate(-w / 2, -h / 2);
      ctx.font = FONT(p, host, Math.round(u * 0.03));
      ctx.strokeStyle = 'rgba(128,128,128,0.3)'; ctx.lineWidth = 1;
      for (const t of ticks(0, xTop)) { ctx.beginPath(); ctx.moveTo(X(t), 0); ctx.lineTo(X(t), plotH + axisH * 0.2); ctx.stroke(); ctx.fillStyle = 'rgba(128,128,128,0.8)'; ctx.textAlign = 'center'; ctx.fillText(fmt(t), X(t), plotH + axisH * 0.55); }
      for (const t of ticks(0, yTop)) { ctx.beginPath(); ctx.moveTo(axisW, Y(t)); ctx.lineTo(w, Y(t)); ctx.stroke(); ctx.fillStyle = 'rgba(128,128,128,0.8)'; ctx.textAlign = 'right'; ctx.fillText(fmt(t), axisW - u * 0.008, Y(t) + u * 0.01); }
      const at = (frame, name) => frame?.points?.[name] ?? null;
      const fu = periods ? Math.min(1, Math.max(0, p.progress)) * (periods.length - 1) : 0;
      const k = Math.min(Math.max(0, (periods?.length ?? 1) - 2), Math.floor(fu)), blend = periods && periods.length > 1 ? fu - k : 0;
      const names = periods ? [...new Set(periods.flatMap(({ points }) => Object.keys(points ?? {})))] : (raw.points ?? []).map((d) => d.name);
      const drawn = [];
      names.forEach((n) => {
        let x, y, r = u * 0.014;
        if (periods) {
          const a = at(periods[Math.max(0, Math.min(periods.length - 1, k))], n), b = at(periods[Math.max(0, Math.min(periods.length - 1, k + 1))], n);
          if (!a && !b) return;
          x = lerp(Number(a?.x ?? b?.x) || 0, Number(b?.x ?? a?.x) || 0, blend);
          y = lerp(Number(a?.y ?? b?.y) || 0, Number(b?.y ?? a?.y) || 0, blend);
        } else {
          const d = (raw.points ?? []).find((q) => q.name === n);
          if (!d) return;
          x = Number(d.x) || 0; y = Number(d.y) || 0;
        }
        if (periods && p.trails) {
          for (let j = 0; j <= k; j++) {
            const t = at(periods[j], n);
            if (!t) continue;
            ctx.globalAlpha = 0.12 + 0.1 * (j / Math.max(1, k));
            ctx.fillStyle = p.fill;
            ctx.beginPath(); ctx.arc(X(Number(t.x) || 0), Y(Number(t.y) || 0), r * 0.7, 0, Math.PI * 2); ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = p.fill;
        ctx.beginPath(); ctx.arc(X(x), Y(y), r, 0, Math.PI * 2); ctx.fill();
        drawn.push({ name: n, x: X(x), y: Y(y) });
      });
      if (p.labels) {
        const sides = labelSides(drawn.map((d) => ({ x: d.x / w, y: d.y / h })));
        drawn.forEach((d, i) => {
          ctx.fillStyle = p.ink;
          ctx.textAlign = sides[i] > 0 ? 'left' : 'right';
          ctx.fillText(String(d.name), d.x + sides[i] * u * 0.018, d.y + u * 0.01);
        });
      }
      ctx.restore();
    },
  },
};

const functionNode = {
  type: 'chart.function', title: 'Function', category: 'Charts',
  ai: { when: 'a curve the tool sampled (the tool takes the points; the node never computes): a formula drawn on, a dot travelling along it, the area under it filling; the pack\'s ticks keep the axes readable', avoid: 'points the model invented without computing (a wrong curve is worse than none), more than two curves on one frame, a tangent nobody asked for' },
  props: {
    points: { type: 'json', default: [[0, 0], [0.25, 0.5], [0.5, 0.71], [0.75, 0.87], [1, 1]], label: 'Points', animatable: false, description: '[[x, y], …], sampled by the tool from x = 0 to 1' },
    drawFor: { type: 'number', default: 1.1, min: 0.2, unit: 's', label: 'Draw over', animatable: false },
    at: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Dot at', description: 'where the travelling dot stands (1: at the end); key it to travel' },
    tangent: { type: 'bool', default: false, label: 'Tangent', animatable: false },
    area: { type: 'bool', default: false, label: 'Area under', animatable: false },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Curve' },
    size: { type: 'vec2', default: [900, 560], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  path({ size: [w, h] }) { const s = new Path2D(); s.rect(-w / 2, -h / 2, w, h); return s; },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const pts = (Array.isArray(p.points) ? p.points : []).map(([x, y]) => [Number(x), Number(y)]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
      if (pts.length < 2) return;
      const [w, h] = p.size;
      if (w <= 0 || h <= 0) return;
      const u = Math.min(w, h);
      const axisW = u * 0.07, axisH = u * 0.07;
      const plotW = w - axisW * 1.2, plotH = h - axisH * 1.2;
      const xTop = niceMax(Math.max(1e-9, ...pts.map(([x]) => x)));
      const yTop = niceMax(Math.max(1e-9, ...pts.map(([, y]) => y)));
      const X = (x) => axisW + (x / xTop) * plotW, Y = (y) => plotH - (y / yTop) * plotH + axisH * 0.2;
      const t = host.t - (host.layerIn ?? 0);
      const revealed = Math.min(1, Math.max(0, t) / Math.max(0.001, p.drawFor));
      ctx.save();
      ctx.translate(-w / 2, -h / 2);
      ctx.font = FONT(p, host, Math.round(u * 0.03));
      for (const v of ticks(0, xTop)) { ctx.strokeStyle = 'rgba(128,128,128,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(v), 0); ctx.lineTo(X(v), plotH + axisH * 0.2); ctx.stroke(); ctx.fillStyle = 'rgba(128,128,128,0.8)'; ctx.textAlign = 'center'; ctx.fillText(fmt(v), X(v), plotH + axisH * 0.55); }
      for (const v of ticks(0, yTop)) { ctx.strokeStyle = 'rgba(128,128,128,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(axisW, Y(v)); ctx.lineTo(w, Y(v)); ctx.stroke(); ctx.fillStyle = 'rgba(128,128,128,0.8)'; ctx.textAlign = 'right'; ctx.fillText(fmt(v), axisW - u * 0.008, Y(v) + u * 0.01); }
      const xy = pts.map(([x, y]) => [X(x), Y(y)]);
      const trace = () => {
        ctx.beginPath();
        ctx.moveTo(xy[0][0], xy[0][1]);
        for (let i = 1; i < xy.length; i++) { const mx = (xy[i - 1][0] + xy[i][0]) / 2, my = (xy[i - 1][1] + xy[i][1]) / 2; ctx.quadraticCurveTo(xy[i - 1][0], xy[i - 1][1], mx, my); }
        ctx.lineTo(xy[xy.length - 1][0], xy[xy.length - 1][1]);
      };
      if (p.area) {
        trace();
        ctx.lineTo(xy[xy.length - 1][0], plotH + axisH * 0.2); ctx.lineTo(xy[0][0], plotH + axisH * 0.2); ctx.closePath();
        ctx.globalAlpha = 0.14; ctx.fillStyle = p.fill; ctx.fill(); ctx.globalAlpha = 1;
      }
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, axisW + plotW * revealed, h); ctx.clip();
      trace();
      ctx.strokeStyle = p.fill; ctx.lineWidth = Math.max(2, u * 0.008); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
      ctx.restore();
      const at = Math.min(1, Math.max(0, p.at));
      const flat = xy.length - 1, fi = Math.min(flat - 1, Math.floor(at * flat)), fu = at * flat - fi;
      const dx = xy[fi + 1][0] - xy[fi][0], dy = xy[fi + 1][1] - xy[fi][1];
      const px = xy[fi][0] + dx * fu, py = xy[fi][1] + dy * fu;
      if (p.tangent && revealed >= at) {
        const len = Math.hypot(dx, dy) || 1, half = u * 0.09;
        ctx.strokeStyle = p.fill; ctx.globalAlpha = 0.55; ctx.lineWidth = Math.max(1.5, u * 0.005);
        ctx.beginPath(); ctx.moveTo(px - (dx / len) * half, py - (dy / len) * half); ctx.lineTo(px + (dx / len) * half, py + (dy / len) * half); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (revealed >= at) { ctx.fillStyle = p.fill; ctx.beginPath(); ctx.arc(px, py, Math.max(3, u * 0.013), 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    },
  },
};

/** the scale of a price chart: the lowest low and the highest high on a readable step, never from zero */
export function priceRange(lo, hi, count = 4) {
  if (!(hi > lo)) { const pad = Math.abs(hi) * 0.05 || 1; lo -= pad; hi += pad; }
  const raw = (hi - lo) / Math.max(1, count);
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  return { min: +(Math.floor(lo / step) * step).toFixed(6), max: +(Math.ceil(hi / step) * step).toFixed(6), step };
}

/** the candles as [{ o, h, l, c, label }]: the json `data` asset when there is one, the inline values otherwise; rows may be [o, h, l, c] */
export function candlesOf(p, host) {
  let raw = p.values;
  if (p.data) { try { raw = host.asset(p.data); } catch { raw = p.values; } }
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.series) ? raw.series : Array.isArray(raw?.rows) ? raw.rows.filter((r) => rowPasses(r, p.filter)) : [];
  return list
    .map((d) => (Array.isArray(d) ? { o: +d[0], h: +d[1], l: +d[2], c: +d[3], label: String(d[4] ?? '') } : { o: Number(d?.o), h: Number(d?.h), l: Number(d?.l), c: Number(d?.c), label: String(d?.label ?? '') }))
    .filter((d) => [d.o, d.h, d.l, d.c].every(Number.isFinite))
    .map((d) => ({ ...d, h: Math.max(d.h, d.o, d.c), l: Math.min(d.l, d.o, d.c) }));
}

/** the colour with an alpha, for a gradient to fade into: only hex colours can; null for the others */
const fadeOf = (color, a) => {
  const m = /^#([0-9a-f]{6})$/i.exec(String(color).trim());
  return m ? `rgba(${[0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).join(',')},${a})` : null;
};

/** a tag at the right of a chart: a pill of the colour with the value written in it */
function tag(ctx, p, host, text, x, y, color, size) {
  ctx.font = FONT(p, host, size, 800);
  const w = ctx.measureText(text).width + size * 0.9, h = size * 1.6;
  ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y - h / 2, w, h, h / 2); ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, x + size * 0.45, y);
}

/** the grid of a price chart: a line and its figure at each step of the scale, in a plot w wide and h high */
function priceGrid(ctx, p, host, range, w, top, h, size) {
  ctx.strokeStyle = 'rgba(128,128,128,0.25)'; ctx.lineWidth = 1; ctx.font = FONT(p, host, size, 500); ctx.fillStyle = 'rgba(128,128,128,0.85)'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (let v = range.min; v <= range.max + range.step * 0.001; v += range.step) {
    const y = top + h - ((v - range.min) / (range.max - range.min)) * h;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    ctx.fillText(fmt(+v.toFixed(6)), w + size * 0.5, y);
  }
}

const candlesNode = {
  type: 'chart.candles', title: 'Candlesticks', category: 'Charts',
  ai: { when: 'a market over time with its range in each period (a price, a rate): open, high, low and close as candles that appear left to right, the last close tagged', avoid: 'more than 40 candles in 9:16; candles for a value that has no range inside a period (a line says it)' },
  props: {
    data: DATA,
    filter: BINDING.filter,
    values: { type: 'json', default: [{ o: 100, h: 108, l: 97, c: 106 }, { o: 106, h: 112, l: 103, c: 104 }, { o: 104, h: 109, l: 99, c: 108 }, { o: 108, h: 118, l: 107, c: 116 }, { o: 116, h: 121, l: 110, c: 112 }, { o: 112, h: 125, l: 111, c: 123 }], label: 'Candles', animatable: false, description: '[{ o, h, l, c, label? }, …] (open, high, low, close), used when there is no data set' },
    up: { type: 'color', default: '#22C58B', label: 'Up', animatable: false },
    down: { type: 'color', default: '#F0506E', label: 'Down', animatable: false },
    drawFor: { type: 'number', default: 1.6, min: 0.2, unit: 's', label: 'Draw over', animatable: false },
    grid: { type: 'bool', default: true, label: 'Grid', animatable: false },
    last: { type: 'bool', default: true, label: 'Last close', animatable: false, description: 'a tag at the last close, in its colour, with its value' },
    size: { type: 'vec2', default: [900, 500], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  path({ size: [w, h] }) { const s = new Path2D(); s.rect(-w / 2, -h / 2, w, h); return s; },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const data = candlesOf(p, host);
      if (!data.length) return;
      const [w, h] = p.size;
      if (w <= 0 || h <= 0) return;
      const u = Math.min(w, h), size = Math.round(u * 0.04);
      const t = host.t - (host.layerIn ?? 0), revealed = Math.min(1, t / Math.max(0.001, p.drawFor));
      const range = priceRange(Math.min(...data.map((d) => d.l)), Math.max(...data.map((d) => d.h)));
      const margin = p.grid || p.last ? size * 4.2 : 0, plotW = w - margin, top = size, plotH = h - size * 2;
      const yOf = (v) => top + plotH - ((v - range.min) / (range.max - range.min)) * plotH;
      ctx.save();
      ctx.translate(-w / 2, -h / 2);
      if (p.grid) priceGrid(ctx, p, host, range, plotW, top, plotH, size);
      const slot = plotW / data.length, bodyW = slot * 0.62;
      data.forEach((d, i) => {
        const g = Math.min(1, Math.max(0, revealed * data.length - i));
        if (g <= 0) return;
        const k = ease_(g), mid = (d.h + d.l) / 2, grow = (v) => mid + (v - mid) * k;
        const color = d.c >= d.o ? p.up : p.down, cx = i * slot + slot / 2;
        ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, slot * 0.08); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx, yOf(grow(d.h))); ctx.lineTo(cx, yOf(grow(d.l))); ctx.stroke();
        const yo = yOf(grow(Math.max(d.o, d.c))), yc = yOf(grow(Math.min(d.o, d.c)));
        ctx.fillStyle = color; ctx.fillRect(cx - bodyW / 2, yo, bodyW, Math.max(1.5, yc - yo));
      });
      if (p.last && revealed >= 1) {
        const c = data[data.length - 1], color = c.c >= c.o ? p.up : p.down, y = yOf(c.c);
        ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.setLineDash([size * 0.3, size * 0.3]);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(plotW, y); ctx.stroke(); ctx.setLineDash([]);
        tag(ctx, p, host, fmt(c.c), plotW + size * 0.3, y, color, size);
      }
      // the labels under the candles, thinned so they do not touch
      if (data.some((d) => d.label)) {
        ctx.font = FONT(p, host, size * 0.8, 500); ctx.fillStyle = 'rgba(128,128,128,0.9)'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        const every = Math.ceil(data.length / 8);
        data.forEach((d, i) => { if (d.label && i % every === 0) ctx.fillText(d.label, i * slot + slot / 2, h - size * 0.1); });
      }
      ctx.restore();
    },
  },
};

const priceNode = {
  type: 'chart.price', title: 'Price line', category: 'Charts',
  ai: { when: 'a price or a rate over time with its moments named: a line that draws itself, a gradient under it, a dot and a few words at the events that explain it, the last value tagged', avoid: 'more than four markers; markers that nobody names in the voice; a scale from zero when the story is the shape' },
  props: {
    data: DATA,
    values: { type: 'json', default: [101, 104, 102, 108, 115, 111, 119, 126, 122, 131], label: 'Values', animatable: false, description: 'numbers only, left to right' },
    markers: { type: 'json', default: [{ at: 4, label: 'Launch' }, { at: 7, label: 'Peak' }], label: 'Markers', animatable: false, description: '[{ at: index of the value, label }, …]' },
    area: { type: 'bool', default: true, label: 'Fill under', animatable: false, description: 'a gradient under the line, from its colour to transparent' },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Line' },
    last: { type: 'bool', default: true, label: 'Last value', animatable: false, description: 'a tag at the end of the line with its value' },
    drawFor: { type: 'number', default: 1.6, min: 0.2, unit: 's', label: 'Draw over', animatable: false },
    grid: { type: 'bool', default: true, label: 'Grid', animatable: false },
    size: { type: 'vec2', default: [900, 500], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  path({ size: [w, h] }) { const s = new Path2D(); s.rect(-w / 2, -h / 2, w, h); return s; },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const data = seriesOf(p, host);
      if (!data.length) return;
      const [w, h] = p.size;
      if (w <= 0 || h <= 0) return;
      const u = Math.min(w, h), size = Math.round(u * 0.04);
      const t = host.t - (host.layerIn ?? 0), revealed = Math.min(1, t / Math.max(0.001, p.drawFor));
      const range = priceRange(Math.min(...data.map((d) => d.value)), Math.max(...data.map((d) => d.value)));
      const margin = p.grid || p.last ? size * 4.2 : 0, plotW = w - margin, top = size * 2.4, plotH = h - top - size;
      const pts = data.map((d, i) => [data.length === 1 ? plotW / 2 : (i * plotW) / (data.length - 1), top + plotH - ((d.value - range.min) / (range.max - range.min)) * plotH]);
      ctx.save();
      ctx.translate(-w / 2, -h / 2);
      if (p.grid) priceGrid(ctx, p, host, range, plotW, top, plotH, size);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, plotW * revealed + 1, h); ctx.clip();
      const trace = () => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y); };
      if (p.area) {
        trace(); ctx.lineTo(pts[pts.length - 1][0], top + plotH); ctx.lineTo(pts[0][0], top + plotH); ctx.closePath();
        const from = fadeOf(p.fill, 0.34), to = fadeOf(p.fill, 0);
        if (from && to) { const g = ctx.createLinearGradient(0, top, 0, top + plotH); g.addColorStop(0, from); g.addColorStop(1, to); ctx.fillStyle = g; ctx.fill(); }
        else { ctx.globalAlpha = 0.16; ctx.fillStyle = p.fill; ctx.fill(); ctx.globalAlpha = 1; }
      }
      trace(); ctx.strokeStyle = p.fill; ctx.lineWidth = Math.max(2.5, u * 0.009); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
      ctx.restore();
      // the events: a dot on the line and the words above it, when the line has reached them
      for (const m of Array.isArray(p.markers) ? p.markers : []) {
        const i = Math.round(Number(m?.at));
        if (!(i >= 0 && i < pts.length) || revealed < (pts.length === 1 ? 1 : i / (pts.length - 1))) continue;
        const [x, y] = pts[i];
        ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = p.fill; ctx.lineWidth = Math.max(2.5, u * 0.008);
        ctx.beginPath(); ctx.arc(x, y, Math.max(4, u * 0.014), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.font = FONT(p, host, size, 700); ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.textBaseline = 'alphabetic';
        ctx.textAlign = x > plotW - size * 4 ? 'right' : x < size * 4 ? 'left' : 'center';
        ctx.fillText(String(m.label ?? ''), x, Math.max(size, y - size * 1.1));
      }
      if (p.last && revealed >= 1) tag(ctx, p, host, fmt(data[data.length - 1].value), plotW + size * 0.3, pts[pts.length - 1][1], typeof p.fill === 'string' ? p.fill : '#2EC4B6', size);
      ctx.restore();
    },
  },
};

// ── writing from the right (plan I11) ───────────────────────
const DIRECTION = { type: 'enum', default: 'auto', options: ['auto', 'ltr', 'rtl'], label: 'Direction', animatable: false, description: 'the side the layout starts from: by the project\'s language (auto), from the left, or from the right; its writing stays readable' };

/** a drawing laid out for a language written from the right too: mirrored around x = cx, its writing readable */
function directed(draw, cx = () => 0) {
  return function (ctx, p, host, ...rest) {
    if (!host?.mirror || host.layoutDirection?.(p.direction, host.lang) !== 'rtl') return draw.call(this, ctx, p, host, ...rest);
    ctx.save();
    try { return draw.call(this, host.mirror(ctx, cx(p, host, ...rest)), p, host, ...rest); } finally { ctx.restore(); }
  };
}


/* ---------- several series (plan P4.1) ---------- */

/** the colours of the series, in order, when the layer gives none */
const SERIES_COLOURS = ['#2EC4B6', '#FF6B6B', '#FFD166', '#4D96FF', '#9B5DE5', '#F15BB5', '#00BBF9', '#FB8500'];

/**
 * A table as labels and series (plan P4.1): the labels from their column, the series either the columns named (or
 * every column of numbers but the labels') or, with a column of series, one series per name it holds. Rows filtered
 * and the same labels summed as a one-series chart does; an empty cell stays empty (NaN), never a nought.
 */
export function multiOf(raw, p = {}) {
  const { rows, columns } = tableOf_(raw);
  if (!rows.length) return { labels: [], series: [] };
  const named = (k) => columns.find((c) => c.key.toLowerCase() === String(k ?? '').trim().toLowerCase());
  const label = named(p.labelColumn) ?? named('label') ?? columns.find((c) => c.type === 'string' || c.type === 'date');
  const kept = rows.filter((r) => rowPasses(r, p.filter));
  const labels = [], at = new Map();
  for (const r of kept) { const l = label ? String(r[label.key] ?? '') : String(labels.length + 1); if (!at.has(l)) { at.set(l, labels.length); labels.push(l); } }
  const num = (v) => (typeof v === 'number' ? v : v === null || v === undefined || v === '' ? NaN : Number(v));
  const add = (values, i, v) => { if (Number.isFinite(v)) values[i] = Number.isFinite(values[i]) ? values[i] + v : v; };
  const byName = named(p.seriesColumn);
  if (byName) {
    const value = named(p.valueColumn) ?? columns.find((c) => c.type === 'number' && c !== label && c !== byName);
    if (!value) return { labels, series: [] };
    const series = new Map();
    for (const r of kept) {
      const name = String(r[byName.key] ?? '');
      if (!series.has(name)) series.set(name, labels.map(() => NaN));
      add(series.get(name), at.get(label ? String(r[label.key] ?? '') : ''), num(r[value.key]));
    }
    return { labels, series: [...series].map(([name, values]) => ({ name, values })) };
  }
  const wanted = String(p.valueColumns ?? '').split(',').map((k) => named(k)).filter(Boolean);
  const cols = wanted.length ? wanted : columns.filter((c) => c.type === 'number' && c !== label);
  return { labels, series: cols.map((c) => { const values = labels.map(() => NaN); kept.forEach((r) => add(values, at.get(label ? String(r[label.key] ?? '') : ''), num(r[c.key]))); return { name: c.key, values }; }) };
}

/** each series stacked on the ones before it: the bottom and the top of every piece, and every label's total (in % of it when asked) */
export function stackOf(series, percent = false) {
  const n = series[0]?.values.length ?? 0;
  const totals = Array.from({ length: n }, (_, i) => series.reduce((a, s) => a + (Number.isFinite(s.values[i]) ? Math.max(0, s.values[i]) : 0), 0));
  const below = new Array(n).fill(0);
  const pieces = series.map((s) => s.values.map((v, i) => {
    const size = Number.isFinite(v) ? Math.max(0, v) : 0, k = percent ? (totals[i] ? 100 / totals[i] : 0) : 1;
    const piece = { from: below[i] * k, to: (below[i] + size) * k };
    below[i] += size;
    return piece;
  }));
  return { pieces, totals };
}

const seriesNode = {
  type: 'chart.series', title: 'Series chart', category: 'Charts',
  ai: { when: 'several figures side by side for each label (sales by region per quarter): grouped bars to compare them, stacked bars or areas for the whole and its parts, 100 % for shares, lines for trends', avoid: 'more than 5 series, stacked lines, 100 % when the totals matter' },
  props: {
    data: DATA,
    labelColumn: BINDING.labelColumn,
    valueColumns: { type: 'string', default: '', label: 'Series columns', group: 'Data', animatable: false, description: 'the columns drawn, separated by commas; empty: every column of numbers' },
    seriesColumn: { type: 'string', format: 'column', columnsOf: 'data', default: '', label: 'Column of series', group: 'Data', animatable: false, description: 'a table with one row per value: the column that names its series (the values then in the value column)' },
    valueColumn: { ...BINDING.valueColumn, description: 'with a column of series: the column of the numbers' },
    filter: BINDING.filter,
    values: { type: 'json', default: [{ label: 'Q1', North: 32, South: 20 }, { label: 'Q2', North: 41, South: 28 }, { label: 'Q3', North: 38, South: 35 }, { label: 'Q4', North: 52, South: 30 }], label: 'Values', animatable: false, description: '[{ label, series: value, … }, …] used when there is no data set' },
    kind: { type: 'enum', default: 'grouped', options: ['grouped', 'stacked', 'percent', 'area', 'stackedArea', 'lines'], label: 'Kind', animatable: false },
    orientation: { type: 'enum', default: 'vertical', options: ['vertical', 'horizontal'], label: 'Orientation', animatable: false, description: 'bars only' },
    colors: { type: 'json', shape: 'colors', items: { type: 'color', default: '#2EC4B6' }, default: [], label: 'Colours', animatable: false, description: 'one per series, in order; empty: the chart\'s own' },
    max: { type: 'number', default: 0, min: 0, label: 'Scale to', animatable: false, description: '0: the data\'s own maximum, rounded to a readable grid' },
    showGrid: { type: 'bool', default: true, label: 'Grid', animatable: false },
    legend: { type: 'bool', default: true, label: 'Legend', animatable: false },
    labelSize: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Label size', animatable: false, description: '0: from the chart\'s size' },
    size: { type: 'vec2', default: [900, 500], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  path({ size: [w, h] }) { const s = new Path2D(); s.rect(-w / 2, -h / 2, w, h); return s; },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      let raw = p.values;
      if (p.data) { try { raw = host.asset(p.data); } catch { raw = p.values; } }
      const { labels: given, series } = multiOf(raw, p), labels = given.map((l) => formatLabel(l, host.lang));
      const [w, h] = p.size;
      if (!labels.length || !series.length || w <= 0 || h <= 0) return;
      const u = Math.min(w, h), size = p.labelSize || Math.round(u * 0.042);
      const look = lookOf(p, host), picture = pictureOf(p, host), colour = look.colour;
      const t = host.t - (host.layerIn ?? 0), grow = ease_(Math.min(1, Math.max(0, t / 0.8)));
      const stacked = p.kind === 'stacked' || p.kind === 'percent' || p.kind === 'stackedArea', percent = p.kind === 'percent';
      const { pieces, totals } = stackOf(series, percent);
      const top = percent ? 100 : p.max > 0 ? p.max : niceMax(stacked ? Math.max(...totals) : Math.max(0, ...series.flatMap((s) => s.values.filter(Number.isFinite))));
      ctx.save();
      ctx.translate(-w / 2, -h / 2);
      ctx.font = FONT(p, host, size);
      ctx.textBaseline = 'alphabetic';
      const legendH = p.legend ? size * 1.8 : 0;
      if (p.legend) {
        let x = 0;
        series.forEach((s, i) => { ctx.fillStyle = colour(i); ctx.fillRect(x, size * 0.25, size * 0.8, size * 0.8); ctx.fillStyle = 'rgba(200,200,200,0.95)'; ctx.textAlign = 'left'; ctx.fillText(s.name, x + size * 1.1, size); x += size * 1.6 + ctx.measureText(s.name).width + size; });
      }
      const horizontal = p.orientation === 'horizontal' && !['area', 'stackedArea', 'lines'].includes(p.kind);
      const labelW = horizontal ? Math.min(w * 0.3, Math.max(...labels.map((l) => l.length), 3) * size * 0.62) : 0;
      const plan = horizontal ? { tilt: false, every: 1, room: size * 1.6 } : labelPlan(labels.map((l) => ctx.measureText(l).width), w / labels.length, size, h * 0.32);
      const x0 = labelW, x1 = w, y0 = legendH, y1 = h - Math.max(size * 1.6, plan.room);
      const along = horizontal ? y1 - y0 : x1 - x0, across = horizontal ? x1 - x0 : y1 - y0;
      const scale = (v) => (v / top) * across * grow;
      if (p.showGrid && look.grid > 0) {
        ctx.strokeStyle = `rgba(128,128,128,${look.grid})`; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(128,128,128,0.8)';
        for (const v of ticks(0, top, 4)) {
          if (v > top + 1e-9) continue;
          const d = (v / top) * across;
          ctx.beginPath();
          if (horizontal) { ctx.moveTo(x0 + d, y0); ctx.lineTo(x0 + d, y1); } else { ctx.moveTo(x0, y1 - d); ctx.lineTo(x1, y1 - d); }
          ctx.stroke();
          ctx.textAlign = horizontal ? 'center' : 'left';
          const tick = percent ? formatNumber(v, { format: 'percentage', lang: host.lang }) : fmt(v);
          if (horizontal) ctx.fillText(tick, x0 + d, h - size * 0.3); else ctx.fillText(tick, x0 + 2, y1 - d - 3);
        }
      }
      const slot = along / labels.length;
      const every = horizontal ? Math.ceil(labels.length / 30) : plan.every;
      labels.forEach((l, i) => {
        if (i % every) return;
        ctx.fillStyle = 'rgba(160,160,160,0.95)';
        if (horizontal) { ctx.textAlign = 'right'; ctx.fillText(l, labelW - size * 0.4, y0 + slot * (i + 0.5) + size * 0.35); }
        else axisLabel(ctx, l, x0 + slot * (i + 0.5), h - plan.room + size, plan, plan.tilt ? (plan.room - size) / Math.SQRT1_2 : slot * 0.94);
      });
      if (p.kind === 'lines' || p.kind === 'area' || p.kind === 'stackedArea') {
        const px = (i) => x0 + slot * (i + 0.5);
        series.forEach((s, k) => {
          const pts = s.values.map((v, i) => (stacked ? [px(i), y1 - scale(pieces[k][i].to)] : Number.isFinite(v) ? [px(i), y1 - scale(v)] : null));
          const base = s.values.map((_, i) => [px(i), stacked ? y1 - scale(pieces[k][i].from) : y1]);
          if (p.kind !== 'lines') {
            ctx.beginPath();
            let started = false;
            pts.forEach((pt) => { if (!pt) return; if (!started) { ctx.moveTo(pt[0], pt[1]); started = true; } else ctx.lineTo(pt[0], pt[1]); });
            for (let i = base.length - 1; i >= 0; i--) if (pts[i]) ctx.lineTo(base[i][0], base[i][1]);
            ctx.closePath();
            ctx.globalAlpha = (stacked ? 0.9 : 0.35) * focusAlpha(p.focus, s.name, p.focusAmount); ctx.fillStyle = colour(k); ctx.fill(); ctx.globalAlpha = 1;
          }
          ctx.globalAlpha = focusAlpha(p.focus, s.name, p.focusAmount);
          ctx.strokeStyle = colour(k); ctx.lineWidth = Math.max(2, u * 0.006); ctx.lineJoin = 'round';
          ctx.beginPath();
          let pen = false;
          pts.forEach((pt) => { if (!pt) { pen = false; return; } if (!pen) { ctx.moveTo(pt[0], pt[1]); pen = true; } else ctx.lineTo(pt[0], pt[1]); });
          ctx.stroke(); ctx.globalAlpha = 1;
        });
        drawMarks(ctx, marksOf(p, series[0].values, labels), { band: p.bandColor, at: (v) => y1 - (v / top) * across, point: (i, v) => [x0 + slot * (i + 0.5), y1 - (v / top) * across], span: [x0, x1], horizontal: false, size, fmt });
        ctx.restore();
        return;
      }
      const inner = slot * 0.72, gap = (slot - inner) / 2;
      labels.forEach((_, i) => {
        series.forEach((s, k) => {
          let from, to, at, thick;
          if (stacked) { ({ from, to } = pieces[k][i]); at = gap; thick = inner; }
          else { const v = s.values[i]; if (!Number.isFinite(v)) return; from = 0; to = Math.max(0, v); thick = inner / series.length; at = gap + k * thick; }
          const a = scale(from), b = scale(to);
          if (b - a <= 0) return;
          ctx.globalAlpha = focusAlpha(p.focus, s.name, p.focusAmount);
          if (horizontal) fillBar(ctx, x0 + a, y0 + slot * i + at, b - a, Math.max(1, thick * 0.94), colour(k), stacked ? { ...look, corner: 0, cornerPx: 0 } : look, p, u, picture);
          else fillBar(ctx, x0 + slot * i + at, y1 - b, Math.max(1, thick * 0.94), b - a, colour(k), stacked ? { ...look, corner: 0, cornerPx: 0 } : look, p, u, picture);
          ctx.globalAlpha = 1;
        });
      });
      // the marks over the bars (a percent chart's scale is the share, so its goal is a share too); a note on the first series, or on the totals when stacked
      const marked = stacked ? totals.map((v) => (percent ? 100 : v)) : series[0].values;
      drawMarks(ctx, marksOf(p, marked, labels), { band: p.bandColor, at: (v) => (horizontal ? x0 + (v / top) * across : y1 - (v / top) * across), point: (i, v) => (horizontal ? [x0 + (v / top) * across, y0 + slot * (i + 0.5)] : [x0 + slot * (i + 0.5), y1 - (v / top) * across]), span: horizontal ? [y0, y1] : [x0, x1], horizontal, size, fmt });
      ctx.restore();
    },
  },
};


/* ---------- radar, gauge, waterfall, funnel (plan P4.2) ---------- */

/** a chart's own box: its size, the layer's origin at its centre */
const BOX = {
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  path({ size: [w, h] }) { const s = new Path2D(); s.rect(-w / 2, -h / 2, w, h); return s; },
};
/** the data asset of a layer when it has one, its inline values otherwise */
const rawOf = (p, host) => { if (p.data) { try { return host.asset(p.data); } catch { /* inline */ } } return p.values; };
const grown = (host, over = 0.8) => ease_(Math.min(1, Math.max(0, (host.t - (host.layerIn ?? 0)) / over)));
const LABEL = 'rgba(200,200,200,0.95)', FAINT = 'rgba(128,128,128,0.35)';

/** the steps of a waterfall: each bar from the running total to the next, a last bar for the total when asked */
export function waterfallSteps(data, total = true) {
  let run = 0;
  const steps = data.map((d) => { const from = run; run += d.value; return { label: d.label, from, to: run, value: d.value }; });
  if (total && steps.length) steps.push({ label: '', from: 0, to: run, value: run, total: true });
  return steps;
}

const radarNode = {
  type: 'chart.radar', title: 'Radar', category: 'Charts', ...BOX,
  ai: { when: 'a few profiles compared on the same 4 to 8 criteria (two products, two players)', avoid: 'more than 3 profiles, criteria of different scales' },
  props: {
    data: DATA, labelColumn: BINDING.labelColumn,
    valueColumns: { type: 'string', default: '', label: 'Series columns', group: 'Data', animatable: false, description: 'the columns drawn, separated by commas; empty: every column of numbers' },
    filter: BINDING.filter,
    values: { type: 'json', default: [{ label: 'Speed', A: 8, B: 5 }, { label: 'Range', A: 6, B: 9 }, { label: 'Price', A: 4, B: 7 }, { label: 'Comfort', A: 7, B: 6 }, { label: 'Safety', A: 9, B: 8 }], label: 'Values', animatable: false, description: '[{ label, series: value, … }, …] used when there is no data set' },
    colors: { type: 'json', shape: 'colors', items: { type: 'color', default: '#2EC4B6' }, default: [], label: 'Colours', animatable: false, description: 'one per series, in order; empty: the chart\'s own' },
    max: { type: 'number', default: 0, min: 0, label: 'Scale to', animatable: false, description: '0: the data\'s own maximum, rounded to a readable grid' },
    legend: { type: 'bool', default: true, label: 'Legend', animatable: false },
    labelSize: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Label size', animatable: false, description: '0: from the chart\'s size' },
    size: { type: 'vec2', default: [600, 600], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const { labels: given, series } = multiOf(rawOf(p, host), p), labels = given.map((l) => formatLabel(l, host.lang));
      const [w, h] = p.size, n = labels.length;
      if (n < 3 || !series.length || w <= 0 || h <= 0) return;
      const u = Math.min(w, h), size = p.labelSize || Math.round(u * 0.04), g = grown(host);
      const top = p.max > 0 ? p.max : niceMax(Math.max(0, ...series.flatMap((s) => s.values.filter(Number.isFinite))));
      const legendH = p.legend ? size * 1.8 : 0, cy = legendH / 2, r = (Math.min(w, h - legendH) / 2) * 0.72;
      const angle = (i) => -Math.PI / 2 + (i * Math.PI * 2) / n;
      const at = (i, v) => [Math.cos(angle(i)) * r * (v / top), cy + Math.sin(angle(i)) * r * (v / top)];
      ctx.font = FONT(p, host, size);
      ctx.strokeStyle = FAINT; ctx.lineWidth = 1;
      for (let ring = 1; ring <= 4; ring++) { ctx.beginPath(); for (let i = 0; i <= n; i++) { const [x, y] = at(i % n, (top * ring) / 4); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke(); }
      for (let i = 0; i < n; i++) {
        const [x, y] = at(i, top);
        ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(x, y); ctx.stroke();
        const [lx, ly] = at(i, top * 1.16);
        ctx.fillStyle = LABEL; ctx.textAlign = Math.abs(lx) < u * 0.02 ? 'center' : lx > 0 ? 'left' : 'right'; ctx.textBaseline = 'middle';
        ctx.fillText(labels[i], lx, ly);
      }
      series.forEach((s, k) => {
        const colour = (Array.isArray(p.colors) && p.colors[k]) || SERIES_COLOURS[k % SERIES_COLOURS.length];
        ctx.beginPath();
        s.values.forEach((v, i) => { const [x, y] = at(i, Number.isFinite(v) ? Math.max(0, v) * g : 0); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        ctx.closePath();
        ctx.globalAlpha = 0.25; ctx.fillStyle = colour; ctx.fill(); ctx.globalAlpha = 1;
        ctx.strokeStyle = colour; ctx.lineWidth = Math.max(2, u * 0.006); ctx.lineJoin = 'round'; ctx.stroke();
      });
      if (p.legend) {
        let x = -w / 2;
        ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
        series.forEach((s, k) => { ctx.fillStyle = (Array.isArray(p.colors) && p.colors[k]) || SERIES_COLOURS[k % SERIES_COLOURS.length]; ctx.fillRect(x, -h / 2 + size * 0.25, size * 0.8, size * 0.8); ctx.fillStyle = LABEL; ctx.fillText(s.name, x + size * 1.1, -h / 2 + size); x += size * 2.2 + ctx.measureText(s.name).width; });
      }
    },
  },
};

const gaugeNode = {
  type: 'chart.gauge', title: 'Gauge', category: 'Charts', ...BOX,
  ai: { when: 'one figure against its range or its goal (a score out of 100, a budget spent)', avoid: 'several figures: a bar chart compares them better' },
  props: {
    data: DATA, valueColumn: BINDING.valueColumn, filter: BINDING.filter,
    value: { type: 'number', default: 72, label: 'Value', description: 'used when there is no data set; with one, its first value' },
    min: { type: 'number', default: 0, label: 'From', animatable: false },
    max: { type: 'number', default: 100, label: 'To', animatable: false },
    target: { type: 'number', default: 0, label: 'Goal', animatable: false, description: 'a mark on the arc; 0 at the start of the scale: none' },
    unit: { type: 'string', default: '%', label: 'Unit', animatable: false },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Arc' },
    labelSize: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Label size', animatable: false, description: '0: from the chart\'s size' },
    size: { type: 'vec2', default: [600, 360], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const [w, h] = p.size;
      if (w <= 0 || h <= 0 || !(p.max > p.min)) return;
      const bound = p.data ? bindTable(rawOf(p, host), p)[0] : null;
      const value = bound ? bound.value : Number(p.value);
      if (!Number.isFinite(value)) return;
      const r = Math.min(w / 2, h * 0.85) * 0.92, thick = r * 0.22, cy = h * 0.32;
      const share = Math.max(0, Math.min(1, (value - p.min) / (p.max - p.min))) * grown(host, 1);
      ctx.lineCap = 'butt'; ctx.lineWidth = thick;
      ctx.strokeStyle = FAINT; ctx.beginPath(); ctx.arc(0, cy, r - thick / 2, Math.PI, 2 * Math.PI); ctx.stroke();
      if (share > 0) { ctx.strokeStyle = p.fill; ctx.beginPath(); ctx.arc(0, cy, r - thick / 2, Math.PI, Math.PI * (1 + share)); ctx.stroke(); }
      if (p.target > p.min && p.target <= p.max) {
        const a = Math.PI * (1 + (p.target - p.min) / (p.max - p.min));
        ctx.strokeStyle = LABEL; ctx.lineWidth = Math.max(2, r * 0.015);
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * (r - thick * 1.1), cy + Math.sin(a) * (r - thick * 1.1)); ctx.lineTo(Math.cos(a) * (r + thick * 0.1), cy + Math.sin(a) * (r + thick * 0.1)); ctx.stroke();
      }
      const size = p.labelSize || Math.round(r * 0.3);
      ctx.font = FONT(p, host, size, 700); ctx.fillStyle = LABEL; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      const shown = p.min + (value - p.min) * grown(host, 1);
      ctx.fillText(fmt(shown), 0, cy - r * 0.08);
      ctx.font = FONT(p, host, Math.round(size * 0.4)); ctx.fillStyle = 'rgba(160,160,160,0.9)';
      const bare = (v) => formatNumber(v, { format: p.numberFormat, currency: p.currency, decimals: p.decimals, lang: host.lang });
      ctx.textAlign = 'left'; ctx.fillText(bare(p.min), -r, cy + size * 0.55);
      ctx.textAlign = 'right'; ctx.fillText(bare(p.max), r, cy + size * 0.55);
    },
  },
};

const waterfallNode = {
  type: 'chart.waterfall', title: 'Waterfall', category: 'Charts', ...BOX,
  ai: { when: 'how a total is reached from its rises and falls (a budget, a year\'s profit, a price broken down)', avoid: 'values that are totals themselves: give the changes' },
  props: {
    data: DATA, ...BINDING,
    values: { type: 'json', default: [{ label: 'Start', value: 120 }, { label: 'Sales', value: 80 }, { label: 'Costs', value: -60 }, { label: 'Tax', value: -25 }], label: 'Values', animatable: false, description: '[{ label, value }, …]: the first value, then each change (negative: a fall)' },
    total: { type: 'bool', default: true, label: 'Total bar', animatable: false },
    totalLabel: { type: 'string', default: 'Total', label: 'Name of the total', animatable: false },
    rise: { type: 'paint', default: '#2EC4B6', label: 'Rises' },
    fall: { type: 'paint', default: '#FF6B6B', label: 'Falls' },
    sum: { type: 'paint', default: '#4D96FF', label: 'Total' },
    showValues: { type: 'bool', default: true, label: 'Values', animatable: false },
    labelSize: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Label size', animatable: false, description: '0: from the chart\'s size' },
    size: { type: 'vec2', default: [900, 500], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const steps = waterfallSteps(bindTable(rawOf(p, host), { ...p, sort: 'none', top: 0 }), p.total);
      const [w, h] = p.size;
      if (!steps.length || w <= 0 || h <= 0) return;
      const u = Math.min(w, h), size = p.labelSize || Math.round(u * 0.042), g = grown(host);
      const lo = Math.min(0, ...steps.map((s) => Math.min(s.from, s.to))), hi = niceMax(Math.max(...steps.map((s) => Math.max(s.from, s.to))));
      const y0 = size * 1.6, y1 = h - size * 1.6, y = (v) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
      const slot = w / steps.length, barW = slot * 0.62;
      ctx.save(); ctx.translate(-w / 2, -h / 2);
      ctx.font = FONT(p, host, size); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
      steps.forEach((s, i) => {
        const x = slot * i + (slot - barW) / 2, a = y(s.from), b = y(s.from + (s.to - s.from) * g);
        ctx.fillStyle = s.total ? p.sum : s.value >= 0 ? p.rise : p.fall;
        ctx.fillRect(x, Math.min(a, b), barW, Math.max(1, Math.abs(b - a)));
        if (i < steps.length - 1 && !s.total) { ctx.strokeStyle = FAINT; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + barW, y(s.to)); ctx.lineTo(x + slot, y(s.to)); ctx.stroke(); }
        ctx.fillStyle = 'rgba(160,160,160,0.95)'; ctx.fillText(s.total ? p.totalLabel : s.label, x + barW / 2, h - size * 0.3);
        if (p.showValues && g > 0.6) { ctx.fillStyle = LABEL; ctx.fillText(`${!s.total && s.value > 0 && i > 0 ? '+' : ''}${fmt(s.value)}`, x + barW / 2, Math.min(a, b) - size * 0.4); }
      });
      ctx.restore();
    },
  },
};

const funnelNode = {
  type: 'chart.funnel', title: 'Funnel', category: 'Charts', ...BOX,
  ai: { when: 'the steps of a path and how many are left at each (visitors, sign-ups, buyers)', avoid: 'steps that do not follow one another' },
  props: {
    data: DATA, ...BINDING,
    values: { type: 'json', default: [{ label: 'Visits', value: 1000 }, { label: 'Sign-ups', value: 420 }, { label: 'Trials', value: 180 }, { label: 'Buyers', value: 65 }], label: 'Values', animatable: false, description: '[{ label, value }, …] from the first step to the last' },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Steps' },
    percents: { type: 'bool', default: true, label: 'Percents', animatable: false, description: 'each step as a share of the first' },
    labelSize: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Label size', animatable: false, description: '0: from the chart\'s size' },
    size: { type: 'vec2', default: [800, 500], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const data = bindTable(rawOf(p, host), p).filter((d) => d.value >= 0);
      const [w, h] = p.size;
      if (!data.length || w <= 0 || h <= 0) return;
      const u = Math.min(w, h), size = p.labelSize || Math.round(u * 0.045), g = grown(host);
      const top = Math.max(...data.map((d) => d.value)) || 1, row = h / data.length, wide = w * 0.6;
      ctx.font = FONT(p, host, size); ctx.textBaseline = 'middle';
      data.forEach((d, i) => {
        const bw = (d.value / top) * wide * g, y = -h / 2 + row * i;
        ctx.fillStyle = p.fill; ctx.globalAlpha = 1 - i * (0.5 / data.length);
        ctx.fillRect(-wide / 2 + (wide - bw) / 2 - w * 0.12, y + row * 0.08, Math.max(1, bw), row * 0.84);
        ctx.globalAlpha = 1;
        ctx.fillStyle = LABEL; ctx.textAlign = 'left';
        const share = p.percents && data[0].value > 0 ? ` · ${fmt((d.value / data[0].value) * 100)} %` : '';
        ctx.fillText(`${d.label}  ${fmt(d.value)}${share}`, wide / 2 - w * 0.12 + u * 0.03, y + row / 2);
      });
    },
  },
};


/* ---------- heat map, calendar, treemap, bubbles (plan P4.3) ---------- */

/** a colour between two hex colours, t from 0 to 1 */
export function mix(a, b, t) {
  const h = (c) => [1, 3, 5].map((i) => parseInt(String(c).slice(i, i + 2), 16) || 0);
  const [x, y] = [h(a), h(b)], k = Math.max(0, Math.min(1, t));
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`;
}

/**
 * Rectangles whose areas are their values, laid in a box as squares as can be (the squarified treemap of Bruls,
 * Huizing and van Wijk): the values sorted biggest first, rows laid along the box's shorter side.
 */
export function squarify(values, x, y, w, h) {
  const items = values.map((v, i) => ({ v: Math.max(0, v), i })).filter((d) => d.v > 0).sort((a, b) => b.v - a.v);
  const total = items.reduce((a, d) => a + d.v, 0);
  const out = new Array(values.length).fill(null);
  if (!total || w <= 0 || h <= 0) return out;
  const scale = (w * h) / total;
  let box = { x, y, w, h }, row = [], rest = items.map((d) => ({ ...d, a: d.v * scale }));
  const worst = (r, side) => { const sum = r.reduce((a, d) => a + d.a, 0), max = Math.max(...r.map((d) => d.a)), min = Math.min(...r.map((d) => d.a)); return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min)); };
  const lay = (r) => {
    const sum = r.reduce((a, d) => a + d.a, 0), wide = box.w >= box.h;
    const thick = sum / (wide ? box.h : box.w);
    let at = wide ? box.y : box.x;
    for (const d of r) {
      const len = d.a / thick;
      out[d.i] = wide ? { x: box.x, y: at, w: thick, h: len } : { x: at, y: box.y, w: len, h: thick };
      at += len;
    }
    box = wide ? { x: box.x + thick, y: box.y, w: box.w - thick, h: box.h } : { x: box.x, y: box.y + thick, w: box.w, h: box.h - thick };
  };
  while (rest.length) {
    const side = Math.min(box.w, box.h), next = rest[0];
    if (!row.length || worst([...row, next], side) <= worst(row, side)) { row.push(next); rest = rest.slice(1); }
    else { lay(row); row = []; }
  }
  if (row.length) lay(row);
  return out;
}

/** circles whose areas are their values, packed about the centre of a w×h box, biggest first, none over another */
export function packBubbles(values, w, h, gap = 2) {
  const items = values.map((v, i) => ({ r: Math.sqrt(Math.max(0, v)), i })).filter((d) => d.r > 0).sort((a, b) => b.r - a.r);
  const placed = [];
  for (const d of items) {
    let best = null;
    if (!placed.length) best = { x: 0, y: 0 };
    else for (let k = 0; k < 4000 && !best; k++) {
      const a = k * 0.35, rad = 0.6 * Math.sqrt(k) * d.r * 0.5;
      const x = Math.cos(a) * rad * (w / Math.max(w, h)), y = Math.sin(a) * rad * (h / Math.max(w, h));
      if (placed.every((q) => Math.hypot(q.x - x, q.y - y) >= q.r + d.r + gap / 10)) best = { x, y };
    }
    placed.push({ ...d, ...(best ?? { x: 0, y: 0 }) });
  }
  // scaled to fill the box, centred
  const minX = Math.min(...placed.map((q) => q.x - q.r)), maxX = Math.max(...placed.map((q) => q.x + q.r));
  const minY = Math.min(...placed.map((q) => q.y - q.r)), maxY = Math.max(...placed.map((q) => q.y + q.r));
  const k = placed.length ? Math.min(w / (maxX - minX || 1), h / (maxY - minY || 1)) : 1;
  const out = new Array(values.length).fill(null);
  for (const q of placed) out[q.i] = { x: (q.x - (minX + maxX) / 2) * k, y: (q.y - (minY + maxY) / 2) * k, r: q.r * k };
  return out;
}

/** the days of a calendar: each date's week (from the Monday of the first) and its weekday (Monday 0) */
export function calendarCells(dates) {
  const days = dates.map((d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)));
  if (!days.length) return { cells: [], weeks: 0 };
  const first = Math.min(...days), monday = first - (((new Date(first).getUTCDay() + 6) % 7) * 86400000);
  const cells = days.map((t) => ({ week: Math.floor((t - monday) / (7 * 86400000)), day: (new Date(t).getUTCDay() + 6) % 7 }));
  return { cells, weeks: Math.max(...cells.map((c) => c.week)) + 1 };
}

const SCALE = {
  low: { type: 'color', default: '#12324A', label: 'Lowest', animatable: false },
  high: { type: 'color', default: '#2EC4B6', label: 'Highest', animatable: false },
};
const sized = (def) => ({ ...def, labelSize: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Label size', animatable: false, description: '0: from the chart\'s size' }, font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false } });

const heatmapNode = {
  type: 'chart.heatmap', title: 'Heat map', category: 'Charts', ...BOX,
  ai: { when: 'a value across two dimensions (sales by region and month, traffic by hour and day)', avoid: 'more than 20 rows or columns of labels' },
  props: sized({
    data: DATA, labelColumn: BINDING.labelColumn,
    valueColumns: { type: 'string', default: '', label: 'Series columns', group: 'Data', animatable: false, description: 'the columns drawn, separated by commas; empty: every column of numbers' },
    seriesColumn: { type: 'string', format: 'column', columnsOf: 'data', default: '', label: 'Column of series', group: 'Data', animatable: false, description: 'a table with one row per value: the column that names its series (the values then in the value column)' },
    valueColumn: { ...BINDING.valueColumn, description: 'with a column of series: the column of the numbers' },
    filter: BINDING.filter,
    values: { type: 'json', default: [{ label: 'Mon', '8h': 3, '12h': 9, '18h': 6 }, { label: 'Tue', '8h': 4, '12h': 8, '18h': 7 }, { label: 'Wed', '8h': 2, '12h': 10, '18h': 5 }], label: 'Values', animatable: false, description: '[{ label, column: value, … }, …] used when there is no data set' },
    ...SCALE,
    showValues: { type: 'bool', default: true, label: 'Values', animatable: false },
    size: { type: 'vec2', default: [800, 500], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const { labels: given, series } = multiOf(rawOf(p, host), p), labels = given.map((l) => formatLabel(l, host.lang));
      const [w, h] = p.size;
      if (!labels.length || !series.length || w <= 0 || h <= 0) return;
      const all = series.flatMap((s) => s.values).filter(Number.isFinite), lo = Math.min(...all), hi = Math.max(...all), g = grown(host);
      const u = Math.min(w, h), size = p.labelSize || Math.round(u * 0.04);
      ctx.save(); ctx.translate(-w / 2, -h / 2); ctx.font = FONT(p, host, size);
      const left = Math.min(w * 0.25, Math.max(...labels.map((l) => l.length), 2) * size * 0.62), topH = size * 1.8;
      const cw = (w - left) / series.length, ch = (h - topH) / labels.length;
      ctx.textBaseline = 'middle';
      series.forEach((s, j) => { ctx.fillStyle = LABEL; ctx.textAlign = 'center'; ctx.fillText(s.name, left + cw * (j + 0.5), topH / 2); });
      labels.forEach((l, i) => {
        ctx.fillStyle = LABEL; ctx.textAlign = 'right'; ctx.fillText(l, left - size * 0.4, topH + ch * (i + 0.5));
        series.forEach((s, j) => {
          const v = s.values[i];
          if (!Number.isFinite(v)) return;
          const cell = mix(p.low, p.high, hi > lo ? (v - lo) / (hi - lo) : 1);
          ctx.globalAlpha = g; ctx.fillStyle = cell;
          ctx.fillRect(left + cw * j + 1, topH + ch * i + 1, cw - 2, ch - 2); ctx.globalAlpha = 1;
          if (p.showValues && g > 0.6) { const [r2, g2, b2] = cell.match(/\d+/g).map(Number); ctx.fillStyle = inkOn(`#${[r2, g2, b2].map((x) => x.toString(16).padStart(2, '0')).join('')}`); ctx.textAlign = 'center'; ctx.fillText(fmt(v), left + cw * (j + 0.5), topH + ch * (i + 0.5)); }
        });
      });
      ctx.restore();
    },
  },
};

const calendarNode = {
  type: 'chart.calendar', title: 'Calendar heat map', category: 'Charts', ...BOX,
  ai: { when: 'a value day by day over months (activity, sales, visits)', avoid: 'fewer than a few weeks of days' },
  props: sized({
    data: DATA, labelColumn: { ...BINDING.labelColumn, label: 'Date column', description: 'the column of the dates (YYYY-MM-DD); empty: the first column of dates' }, valueColumn: BINDING.valueColumn, filter: BINDING.filter,
    values: { type: 'json', default: [{ date: '2025-01-06', value: 3 }, { date: '2025-01-07', value: 7 }, { date: '2025-01-08', value: 1 }, { date: '2025-01-14', value: 9 }, { date: '2025-01-21', value: 5 }], label: 'Values', animatable: false, description: '[{ date, value }, …] used when there is no data set' },
    ...SCALE,
    size: { type: 'vec2', default: [900, 220], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const data = bindTable(rawOf(p, host), { ...p, sort: 'none', top: 0, group: true }).filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d.label));
      const [w, h] = p.size;
      if (!data.length || w <= 0 || h <= 0) return;
      const { cells, weeks } = calendarCells(data.map((d) => d.label));
      const lo = Math.min(...data.map((d) => d.value)), hi = Math.max(...data.map((d) => d.value)), g = grown(host);
      const size = p.labelSize || Math.round(Math.min(w / weeks, h / 8) * 0.7), left = size * 2.2;
      const cell = Math.min((w - left) / weeks, (h - size * 1.6) / 7);
      ctx.save(); ctx.translate(-w / 2, -h / 2); ctx.font = FONT(p, host, size); ctx.textBaseline = 'middle';
      cells.forEach((c, i) => {
        ctx.globalAlpha = g; ctx.fillStyle = mix(p.low, p.high, hi > lo ? (data[i].value - lo) / (hi - lo) : 1);
        ctx.fillRect(left + c.week * cell + 1, size * 1.6 + c.day * cell + 1, cell - 2, cell - 2); ctx.globalAlpha = 1;
      });
      // the months over their first week
      let seen = '';
      cells.forEach((c, i) => { const m = data[i].label.slice(0, 7); if (m !== seen) { seen = m; ctx.fillStyle = LABEL; ctx.textAlign = 'left'; ctx.fillText(m, left + c.week * cell, size * 0.7); } });
      ctx.restore();
    },
  },
};

const treemapNode = {
  type: 'chart.treemap', title: 'Treemap', category: 'Charts', ...BOX,
  ai: { when: 'the parts of a whole when there are many (a budget by item, a market by company)', avoid: 'parts that must be compared closely: a bar chart reads lengths better than areas' },
  props: sized({
    data: DATA, ...BINDING,
    values: { type: 'json', default: [{ label: 'Housing', value: 900 }, { label: 'Food', value: 450 }, { label: 'Transport', value: 250 }, { label: 'Leisure', value: 180 }, { label: 'Other', value: 120 }], label: 'Values', animatable: false, description: '[{ label, value }, …] used when there is no data set' },
    colors: { type: 'json', shape: 'colors', items: { type: 'color', default: '#2EC4B6' }, default: [], label: 'Colours', animatable: false, description: 'one per part, in order; empty: the chart\'s own' },
    size: { type: 'vec2', default: [800, 500], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const data = bindTable(rawOf(p, host), p).filter((d) => d.value > 0);
      const [w, h] = p.size;
      if (!data.length || w <= 0 || h <= 0) return;
      const rects = squarify(data.map((d) => d.value), -w / 2, -h / 2, w, h), g = grown(host);
      const size = p.labelSize || Math.round(Math.min(w, h) * 0.04);
      ctx.font = FONT(p, host, size); ctx.textBaseline = 'top'; ctx.textAlign = 'left';
      rects.forEach((r, i) => {
        if (!r) return;
        ctx.globalAlpha = g; ctx.fillStyle = (Array.isArray(p.colors) && p.colors[i]) || SERIES_COLOURS[i % SERIES_COLOURS.length];
        ctx.fillRect(r.x + 1, r.y + 1, Math.max(0, r.w - 2), Math.max(0, r.h - 2)); ctx.globalAlpha = 1;
        if (r.w > size * 3 && r.h > size * 2.6) { ctx.fillStyle = inkOn((Array.isArray(p.colors) && p.colors[i]) || SERIES_COLOURS[i % SERIES_COLOURS.length]); ctx.fillText(data[i].label, r.x + size * 0.4, r.y + size * 0.4); ctx.fillText(fmt(data[i].value), r.x + size * 0.4, r.y + size * 1.5); }
      });
    },
  },
};

const bubblesNode = {
  type: 'chart.bubbles', title: 'Bubbles', category: 'Charts', ...BOX,
  ai: { when: 'a few sizes to feel rather than read (the weight of each source, each topic)', avoid: 'figures to compare exactly: areas mislead' },
  props: sized({
    data: DATA, ...BINDING,
    values: { type: 'json', default: [{ label: 'A', value: 100 }, { label: 'B', value: 60 }, { label: 'C', value: 35 }, { label: 'D', value: 20 }, { label: 'E', value: 10 }], label: 'Values', animatable: false, description: '[{ label, value }, …] used when there is no data set' },
    colors: { type: 'json', shape: 'colors', items: { type: 'color', default: '#2EC4B6' }, default: [], label: 'Colours', animatable: false, description: 'one per part, in order; empty: the chart\'s own' },
    size: { type: 'vec2', default: [700, 500], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const data = bindTable(rawOf(p, host), p).filter((d) => d.value > 0);
      const [w, h] = p.size;
      if (!data.length || w <= 0 || h <= 0) return;
      const circles = packBubbles(data.map((d) => d.value), w, h), g = grown(host);
      circles.forEach((c, i) => {
        if (!c) return;
        ctx.fillStyle = (Array.isArray(p.colors) && p.colors[i]) || SERIES_COLOURS[i % SERIES_COLOURS.length];
        ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(0, c.r * g - 1), 0, Math.PI * 2); ctx.fill();
        const size = p.labelSize || Math.round(Math.max(10, c.r * 0.3));
        if (c.r > size * 1.5 && g > 0.6) { ctx.font = FONT(p, host, size); ctx.fillStyle = inkOn((Array.isArray(p.colors) && p.colors[i]) || SERIES_COLOURS[i % SERIES_COLOURS.length]); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(data[i].label, c.x, c.y - size * 0.55); ctx.fillText(fmt(data[i].value), c.x, c.y + size * 0.6); }
      });
    },
  },
};


/* ---------- histogram, box plot, pyramid, pictograms (plan P4.4) ---------- */

/** a round step for n bins over a span: 1, 2 or 5 times a power of ten */
const roundStep = (span, n) => { const raw = span / Math.max(1, n), pow = Math.pow(10, Math.floor(Math.log10(raw))); return [1, 2, 2.5, 5, 10].map((m) => m * pow).find((x) => x >= raw) ?? raw; };

/** the bins of a histogram: round edges, every value in one (the last edge included), their counts; Sturges' number of bins when none is asked */
export function histogram(values, bins = 0) {
  const xs = values.filter(Number.isFinite);
  if (!xs.length) return [];
  const lo = Math.min(...xs), hi = Math.max(...xs);
  if (lo === hi) return [{ from: lo, to: hi, count: xs.length }];
  const n = bins > 0 ? bins : Math.ceil(Math.log2(xs.length) + 1), step = roundStep(hi - lo, n);
  const start = Math.floor(lo / step) * step, count = Math.max(1, Math.ceil((hi - start) / step - 1e-9));
  const out = Array.from({ length: count }, (_, i) => ({ from: Number((start + i * step).toPrecision(12)), to: Number((start + (i + 1) * step).toPrecision(12)), count: 0 }));
  for (const x of xs) out[Math.min(count - 1, Math.floor((x - start) / step + 1e-9))].count++;
  return out;
}

/** a value at a share of sorted values (linear between the two around it, as spreadsheets do) */
const quantile = (sorted, q) => { const at = (sorted.length - 1) * q, i = Math.floor(at); return sorted[i] + (sorted[Math.min(sorted.length - 1, i + 1)] - sorted[i]) * (at - i); };
/** a box plot's figures: quartiles, median, whiskers to the last values within 1.5 times the box, the values past them */
export function boxStats(values) {
  const xs = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!xs.length) return null;
  const q1 = quantile(xs, 0.25), median = quantile(xs, 0.5), q3 = quantile(xs, 0.75), iqr = q3 - q1;
  const inside = xs.filter((x) => x >= q1 - 1.5 * iqr && x <= q3 + 1.5 * iqr);
  return { q1, median, q3, low: inside[0], high: inside[inside.length - 1], outliers: xs.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr) };
}

/** the numbers of a column, grouped by the names of another (one group when none is named) */
export function numbersBy(raw, p = {}) {
  const { rows, columns } = tableOf_(raw);
  const named = (k) => columns.find((c) => c.key.toLowerCase() === String(k ?? '').trim().toLowerCase());
  const value = named(p.valueColumn) ?? named('value') ?? columns.find((c) => c.type === 'number');
  if (!value) return [];
  const group = named(p.labelColumn) ?? named('label');
  const groups = new Map();
  for (const r of rows.filter((x) => rowPasses(x, p.filter))) {
    const v = typeof r[value.key] === 'number' ? r[value.key] : NaN;
    if (!Number.isFinite(v)) continue;
    const name = group ? String(r[group.key] ?? '') : '';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(v);
  }
  return [...groups].map(([label, values]) => ({ label, values }));
}

const histogramNode = {
  type: 'chart.histogram', title: 'Histogram', category: 'Charts', ...BOX,
  ai: { when: 'how many values fall in each range (ages, prices, durations)', avoid: 'categories: a bar chart shows them' },
  props: sized({
    data: DATA, valueColumn: { ...BINDING.valueColumn, description: 'the column of the numbers counted; empty: the first column of numbers' }, filter: BINDING.filter,
    values: { type: 'json', default: [12, 15, 17, 18, 21, 22, 22, 24, 25, 27, 28, 31, 33, 38, 45], label: 'Values', animatable: false, description: 'numbers, used when there is no data set' },
    bins: { type: 'number', default: 0, min: 0, step: 1, label: 'Bins', animatable: false, description: '0: as many as the values call for (Sturges), with round edges' },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Bars' },
    size: { type: 'vec2', default: [900, 500], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const raw = rawOf(p, host), xs = Array.isArray(raw) && raw.every((v) => typeof v === 'number') ? raw : numbersBy(raw, p).flatMap((g) => g.values);
      const bins = histogram(xs, Math.floor(p.bins || 0));
      const [w, h] = p.size;
      if (!bins.length || w <= 0 || h <= 0) return;
      const size = p.labelSize || Math.round(Math.min(w, h) * 0.04), g = grown(host), top = niceMax(Math.max(...bins.map((b) => b.count)));
      const y1 = h - size * 1.6, y0 = size, bw = w / bins.length;
      ctx.save(); ctx.translate(-w / 2, -h / 2); ctx.font = FONT(p, host, size); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
      bins.forEach((b, i) => {
        const bh = (b.count / top) * (y1 - y0) * g;
        ctx.fillStyle = p.fill; ctx.fillRect(i * bw + 1, y1 - bh, bw - 2, bh);
        if (b.count && g > 0.6) { ctx.fillStyle = LABEL; ctx.fillText(String(b.count), i * bw + bw / 2, y1 - bh - size * 0.3); }
        ctx.fillStyle = 'rgba(160,160,160,0.95)'; ctx.fillText(fmt(b.from), i * bw, h - size * 0.3);
      });
      ctx.fillText(fmt(bins[bins.length - 1].to), w - size, h - size * 0.3);
      ctx.restore();
    },
  },
};

const boxNode = {
  type: 'chart.box', title: 'Box plot', category: 'Charts', ...BOX,
  ai: { when: 'how values spread within groups (salaries by team, times by route): median, middle half, extremes', avoid: 'an audience that does not read box plots: say the median in words too' },
  props: sized({
    data: DATA, labelColumn: { ...BINDING.labelColumn, label: 'Group column', description: 'the column of the groups; empty: one box of every value' },
    valueColumn: { ...BINDING.valueColumn, description: 'the column of the numbers' }, filter: BINDING.filter,
    values: { type: 'json', default: [{ label: 'A', value: 12 }, { label: 'A', value: 15 }, { label: 'A', value: 14 }, { label: 'A', value: 30 }, { label: 'B', value: 9 }, { label: 'B', value: 11 }, { label: 'B', value: 13 }, { label: 'B', value: 10 }], label: 'Values', animatable: false, description: '[{ group, value }, …] used when there is no data set' },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Boxes' },
    size: { type: 'vec2', default: [800, 500], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const groups = numbersBy(rawOf(p, host), p).map((x) => ({ ...x, s: boxStats(x.values) })).filter((x) => x.s);
      const [w, h] = p.size;
      if (!groups.length || w <= 0 || h <= 0) return;
      const size = p.labelSize || Math.round(Math.min(w, h) * 0.04), g = grown(host);
      const lo = Math.min(...groups.flatMap((x) => [x.s.low, ...x.s.outliers])), hi = Math.max(...groups.flatMap((x) => [x.s.high, ...x.s.outliers]));
      const pad = (hi - lo || 1) * 0.08, a = lo - pad, b = hi + pad;
      const y1 = h - size * 1.6, y0 = size, y = (v) => y1 - ((v - a) / (b - a)) * (y1 - y0), slot = w / groups.length, bw = slot * 0.4;
      ctx.save(); ctx.translate(-w / 2, -h / 2); ctx.font = FONT(p, host, size); ctx.globalAlpha = g;
      groups.forEach((x, i) => {
        const cx = slot * (i + 0.5), s2 = x.s;
        ctx.strokeStyle = LABEL; ctx.lineWidth = Math.max(1.5, size * 0.08);
        ctx.beginPath(); ctx.moveTo(cx, y(s2.low)); ctx.lineTo(cx, y(s2.q1)); ctx.moveTo(cx, y(s2.q3)); ctx.lineTo(cx, y(s2.high));
        ctx.moveTo(cx - bw / 4, y(s2.low)); ctx.lineTo(cx + bw / 4, y(s2.low)); ctx.moveTo(cx - bw / 4, y(s2.high)); ctx.lineTo(cx + bw / 4, y(s2.high)); ctx.stroke();
        ctx.fillStyle = p.fill; ctx.fillRect(cx - bw / 2, y(s2.q3), bw, y(s2.q1) - y(s2.q3));
        ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.beginPath(); ctx.moveTo(cx - bw / 2, y(s2.median)); ctx.lineTo(cx + bw / 2, y(s2.median)); ctx.stroke();
        ctx.fillStyle = LABEL; for (const o of s2.outliers) { ctx.beginPath(); ctx.arc(cx, y(o), size * 0.22, 0, Math.PI * 2); ctx.fill(); }
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(x.label, cx, h - size * 0.3);
      });
      ctx.restore();
    },
  },
};

const pyramidNode = {
  type: 'chart.pyramid', title: 'Population pyramid', category: 'Charts', ...BOX,
  ai: { when: 'two groups compared band by band (men and women by age, before and after)', avoid: 'more than two groups' },
  props: sized({
    data: DATA, labelColumn: { ...BINDING.labelColumn, description: 'the column of the bands (ages); empty: the first column of words' },
    valueColumns: { type: 'string', default: '', label: 'Series columns', group: 'Data', animatable: false, description: 'the two columns, left then right, separated by a comma; empty: the first two columns of numbers' },
    filter: BINDING.filter,
    values: { type: 'json', default: [{ label: '0-19', Men: 12, Women: 11 }, { label: '20-39', Men: 14, Women: 14 }, { label: '40-59', Men: 13, Women: 13.5 }, { label: '60-79', Men: 9, Women: 10.5 }, { label: '80+', Men: 2.5, Women: 4 }], label: 'Values', animatable: false, description: '[{ band, left: value, right: value }, …] from the youngest; drawn from the bottom' },
    left: { type: 'paint', default: '#4D96FF', label: 'Left' },
    right: { type: 'paint', default: '#FF6B6B', label: 'Right' },
    size: { type: 'vec2', default: [800, 500], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const { labels: given, series } = multiOf(rawOf(p, host), p), labels = given.map((l) => formatLabel(l, host.lang));
      const [w, h] = p.size;
      if (!labels.length || series.length < 2 || w <= 0 || h <= 0) return;
      const size = p.labelSize || Math.round(Math.min(w, h) * 0.04), g = grown(host), mid = size * 3.2;
      const top = niceMax(Math.max(...series.slice(0, 2).flatMap((x) => x.values.filter(Number.isFinite))));
      const half = (w - mid) / 2, row = (h - size * 1.8) / labels.length;
      ctx.save(); ctx.translate(-w / 2, -h / 2); ctx.font = FONT(p, host, size); ctx.textBaseline = 'middle';
      ctx.fillStyle = LABEL; ctx.textAlign = 'right'; ctx.fillText(series[0].name, half - size * 0.3, size * 0.8); ctx.textAlign = 'left'; ctx.fillText(series[1].name, half + mid + size * 0.3, size * 0.8);
      labels.forEach((l, i) => {
        const yy = h - row * (i + 1), [a, b] = [series[0].values[i], series[1].values[i]];
        if (Number.isFinite(a)) { const len = (a / top) * half * g; ctx.fillStyle = p.left; ctx.fillRect(half - len, yy + row * 0.1, len, row * 0.8); }
        if (Number.isFinite(b)) { const len = (b / top) * half * g; ctx.fillStyle = p.right; ctx.fillRect(half + mid, yy + row * 0.1, len, row * 0.8); }
        ctx.fillStyle = LABEL; ctx.textAlign = 'center'; ctx.fillText(l, half + mid / 2, yy + row / 2);
      });
      ctx.restore();
    },
  },
};

/** a person drawn in a box: a head and shoulders */
function person(ctx, x, y, s) {
  ctx.beginPath(); ctx.arc(x + s / 2, y + s * 0.26, s * 0.2, 0, Math.PI * 2);
  ctx.moveTo(x + s * 0.14, y + s); ctx.quadraticCurveTo(x + s * 0.14, y + s * 0.5, x + s / 2, y + s * 0.5); ctx.quadraticCurveTo(x + s * 0.86, y + s * 0.5, x + s * 0.86, y + s); ctx.closePath();
}

const pictogramNode = {
  type: 'chart.pictogram', title: 'Pictogram', category: 'Charts', ...BOX,
  ai: { when: 'a share said as people (« 7 people in 10 »): a figure everyone can picture', avoid: 'more than 100 symbols' },
  props: sized({
    count: { type: 'number', default: 7, min: 0, label: 'How many', description: 'the symbols filled (a part of one filled in part)' },
    of: { type: 'number', default: 10, min: 1, step: 1, label: 'Out of', animatable: false },
    symbol: { type: 'enum', default: 'person', options: ['person', 'circle', 'square'], label: 'Symbol', animatable: false },
    perRow: { type: 'number', default: 0, min: 0, step: 1, label: 'Per row', animatable: false, description: '0: as fits' },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Filled' },
    rest: { type: 'color', default: '#3A3F4A', label: 'Empty', animatable: false },
    size: { type: 'vec2', default: [800, 200], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const [w, h] = p.size, n = Math.min(200, Math.max(1, Math.round(p.of)));
      if (w <= 0 || h <= 0) return;
      const filled = Math.max(0, Math.min(n, Number(p.count) || 0)) * grown(host, 1.2);
      // as many per row as makes the symbols biggest, unless the layer says
      let cols = p.perRow > 0 ? Math.min(n, Math.round(p.perRow)) : 1;
      if (!(p.perRow > 0)) for (let c = 1, best = 0; c <= n; c++) { const fit = Math.min(w / c, h / Math.ceil(n / c)); if (fit > best + 1e-9) { best = fit; cols = c; } }
      const rows = Math.ceil(n / cols), cell = Math.min(w / cols, h / rows), s2 = cell * 0.82;
      const x0 = -w / 2 + (w - cell * cols) / 2, y0 = -h / 2 + (h - cell * rows) / 2;
      const shape = (x, y) => { if (p.symbol === 'person') person(ctx, x, y, s2); else { ctx.beginPath(); if (p.symbol === 'circle') ctx.arc(x + s2 / 2, y + s2 / 2, s2 / 2, 0, Math.PI * 2); else ctx.rect(x, y, s2, s2); } };
      for (let i = 0; i < n; i++) {
        const x = x0 + (i % cols) * cell + (cell - s2) / 2, y = y0 + Math.floor(i / cols) * cell + (cell - s2) / 2;
        shape(x, y); ctx.fillStyle = p.rest; ctx.fill();
        const part = Math.max(0, Math.min(1, filled - i));
        if (part > 0) { ctx.save(); ctx.beginPath(); ctx.rect(x, y, s2 * part, s2); ctx.clip(); shape(x, y); ctx.fillStyle = p.fill; ctx.fill(); ctx.restore(); }
      }
    },
  },
};


/* ---------- Sankey, Gantt, bump chart (plan P4.5) ---------- */

/**
 * A Sankey diagram laid out: each node at the depth of the longest path that reaches it, as tall as the larger of
 * what comes in and what goes out, the columns stacked with gaps at one scale; each link a band from its source's
 * right to its target's left, as wide as its value, its ends stacked in the order of the links.
 */
export function sankeyLayout(links, w, h, nodeW = 16, gap = 10) {
  const flows = links.filter((l) => l && l.source !== undefined && l.target !== undefined && l.source !== l.target && l.value > 0);
  const names = [...new Set(flows.flatMap((l) => [String(l.source), String(l.target)]))];
  const node = new Map(names.map((n) => [n, { name: n, depth: 0, into: 0, out: 0 }]));
  for (const l of flows) { node.get(String(l.source)).out += l.value; node.get(String(l.target)).into += l.value; }
  // depths: the longest path from a source, cycles cut after as many passes as there are nodes
  for (let pass = 0; pass < names.length; pass++) {
    let moved = false;
    for (const l of flows) { const a = node.get(String(l.source)), b = node.get(String(l.target)); if (b.depth < a.depth + 1 && a.depth + 1 < names.length) { b.depth = a.depth + 1; moved = true; } }
    if (!moved) break;
  }
  const depth = Math.max(0, ...[...node.values()].map((n) => n.depth));
  const columns = Array.from({ length: depth + 1 }, (_, d) => names.map((n) => node.get(n)).filter((n) => n.depth === d));
  const value = (n) => Math.max(n.into, n.out);
  const k = Math.min(...columns.map((c) => (h - gap * (c.length - 1)) / (c.reduce((a, n) => a + value(n), 0) || 1)));
  columns.forEach((c, d) => {
    const total = c.reduce((a, n) => a + value(n), 0) * k + gap * (c.length - 1);
    let y = (h - total) / 2;
    for (const n of c) { n.x = depth ? (d * (w - nodeW)) / depth : (w - nodeW) / 2; n.y = y; n.h = value(n) * k; y += n.h + gap; n.outAt = n.y; n.inAt = n.y; }
  });
  const laid = flows.map((l) => {
    const a = node.get(String(l.source)), b = node.get(String(l.target)), width = l.value * k;
    const out = { source: a.name, target: b.name, value: l.value, width, x0: a.x + nodeW, y0: a.outAt + width / 2, x1: b.x, y1: b.inAt + width / 2 };
    a.outAt += width; b.inAt += width;
    return out;
  });
  return { nodes: names.map((n) => { const x = node.get(n); return { name: n, depth: x.depth, x: x.x, y: x.y, h: x.h, value: value(x) }; }), links: laid };
}

/** the ranks of each series at each label (1 the highest), an empty value left out of that label's ranking */
export function bumpRanks(series) {
  const n = series[0]?.values.length ?? 0;
  const ranks = series.map(() => new Array(n).fill(null));
  for (let i = 0; i < n; i++) {
    const order = series.map((s, k) => ({ k, v: s.values[i] })).filter((x) => Number.isFinite(x.v)).sort((a, b) => b.v - a.v || a.k - b.k);
    order.forEach((x, r) => { ranks[x.k][i] = r + 1; });
  }
  return ranks;
}

/** a date (YYYY-MM-DD) or a number as a number on a time line: days since 1970 for a date */
const timeOf = (v) => (typeof v === 'number' ? v : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? Date.UTC(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10)) / 86400000 : NaN);

const sankeyNode = {
  type: 'chart.sankey', title: 'Sankey', category: 'Charts', ...BOX,
  ai: { when: 'where something goes and in what amounts (a budget into its uses, visitors through pages, energy through a system)', avoid: 'more than 20 nodes; flows that loop back' },
  props: sized({
    data: DATA,
    sourceColumn: { type: 'string', format: 'column', columnsOf: 'data', default: '', label: 'From column', group: 'Data', animatable: false, description: 'the column of where each flow comes from; empty: the first column of words' },
    targetColumn: { type: 'string', format: 'column', columnsOf: 'data', default: '', label: 'To column', group: 'Data', animatable: false, description: 'the column of where it goes; empty: the second column of words' },
    valueColumn: { ...BINDING.valueColumn, description: 'the column of the amounts; empty: the first column of numbers' }, filter: BINDING.filter,
    values: { type: 'json', default: [{ source: 'Budget', target: 'Staff', value: 50 }, { source: 'Budget', target: 'Rent', value: 20 }, { source: 'Budget', target: 'Marketing', value: 30 }, { source: 'Marketing', target: 'Ads', value: 18 }, { source: 'Marketing', target: 'Events', value: 12 }], label: 'Values', animatable: false, description: '[{ source, target, value }, …] used when there is no data set' },
    colors: { type: 'json', shape: 'colors', items: { type: 'color', default: '#2EC4B6' }, default: [], label: 'Colours', animatable: false, description: 'one per part, in order; empty: the chart\'s own' },
    size: { type: 'vec2', default: [900, 500], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const { rows, columns } = tableOf_(rawOf(p, host));
      const named = (k) => columns.find((c) => c.key.toLowerCase() === String(k ?? '').trim().toLowerCase());
      const words = columns.filter((c) => c.type !== 'number');
      const src = named(p.sourceColumn) ?? named('source') ?? words[0], dst = named(p.targetColumn) ?? named('target') ?? words.find((c) => c !== src), val = named(p.valueColumn) ?? named('value') ?? columns.find((c) => c.type === 'number');
      const [w, h] = p.size;
      if (!src || !dst || !val || w <= 0 || h <= 0) return;
      const size = p.labelSize || Math.round(Math.min(w, h) * 0.035), nodeW = Math.max(8, w * 0.018);
      const { nodes, links } = sankeyLayout(rows.filter((r) => rowPasses(r, p.filter)).map((r) => ({ source: r[src.key], target: r[dst.key], value: Number(r[val.key]) })), w, h - size * 0.5, nodeW, Math.max(6, h * 0.025));
      if (!nodes.length) return;
      const g = grown(host, 1), colour = (i) => (Array.isArray(p.colors) && p.colors[i]) || SERIES_COLOURS[i % SERIES_COLOURS.length];
      const index = new Map(nodes.map((n, i) => [n.name, i]));
      ctx.save(); ctx.translate(-w / 2, -h / 2 + size * 0.25);
      for (const l of links) {
        const mx = (l.x0 + l.x1) / 2, x1 = l.x0 + (l.x1 - l.x0) * g;
        ctx.strokeStyle = colour(index.get(l.source)); ctx.globalAlpha = 0.42; ctx.lineWidth = Math.max(1, l.width);
        ctx.beginPath(); ctx.moveTo(l.x0, l.y0); ctx.bezierCurveTo(Math.min(mx, x1), l.y0, Math.min(mx, x1), l.y1, x1, l.y1); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.font = FONT(p, host, size); ctx.textBaseline = 'middle';
      nodes.forEach((n, i) => {
        ctx.fillStyle = colour(i); ctx.fillRect(n.x, n.y, nodeW, Math.max(1, n.h));
        ctx.fillStyle = LABEL; const right = n.x < w / 2; ctx.textAlign = right ? 'left' : 'right';
        ctx.fillText(`${n.name} ${fmt(n.value)}`, right ? n.x + nodeW + size * 0.4 : n.x - size * 0.4, n.y + n.h / 2);
      });
      ctx.restore();
    },
  },
};

const ganttNode = {
  type: 'chart.gantt', title: 'Gantt', category: 'Charts', ...BOX,
  ai: { when: 'the steps of a project in time, how they overlap and where today stands', avoid: 'more than 15 tasks on one screen' },
  props: sized({
    data: DATA, labelColumn: { ...BINDING.labelColumn, description: 'the column of the tasks; empty: the first column of words' },
    startColumn: { type: 'string', format: 'column', columnsOf: 'data', default: '', label: 'Start column', group: 'Data', animatable: false, description: 'the column of the starts (dates or numbers); empty: the first column of dates' },
    endColumn: { type: 'string', format: 'column', columnsOf: 'data', default: '', label: 'End column', group: 'Data', animatable: false, description: 'the column of the ends; empty: the second column of dates' },
    filter: BINDING.filter,
    values: { type: 'json', default: [{ task: 'Script', start: '2025-03-03', end: '2025-03-10' }, { task: 'Shoot', start: '2025-03-10', end: '2025-03-14' }, { task: 'Edit', start: '2025-03-12', end: '2025-03-24' }, { task: 'Release', start: '2025-03-24', end: '2025-03-26' }], label: 'Values', animatable: false, description: '[{ task, start, end }, …] used when there is no data set' },
    today: { type: 'string', default: '', label: 'Today', animatable: false, description: 'a date (YYYY-MM-DD) marked by a line; empty: none' },
    fill: { type: 'paint', default: '#2EC4B6', label: 'Bars' },
    size: { type: 'vec2', default: [900, 400], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const { rows, columns } = tableOf_(rawOf(p, host));
      const named = (k) => columns.find((c) => c.key.toLowerCase() === String(k ?? '').trim().toLowerCase());
      const dates = columns.filter((c) => c.type === 'date' || rows.some((r) => typeof r[c.key] === 'string' && /^\d{4}-\d{2}-\d{2}/.test(r[c.key])));
      const label = named(p.labelColumn) ?? named('task') ?? columns.find((c) => !dates.includes(c) && c.type !== 'number');
      const start = named(p.startColumn) ?? named('start') ?? dates[0], end = named(p.endColumn) ?? named('end') ?? dates.find((c) => c !== start);
      const [w, h] = p.size;
      if (!start || !end || w <= 0 || h <= 0) return;
      const tasks = rows.filter((r) => rowPasses(r, p.filter)).map((r) => ({ label: label ? String(r[label.key] ?? '') : '', a: timeOf(r[start.key]), b: timeOf(r[end.key]) })).filter((t) => Number.isFinite(t.a) && Number.isFinite(t.b) && t.b >= t.a);
      if (!tasks.length) return;
      const lo = Math.min(...tasks.map((t) => t.a)), hi = Math.max(...tasks.map((t) => t.b)), size = p.labelSize || Math.round(Math.min(w, h / Math.max(4, tasks.length)) * 0.45);
      const left = Math.min(w * 0.28, Math.max(...tasks.map((t) => t.label.length), 3) * size * 0.62), row = (h - size * 1.6) / tasks.length;
      const x = (v) => left + ((v - lo) / (hi - lo || 1)) * (w - left), g = grown(host, 1);
      ctx.save(); ctx.translate(-w / 2, -h / 2); ctx.font = FONT(p, host, size); ctx.textBaseline = 'middle';
      tasks.forEach((t, i) => {
        const y = size * 1.6 + row * i;
        ctx.fillStyle = LABEL; ctx.textAlign = 'right'; ctx.fillText(t.label, left - size * 0.4, y + row / 2);
        ctx.fillStyle = p.fill; ctx.fillRect(x(t.a), y + row * 0.18, Math.max(2, (x(t.b) - x(t.a)) * g), row * 0.64);
      });
      const today = timeOf(p.today);
      if (Number.isFinite(today) && today >= lo && today <= hi) { ctx.strokeStyle = '#FF6B6B'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x(today), size * 1.2); ctx.lineTo(x(today), h); ctx.stroke(); }
      if (typeof rows[0]?.[start.key] === 'string') {
        ctx.fillStyle = 'rgba(160,160,160,0.95)'; ctx.textAlign = 'left';
        const first = new Date(lo * 86400000).toISOString().slice(0, 10), last = new Date(hi * 86400000).toISOString().slice(0, 10);
        ctx.fillText(first, left, size * 0.7); ctx.textAlign = 'right'; ctx.fillText(last, w, size * 0.7);
      }
      ctx.restore();
    },
  },
};

const bumpNode = {
  type: 'chart.bump', title: 'Bump chart', category: 'Charts', ...BOX,
  ai: { when: 'who leads at each moment and how the order changes (a league over the seasons, apps by downloads each month)', avoid: 'more than 8 names; values that matter more than ranks' },
  props: sized({
    data: DATA, labelColumn: { ...BINDING.labelColumn, description: 'the column of the moments (periods); empty: the first column of words' },
    valueColumns: { type: 'string', default: '', label: 'Series columns', group: 'Data', animatable: false, description: 'the columns drawn, separated by commas; empty: every column of numbers' },
    seriesColumn: { type: 'string', format: 'column', columnsOf: 'data', default: '', label: 'Column of series', group: 'Data', animatable: false, description: 'a table with one row per value: the column that names its series (the values then in the value column)' },
    valueColumn: { ...BINDING.valueColumn, description: 'with a column of series: the column of the numbers' }, filter: BINDING.filter,
    values: { type: 'json', default: [{ label: '2022', A: 30, B: 50, C: 20 }, { label: '2023', A: 45, B: 40, C: 35 }, { label: '2024', A: 60, B: 38, C: 52 }], label: 'Values', animatable: false, description: '[{ label, series: value, … }, …] used when there is no data set' },
    colors: { type: 'json', shape: 'colors', items: { type: 'color', default: '#2EC4B6' }, default: [], label: 'Colours', animatable: false, description: 'one per series, in order; empty: the chart\'s own' },
    size: { type: 'vec2', default: [900, 500], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const { labels: given, series } = multiOf(rawOf(p, host), p), labels = given.map((l) => formatLabel(l, host.lang));
      const [w, h] = p.size;
      if (labels.length < 2 || !series.length || w <= 0 || h <= 0) return;
      const ranks = bumpRanks(series), n = series.length, size = p.labelSize || Math.round(Math.min(w, h) * 0.04), g = grown(host, 1.2);
      const left = size * 2, right = Math.min(w * 0.22, Math.max(...series.map((s) => s.name.length)) * size * 0.62 + size), top = size * 2;
      const x = (i) => left + (i * (w - left - right)) / (labels.length - 1), y = (r) => top + ((r - 1) * (h - top - size)) / Math.max(1, n - 1);
      ctx.save(); ctx.translate(-w / 2, -h / 2); ctx.font = FONT(p, host, size); ctx.textBaseline = 'middle';
      labels.forEach((l, i) => { ctx.fillStyle = 'rgba(160,160,160,0.95)'; ctx.textAlign = 'center'; ctx.fillText(l, x(i), size * 0.8); });
      const reach = g * (labels.length - 1);
      series.forEach((s, k) => {
        const colour = (Array.isArray(p.colors) && p.colors[k]) || SERIES_COLOURS[k % SERIES_COLOURS.length];
        ctx.strokeStyle = colour; ctx.lineWidth = Math.max(3, size * 0.25); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.beginPath();
        let pen = false;
        ranks[k].forEach((r, i) => {
          if (r === null || i > Math.ceil(reach)) { pen = false; return; }
          const t = Math.min(1, reach - (i - 1)), prev = ranks[k][i - 1];
          const px = pen && prev !== null && t < 1 ? x(i - 1) + (x(i) - x(i - 1)) * t : x(i), py = pen && prev !== null && t < 1 ? y(prev) + (y(r) - y(prev)) * t : y(r);
          if (pen) ctx.lineTo(px, py); else ctx.moveTo(px, py);
          pen = true;
        });
        ctx.stroke();
        ranks[k].forEach((r, i) => { if (r !== null && i <= reach + 1e-9) { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x(i), y(r), size * 0.42, 0, Math.PI * 2); ctx.fill(); } });
        const last = ranks[k][labels.length - 1];
        if (last !== null && g >= 1) { ctx.fillStyle = colour; ctx.textAlign = 'left'; ctx.fillText(`${last}. ${s.name}`, x(labels.length - 1) + size * 0.8, y(last)); }
      });
      ctx.restore();
    },
  },
};


/* ---------- word cloud, animated table (plan P4.6) ---------- */

/**
 * The words of a cloud placed: the biggest first at the centre, each next one along a spiral out from it to the first
 * place where its box touches no other; a word with no room is left out (null), never drawn over another.
 */
export function cloudLayout(words, w, h, measure, turn = false) {
  const boxes = [];
  return words.map((word, i) => {
    const tw = measure(word.text, word.size), th = word.size * 1.05;
    const upright = turn && i % 3 === 2;
    const bw = upright ? th : tw, bh = upright ? tw : th;
    for (let k = 0; k < 3000; k++) {
      const a = k * 0.25, r = 2 * Math.sqrt(k) * Math.max(4, word.size * 0.12);
      const x = Math.cos(a) * r * (w / Math.max(w, h)) - bw / 2, y = Math.sin(a) * r * (h / Math.max(w, h)) - bh / 2;
      if (x < -w / 2 || y < -h / 2 || x + bw > w / 2 || y + bh > h / 2) continue;
      if (boxes.some((b) => x < b.x + b.w && b.x < x + bw && y < b.y + b.h && b.y < y + bh)) continue;
      const box = { x, y, w: bw, h: bh };
      boxes.push(box);
      return { ...word, x: x + bw / 2, y: y + bh / 2, upright, box };
    }
    return null;
  });
}

const cloudNode = {
  type: 'chart.wordcloud', title: 'Word cloud', category: 'Charts', ...BOX,
  ai: { when: 'the words that come back most (answers to an open question, the topics of comments)', avoid: 'figures to compare: the size of a word misleads' },
  props: sized({
    data: DATA, ...BINDING,
    values: { type: 'json', default: [{ label: 'speed', value: 40 }, { label: 'price', value: 28 }, { label: 'design', value: 22 }, { label: 'support', value: 15 }, { label: 'battery', value: 12 }, { label: 'screen', value: 9 }, { label: 'sound', value: 6 }], label: 'Values', animatable: false, description: '[{ label, value }, …]: each word and how often it comes' },
    colors: { type: 'json', shape: 'colors', items: { type: 'color', default: '#2EC4B6' }, default: [], label: 'Colours', animatable: false, description: 'one per part, in order; empty: the chart\'s own' },
    smallest: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Smallest', animatable: false, description: '0: from the chart\'s size' },
    biggest: { type: 'number', default: 0, min: 0, unit: 'px', label: 'Biggest', animatable: false, description: '0: from the chart\'s size' },
    turn: { type: 'bool', default: false, label: 'Some upright', animatable: false },
    size: { type: 'vec2', default: [800, 450], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const data = bindTable(rawOf(p, host), { ...p, sort: 'down' }).filter((d) => d.value > 0 && d.label);
      const [w, h] = p.size;
      if (!data.length || w <= 0 || h <= 0) return;
      const big = p.biggest || Math.round(Math.min(w, h) * 0.2), small = p.smallest || Math.round(big * 0.22);
      const lo = Math.min(...data.map((d) => d.value)), hi = Math.max(...data.map((d) => d.value));
      // the font size grows with the square root of the count: the word's area with its count
      const sizeOf = (v) => Math.round(small + (big - small) * (hi > lo ? Math.sqrt((v - lo) / (hi - lo)) : 1));
      const measure = (text, size) => { ctx.font = FONT(p, host, size, 700); return ctx.measureText(text).width; };
      const placed = cloudLayout(data.map((d) => ({ text: d.label, size: sizeOf(d.value), value: d.value })), w, h, measure, p.turn);
      const g = grown(host, 1.2);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      placed.forEach((word, i) => {
        if (!word || g < i / placed.length) return;
        ctx.save(); ctx.translate(word.x, word.y); if (word.upright) ctx.rotate(-Math.PI / 2);
        ctx.font = FONT(p, host, word.size, 700); ctx.fillStyle = (Array.isArray(p.colors) && p.colors[i]) || SERIES_COLOURS[i % SERIES_COLOURS.length];
        ctx.fillText(word.text, 0, 0); ctx.restore();
      });
    },
  },
};

/** a cell of a table as text: numbers in the language's way (1 234,5 in French), dates as written */
const cellText_ = (v, lang) => (typeof v === 'number' ? v.toLocaleString(lang || 'en', { maximumFractionDigits: 2 }) : typeof v === 'boolean' ? (v ? '✓' : '–') : v === null || v === undefined ? '' : String(v));

const tableNode = {
  type: 'chart.table', title: 'Animated table', category: 'Charts', ...BOX,
  ai: { when: 'a few rows read in order (a ranking, prices, results), each coming in, the row that matters lit', avoid: 'more than 10 rows or 5 columns on screen' },
  props: sized({
    data: DATA,
    valueColumns: { type: 'string', default: '', label: 'Columns', group: 'Data', animatable: false, description: 'the columns shown, separated by commas; empty: all of them' },
    filter: BINDING.filter,
    sort: { type: 'enum', default: 'none', options: ['none', 'down', 'up'], label: 'Order', group: 'Data', animatable: false, description: 'as the table has them, or by the last column shown, biggest or smallest first' },
    top: { type: 'number', default: 8, min: 0, step: 1, label: 'Rows shown', group: 'Data', animatable: false, description: '0: every row' },
    values: { type: 'json', default: [{ Rank: 1, Team: 'Lions', Points: 42 }, { Rank: 2, Team: 'Eagles', Points: 39 }, { Rank: 3, Team: 'Sharks', Points: 35 }], label: 'Values', animatable: false, description: '[{ column: value, … }, …] used when there is no data set' },
    highlight: { type: 'string', default: '', label: 'Lit rows', animatable: false, description: 'the rows lit, as a filter: « Team = Lions »' },
    each: { type: 'number', default: 0.18, min: 0, max: 2, unit: 's', label: 'Each row after', animatable: false },
    count: { type: 'bool', default: true, label: 'Numbers count up', animatable: false },
    accent: { type: 'paint', default: '#2EC4B6', label: 'Accent' },
    size: { type: 'vec2', default: [800, 400], label: 'Size', unit: 'px' },
  }),
  render: {
    canvas2d(ctx, p, host) {
      const fmt = numberer(p, host);
      const { rows, columns } = tableOf_(rawOf(p, host));
      const named = (k) => columns.find((c) => c.key.toLowerCase() === String(k ?? '').trim().toLowerCase());
      const wanted = String(p.valueColumns ?? '').split(',').map(named).filter(Boolean);
      const cols = wanted.length ? wanted : columns;
      const [w, h] = p.size;
      if (!cols.length || w <= 0 || h <= 0) return;
      let list = rows.filter((r) => rowPasses(r, p.filter));
      const last = cols[cols.length - 1];
      if (p.sort === 'down' || p.sort === 'up') list = list.slice().sort((a, b) => ((Number(a[last.key]) || 0) - (Number(b[last.key]) || 0)) * (p.sort === 'down' ? -1 : 1));
      if (p.top > 0) list = list.slice(0, Math.floor(p.top));
      if (!list.length) return;
      const row = h / (list.length + 1), size = p.labelSize || Math.round(row * 0.42), t = host.t - (host.layerIn ?? 0), lang = host.lang ?? 'en';
      const widths = cols.map((c) => Math.max(c.key.length, ...list.map((r) => cellText_(r[c.key], lang).length)) + 2), total = widths.reduce((a, b) => a + b, 0);
      ctx.save(); ctx.translate(-w / 2, -h / 2); ctx.font = FONT(p, host, size, 700); ctx.textBaseline = 'middle';
      let x = 0;
      const xs = widths.map((cw) => { const at = x; x += (cw / total) * w; return at; });
      cols.forEach((c, j) => { ctx.fillStyle = 'rgba(160,160,160,0.95)'; ctx.textAlign = c.type === 'number' ? 'right' : 'left'; ctx.fillText(c.key, c.type === 'number' ? xs[j] + (widths[j] / total) * w - size * 0.5 : xs[j] + size * 0.5, row / 2); });
      ctx.font = FONT(p, host, size, 500);
      list.forEach((r, i) => {
        const k = ease_(Math.max(0, Math.min(1, (t - i * p.each) / 0.4)));
        if (k <= 0) return;
        const y = row * (i + 1) + (1 - k) * row * 0.4;
        ctx.globalAlpha = k;
        if (p.highlight && rowPasses(r, p.highlight)) { ctx.fillStyle = p.accent; ctx.globalAlpha = k * 0.3; ctx.fillRect(0, y + row * 0.06, w, row * 0.88); ctx.globalAlpha = k; }
        else if (i % 2 === 0) { ctx.fillStyle = 'rgba(128,128,128,0.08)'; ctx.fillRect(0, y + row * 0.06, w, row * 0.88); }
        cols.forEach((c, j) => {
          const v = r[c.key], shown = typeof v === 'number' && p.count ? (Number.isInteger(v) ? Math.round(v * k) : v * k) : v;
          ctx.fillStyle = LABEL; ctx.textAlign = c.type === 'number' ? 'right' : 'left';
          ctx.fillText(cellText_(shown, lang), c.type === 'number' ? xs[j] + (widths[j] / total) * w - size * 0.5 : xs[j] + size * 0.5, y + row / 2);
        });
        ctx.globalAlpha = 1;
      });
      ctx.restore();
    },
  },
};

export const meta = { id: 'tramme/charts', name: 'charts', version: '1.16.0', description: 'Bar, line, donut, race, scatter, function, candlestick and price-line charts from a data set, with a layout tool and a readability check', api: 1 };
/** the charts whose numbers are written with a format (plan P5.1) */
/** the charts that carry marks over their data (plan P5.3) */
const MARKED = new Set(['chart.bar', 'chart.line', 'chart.series']);
/** the charts with a look (plan P5.4) */
const LOOKED = new Set(['chart.bar', 'chart.series', 'chart.donut']);
/** the charts whose data moves (plan P6); the series chart puts one series forward */
const MOVING = new Set(['chart.bar', 'chart.line', 'chart.donut']);
const FOCUS = { focus: MOTION.focus, focusAmount: MOTION.focusAmount };
const NUMBERED = new Set(['chart.bar', 'chart.line', 'chart.donut', 'chart.series', 'chart.gauge', 'chart.waterfall', 'chart.funnel', 'chart.heatmap', 'chart.treemap', 'chart.bubbles', 'chart.histogram', 'chart.pyramid', 'chart.sankey']);
export const nodes = [barNode, lineNode, donutNode, seriesNode, radarNode, gaugeNode, waterfallNode, funnelNode, heatmapNode, calendarNode, treemapNode, bubblesNode, histogramNode, boxNode, pyramidNode, pictogramNode, sankeyNode, ganttNode, bumpNode, cloudNode, tableNode, raceNode, scatterNode, functionNode, candlesNode, priceNode].map((n) => ({ ...n, props: { ...(NUMBERED.has(n.type) ? NUMBERS : {}), ...n.props, ...(MARKED.has(n.type) ? MARKS : {}), ...(LOOKED.has(n.type) ? LOOK : {}), ...(MOVING.has(n.type) ? MOTION : n.type === 'chart.series' ? FOCUS : {}), direction: DIRECTION }, render: { ...n.render, canvas2d: directed(n.render.canvas2d) } }));
export const tools = [chartTool];
export const checks = [chartCheck];
export const presets = [
  { name: 'chart-bar', title: 'Bar chart', category: 'Charts', description: 'four quarters, on the accent', relative: true, layer: { type: 'chart.bar', name: 'Bar chart', props: { size: [0.8333, 0.463] } } },
  { name: 'chart-donut', title: 'Donut chart', category: 'Charts', description: 'four shares with their percents', relative: true, layer: { type: 'chart.donut', name: 'Donut chart', props: { size: [0.4815, 0.4815] } } },
];
export const messages = {
  fr: {
    'Direction': 'Direction', "the side the layout starts from: by the project's language (auto), from the left, or from the right; its writing stays readable": 'le côté d’où part la mise en page : selon la langue du projet (auto), depuis la gauche ou depuis la droite ; ses textes restent lisibles',
    'Candlesticks': 'Chandeliers', 'Price line': 'Courbe de cours', 'Candles': 'Chandeliers', 'Up': 'Hausse', 'Down': 'Baisse', 'Last close': 'Dernière clôture', 'Last value': 'Dernière valeur', 'Markers': 'Repères',
    '[{ o, h, l, c, label? }, …] (open, high, low, close), used when there is no data set': '[{ o, h, l, c, label ? }, …] (ouverture, plus haut, plus bas, clôture), utilisées quand il n\'y a pas de jeu de données',
    'a tag at the last close, in its colour, with its value': 'une étiquette à la dernière clôture, de sa couleur, avec sa valeur',
    'numbers only, left to right': 'nombres seulement, de gauche à droite',
    '[{ at: index of the value, label }, …]': '[{ at : rang de la valeur, label }, …]',
    'a gradient under the line, from its colour to transparent': 'un dégradé sous la courbe, de sa couleur à transparent',
    'a tag at the end of the line with its value': 'une étiquette au bout de la courbe avec sa valeur',
    "Kind": "Type",
    "Title": "Titre",
    "a line above the chart, when the chart needs one": "une ligne au-dessus du graphique, quand il en a besoin",
    "Bar orientation": "Orientation des barres",
    'Bar chart': 'Histogramme', 'Line chart': 'Courbe', 'Donut chart': 'Anneau', 'Race chart': 'Course', 'Scatter': 'Nuage', 'Function': 'Fonction',
    'Bars': 'Barres', 'Values': 'Valeurs', 'Orientation': 'Orientation', 'Scale to': 'Échelle jusqu\'à',
    'Grid': 'Grille', 'Label size': 'Corps des étiquettes', 'Size': 'Taille', 'Font': 'Police',
    'Curve': 'Courbure', 'Fill under': 'Remplir dessous', 'Dots': 'Points', 'Draw over': 'Tracé en', 'Text colour': 'Couleur du texte',
    'Thickness': 'Épaisseur', 'Centre text': 'Texte central', 'Percents': 'Pourcentages',
    'Data set': 'Jeu de données', 'Chart title': 'Titre du graphique', 'Add a chart': 'Ajouter un graphique',
    'Motion': 'Mouvement', 'Next values': 'Valeurs suivantes', 'Next data set': 'Jeu de données suivant', 'Change': 'Passage', 'Reveal order': 'Ordre d’apparition', 'Put forward': 'Mettre en avant', 'Step back': 'Effacer le reste', 'Into a donut': 'En anneau', 'Show from': 'Montrer de', 'Show to': 'Montrer jusqu’à', 'Live point': 'Point en direct',
    'the data the chart moves to while « Change » runs from 0 to 1; matched by label': 'les données vers lesquelles le graphique passe quand « Passage » va de 0 à 1 ; reliées par leur nom',
    '0: the values, 1: the next ones; keyframe it to move from one to the other': '0 : les valeurs, 1 : les suivantes ; posez-y des images clés pour passer des unes aux autres',
    'labels or places from 1, in the order the story shows them; empty: left to right': 'des noms ou des places à partir de 1, dans l’ordre où le récit les montre ; vide : de gauche à droite',
    'a label (or a series) to keep bright while the rest steps back': 'un nom (ou une série) qui reste vif pendant que le reste s’efface',
    'how far the rest steps back; keyframe it from 0': 'à quel point le reste s’efface ; animez-le depuis 0',
    '0: bars, 1: a donut of the same values; keyframe it to turn one into the other': '0 : des barres, 1 : un anneau des mêmes valeurs ; animez-le pour passer de l’un à l’autre',
    'the first point shown, from 1; 0: the start; keyframe it to zoom on a period': 'le premier point montré, à partir de 1 ; 0 : le début ; animez-le pour zoomer sur une période',
    'the last point shown; 0: the end': 'le dernier point montré ; 0 : la fin',
    'the last point beats; with « Next values » holding one more point, it slides in': 'le dernier point bat ; si « Valeurs suivantes » a un point de plus, il arrive en glissant',
    'Look': 'Apparence', 'Style': 'Style', 'Corners': 'Coins', 'Gradient': 'Dégradé', 'Picture in the bars': 'Image dans les barres', 'plain': 'tels quels', 'soft': 'doux', 'bold': 'appuyé', 'minimal': 'épuré', 'project': 'couleurs du projet',
    "its corners, its grid, its weight and its colours; « project »: the project's colours": 'ses coins, sa grille, sa graisse et ses couleurs ; « couleurs du projet » : celles du projet',
    "-1: the style's own": '-1 : ceux du style', 'each bar fading towards its foot': 'chaque barre s’estompant vers son pied', 'a picture showing through each bar': 'une image visible à travers chaque barre',
    'Marks': 'Repères', 'Goal': 'Objectif', 'Name of the goal': 'Nom de l’objectif', 'Mean': 'Moyenne', 'Zone from': 'Zone de', 'Zone to': 'Zone à', 'Zone colour': 'Couleur de la zone', 'Note': 'Note',
    'a dashed line at this value, named; empty: none': 'une ligne en tirets à cette valeur, nommée ; vide : aucune',
    'a line at the mean of the values drawn, with its value': 'une ligne à la moyenne des valeurs dessinées, avec sa valeur',
    'a coloured zone between two values; empty: none': 'une zone colorée entre deux valeurs ; vide : aucune',
    '{ "at": a label or a place from 1, "text": "…" }: a note hooked to that point with a line': '{ "at" : un nom ou une place à partir de 1, "text" : "…" } : une note accrochée à ce point par un trait',
    'inside': 'dedans', 'outside': 'dehors',
    'the percents in the slices, or the names and percents outside with a line to each (every slice, the small ones too)': 'les pourcentages dans les parts, ou les noms et pourcentages dehors avec un trait vers chacune (toutes les parts, les petites aussi)',
    'Numbers': 'Nombres', 'Currency': 'Monnaie', 'Decimals': 'Décimales', 'plain': 'tels quels', 'compact': 'courts', 'money': 'monnaie', 'percentage': 'pourcentage',
    'as they are (1 234,5), short (1,2 M), in a currency, or as a percent of what they say': 'tels quels (1 234,5), courts (1,2 M), dans une monnaie, ou en pourcentage de ce qu’ils disent',
    'its three letters: EUR, USD, XOF…': 'ses trois lettres : EUR, USD, XOF…', 'written after each number: km, kg, h…': 'écrite après chaque nombre : km, kg, h…',
    '-1: as few as each number needs': '-1 : aussi peu que chaque nombre en demande',
    'Word cloud': 'Nuage de mots', 'Animated table': 'Tableau animé', 'Smallest': 'Le plus petit', 'Biggest': 'Le plus grand', 'Some upright': 'Quelques mots debout', 'Columns': 'Colonnes', 'Rows shown': 'Lignes montrées',
    'Lit rows': 'Lignes éclairées', 'Each row after': 'Chaque ligne après', 'Numbers count up': 'Les nombres défilent', 'Accent': 'Accent',
    '[{ label, value }, …]: each word and how often it comes': '[{ label, value }, …] : chaque mot et combien de fois il revient',
    'the columns shown, separated by commas; empty: all of them': 'les colonnes montrées, séparées par des virgules ; vide : toutes',
    'as the table has them, or by the last column shown, biggest or smallest first': 'comme dans le tableau, ou selon la dernière colonne montrée, du plus grand ou du plus petit',
    '0: every row': '0 : toutes les lignes',
    '[{ column: value, … }, …] used when there is no data set': '[{ colonne : valeur, … }, …] utilisées quand il n’y a pas de jeu de données',
    'the rows lit, as a filter: « Team = Lions »': 'les lignes éclairées, comme un filtre : « Équipe = Lions »',
    'Sankey': 'Sankey', 'Gantt': 'Gantt', 'Bump chart': 'Classement', 'From column': 'Colonne de départ', 'To column': 'Colonne d’arrivée', 'Start column': 'Colonne des débuts', 'End column': 'Colonne des fins', 'Today': 'Aujourd’hui',
    'the column of where each flow comes from; empty: the first column of words': 'la colonne d’où vient chaque flux ; vide : la première colonne de mots',
    'the column of where it goes; empty: the second column of words': 'la colonne où il va ; vide : la deuxième colonne de mots',
    'the column of the amounts; empty: the first column of numbers': 'la colonne des montants ; vide : la première colonne de nombres',
    '[{ source, target, value }, …] used when there is no data set': '[{ source, target, value }, …] utilisées quand il n’y a pas de jeu de données',
    'the column of the tasks; empty: the first column of words': 'la colonne des tâches ; vide : la première colonne de mots',
    'the column of the starts (dates or numbers); empty: the first column of dates': 'la colonne des débuts (dates ou nombres) ; vide : la première colonne de dates',
    'the column of the ends; empty: the second column of dates': 'la colonne des fins ; vide : la deuxième colonne de dates',
    '[{ task, start, end }, …] used when there is no data set': '[{ tâche, début, fin }, …] utilisées quand il n’y a pas de jeu de données',
    'a date (YYYY-MM-DD) marked by a line; empty: none': 'une date (AAAA-MM-JJ) marquée d’une ligne ; vide : aucune',
    'the column of the moments (periods); empty: the first column of words': 'la colonne des moments (périodes) ; vide : la première colonne de mots',
    'Histogram': 'Histogramme des valeurs', 'Box plot': 'Boîte à moustaches', 'Population pyramid': 'Pyramide des âges', 'Pictogram': 'Pictogrammes', 'Bins': 'Classes', 'Boxes': 'Boîtes', 'Group column': 'Colonne des groupes',
    'Left': 'Gauche', 'Right': 'Droite', 'How many': 'Combien', 'Out of': 'Sur', 'Symbol': 'Symbole', 'Per row': 'Par ligne', 'Filled': 'Pleins', 'Empty': 'Vides', 'person': 'personne', 'circle': 'rond', 'square': 'carré',
    'the column of the numbers counted; empty: the first column of numbers': 'la colonne des nombres comptés ; vide : la première colonne de nombres',
    'numbers, used when there is no data set': 'des nombres, utilisés quand il n’y a pas de jeu de données',
    '0: as many as the values call for (Sturges), with round edges': '0 : autant que les valeurs en demandent (Sturges), aux bornes rondes',
    'the column of the groups; empty: one box of every value': 'la colonne des groupes ; vide : une boîte de toutes les valeurs',
    'the column of the numbers': 'la colonne des nombres',
    '[{ group, value }, …] used when there is no data set': '[{ groupe, valeur }, …] utilisées quand il n’y a pas de jeu de données',
    'the column of the bands (ages); empty: the first column of words': 'la colonne des tranches (âges) ; vide : la première colonne de mots',
    'the two columns, left then right, separated by a comma; empty: the first two columns of numbers': 'les deux colonnes, gauche puis droite, séparées par une virgule ; vide : les deux premières colonnes de nombres',
    '[{ band, left: value, right: value }, …] from the youngest; drawn from the bottom': '[{ tranche, gauche : valeur, droite : valeur }, …] depuis la plus jeune ; dessinées depuis le bas',
    'the symbols filled (a part of one filled in part)': 'les symboles pleins (une partie d’un symbole remplie en partie)',
    '0: as fits': '0 : selon la place',
    'Heat map': 'Carte de chaleur', 'Calendar heat map': 'Calendrier de chaleur', 'Treemap': 'Arbre', 'Bubbles': 'Bulles', 'Lowest': 'Le plus bas', 'Highest': 'Le plus haut', 'Date column': 'Colonne des dates',
    'the column of the dates (YYYY-MM-DD); empty: the first column of dates': 'la colonne des dates (AAAA-MM-JJ) ; vide : la première colonne de dates',
    '[{ label, column: value, … }, …] used when there is no data set': '[{ label, colonne : valeur, … }, …] utilisées quand il n’y a pas de jeu de données',
    '[{ date, value }, …] used when there is no data set': '[{ date, value }, …] utilisées quand il n’y a pas de jeu de données',
    "one per part, in order; empty: the chart's own": 'une par part, dans l’ordre ; vide : celles du graphique',
    'Radar': 'Radar', 'Gauge': 'Jauge', 'Waterfall': 'Cascade', 'Funnel': 'Entonnoir', 'Value': 'Valeur', 'From': 'De', 'To': 'À', 'Goal': 'Objectif', 'Unit': 'Unité', 'Arc': 'Arc',
    'Total bar': 'Barre du total', 'Name of the total': 'Nom du total', 'Rises': 'Hausses', 'Falls': 'Baisses', 'Total': 'Total', 'Steps': 'Étapes',
    'used when there is no data set; with one, its first value': 'utilisée quand il n’y a pas de jeu de données ; avec un, sa première valeur',
    'a mark on the arc; 0 at the start of the scale: none': 'un repère sur l’arc ; au début de l’échelle : aucun',
    '[{ label, value }, …]: the first value, then each change (negative: a fall)': '[{ label, value }, …] : la première valeur, puis chaque changement (négatif : une baisse)',
    '[{ label, value }, …] from the first step to the last': '[{ label, value }, …] de la première étape à la dernière',
    'each step as a share of the first': 'chaque étape en part de la première',
    'Series chart': 'Plusieurs séries', 'Series columns': 'Colonnes des séries', 'Column of series': 'Colonne des séries', 'Colours': 'Couleurs', 'Legend': 'Légende',
    'grouped': 'groupées', 'stacked': 'empilées', 'percent': 'empilées à 100 %', 'area': 'aires', 'stackedArea': 'aires empilées', 'lines': 'courbes', 'bars only': 'barres seulement',
    'the columns drawn, separated by commas; empty: every column of numbers': 'les colonnes dessinées, séparées par des virgules ; vide : toutes les colonnes de nombres',
    'a table with one row per value: the column that names its series (the values then in the value column)': 'un tableau d’une ligne par valeur : la colonne qui nomme sa série (les valeurs dans la colonne des valeurs)',
    'with a column of series: the column of the numbers': 'avec une colonne des séries : la colonne des nombres',
    '[{ label, series: value, … }, …] used when there is no data set': '[{ label, série : valeur, … }, …] utilisées quand il n’y a pas de jeu de données',
    "one per series, in order; empty: the chart's own": 'une par série, dans l’ordre ; vide : celles du graphique',
    'Data': 'Données', 'Label column': 'Colonne des noms', 'Value column': 'Colonne des valeurs', 'Filter': 'Filtre', 'Group same names': 'Regrouper les mêmes noms', 'Order': 'Ordre',
    'Keep the first': 'Garder les premiers', 'Rest as one': 'Le reste en un', 'Name of the rest': 'Nom du reste', 'Others': 'Autres',
    'none': 'aucun', 'down': 'du plus grand', 'up': 'du plus petit', 'label': 'par nom',
    'the column of the names; empty: the first column of words': 'la colonne des noms ; vide : la première colonne de mots',
    'the column of the numbers drawn; empty: the first column of numbers after the names': 'la colonne des nombres dessinés ; vide : la première colonne de nombres après les noms',
    'the rows kept: « Région = Bretagne », « Ventes > 1000 », « Nom ~ part of the words », several joined by « ; »': 'les lignes gardées : « Région = Bretagne », « Ventes > 1000 », « Nom ~ un bout des mots », plusieurs séparées par « ; »',
    'the rows of the same name summed into one': 'les lignes du même nom additionnées en une',
    'as the table has them, biggest first, smallest first, or by name': 'comme dans le tableau, du plus grand, du plus petit, ou par nom',
    '0: every row; otherwise the first n, the rest summed as one': '0 : toutes les lignes ; sinon les n premières, le reste additionné en une',
    'the rows past the first n summed under one name': 'les lignes après les n premières additionnées sous un seul nom',
    'a JSON file of the project: a table brought in, a list of { label, value } (or { series: […] }); empty: the values below': 'un fichier JSON du projet : un tableau importé, une liste de { label, value } (ou { series : […] }) ; vide : les valeurs ci-dessous',
    'Progress': 'Progression', 'Table': 'Table', 'Entries': 'Concurrents', 'Points': 'Points', 'Over time': 'Dans le temps', 'Labels': 'Étiquettes', 'Trails': 'Traînées',
    'X to': 'X jusqu’à', 'Y to': 'Y jusqu’à', 'Draw over': 'Tracé en', 'Text colour': 'Couleur du texte', 'Dot at': 'Point à', 'Tangent': 'Tangente', 'Area under': 'Aire dessous',
    '0: the first period; key it to run the race': '0 : la première période ; keyframez-le pour lancer la course',
    'how many race at once (12 at most in 9:16)': 'combien courent en même temps (12 au plus en 9:16)',
    '[{ period, values: { name: value } }, …] — the chart tool builds it from a CSV': '[{ period, values: { name: valeur } }, …] — l’outil graphique le construit depuis un CSV',
    '[{ name, x, y, size? }]': '[{ name, x, y, taille ? }]',
    '[{ period, points: { name: { x, y } } }, …]: the points travel between the periods with the progress': '[{ period, points: { name: { x, y } } }, …] : les points voyagent entre les périodes avec la progression',
    '0: the first period; key it to move the points': '0 : la première période ; keyframez-le pour faire bouger les points',
    'where the travelling dot stands (1: at the end); key it to travel': 'où tient le point voyageur (1 : à la fin) ; keyframez-le pour le faire voyager',
    '[[x, y], …], sampled by the tool from x = 0 to 1': '[[x, y], …], échantillonné par l’outil de x = 0 à 1',
    '0: the data\'s own maximum': '0 : le maximum des données',
    'a ranking over time (market shares, medals, populations): the bars slide to their new rank while the values roll; keep the leaders in view and let the tool cut the tail': 'un classement dans le temps (parts de marché, médailles, populations) : les barres glissent vers leur rang tandis que les valeurs défilent ; gardez les leaders en vue et laissez l’outil couper la queue',
    'more than 12 entries racing in 9:16 (20 at most in 16:9), a period on screen for less than a second, values so close the ranks swap every period': 'plus de 12 concurrents en 9:16 (20 au plus en 16:9), une période à l’écran moins d’une seconde, des valeurs si proches que les rangs s’échangent à chaque période',
    'two measures together (spend against reach, years against life): the points move between the periods and their trails tell where they came from; label only the points the voice names': 'deux mesures ensemble (dépense contre portée, années contre vie) : les points voyagent entre les périodes et leurs traînées disent d’où ils viennent ; n’étiquetez que les points que la voix nomme',
    'more than 30 points, labels on every point (they collide — the check says so), a story the axes do not tell': 'plus de 30 points, des étiquettes sur chaque point (elles se heurtent — la vérification le dit), une histoire que les axes ne racontent pas',
    'a curve the tool sampled (the tool takes the points; the node never computes): a formula drawn on, a dot travelling along it, the area under it filling; the pack\'s ticks keep the axes readable': 'une courbe échantillonnée par l’outil (l’outil prend les points ; le nœud ne calcule jamais) : une formule qui se trace, un point qui voyage le long, l’aire dessous qui se remplit ; les graduations du pack gardent les axes lisibles',
    'points the model invented without computing (a wrong curve is worse than none), more than two curves on one frame, a tangent nobody asked for': 'des points inventés sans calcul (une courbe fausse est pire que pas de courbe), plus de deux courbes sur une image, une tangente que personne ne demande',
    'a bar, line, donut, race, scatter or function chart from a JSON data set of the project or from a CSV (separators, quotes and decimal commas read), sized and placed in the composition, with an optional title above it': 'un histogramme, une courbe, un anneau, une course, un nuage ou une fonction depuis un jeu de données JSON du projet ou depuis un CSV (séparateurs, guillemets et virgules décimales lus), dimensionné et placé dans la composition, avec un titre optionnel au-dessus',
    'bar by default; a race takes a table of periods by entries, a function the sampled points, candles a list of { o, h, l, c }, a price a list of numbers': 'histogramme par défaut ; une course prend une table de périodes par concurrents, une fonction les points échantillonnés, des chandeliers une liste de { o, h, l, c }, un cours une liste de nombres',
    'a function only: [[x, y], …] sampled from x = 0 to 1 — computed, never guessed': 'pour une fonction : [[x, y], …] échantillonné de x = 0 à 1 — calculé, jamais deviné',
    'a race only: how many race at once (12 at most in 9:16, 20 in 16:9)': 'pour une course : combien courent en même temps (12 au plus en 9:16, 20 en 16:9)',
    'a chart with too many categories, labels too long for their bars, overlapping labels on a scatter, or more than 12 entries racing in 9:16, is a chart nobody reads': 'un graphique à trop de catégories, aux libellés trop longs pour ses barres, aux étiquettes qui se chevauchent sur un nuage, ou à plus de 12 concurrents en 9:16, est un graphique que personne ne lit',
    'a value over time (a price, an audience, a temperature): a rise or a fall is the story, so crop the scale to it and let the line draw itself': 'une valeur dans le temps (un cours, une audience, une température) : la hausse ou la baisse est l\'histoire — resserrez l\'échelle sur elle et laissez la courbe se tracer',
    '[{ label, value }, …] used when there is no data set': '[{ label, value }, …] utilisées quand il n\'y a pas de jeu de données',
    '0: the data\'s own maximum, rounded to a readable grid': '0 : le maximum des données, arrondi à une grille lisible',
    '0: from the chart\'s size': '0 : selon la taille du graphique',
    'numbers only, left to right; the labels of a line chart are written as text layers': 'nombres seulement, de gauche à droite ; les libellés d\'une courbe s\'écrivent en calques de texte',
    'Line': 'Courbe',
    '[{ label, value }, …]': '[{ label, value }, …]',
    'of the radius': 'du rayon',
    'a bar, line or donut chart from a JSON data set of the project (a list of { label, value }), sized and placed in the composition, with an optional title above it': 'un histogramme, une courbe ou un anneau depuis un jeu de données JSON du projet (une liste de { label, value }), dimensionné et placé dans la composition, avec un titre optionnel au-dessus',
    'Chart readability': 'Lisibilité d\'un graphique',
    'a chart with too many categories, or labels too long for their bars, is a chart nobody reads': 'un graphique à trop de catégories, ou aux libellés trop longs pour ses barres, est un graphique que personne ne lit',
    'four quarters, on the accent': 'quatre trimestres, sur l\'accent',
    'four shares with their percents': 'quatre parts avec leurs pourcentages',
  },
};
