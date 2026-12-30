// Interface pieces: the rows, cards, rings, bars, badges, toasts, toggles,
// buttons and tables an app screen is made of, drawn by the engine in a light
// or a dark palette and sized from the width they are given (an 8 pt grid
// scaled), so a screen is a few pieces with parameters, not a hundred
// rectangles. Text goes through the engine's text path and the document's font
// assets, so it stays editable. The `screen` tool reads the size of the screen
// that device-screen (the walkthrough pack) made, stacks the pieces from its
// top and gives each its entrance.

/** the two palettes: true palettes of their own, not one inverted; the accent is the only colour a piece takes from outside */
export const PALETTE = {
  light: { bg: '#F4F5F8', surface: '#FFFFFF', text: '#14171C', sub: '#6A727F', line: '#E3E6EC', edge: '#C3C8D2', track: '#E7EAF0', onAccent: '#FFFFFF', success: '#16965A', warning: '#B86E00', danger: '#D13438', shadow: 'rgba(20,23,28,0.14)' },
  dark: { bg: '#0D1014', surface: '#181C23', text: '#F2F4F8', sub: '#9AA3B2', line: '#262C36', edge: '#454D5C', track: '#262C36', onAccent: '#FFFFFF', success: '#3FD58C', warning: '#F2B253', danger: '#FF6B6B', shadow: 'rgba(0,0,0,0.5)' },
};

// ── what every piece shares ──────────────────────────────────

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

const COMMON = {
  theme: { type: 'enum', default: 'light', options: ['light', 'dark'], label: 'Theme', animatable: false },
  accent: { type: 'color', default: '#2E6BFF', label: 'Accent' },
  font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  width: { type: 'number', default: 340, min: 40, unit: 'px', label: 'Width', animatable: false, description: 'the piece\'s width: its type, spacing and radii follow it' },
  scale: { type: 'number', default: 1, min: 0.5, max: 2, step: 0.05, unit: 'x', label: 'Scale', animatable: false, description: 'type and spacing, relative to the width' },
  direction: DIRECTION,
};

/** the unit of the 8 pt grid: a 340 px wide piece draws in points */
const unit = (p) => (p.width / 340) * (p.scale || 1);
const palette = (p) => PALETTE[p.theme] ?? PALETTE.light;

const familyOf = (p, host) => {
  if (!p.font) return '';
  try { return `"${host.asset(p.font)}", `; } catch { return ''; }
};
const setFont = (ctx, p, host, size, weight) => { ctx.font = `${weight} ${Math.round(size * 10) / 10}px ${familyOf(p, host)}system-ui, sans-serif`; };

/** the text cut with an ellipsis to fit max px */
function fit(ctx, s, max) {
  if (!(max > 0) || ctx.measureText(s).width <= max) return s;
  let n = s.length;
  while (n > 1 && ctx.measureText(`${s.slice(0, n)}…`).width > max) n--;
  return `${s.slice(0, n).trimEnd()}…`;
}

/** a line of text, vertically centred on y */
function say(ctx, p, host, str, x, y, { size, weight = 500, color, align = 'left', max }) {
  setFont(ctx, p, host, size, weight);
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(fit(ctx, String(str ?? ''), max), x, y);
}

function widthOf(ctx, p, host, str, size, weight = 500) {
  setFont(ctx, p, host, size, weight);
  return ctx.measureText(String(str ?? '')).width;
}

const rrect = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };

/** the surface a piece sits on: a card with a hairline */
function card(ctx, c, w, h, r, u) {
  rrect(ctx, 0, 0, w, h, r);
  ctx.fillStyle = c.surface; ctx.fill();
  ctx.strokeStyle = c.line; ctx.lineWidth = Math.max(1, u); ctx.stroke();
}

/** a tick of the given size centred on (cx, cy) */
function tick(ctx, cx, cy, r, color, width) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.45, cy + r * 0.02); ctx.lineTo(cx - r * 0.1, cy + r * 0.38); ctx.lineTo(cx + r * 0.5, cy - r * 0.32);
  ctx.stroke();
}

/** a number as money in a language: whole amounts without cents */
export function money(value, currency = 'USD', locale = 'en') {
  const whole = Number.isInteger(value);
  try {
    return new Intl.NumberFormat(locale || 'en', { style: 'currency', currency: currency || 'USD', minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${value.toFixed(whole ? 0 : 2)} ${currency ?? ''}`.trim();
  }
}

/** the margin on each side of the pieces: 6 % of the screen's width */
export const insetOf = (screenW) => Math.round(screenW * 0.06);

// ── the pieces ───────────────────────────────────────────────

/** a piece: the common props, a box hung from its top edge (so a stack of them does not overlap), a drawing in the piece's own 0..w × 0..h space */
/** the states a piece the pointer can touch animates (plan P11.4): hovered and pressed, each from 0 to 1 */
const TOUCH = {
  hover: { type: 'number', default: 0, min: 0, max: 1, step: 0.001, label: 'Hover', description: 'the pointer over it, 0 to 1: a light tint; key it for the pointer to come and go' },
  press: { type: 'number', default: 0, min: 0, max: 1, step: 0.001, label: 'Press', description: 'pressed, 0 to 1: it sinks a little and darkens; key it up and down for a tap' },
};
/** the pieces the pointer can touch: they take the hover and press states */
const TOUCHABLE = new Set(['ui.row', 'ui.plan', 'ui.button', 'ui.toggle', 'ui.field', 'ui.select', 'ui.tabs', 'ui.payment']);

function piece(type, title, ai, props, height, draw) {
  const h = (p) => height(p, unit(p));
  const touch = TOUCHABLE.has(type);
  return {
    type, title, category: 'UI', ai,
    props: { ...props, ...COMMON, ...(touch ? TOUCH : {}) },
    // added from the menu: as wide in any frame as 340 px is in a 720 px one (plan C7)
    sized: { at: 720, props: ['width'] },
    bounds: (p) => ({ x: -p.width / 2, y: 0, w: p.width, h: h(p) }),
    path(p) { const s = new Path2D(); s.rect(-p.width / 2, 0, p.width, h(p)); return s; },
    render: {
      canvas2d(ctx, p, host) {
        if (!(p.width > 0)) return;
        const u = unit(p), H = h(p), c = palette(p);
        const hover = touch ? Math.min(1, Math.max(0, Number(p.hover) || 0)) : 0, press = touch ? Math.min(1, Math.max(0, Number(p.press) || 0)) : 0;
        ctx.save();
        ctx.translate(-p.width / 2, 0);
        // pressed, the piece sinks about its middle (3 % at most)
        if (press > 0) { ctx.translate(p.width / 2, H / 2); ctx.scale(1 - 0.03 * press, 1 - 0.03 * press); ctx.translate(-p.width / 2, -H / 2); }
        directed(draw, (p) => p.width / 2)(ctx, p, host, { u, w: p.width, h: H, c });
        // the pointer's tint over it, then the press's shade: the theme's ink, faint
        const tint = hover * 0.06 + press * 0.1;
        if (tint > 0.001) { ctx.save(); ctx.globalAlpha *= tint; rrect(ctx, 0, 0, p.width, H, Math.min(16 * u, H / 2)); ctx.fillStyle = press > hover ? c.text : p.accent; ctx.fill(); ctx.restore(); }
        ctx.restore();
      },
    },
  };
}

const text = (def, label, description) => ({ type: 'string', default: def, label, animatable: false, ...(description ? { description } : {}) });

const row = piece('ui.row', 'Row',
  { when: 'a to-do row with a checkbox, a setting, a list entry with a figure on its right', avoid: 'drawing rows by hand with rectangles and texts; more than six rows on one screen' },
  {
    text: text('Plan the launch', 'Text'),
    sub: text('', 'Second line', 'a smaller line under the text; empty: none'),
    done: { type: 'bool', default: false, label: 'Done', animatable: false, description: 'ticked, and its text dimmed' },
    trailing: text('', 'Trailing', 'a figure or a word at the right end'),
    check: { type: 'enum', default: 'box', options: ['none', 'box', 'circle'], label: 'Check', animatable: false },
  },
  (p, u) => (p.sub ? 64 : 52) * u,
  (ctx, p, host, { u, w, h, c }) => {
    card(ctx, c, w, h, 14 * u, u);
    const pad = 16 * u, r = 11 * u;
    let x = pad;
    if (p.check !== 'none') {
      const cx = x + r, cy = h / 2;
      if (p.check === 'circle') { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); } else rrect(ctx, cx - r, cy - r, r * 2, r * 2, 6 * u);
      if (p.done) { ctx.fillStyle = p.accent; ctx.fill(); tick(ctx, cx, cy, r, c.onAccent, 2.4 * u); }
      else { ctx.strokeStyle = c.edge; ctx.lineWidth = 2 * u; ctx.stroke(); }
      x += r * 2 + 12 * u;
    }
    const tail = p.trailing ? widthOf(ctx, p, host, p.trailing, 15 * u, 600) + 16 * u : 0;
    if (p.trailing) say(ctx, p, host, p.trailing, w - pad, h / 2, { size: 15 * u, weight: 600, color: c.sub, align: 'right', max: w * 0.4 });
    const max = w - x - pad - tail;
    const color = p.done ? c.sub : c.text;
    if (p.sub) {
      say(ctx, p, host, p.text, x, h / 2 - 10 * u, { size: 16 * u, weight: 600, color, max });
      say(ctx, p, host, p.sub, x, h / 2 + 12 * u, { size: 13 * u, color: c.sub, max });
    } else say(ctx, p, host, p.text, x, h / 2, { size: 16 * u, weight: 600, color, max });
  });

const planH = (p, u) => (20 + 22 + 58 + (p.features?.length ? 14 + p.features.length * 28 : 0) + 20) * u;
const plan = piece('ui.plan', 'Plan card',
  { when: 'a price or plan card: a name, a price and period, what it includes, an optional badge ("Popular") and one plan highlighted among several', avoid: 'more than three plans side by side; more than six features per plan' },
  {
    title: text('Pro', 'Title'),
    price: text('€12', 'Price'),
    period: text('/ month', 'Period'),
    features: { type: 'json', default: ['Unlimited projects', 'Priority export', 'Shared libraries'], label: 'Features', animatable: false, description: 'a list of short lines' },
    badge: text('', 'Badge', 'a pill at the top right; empty: none'),
    highlight: { type: 'bool', default: false, label: 'Highlight', animatable: false, description: 'the accent outlines the card and colours its name' },
  },
  planH,
  (ctx, p, host, { u, w, h, c }) => {
    card(ctx, c, w, h, 20 * u, u);
    if (p.highlight) { ctx.strokeStyle = p.accent; ctx.lineWidth = 2 * u; rrect(ctx, u, u, w - 2 * u, h - 2 * u, 19 * u); ctx.stroke(); }
    const pad = 20 * u;
    const badgeW = p.badge ? widthOf(ctx, p, host, p.badge, 12 * u, 700) + 20 * u : 0;
    say(ctx, p, host, p.title, pad, pad + 11 * u, { size: 17 * u, weight: 700, color: p.highlight ? p.accent : c.sub, max: w - pad * 2 - badgeW - 8 * u });
    if (p.badge) {
      rrect(ctx, w - pad - badgeW, pad - u, badgeW, 24 * u, 12 * u); ctx.fillStyle = p.accent; ctx.fill();
      say(ctx, p, host, p.badge, w - pad - badgeW / 2, pad + 11 * u, { size: 12 * u, weight: 700, color: c.onAccent, align: 'center' });
    }
    const py = pad + 22 * u + 29 * u, priceW = widthOf(ctx, p, host, p.price, 38 * u, 800);
    say(ctx, p, host, p.price, pad, py, { size: 38 * u, weight: 800, color: c.text, max: w - pad * 2 });
    if (p.period) say(ctx, p, host, p.period, pad + priceW + 6 * u, py + 8 * u, { size: 15 * u, color: c.sub, max: w - pad * 2 - priceW - 6 * u });
    const top = pad + 22 * u + 58 * u + 14 * u;
    (p.features ?? []).forEach((f, i) => {
      const cy = top + i * 28 * u + 14 * u;
      tick(ctx, pad + 8 * u, cy, 9 * u, p.accent, 2.2 * u);
      say(ctx, p, host, f, pad + 26 * u, cy, { size: 15 * u, color: c.text, max: w - pad * 2 - 26 * u });
    });
  });

const itemsOf = (p) => (Array.isArray(p.items) ? p.items : []).map((it) => ({ name: String(it?.name ?? ''), qty: Number(it?.qty) || 1, price: Number(it?.price) || 0 }));
/** the sum of the items, what is taken off it, and the total shown: the one given when there is one */
export function cartTotals(p) {
  const sum = itemsOf(p).reduce((n, it) => n + it.qty * it.price, 0);
  const off = Math.max(0, Number(p.discount) || 0);
  return { sum, off, total: p.total > 0 ? p.total : Math.max(0, sum - off) };
}
const cartH = (p, u) => (16 + itemsOf(p).length * 40 + 14 + (p.discount > 0 ? 32 : 0) + 48 + 8) * u;
const cart = piece('ui.cart', 'Cart',
  { when: 'a cart or an order summary: lines with a quantity and a price, a discount, a total that is the sum unless one is given', avoid: 'more than five lines; prices typed as text (the node formats them for the language)' },
  {
    items: { type: 'json', default: [{ name: 'Ceramic mug', qty: 2, price: 30 }, { name: 'Linen tote', qty: 1, price: 60 }], label: 'Items', animatable: false, description: '[{ name, qty, price }, …]' },
    currency: text('USD', 'Currency', 'the code: EUR, USD, GBP'),
    locale: text('en', 'Language', 'how the amounts are written: en, fr'),
    discount: { type: 'number', default: 0, min: 0, label: 'Discount', animatable: false, description: 'the amount taken off the sum' },
    total: { type: 'number', default: 0, min: 0, label: 'Total', description: '0: the sum less the discount; key it to count up' },
    totalLabel: text('Total', 'Total label'),
    discountLabel: text('Discount', 'Discount label'),
  },
  cartH,
  (ctx, p, host, { u, w, h, c }) => {
    card(ctx, c, w, h, 20 * u, u);
    const pad = 16 * u, money_ = (v) => money(v, p.currency, p.locale);
    const items = itemsOf(p), { off, total } = cartTotals(p);
    items.forEach((it, i) => {
      const cy = pad + i * 40 * u + 20 * u, line = money_(it.qty * it.price), lw = widthOf(ctx, p, host, line, 15 * u, 600);
      say(ctx, p, host, line, w - pad, cy, { size: 15 * u, weight: 600, color: c.text, align: 'right' });
      const qty = it.qty > 1 ? `  × ${it.qty}` : '', nameW = widthOf(ctx, p, host, it.name, 15 * u, 600);
      say(ctx, p, host, it.name, pad, cy, { size: 15 * u, weight: 600, color: c.text, max: w - pad * 2 - lw - 16 * u - (qty ? 36 * u : 0) });
      if (qty) say(ctx, p, host, qty, pad + Math.min(nameW, w - pad * 2 - lw - 52 * u), cy, { size: 14 * u, color: c.sub });
    });
    const line = pad + items.length * 40 * u + 7 * u;
    ctx.strokeStyle = c.line; ctx.lineWidth = Math.max(1, u);
    ctx.beginPath(); ctx.moveTo(pad, line); ctx.lineTo(w - pad, line); ctx.stroke();
    let y = line + 7 * u;
    if (off > 0) {
      say(ctx, p, host, p.discountLabel, pad, y + 16 * u, { size: 14 * u, color: c.sub });
      say(ctx, p, host, `-${money_(off)}`, w - pad, y + 16 * u, { size: 14 * u, weight: 600, color: c.success, align: 'right' });
      y += 32 * u;
    }
    say(ctx, p, host, p.totalLabel, pad, y + 24 * u, { size: 16 * u, weight: 700, color: c.text });
    say(ctx, p, host, money_(total), w - pad, y + 24 * u, { size: 22 * u, weight: 800, color: p.accent, align: 'right' });
  });

const ringD = (p) => p.width * 0.6;
const ring = piece('ui.ring', 'Ring',
  { when: 'a level, a score or a goal as a ring that fills: a value from 0 to 1, a figure in the middle, a caption under it', avoid: 'several rings at once with no figure in them; a ring that fills to a value nobody reads' },
  {
    value: { type: 'number', default: 0.72, min: 0, max: 1, step: 0.01, label: 'Value', description: '0 to 1: key it to fill the ring' },
    label: text('Daily goal', 'Label', 'the caption under the ring'),
    centre: text('', 'Centre', 'the figure in the middle; empty: the value in percent'),
  },
  (p, u) => ringD(p) + 8 * u + (p.label ? 34 * u : 0),
  (ctx, p, host, { u, w, c }) => {
    const d = ringD(p), cx = w / 2, cy = d / 2 + 4 * u, line = d * 0.11, r = d / 2 - line / 2;
    const v = Math.min(1, Math.max(0, Number(p.value) || 0));
    ctx.lineWidth = line; ctx.lineCap = 'round';
    ctx.strokeStyle = c.track; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    if (v > 0.001) { ctx.strokeStyle = p.accent; ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * v); ctx.stroke(); }
    say(ctx, p, host, p.centre || `${Math.round(v * 100)}%`, cx, cy, { size: d * 0.24, weight: 800, color: c.text, align: 'center', max: d * 0.7 });
    if (p.label) say(ctx, p, host, p.label, cx, d + 8 * u + 14 * u, { size: 15 * u, weight: 500, color: c.sub, align: 'center', max: w });
  });

const bar = piece('ui.bar', 'Bar',
  { when: 'a progress or an XP bar: a label, a figure at the right, a track that fills', avoid: 'a bar without a label; a fill that does not start from zero' },
  {
    value: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: 'Value', description: '0 to 1: key it to fill the bar' },
    label: text('Level 4', 'Label'),
    trailing: text('240 / 400 XP', 'Trailing', 'a figure at the right end'),
  },
  (p, u) => 44 * u,
  (ctx, p, host, { u, w, c }) => {
    const tail = p.trailing ? widthOf(ctx, p, host, p.trailing, 14 * u, 600) + 12 * u : 0;
    say(ctx, p, host, p.label, 0, 10 * u, { size: 15 * u, weight: 700, color: c.text, max: w - tail });
    if (p.trailing) say(ctx, p, host, p.trailing, w, 10 * u, { size: 14 * u, weight: 600, color: c.sub, align: 'right', max: w * 0.5 });
    const y = 26 * u, h = 10 * u, v = Math.min(1, Math.max(0, Number(p.value) || 0));
    rrect(ctx, 0, y, w, h, h / 2); ctx.fillStyle = c.track; ctx.fill();
    if (v > 0.001) { rrect(ctx, 0, y, Math.max(h, w * v), h, h / 2); ctx.fillStyle = p.accent; ctx.fill(); }
  });

const TONES = { accent: (p) => p.accent, neutral: (_p, c) => c.sub, success: (_p, c) => c.success, warning: (_p, c) => c.warning };
const badge = piece('ui.badge', 'Badge',
  { when: 'a small status or count: new, paid, 3 left, beta', avoid: 'a badge on every row; a long sentence in a badge' },
  {
    text: text('New', 'Text'),
    tone: { type: 'enum', default: 'accent', options: ['accent', 'neutral', 'success', 'warning'], label: 'Tone', animatable: false },
  },
  (p, u) => 28 * u,
  (ctx, p, host, { u, w, h, c }) => {
    const color = (TONES[p.tone] ?? TONES.accent)(p, c), bw = Math.min(w, widthOf(ctx, p, host, p.text, 13 * u, 700) + 22 * u);
    ctx.save(); ctx.globalAlpha = 0.14 * (ctx.globalAlpha ?? 1); rrect(ctx, 0, 0, bw, h, h / 2); ctx.fillStyle = color; ctx.fill(); ctx.restore();
    say(ctx, p, host, p.text, bw / 2, h / 2, { size: 13 * u, weight: 700, color, align: 'center', max: bw });
  });

/** a handful of Lucide glyphs (ISC) on the 24 grid, in the Icons pack's contour format: a pack cannot read another pack's data, so the toast carries the few it needs */
const GLYPHS = {
  'circle-check': [{v:[[22,12],[12,22],[2,12],[12,2]],closed:true,i:[[0,-5.52],[5.52,0],[0,5.52],[-5.52,0]],o:[[0,5.52],[-5.52,0],[0,-5.52],[5.52,0]]},{v:[[16,9],[10.5,14.5],[8,12]],closed:false}],
  'circle-x': [{v:[[22,12],[12,22],[2,12],[12,2]],closed:true,i:[[0,-5.52],[5.52,0],[0,5.52],[-5.52,0]],o:[[0,5.52],[-5.52,0],[0,-5.52],[5.52,0]]},{v:[[15,9],[9,15]],closed:false},{v:[[9,9],[15,15]],closed:false}],
  'circle-alert': [{v:[[22,12],[12,22],[2,12],[12,2]],closed:true,i:[[0,-5.52],[5.52,0],[0,5.52],[-5.52,0]],o:[[0,5.52],[-5.52,0],[0,-5.52],[5.52,0]]},{v:[[12,8],[12,12]],closed:false},{v:[[12,16],[12.01,16]],closed:false}],
  'info': [{v:[[22,12],[12,22],[2,12],[12,2]],closed:true,i:[[0,-5.52],[5.52,0],[0,5.52],[-5.52,0]],o:[[0,5.52],[-5.52,0],[0,-5.52],[5.52,0]]},{v:[[12,16],[12,12]],closed:false},{v:[[12,8],[12.01,8]],closed:false}],
  'triangle-alert': [{v:[[21.73,18],[13.73,4],[11.99,2.99],[10.25,4],[2.25,18],[2.25,20.01],[4,21],[20,21],[21.73,20],[21.73,18]],closed:false,i:[[0,0],[0,0],[0.72,0],[0.36,-0.63],[0,0],[-0.36,-0.62],[-0.72,0.01],[0,0],[-0.36,0.62],[0.36,0.62]],o:[[0,0],[-0.35,-0.63],[-0.72,0],[0,0],[-0.36,0.62],[0.36,0.62],[0,0],[0.71,0],[0.36,-0.62],[0,0]]},{v:[[12,9],[12,13]],closed:false},{v:[[12,17],[12.01,17]],closed:false}],
  'bell': [{v:[[10.27,21],[12,22],[13.73,21]],closed:false,i:[[0,0],[-0.71,0],[-0.36,0.62]],o:[[0.36,0.62],[0.71,0],[0,0]]},{v:[[3.26,15.33],[3.09,16.4],[4,17],[20,17],[20.92,16.41],[20.74,15.33],[18,8],[12,2],[6,8],[3.26,15.33]],closed:false,i:[[0,0],[-0.16,-0.36],[-0.4,0],[0,0],[-0.16,0.36],[0.27,0.29],[0,4.5],[3.31,0],[0,-3.31],[1.33,-1.37]],o:[[-0.27,0.29],[0.16,0.36],[0,0],[0.4,0],[0.16,-0.36],[-1.33,-1.37],[0,-3.31],[-3.31,0],[0,4.5],[0,0]]}],
  'mail': [{v:[[22,7],[13.01,12.73],[11,12.73],[2,7]],closed:false,i:[[0,0],[0,0],[0.62,0.36],[0,0]],o:[[0,0],[-0.62,0.36],[0,0],[0,0]]},{v:[[4,4],[20,4],[22,6],[22,18],[20,20],[4,20],[2,18],[2,6]],closed:true,i:[[-1.1,0],[0,0],[0,-1.1],[0,0],[1.1,0],[0,0],[0,1.1],[0,0]],o:[[0,0],[1.1,0],[0,0],[0,1.1],[0,0],[-1.1,0],[0,0],[0,-1.1]]}],
  'star': [{v:[[11.53,2.3],[12,2],[12.48,2.3],[14.79,6.97],[16.38,8.13],[21.55,8.89],[21.97,9.25],[21.84,9.79],[18.1,13.43],[17.49,15.31],[18.38,20.45],[18.17,20.97],[17.6,21.01],[12.99,18.58],[11.01,18.58],[6.4,21.01],[5.84,20.97],[5.63,20.45],[6.51,15.31],[5.9,13.43],[2.16,9.8],[2.02,9.25],[2.45,8.89],[7.62,8.13],[9.22,6.97]],closed:true,i:[[0,0],[-0.2,0],[-0.09,-0.18],[0,0],[-0.69,-0.1],[0,0],[-0.06,-0.19],[0.14,-0.14],[0,0],[-0.12,-0.69],[0,0],[0.16,-0.12],[0.18,0.1],[0,0],[0.62,-0.32],[0,0],[0.16,0.12],[-0.04,0.2],[0,0],[0.5,0.49],[0,0],[-0.06,0.19],[-0.2,0.03],[0,0],[-0.31,0.63]],o:[[0.09,-0.18],[0.2,0],[0,0],[0.31,0.63],[0,0],[0.2,0.03],[0.06,0.19],[0,0],[-0.5,0.49],[0,0],[0.04,0.2],[-0.16,0.12],[0,0],[-0.62,-0.32],[0,0],[-0.18,0.1],[-0.16,-0.12],[0,0],[0.12,-0.69],[0,0],[-0.15,-0.14],[0.06,-0.19],[0,0],[0.69,-0.1],[0,0]]}],
  'heart': [{v:[[2,9.5],[5.53,4.36],[11.59,5.82],[12,6],[12.41,5.82],[18.48,4.35],[22,9.5],[19,15],[13.51,20.31],[12.01,21],[10.51,20.33],[5,15],[2,9.5]],closed:false,i:[[0,0],[-2.13,0.82],[-1.52,-1.69],[-0.15,0],[-0.11,0.11],[-2.13,-0.82],[0.01,-2.28],[1.5,-1.5],[0,0],[0.57,0],[0.38,0.43],[0,0],[0,2.3]],o:[[0,-2.28],[2.13,-0.81],[0.11,0.11],[0.16,0],[1.52,-1.71],[2.13,0.82],[0,2.29],[0,0],[-0.38,0.43],[-0.57,0],[0,0],[-1.5,-1.5],[0,0]]}],
  'lock': [{v:[[5,11],[19,11],[21,13],[21,20],[19,22],[5,22],[3,20],[3,13]],closed:true,i:[[-1.1,0],[0,0],[0,-1.1],[0,0],[1.1,0],[0,0],[0,1.1],[0,0]],o:[[0,0],[1.1,0],[0,0],[0,1.1],[0,0],[-1.1,0],[0,0],[0,-1.1]]},{v:[[7,11],[7,7],[12,2],[17,7],[17,11]],closed:false,i:[[0,0],[0,0],[-2.76,0],[0,-2.76],[0,0]],o:[[0,0],[0,-2.76],[2.76,0],[0,0],[0,0]]}],
  'zap': [{v:[[15.91,4],[15.3,2.23],[13.44,2.44],[4.44,11.44],[4.11,13.07],[5.5,14],[9.5,14],[9.91,14.21],[9.97,14.67],[8.09,20],[8.7,21.77],[10.56,21.56],[19.56,12.56],[19.89,10.93],[18.5,10],[14.5,10],[14.09,9.79],[14.03,9.33]],closed:true,i:[[0,0],[0.59,0.37],[0.5,-0.49],[0,0],[-0.23,-0.56],[-0.61,0],[0,0],[-0.09,-0.13],[0.05,-0.15],[0,0],[-0.59,-0.37],[-0.49,0.5],[0,0],[0.23,0.56],[0.61,0],[0,0],[0.09,0.13],[-0.05,0.15]],o:[[0.23,-0.66],[-0.59,-0.37],[0,0],[-0.43,0.43],[0.23,0.56],[0,0],[0.16,0],[0.09,0.13],[0,0],[-0.23,0.66],[0.59,0.37],[0,0],[0.43,-0.43],[-0.23,-0.56],[0,0],[-0.16,0],[-0.09,-0.13],[0,0]]}],
};

function traceContour(ctx, c) {
  const n = c.v.length;
  ctx.moveTo(c.v[0][0], c.v[0][1]);
  const to = (k, j) => {
    const a = c.v[k], b = c.v[j], oa = c.o?.[k] ?? [0, 0], ib = c.i?.[j] ?? [0, 0];
    if (!oa[0] && !oa[1] && !ib[0] && !ib[1]) ctx.lineTo(b[0], b[1]);
    else ctx.bezierCurveTo(a[0] + oa[0], a[1] + oa[1], b[0] + ib[0], b[1] + ib[1], b[0], b[1]);
  };
  for (let k = 1; k < n; k++) to(k - 1, k);
  if (c.closed) { to(n - 1, 0); ctx.closePath(); }
}

const toast = piece('ui.toast', 'Toast',
  { when: 'a notification that slides in over a screen: an icon, a title, one line of text', avoid: 'a toast that stays more than three seconds; two toasts at once' },
  {
    icon: { type: 'enum', default: 'circle-check', options: [...Object.keys(GLYPHS), 'dot'], label: 'Icon', animatable: false, description: 'a Lucide icon among a few; the Icons pack draws any other as a layer beside the toast' },
    title: text('Payment received', 'Title'),
    text: text('Your order is on its way.', 'Text', 'one line under the title; empty: none'),
  },
  (p, u) => (p.text ? 72 : 56) * u,
  (ctx, p, host, { u, w, h, c }) => {
    ctx.save(); ctx.shadowColor = c.shadow; ctx.shadowBlur = 18 * u; ctx.shadowOffsetY = 6 * u;
    rrect(ctx, 0, 0, w, h, 18 * u); ctx.fillStyle = c.surface; ctx.fill(); ctx.restore();
    ctx.strokeStyle = c.line; ctx.lineWidth = Math.max(1, u); rrect(ctx, 0, 0, w, h, 18 * u); ctx.stroke();
    const pad = 14 * u, d = 36 * u, cx = pad + d / 2, cy = h / 2;
    ctx.save(); ctx.globalAlpha = 0.14 * (ctx.globalAlpha ?? 1); ctx.beginPath(); ctx.arc(cx, cy, d / 2, 0, Math.PI * 2); ctx.fillStyle = p.accent; ctx.fill(); ctx.restore();
    const glyph = GLYPHS[p.icon];
    if (glyph) {
      ctx.save(); ctx.translate(cx, cy); ctx.scale((d * 0.5) / 24, (d * 0.5) / 24); ctx.translate(-12, -12);
      ctx.strokeStyle = p.accent; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); for (const contour of glyph) traceContour(ctx, contour); ctx.stroke();
      ctx.restore();
    } else { ctx.beginPath(); ctx.arc(cx, cy, d * 0.14, 0, Math.PI * 2); ctx.fillStyle = p.accent; ctx.fill(); }
    const x = pad + d + 12 * u, max = w - x - pad;
    if (p.text) {
      say(ctx, p, host, p.title, x, cy - 12 * u, { size: 16 * u, weight: 700, color: c.text, max });
      say(ctx, p, host, p.text, x, cy + 12 * u, { size: 14 * u, color: c.sub, max });
    } else say(ctx, p, host, p.title, x, cy, { size: 16 * u, weight: 700, color: c.text, max });
  });

const toggle = piece('ui.toggle', 'Toggle',
  { when: 'a setting with a switch: a label and a switch that slides from off to on', avoid: 'a switch without a label' },
  {
    on: { type: 'number', default: 1, min: 0, max: 1, step: 0.01, label: 'On', description: '0: off, 1: on; key it from 0 to 1 for the switch to slide' },
    label: text('Notifications', 'Label'),
  },
  (p, u) => 56 * u,
  (ctx, p, host, { u, w, h, c }) => {
    card(ctx, c, w, h, 14 * u, u);
    const pad = 16 * u, tw = 52 * u, th = 30 * u, x = w - pad - tw, y = (h - th) / 2, k = Math.min(1, Math.max(0, Number(p.on) || 0));
    say(ctx, p, host, p.label, pad, h / 2, { size: 16 * u, weight: 600, color: c.text, max: x - pad * 2 });
    drawSwitch(ctx, x, y, tw, th, k, c, p.accent, u);
  });

/** a switch, `k` from off (0) to on (1): the track tinted by the accent as the knob slides */
function drawSwitch(ctx, x, y, tw, th, k, c, accent, u) {
  rrect(ctx, x, y, tw, th, th / 2); ctx.fillStyle = c.track; ctx.fill();
  if (k > 0.001) { ctx.save(); ctx.globalAlpha = k * (ctx.globalAlpha ?? 1); rrect(ctx, x, y, tw, th, th / 2); ctx.fillStyle = accent; ctx.fill(); ctx.restore(); }
  const kr = (th - 6 * u) / 2;
  ctx.save(); ctx.shadowColor = c.shadow; ctx.shadowBlur = 4 * u; ctx.shadowOffsetY = u;
  ctx.beginPath(); ctx.arc(x + 3 * u + kr + k * (tw - 6 * u - kr * 2), y + th / 2, kr, 0, Math.PI * 2); ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.restore();
}

const button = piece('ui.button', 'Button',
  { when: 'a call to action or a form button in one of its states: idle, hover, pressed, disabled, loading', avoid: 'two primary buttons on one screen' },
  {
    label: text('Continue', 'Label'),
    state: { type: 'enum', default: 'idle', options: ['idle', 'hover', 'pressed', 'disabled', 'loading', 'success', 'error'], label: 'State', animatable: false },
    kind: { type: 'enum', default: 'primary', options: ['primary', 'secondary', 'ghost'], label: 'Kind', animatable: false },
    doneLabel: text('', 'Result label', 'the label in the success or error state; empty: the label'),
    phase: { type: 'number', default: 0, min: 0, max: 3, step: 0.001, label: 'Phase', description: 'one number for the whole round: 0 the label, 1 loading, 2 to 3 the result arriving (success, or error with a shake); key it 0 → 1 → 2 → 3' },
    outcome: { type: 'enum', default: 'success', options: ['success', 'error'], label: 'Outcome', animatable: false, description: 'what the phase ends on' },
  },
  (p, u) => 52 * u,
  (ctx, p, host, { u, w, h, c }) => {
    // the phase, keyed, picks the state: the label, then loading, then the outcome (the error shakes as it lands)
    const phase = Math.min(3, Math.max(0, Number(p.phase) || 0));
    if (phase > 0) {
      const state = phase < 1 ? (p.state === 'idle' ? 'idle' : p.state) : phase < 2 ? 'loading' : p.outcome === 'error' ? 'error' : 'success';
      const shake = state === 'error' ? Math.sin((phase - 2) * Math.PI * 6) * (1 - (phase - 2)) * 8 * u : 0;
      ctx.save(); ctx.translate(shake, 0);
      if (phase >= 2) { const pop = 1 + 0.06 * Math.sin(Math.min(1, phase - 2) * Math.PI); ctx.translate(w / 2, h / 2); ctx.scale(pop, pop); ctx.translate(-w / 2, -h / 2); }
      this_button(ctx, { ...p, state, phase: 0 }, host, { u, w, h, c });
      ctx.restore();
      return;
    }
    this_button(ctx, p, host, { u, w, h, c });
  });

/** a button drawn in one state (the button piece's own drawing, called again by its phase) */
function this_button(ctx, p, host, { u, w, h, c }) {
    ctx.save();
    if (p.state === 'pressed') { ctx.translate(w / 2, h / 2); ctx.scale(0.97, 0.97); ctx.translate(-w / 2, -h / 2); }
    if (p.state === 'disabled') ctx.globalAlpha *= 0.4;
    // success and error (plan P11.1): the button takes the state's colour and its mark beside the label
    const result = p.state === 'success' ? c.success : p.state === 'error' ? c.danger : null;
    const primary = p.kind === 'primary', ghost = p.kind === 'ghost', ink = result ? (primary ? c.onAccent : result) : primary ? c.onAccent : ghost ? p.accent : c.text;
    rrect(ctx, 0, 0, w, h, 14 * u);
    if (result && primary) { ctx.fillStyle = result; ctx.fill(); }
    else if (result) { ctx.strokeStyle = result; ctx.lineWidth = 2 * u; ctx.stroke(); }
    else if (primary) { ctx.fillStyle = p.accent; ctx.fill(); }
    else if (!ghost) { ctx.fillStyle = c.surface; ctx.fill(); ctx.strokeStyle = c.edge; ctx.lineWidth = Math.max(1, u); ctx.stroke(); }
    if (p.state === 'hover' || p.state === 'pressed') {
      ctx.save(); ctx.globalAlpha *= p.state === 'pressed' ? 0.16 : 0.08; rrect(ctx, 0, 0, w, h, 14 * u); ctx.fillStyle = primary ? '#000000' : p.accent; ctx.fill(); ctx.restore();
    }
    if (p.state === 'loading') {
      const a = (host.t ?? 0) * Math.PI * 2 * 1.2;
      ctx.strokeStyle = ink; ctx.lineWidth = 2.5 * u; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(w / 2, h / 2, 9 * u, a, a + Math.PI * 1.4); ctx.stroke();
    } else if (result) {
      const label = p.doneLabel || p.label, lw = widthOf(ctx, p, host, label, 16 * u, 700), mark = 18 * u, x0 = w / 2 - (lw + mark + 8 * u) / 2;
      glyph(ctx, p.state === 'success' ? 'check' : 'x', x0 + mark / 2, h / 2, mark, ink, 2.6 * u);
      say(ctx, p, host, label, x0 + mark + 8 * u, h / 2, { size: 16 * u, weight: 700, color: ink, max: w - 24 * u - mark });
    } else say(ctx, p, host, p.label, w / 2, h / 2, { size: 16 * u, weight: 700, color: ink, align: 'center', max: w - 24 * u });
    ctx.restore();
}

// ── forms (plan P11.1) ───────────────────────────────────────

/** a small mark drawn with strokes, centred on (cx, cy), `d` across: a tick, a cross, a chevron down, a magnifier */
function glyph(ctx, kind, cx, cy, d, color, width) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  const r = d / 2;
  if (kind === 'check') { ctx.moveTo(cx - r * 0.75, cy + r * 0.02); ctx.lineTo(cx - r * 0.2, cy + r * 0.55); ctx.lineTo(cx + r * 0.8, cy - r * 0.5); }
  else if (kind === 'x') { ctx.moveTo(cx - r * 0.6, cy - r * 0.6); ctx.lineTo(cx + r * 0.6, cy + r * 0.6); ctx.moveTo(cx + r * 0.6, cy - r * 0.6); ctx.lineTo(cx - r * 0.6, cy + r * 0.6); }
  else if (kind === 'chevron') { ctx.moveTo(cx - r * 0.55, cy - r * 0.25); ctx.lineTo(cx, cy + r * 0.3); ctx.lineTo(cx + r * 0.55, cy - r * 0.25); }
  else if (kind === 'search') { ctx.arc(cx - r * 0.15, cy - r * 0.15, r * 0.55, 0, Math.PI * 2); ctx.moveTo(cx + r * 0.25, cy + r * 0.25); ctx.lineTo(cx + r * 0.7, cy + r * 0.7); }
  ctx.stroke();
  ctx.restore();
}

/** the part of a text typed so far: `typed` from 0 (nothing) to 1 (all of it), letter by letter */
export const typedOf = (value, typed) => { const s = [...String(value ?? '')], k = Math.round(s.length * Math.min(1, Math.max(0, Number(typed ?? 1)))); return s.slice(0, k).join(''); };

const FIELD_STATES = ['idle', 'focus', 'error', 'success', 'disabled'];
/** the colour of a field's border in its state */
const fieldEdge = (p, c) => (p.state === 'error' ? c.danger : p.state === 'success' ? c.success : p.state === 'focus' ? p.accent : c.edge);
/** the box a form piece draws its value in, its label above and its message under */
function fieldBox(ctx, p, host, { u, w, c }, y) {
  const bh = 48 * u;
  rrect(ctx, 0, y, w, bh, 12 * u);
  ctx.fillStyle = c.surface; ctx.fill();
  ctx.strokeStyle = fieldEdge(p, c); ctx.lineWidth = (p.state === 'idle' || p.state === 'disabled' ? 1 : 2) * u; ctx.stroke();
  return bh;
}
const fieldTop = (p, u) => (p.label ? 24 * u : 0);
const fieldH = (p, u) => fieldTop(p, u) + 48 * u + (p.message ? 24 * u : 0);

const field = piece('ui.field', 'Field',
  { when: 'a form field filling in: its label, the text typed letter by letter (key the typing from 0 to 1), its caret while focused, a message under it in red for an error or green for a success', avoid: 'a password shown in clear (set it hidden); several fields typing at once' },
  {
    label: text('Email', 'Label', 'the label above the box; empty: none'),
    value: text('ada@example.com', 'Value', 'what is typed in it'),
    placeholder: text('you@example.com', 'Placeholder', 'shown while nothing is typed'),
    typed: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Typed', description: 'how much of the value is typed: key it from 0 to 1' },
    state: { type: 'enum', default: 'idle', options: FIELD_STATES, label: 'State', animatable: false, description: 'focus shows the caret and the accent border; error and success colour the border and the message' },
    message: text('', 'Message', 'a line under the box: a hint, an error or a confirmation; empty: none'),
    hidden: { type: 'bool', default: false, label: 'Hidden', animatable: false, description: 'a password: dots in place of the letters' },
    shake: { type: 'number', default: 0, min: 0, max: 1, step: 0.001, label: 'Shake', description: 'an error\'s shake, 0 to 1: key it from 0 to 1 as the error comes' },
  },
  fieldH,
  (ctx, p, host, { u, w, h, c }) => {
    if (p.state === 'disabled') ctx.globalAlpha *= 0.5;
    const shake = Math.min(1, Math.max(0, Number(p.shake) || 0));
    if (shake > 0 && shake < 1) ctx.translate(Math.sin(shake * Math.PI * 6) * (1 - shake) * 8 * u, 0);
    const top = fieldTop(p, u), pad = 14 * u;
    if (p.label) say(ctx, p, host, p.label, 0, 10 * u, { size: 14 * u, weight: 600, color: c.text, max: w });
    const bh = fieldBox(ctx, p, host, { u, w, c }, top), cy = top + bh / 2;
    const shown = typedOf(p.value, p.typed), letters = p.hidden ? '•'.repeat([...shown].length) : shown;
    const mark = p.state === 'success' || p.state === 'error' ? 20 * u : 0;
    if (letters) say(ctx, p, host, letters, pad, cy, { size: 16 * u, weight: 500, color: c.text, max: w - pad * 2 - mark });
    else if (p.placeholder) say(ctx, p, host, p.placeholder, pad, cy, { size: 16 * u, color: c.sub, max: w - pad * 2 - mark });
    // the caret after the last letter, blinking twice a second while focused
    if (p.state === 'focus' && Math.floor((host?.t ?? 0) * 2) % 2 === 0) {
      const x = pad + Math.min(w - pad * 2, letters ? widthOf(ctx, p, host, letters, 16 * u, 500) : 0) + 2 * u;
      ctx.fillStyle = p.accent; ctx.fillRect(x, cy - 11 * u, 2 * u, 22 * u);
    }
    if (mark) glyph(ctx, p.state === 'success' ? 'check' : 'x', w - pad - mark / 2, cy, mark * 0.8, fieldEdge(p, c), 2.4 * u);
    if (p.message) say(ctx, p, host, p.message, 0, top + bh + 13 * u, { size: 13 * u, weight: 500, color: p.state === 'error' ? c.danger : p.state === 'success' ? c.success : c.sub, max: w });
  });

const optionsOf = (p) => (Array.isArray(p.options) ? p.options : []).map((o) => String(o ?? ''));
const select = piece('ui.select', 'Select',
  { when: 'a drop-down list opening over the screen: its label, the value chosen, the list unfolding (key the opening from 0 to 1) with the pointer moving down it (key the highlight)', avoid: 'a list longer than six options; a drop-down with pieces drawn over it (put it last, or above empty space)' },
  {
    label: text('Country', 'Label', 'the label above the box; empty: none'),
    value: text('France', 'Value', 'the option shown in the box'),
    options: { type: 'json', default: ['Benin', 'Canada', 'France', 'Japan'], label: 'Options', animatable: false, description: 'the list it opens' },
    open: { type: 'number', default: 0, min: 0, max: 1, step: 0.001, label: 'Open', description: '0: closed, 1: the list shown in full; key it to unfold' },
    highlight: { type: 'number', default: -1, min: -1, step: 0.001, label: 'Highlight', description: 'the option under the pointer, from 0; between two, the band slides; -1: none' },
    state: { type: 'enum', default: 'idle', options: FIELD_STATES, label: 'State', animatable: false },
    message: text('', 'Message', 'a line under the box; empty: none'),
  },
  fieldH,
  (ctx, p, host, { u, w, c }) => {
    if (p.state === 'disabled') ctx.globalAlpha *= 0.5;
    const top = fieldTop(p, u), pad = 14 * u, open = Math.min(1, Math.max(0, Number(p.open) || 0));
    if (p.label) say(ctx, p, host, p.label, 0, 10 * u, { size: 14 * u, weight: 600, color: c.text, max: w });
    const bh = fieldBox(ctx, { ...p, state: open > 0 ? 'focus' : p.state }, host, { u, w, c }, top), cy = top + bh / 2;
    say(ctx, p, host, p.value, pad, cy, { size: 16 * u, weight: 500, color: c.text, max: w - pad * 2 - 24 * u });
    // the chevron turns as the list opens
    ctx.save(); ctx.translate(w - pad - 8 * u, cy); ctx.rotate(Math.PI * open); glyph(ctx, 'chevron', 0, 0, 16 * u, c.sub, 2 * u); ctx.restore();
    if (p.message && open <= 0) say(ctx, p, host, p.message, 0, top + bh + 13 * u, { size: 13 * u, color: p.state === 'error' ? c.danger : c.sub, max: w });
    if (open <= 0) return;
    // the list under the box, unfolding from its top, clipped as it grows
    const opts = optionsOf(p), rowH = 44 * u, full = opts.length * rowH + 12 * u, y0 = top + bh + 6 * u, shown = full * (1 - Math.pow(1 - open, 3));
    ctx.save();
    ctx.shadowColor = c.shadow; ctx.shadowBlur = 16 * u; ctx.shadowOffsetY = 6 * u;
    rrect(ctx, 0, y0, w, shown, 12 * u); ctx.fillStyle = c.surface; ctx.fill();
    ctx.restore();
    ctx.save();
    rrect(ctx, 0, y0, w, shown, 12 * u); ctx.clip();
    ctx.strokeStyle = c.line; ctx.lineWidth = Math.max(1, u); ctx.stroke();
    const hi = Number(p.highlight);
    if (hi >= 0 && hi <= opts.length - 1) { ctx.save(); ctx.globalAlpha *= 0.12; ctx.fillStyle = p.accent; rrect(ctx, 6 * u, y0 + 6 * u + hi * rowH, w - 12 * u, rowH, 8 * u); ctx.fill(); ctx.restore(); }
    opts.forEach((o, i) => {
      const ry = y0 + 6 * u + i * rowH + rowH / 2, chosen = o === p.value;
      say(ctx, p, host, o, pad, ry, { size: 15 * u, weight: chosen ? 700 : 500, color: chosen ? p.accent : c.text, max: w - pad * 2 - 20 * u });
      if (chosen) glyph(ctx, 'check', w - pad - 8 * u, ry, 14 * u, p.accent, 2.2 * u);
    });
    ctx.restore();
  });

const resultsOf = (p) => (Array.isArray(p.results) ? p.results : []).map((o) => String(o ?? ''));
const searchH = (p, u) => 48 * u + (resultsOf(p).length ? 8 * u + resultsOf(p).length * 44 * u + 8 * u : 0);
const search = piece('ui.search', 'Search',
  { when: 'a search bar and its results: the query typed letter by letter (key the typing), then its results appearing one under the other with the typed part in bold', avoid: 'more than five results; results that do not contain the query' },
  {
    query: text('lin', 'Query', 'what is typed'),
    placeholder: text('Search', 'Placeholder'),
    typed: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Typed', description: 'how much of the query is typed: key it from 0 to 1; the results come once it is all typed' },
    results: { type: 'json', default: ['Linen tote', 'Linen shirt', 'Lindt chocolate'], label: 'Results', animatable: false, description: 'the lines under the bar' },
    shown: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Results shown', description: 'how many of the results are in: key it to bring them one by one' },
  },
  searchH,
  (ctx, p, host, { u, w, c }) => {
    const pad = 14 * u, bh = 48 * u;
    rrect(ctx, 0, 0, w, bh, bh / 2); ctx.fillStyle = c.surface; ctx.fill();
    ctx.strokeStyle = (Number(p.typed) ?? 1) > 0 ? p.accent : c.edge; ctx.lineWidth = 2 * u; ctx.stroke();
    glyph(ctx, 'search', pad + 10 * u, bh / 2, 20 * u, c.sub, 2.2 * u);
    const q = typedOf(p.query, p.typed), x = pad + 30 * u;
    if (q) say(ctx, p, host, q, x, bh / 2, { size: 16 * u, weight: 500, color: c.text, max: w - x - pad });
    else say(ctx, p, host, p.placeholder, x, bh / 2, { size: 16 * u, color: c.sub, max: w - x - pad });
    const full = [...String(p.query ?? '')].length === [...q].length;
    const list = resultsOf(p), k = full ? Math.min(1, Math.max(0, Number(p.shown ?? 1))) * list.length : 0;
    if (!list.length || k <= 0) return;
    const y0 = bh + 8 * u, rowH = 44 * u;
    const n = Math.ceil(k);
    ctx.save(); ctx.globalAlpha *= Math.min(1, k * 2);
    rrect(ctx, 0, y0, w, n * rowH + 8 * u, 14 * u); ctx.fillStyle = c.surface; ctx.fill(); ctx.strokeStyle = c.line; ctx.lineWidth = Math.max(1, u); ctx.stroke();
    ctx.restore();
    list.slice(0, n).forEach((r, i) => {
      const ry = y0 + 4 * u + i * rowH + rowH / 2, alpha = Math.min(1, k - i);
      ctx.save(); ctx.globalAlpha *= alpha;
      glyph(ctx, 'search', pad + 8 * u, ry, 14 * u, c.sub, 1.8 * u);
      // the query's letters in bold where the result starts with them, the rest in the regular weight
      const at = r.toLowerCase().indexOf(String(p.query ?? '').toLowerCase()), qn = [...String(p.query ?? '')].length;
      let xx = pad + 26 * u;
      const parts = at >= 0 && qn ? [[r.slice(0, at), 500], [r.slice(at, at + qn), 800], [r.slice(at + qn), 500]] : [[r, 500]];
      for (const [t, wt] of parts) { if (!t) continue; say(ctx, p, host, t, xx, ry, { size: 15 * u, weight: wt, color: c.text, max: w - xx - pad }); xx += widthOf(ctx, p, host, t, 15 * u, wt); }
      ctx.restore();
    });
  });

const tableH = (p, u) => (8 + (p.header?.length ? 30 : 0) + (p.rows?.length ?? 0) * 56 + 8) * u;
/** the picture of an image asset of the document, null for anything else: the host throws for an id it does not hold, and an avatar is as often initials */
function imageOf(host, id) {
  if (!id) return null;
  try { return host.assetInfo(id)?.type === 'image' ? host.asset(id) : null; } catch { return null; }
}
const initialsOf = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const table = piece('ui.table', 'Table',
  { when: 'a list of people or items with an avatar, a name and a figure: a team, a leaderboard, transactions', avoid: 'more than five rows on a phone; more than three columns' },
  {
    header: { type: 'json', default: ['Member', 'Points'], label: 'Header', animatable: false, description: 'the column titles: the first at the left, the last at the right, one between them centred' },
    rows: { type: 'json', default: [{ avatar: 'AL', name: 'Alice Lemaire', value: '1 240', sub: 'Design' }, { avatar: 'MB', name: 'Marc Bellon', value: '980', sub: 'Product' }, { avatar: 'SK', name: 'Sana Khoury', value: '860', sub: 'Growth' }], label: 'Rows', animatable: false, description: '[{ avatar (initials or an image asset), name, value, sub? }, …]' },
  },
  tableH,
  (ctx, p, host, { u, w, h, c }) => {
    card(ctx, c, w, h, 20 * u, u);
    const pad = 16 * u, head = p.header ?? [];
    let y = 8 * u;
    if (head.length) {
      const cy = y + 15 * u, opts = { size: 12 * u, weight: 600, color: c.sub };
      say(ctx, p, host, head[0], pad, cy, opts);
      if (head.length > 2) say(ctx, p, host, head[1], w / 2, cy, { ...opts, align: 'center' });
      if (head.length > 1) say(ctx, p, host, head.at(-1), w - pad, cy, { ...opts, align: 'right' });
      y += 30 * u;
    }
    (p.rows ?? []).forEach((r, i) => {
      const cy = y + i * 56 * u + 28 * u, d = 34 * u, ax = pad + d / 2;
      if (i > 0 || head.length) { ctx.strokeStyle = c.line; ctx.lineWidth = Math.max(1, u); ctx.beginPath(); ctx.moveTo(pad, cy - 28 * u); ctx.lineTo(w - pad, cy - 28 * u); ctx.stroke(); }
      const img = imageOf(host, r.avatar);
      if (img) {
        ctx.save(); ctx.beginPath(); ctx.arc(ax, cy, d / 2, 0, Math.PI * 2); ctx.clip();
        ctx.drawImage(img, ax - d / 2, cy - d / 2, d, d); ctx.restore();
      } else {
        ctx.save(); ctx.globalAlpha *= 0.14; ctx.beginPath(); ctx.arc(ax, cy, d / 2, 0, Math.PI * 2); ctx.fillStyle = p.accent; ctx.fill(); ctx.restore();
        say(ctx, p, host, r.avatar && String(r.avatar).length <= 3 ? String(r.avatar) : initialsOf(r.name), ax, cy, { size: 13 * u, weight: 700, color: p.accent, align: 'center' });
      }
      const x = pad + d + 12 * u, vw = widthOf(ctx, p, host, r.value, 15 * u, 700);
      say(ctx, p, host, r.value, w - pad, cy, { size: 15 * u, weight: 700, color: c.text, align: 'right' });
      const max = w - x - pad - vw - 12 * u;
      if (r.sub) {
        say(ctx, p, host, r.name, x, cy - 9 * u, { size: 15 * u, weight: 600, color: c.text, max });
        say(ctx, p, host, r.sub, x, cy + 11 * u, { size: 13 * u, color: c.sub, max });
      } else say(ctx, p, host, r.name, x, cy, { size: 15 * u, weight: 600, color: c.text, max });
    });
  });

export const meta = { id: 'tramme/interface', name: 'interface', version: '1.3.0', description: 'Interface pieces (rows, cards, forms, lists, tabs, menus, windows, settings, a calendar, a player, a profile, messages, a payment card, a dashboard…) in a light or a dark palette, and a tool that fills a device screen with them', api: 1 };
// ── navigation (plan P11.2) ──────────────────────────────────

const listOf = (v) => (Array.isArray(v) ? v : []);
const tabs = piece('ui.tabs', 'Tabs',
  { when: 'a row of tabs whose mark slides: the active one marked, the mark sliding to another when the active index is keyed (1 to 2 slides it over)', avoid: 'more than five tabs on a phone; tabs whose names do not fit' },
  {
    tabs: { type: 'json', default: ['Overview', 'Activity', 'Settings'], label: 'Tabs', animatable: false, description: 'their names, in order' },
    active: { type: 'number', default: 0, min: 0, step: 0.001, label: 'Active', description: 'the active tab, from 0; key it and the mark slides from one tab to the next' },
    style: { type: 'enum', default: 'underline', options: ['underline', 'pill'], label: 'Style', animatable: false, description: 'a line under the active tab, or a pill behind it' },
  },
  (p, u) => 48 * u,
  (ctx, p, host, { u, w, h, c }) => {
    const names = listOf(p.tabs).map(String), n = Math.max(1, names.length), tw = w / n;
    const a = Math.min(n - 1, Math.max(0, Number(p.active) || 0));
    if (p.style === 'pill') { rrect(ctx, 0, 0, w, h, h / 2); ctx.fillStyle = c.track; ctx.fill(); rrect(ctx, a * tw + 4 * u, 4 * u, tw - 8 * u, h - 8 * u, (h - 8 * u) / 2); ctx.fillStyle = c.surface; ctx.fill(); }
    else { ctx.fillStyle = c.line; ctx.fillRect(0, h - Math.max(1, u), w, Math.max(1, u)); ctx.fillStyle = p.accent; rrect(ctx, a * tw + 12 * u, h - 3 * u, tw - 24 * u, 3 * u, 1.5 * u); ctx.fill(); }
    // a tab's ink: the accent (or the text, on a pill) the nearer the mark, the secondary colour away from it
    names.forEach((t, i) => {
      const near = Math.max(0, 1 - Math.abs(i - a));
      say(ctx, p, host, t, i * tw + tw / 2, h / 2 - (p.style === 'pill' ? 0 : 1 * u), { size: 15 * u, weight: near > 0.5 ? 700 : 600, color: near > 0.5 ? (p.style === 'pill' ? c.text : p.accent) : c.sub, align: 'center', max: tw - 12 * u });
    });
  });

const menuItemsOf = (p) => listOf(p.items).map((it) => (typeof it === 'string' ? { label: it } : { label: String(it?.label ?? ''), shortcut: it?.shortcut ? String(it.shortcut) : '', danger: !!it?.danger, divider: !!it?.divider }));
const menuH = (p, u) => 12 * u + menuItemsOf(p).reduce((acc, it) => acc + (it.divider ? 13 * u : 42 * u), 0);
const menu = piece('ui.menu', 'Menu',
  { when: 'a menu opening from a button or a corner: its items, a shortcut at their right, a red one for a delete, the pointer\'s band moving down it', avoid: 'more than eight items; a menu over pieces that should stay readable' },
  {
    items: { type: 'json', default: [{ label: 'Rename', shortcut: 'F2' }, { label: 'Duplicate', shortcut: '⌘D' }, { divider: true }, { label: 'Delete', danger: true }], label: 'Items', animatable: false, description: '[{ label, shortcut?, danger? } or { divider: true }, …]' },
    open: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Open', description: '0: closed, 1: open; key it and the menu grows from its top corner' },
    from: { type: 'enum', default: 'right', options: ['left', 'right'], label: 'Opens from', animatable: false, description: 'the top corner it grows from' },
    highlight: { type: 'number', default: -1, min: -1, step: 0.001, label: 'Highlight', description: 'the item under the pointer, from 0 (dividers not counted); -1: none' },
  },
  menuH,
  (ctx, p, host, { u, w, h, c }) => {
    const open = Math.min(1, Math.max(0, Number(p.open) || 0));
    if (open <= 0) return;
    const e = 1 - Math.pow(1 - open, 3), ox = p.from === 'left' ? 0 : w;
    ctx.save();
    ctx.globalAlpha *= Math.min(1, open * 2);
    ctx.translate(ox, 0); ctx.scale(0.9 + 0.1 * e, 0.85 + 0.15 * e); ctx.translate(-ox, 0);
    ctx.save(); ctx.shadowColor = c.shadow; ctx.shadowBlur = 18 * u; ctx.shadowOffsetY = 6 * u; rrect(ctx, 0, 0, w, h, 14 * u); ctx.fillStyle = c.surface; ctx.fill(); ctx.restore();
    ctx.strokeStyle = c.line; ctx.lineWidth = Math.max(1, u); rrect(ctx, 0, 0, w, h, 14 * u); ctx.stroke();
    let y = 6 * u, k = 0;
    const hi = Number(p.highlight), pad = 14 * u;
    for (const it of menuItemsOf(p)) {
      if (it.divider) { ctx.fillStyle = c.line; ctx.fillRect(pad, y + 6 * u, w - pad * 2, Math.max(1, u)); y += 13 * u; continue; }
      if (hi >= 0 && Math.abs(hi - k) < 1) { ctx.save(); ctx.globalAlpha *= 0.12 * (1 - Math.abs(hi - k)); rrect(ctx, 6 * u, y, w - 12 * u, 42 * u, 8 * u); ctx.fillStyle = it.danger ? c.danger : p.accent; ctx.fill(); ctx.restore(); }
      const sw = it.shortcut ? widthOf(ctx, p, host, it.shortcut, 13 * u, 500) + 8 * u : 0;
      say(ctx, p, host, it.label, pad, y + 21 * u, { size: 15 * u, weight: 500, color: it.danger ? c.danger : c.text, max: w - pad * 2 - sw });
      if (it.shortcut) say(ctx, p, host, it.shortcut, w - pad, y + 21 * u, { size: 13 * u, weight: 500, color: c.sub, align: 'right' });
      y += 42 * u; k++;
    }
    ctx.restore();
  });

const dialogH = (p, u) => (24 + 26 + (p.text ? 8 + 22 * Math.max(1, Math.ceil(String(p.text).length / 34)) : 0) + 24 + 48 + 20) * u;
const dialog = piece('ui.dialog', 'Window',
  { when: 'a dialog that pops over the screen: a title, a sentence, a main button and a second one, the screen dimmed behind', avoid: 'a dialog with more than two buttons; a long text in it' },
  {
    title: text('Delete this project?', 'Title'),
    text: text('Its scenes and files go too. This cannot be undone.', 'Text', 'one or two sentences; empty: none'),
    confirm: text('Delete', 'Main button'),
    cancel: text('Cancel', 'Second button', 'empty: none'),
    danger: { type: 'bool', default: true, label: 'Destructive', animatable: false, description: 'the main button in the error colour' },
    open: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Open', description: '0: gone, 1: shown; key it and the window grows in, the screen dimming behind it' },
    backdrop: { type: 'bool', default: true, label: 'Dim behind', animatable: false, description: 'darken what is behind the window (the device\'s screen clips it)' },
  },
  dialogH,
  (ctx, p, host, { u, w, h, c }) => {
    const open = Math.min(1, Math.max(0, Number(p.open) || 0));
    if (open <= 0) return;
    const e = 1 - Math.pow(1 - open, 3);
    if (p.backdrop) { ctx.save(); ctx.globalAlpha *= 0.45 * open; ctx.fillStyle = '#000000'; ctx.fillRect(-w * 3, -h * 6, w * 7, h * 13); ctx.restore(); }
    ctx.save();
    ctx.globalAlpha *= Math.min(1, open * 1.6);
    ctx.translate(w / 2, h / 2); ctx.scale(0.92 + 0.08 * e, 0.92 + 0.08 * e); ctx.translate(-w / 2, -h / 2);
    ctx.save(); ctx.shadowColor = c.shadow; ctx.shadowBlur = 28 * u; ctx.shadowOffsetY = 10 * u; rrect(ctx, 0, 0, w, h, 22 * u); ctx.fillStyle = c.surface; ctx.fill(); ctx.restore();
    const pad = 22 * u;
    say(ctx, p, host, p.title, pad, 24 * u + 13 * u, { size: 19 * u, weight: 800, color: c.text, max: w - pad * 2 });
    if (p.text) {
      // the text broken at spaces into lines of about the box's width
      setFont(ctx, p, host, 15 * u, 500);
      const lines = [], words = String(p.text).split(/\s+/);
      let line = '';
      for (const wd of words) { const t = line ? `${line} ${wd}` : wd; if (ctx.measureText(t).width > w - pad * 2 && line) { lines.push(line); line = wd; } else line = t; }
      if (line) lines.push(line);
      lines.slice(0, Math.max(1, Math.ceil(String(p.text).length / 34))).forEach((l, i) => say(ctx, p, host, l, pad, 24 * u + 26 * u + 8 * u + i * 22 * u + 11 * u, { size: 15 * u, color: c.sub, max: w - pad * 2 }));
    }
    const by = h - 20 * u - 48 * u, bw = p.cancel ? (w - pad * 2 - 10 * u) / 2 : w - pad * 2;
    if (p.cancel) { rrect(ctx, pad, by, bw, 48 * u, 12 * u); ctx.fillStyle = c.track; ctx.fill(); say(ctx, p, host, p.cancel, pad + bw / 2, by + 24 * u, { size: 15 * u, weight: 700, color: c.text, align: 'center', max: bw - 12 * u }); }
    const cx = p.cancel ? pad + bw + 10 * u : pad;
    rrect(ctx, cx, by, bw, 48 * u, 12 * u); ctx.fillStyle = p.danger ? c.danger : p.accent; ctx.fill();
    say(ctx, p, host, p.confirm, cx + bw / 2, by + 24 * u, { size: 15 * u, weight: 700, color: c.onAccent, align: 'center', max: bw - 12 * u });
    ctx.restore();
  });

const sectionsOf = (p) => listOf(p.sections).map((sec) => ({ title: String(sec?.title ?? ''), items: listOf(sec?.items).map((it) => ({ label: String(it?.label ?? ''), value: it?.value !== undefined ? String(it.value) : '', on: it?.on !== undefined ? Number(it.on) : null })) }));
const settingsH = (p, u) => sectionsOf(p).reduce((acc, sec) => acc + (sec.title ? 30 * u : 0) + sec.items.length * 52 * u + 16 * u, 0);
const settings = piece('ui.settings', 'Settings',
  { when: 'a settings screen of switches: sections with their title, each setting a switch (on 0 to 1, keyed to slide) or a value with a chevron', avoid: 'more than eight settings on a phone screen' },
  {
    sections: {
      type: 'json', label: 'Sections', animatable: false, description: '[{ title, items: [{ label, on? (0 to 1: a switch) or value? (a word and a chevron) }] }, …]',
      default: [{ title: 'Notifications', items: [{ label: 'Push', on: 1 }, { label: 'Email digest', on: 0 }] }, { title: 'Account', items: [{ label: 'Language', value: 'English' }, { label: 'Plan', value: 'Pro' }] }],
    },
    flip: { type: 'number', default: 0, min: 0, max: 1, step: 0.001, label: 'Flip', description: 'slides every switch that is off towards on: key it for a setting to change on screen' },
  },
  settingsH,
  (ctx, p, host, { u, w, c }) => {
    let y = 0;
    const pad = 16 * u, flip = Math.min(1, Math.max(0, Number(p.flip) || 0));
    for (const sec of sectionsOf(p)) {
      if (sec.title) { say(ctx, p, host, sec.title.toUpperCase(), 4 * u, y + 15 * u, { size: 12 * u, weight: 700, color: c.sub, max: w }); y += 30 * u; }
      const bh = sec.items.length * 52 * u;
      rrect(ctx, 0, y, w, bh, 14 * u); ctx.fillStyle = c.surface; ctx.fill(); ctx.strokeStyle = c.line; ctx.lineWidth = Math.max(1, u); ctx.stroke();
      sec.items.forEach((it, i) => {
        const cy = y + i * 52 * u + 26 * u;
        if (i) { ctx.fillStyle = c.line; ctx.fillRect(pad, cy - 26 * u, w - pad, Math.max(1, u)); }
        if (it.on !== null) {
          const tw = 46 * u, th = 28 * u;
          say(ctx, p, host, it.label, pad, cy, { size: 15 * u, weight: 500, color: c.text, max: w - pad * 3 - tw });
          drawSwitch(ctx, w - pad - tw, cy - th / 2, tw, th, it.on >= 1 ? 1 : Math.min(1, Math.max(0, it.on) + flip), c, p.accent, u);
        } else {
          const vw = it.value ? widthOf(ctx, p, host, it.value, 15 * u, 500) + 8 * u : 0;
          say(ctx, p, host, it.label, pad, cy, { size: 15 * u, weight: 500, color: c.text, max: w - pad * 3 - vw - 14 * u });
          if (it.value) say(ctx, p, host, it.value, w - pad - 18 * u, cy, { size: 15 * u, color: c.sub, align: 'right', max: w * 0.45 });
          ctx.save(); ctx.translate(w - pad - 5 * u, cy); ctx.rotate(-Math.PI / 2); glyph(ctx, 'chevron', 0, 0, 12 * u, c.sub, 2 * u); ctx.restore();
        }
      });
      y += bh + 16 * u;
    }
  });

// ── contents (plan P11.3) ────────────────────────────────────

/** the days of a month in weeks: null before the first and after the last, the week starting on `first` (1: Monday) */
export function monthGrid(year, month, first = 1) {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate(), lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() - first + 7) % 7;
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, r) => cells.slice(r * 7, r * 7 + 7));
}
const monthOf = (p) => { const m = /^(\d{4})-(\d{1,2})$/.exec(String(p.month ?? '')); return m ? [+m[1], Math.min(12, Math.max(1, +m[2]))] : [2026, 1]; };
const calendarH = (p, u) => (52 + 28 + monthGrid(...monthOf(p), p.firstDay ?? 1).length * 44 + 12) * u;
const calendar = piece('ui.calendar', 'Calendar',
  { when: 'a month to pick a date in: its days, the day chosen in the accent (key it to move), dots under the days with something on them', avoid: 'a calendar too small to read its figures; more than one month on a phone' },
  {
    month: text('2026-03', 'Month', 'YYYY-MM'),
    locale: text('en', 'Language', 'how the month and the days are named: en, fr'),
    firstDay: { type: 'number', default: 1, min: 0, max: 6, step: 1, label: 'First day', animatable: false, description: 'the day a week starts on: 1 Monday, 0 Sunday' },
    selected: { type: 'number', default: 12, min: 0, max: 31, step: 0.001, label: 'Day chosen', description: 'the day in the accent; key it and the mark moves from day to day; 0: none' },
    events: { type: 'json', default: [4, 12, 19, 27], label: 'Days with events', animatable: false, description: 'the days with a dot under them' },
    today: { type: 'number', default: 0, min: 0, max: 31, step: 1, label: 'Today', animatable: false, description: 'the day ringed; 0: none' },
  },
  calendarH,
  (ctx, p, host, { u, w, h, c }) => {
    card(ctx, c, w, h, 20 * u, u);
    const [y, m] = monthOf(p), grid = monthGrid(y, m, p.firstDay ?? 1), pad = 12 * u, cw = (w - pad * 2) / 7;
    let title = `${y}-${m}`, names = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    try {
      title = new Intl.DateTimeFormat(p.locale || 'en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
      const day = new Intl.DateTimeFormat(p.locale || 'en', { weekday: 'narrow', timeZone: 'UTC' });
      names = Array.from({ length: 7 }, (_, i) => day.format(new Date(Date.UTC(2023, 0, 1 + ((p.firstDay ?? 1) + i) % 7))));
    } catch { /* the English letters */ }
    say(ctx, p, host, title.charAt(0).toUpperCase() + title.slice(1), pad + 6 * u, 28 * u, { size: 17 * u, weight: 800, color: c.text, max: w - pad * 2 });
    names.forEach((n, i) => say(ctx, p, host, n, pad + cw * (i + 0.5), 66 * u, { size: 12 * u, weight: 600, color: c.sub, align: 'center' }));
    const at = (d) => { for (let r = 0; r < grid.length; r++) { const i = grid[r].indexOf(d); if (i >= 0) return [pad + cw * (i + 0.5), 80 * u + r * 44 * u + 22 * u]; } return null; };
    // the chosen day's disc, sliding between two days when the choice is keyed between them
    const sel = Number(p.selected) || 0;
    if (sel >= 1) {
      const a = at(Math.floor(sel)), b = at(Math.min(31, Math.ceil(sel))) ?? a, f = sel - Math.floor(sel);
      if (a) { ctx.beginPath(); ctx.arc(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 17 * u, 0, Math.PI * 2); ctx.fillStyle = p.accent; ctx.fill(); }
    }
    const events = new Set(listOf(p.events).map(Number));
    grid.forEach((week) => week.forEach((d) => {
      if (!d) return;
      const [x, yy] = at(d), on = sel >= 1 && Math.abs(d - sel) < 0.5;
      if (d === p.today && !on) { ctx.beginPath(); ctx.arc(x, yy, 17 * u, 0, Math.PI * 2); ctx.strokeStyle = p.accent; ctx.lineWidth = 1.5 * u; ctx.stroke(); }
      say(ctx, p, host, String(d), x, yy, { size: 15 * u, weight: on ? 800 : 500, color: on ? c.onAccent : c.text, align: 'center' });
      if (events.has(d)) { ctx.beginPath(); ctx.arc(x, yy + 12 * u, 2.2 * u, 0, Math.PI * 2); ctx.fillStyle = on ? c.onAccent : p.accent; ctx.fill(); }
    }));
  });

/** a time in seconds as m:ss */
export const clock = (sec) => { const t = Math.max(0, Math.round(Number(sec) || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const player = piece('ui.player', 'Player',
  { when: 'a music or podcast player: its cover, title and artist, the progress moving with the time, play or pause', avoid: 'a real album cover or a real artist without the rights' },
  {
    title: text('Morning light', 'Title'),
    artist: text('The Quiet Rooms', 'Artist'),
    cover: { type: 'asset', assetType: 'image', default: null, nullable: true, label: 'Cover', animatable: false, description: 'a square picture; empty: a gradient in the accent' },
    duration: { type: 'number', default: 214, min: 1, unit: 's', label: 'Length', animatable: false },
    progress: { type: 'number', default: 0.35, min: 0, max: 1, step: 0.001, label: 'Progress', description: 'how far it has played; key it to move the bar and the times' },
    playing: { type: 'bool', default: true, label: 'Playing', animatable: false, description: 'a pause mark while it plays, a play mark when it stops' },
  },
  (p, u) => (16 + 64 + 18 + 26 + 18 + 56 + 14) * u,
  (ctx, p, host, { u, w, h, c }) => {
    card(ctx, c, w, h, 20 * u, u);
    const pad = 16 * u, d = 64 * u, img = imageOf(host, p.cover);
    ctx.save(); rrect(ctx, pad, pad, d, d, 12 * u); ctx.clip();
    if (img) ctx.drawImage(img, pad, pad, d, d);
    else { const g = ctx.createLinearGradient(pad, pad, pad + d, pad + d); g.addColorStop(0, p.accent); g.addColorStop(1, c.text); ctx.fillStyle = g; ctx.fillRect(pad, pad, d, d); }
    ctx.restore();
    const x = pad + d + 14 * u;
    say(ctx, p, host, p.title, x, pad + 22 * u, { size: 17 * u, weight: 700, color: c.text, max: w - x - pad });
    say(ctx, p, host, p.artist, x, pad + 44 * u, { size: 14 * u, color: c.sub, max: w - x - pad });
    const v = Math.min(1, Math.max(0, Number(p.progress) || 0)), by = pad + d + 18 * u;
    rrect(ctx, pad, by, w - pad * 2, 5 * u, 2.5 * u); ctx.fillStyle = c.track; ctx.fill();
    rrect(ctx, pad, by, Math.max(5 * u, (w - pad * 2) * v), 5 * u, 2.5 * u); ctx.fillStyle = p.accent; ctx.fill();
    ctx.beginPath(); ctx.arc(pad + (w - pad * 2) * v, by + 2.5 * u, 7 * u, 0, Math.PI * 2); ctx.fillStyle = p.accent; ctx.fill();
    say(ctx, p, host, clock(v * p.duration), pad, by + 20 * u, { size: 12 * u, weight: 600, color: c.sub });
    say(ctx, p, host, `-${clock((1 - v) * p.duration)}`, w - pad, by + 20 * u, { size: 12 * u, weight: 600, color: c.sub, align: 'right' });
    // the controls: back, play or pause in a disc, forward
    const cy = by + 26 * u + 18 * u + 28 * u, cx = w / 2;
    ctx.beginPath(); ctx.arc(cx, cy, 26 * u, 0, Math.PI * 2); ctx.fillStyle = p.accent; ctx.fill();
    ctx.fillStyle = c.onAccent;
    if (p.playing) { ctx.fillRect(cx - 8 * u, cy - 10 * u, 5 * u, 20 * u); ctx.fillRect(cx + 3 * u, cy - 10 * u, 5 * u, 20 * u); }
    else { ctx.beginPath(); ctx.moveTo(cx - 6 * u, cy - 11 * u); ctx.lineTo(cx + 11 * u, cy); ctx.lineTo(cx - 6 * u, cy + 11 * u); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = c.text;
    for (const dir of [-1, 1]) {
      const sx = cx + dir * 74 * u;
      for (const k of [0, 1]) { const ox = sx + dir * (k * 9 - 4) * u; ctx.beginPath(); ctx.moveTo(ox - dir * 5 * u, cy - 8 * u); ctx.lineTo(ox + dir * 5 * u, cy); ctx.lineTo(ox - dir * 5 * u, cy + 8 * u); ctx.closePath(); ctx.fill(); }
    }
  });

const statsOf = (p) => listOf(p.stats).map((st) => ({ label: String(st?.label ?? ''), value: String(st?.value ?? '') }));
const profile = piece('ui.profile', 'Profile',
  { when: 'a profile header with figures: the avatar, a name, a handle or a role, a few figures, a follow button', avoid: 'a real person without their consent; more than three figures' },
  {
    avatar: text('AL', 'Avatar', 'initials, or an image asset\'s id'),
    name: text('Ada Lemaire', 'Name'),
    handle: text('@ada · Designer', 'Handle', 'a line under the name; empty: none'),
    stats: { type: 'json', default: [{ label: 'Projects', value: '48' }, { label: 'Followers', value: '1.2k' }, { label: 'Following', value: '310' }], label: 'Figures', animatable: false, description: '[{ label, value }, …]' },
    action: text('Follow', 'Button', 'empty: none'),
  },
  (p, u) => (20 + 84 + 14 + 26 + (p.handle ? 22 : 0) + 18 + (statsOf(p).length ? 52 : 0) + (p.action ? 16 + 44 : 0) + 20) * u,
  (ctx, p, host, { u, w, h, c }) => {
    card(ctx, c, w, h, 20 * u, u);
    const d = 84 * u, cx = w / 2, cy = 20 * u + d / 2, img = imageOf(host, p.avatar);
    if (img) { ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, d / 2, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(img, cx - d / 2, cy - d / 2, d, d); ctx.restore(); }
    else {
      ctx.save(); ctx.globalAlpha *= 0.16; ctx.beginPath(); ctx.arc(cx, cy, d / 2, 0, Math.PI * 2); ctx.fillStyle = p.accent; ctx.fill(); ctx.restore();
      say(ctx, p, host, String(p.avatar ?? '').length <= 3 ? String(p.avatar) : initialsOf(p.name), cx, cy, { size: 28 * u, weight: 800, color: p.accent, align: 'center' });
    }
    let y = 20 * u + d + 14 * u + 13 * u;
    say(ctx, p, host, p.name, cx, y, { size: 20 * u, weight: 800, color: c.text, align: 'center', max: w - 32 * u });
    if (p.handle) { y += 24 * u; say(ctx, p, host, p.handle, cx, y, { size: 14 * u, color: c.sub, align: 'center', max: w - 32 * u }); }
    y += 13 * u + 18 * u;
    const st = statsOf(p);
    if (st.length) {
      const cw = (w - 32 * u) / st.length;
      st.forEach((s2, i) => {
        say(ctx, p, host, s2.value, 16 * u + cw * (i + 0.5), y + 12 * u, { size: 18 * u, weight: 800, color: c.text, align: 'center', max: cw });
        say(ctx, p, host, s2.label, 16 * u + cw * (i + 0.5), y + 34 * u, { size: 12 * u, color: c.sub, align: 'center', max: cw });
      });
      y += 52 * u;
    }
    if (p.action) { y += 16 * u; rrect(ctx, 16 * u, y, w - 32 * u, 44 * u, 12 * u); ctx.fillStyle = p.accent; ctx.fill(); say(ctx, p, host, p.action, cx, y + 22 * u, { size: 15 * u, weight: 700, color: c.onAccent, align: 'center' }); }
  });

const message = piece('ui.message', 'Message',
  { when: 'a chat bubble or a notification arriving: a chat bubble from someone (typing dots first, then the text), one sent from the right, or a notification banner with the app\'s name and the time', avoid: 'a real person\'s name and words without their consent; a long message in a bubble' },
  {
    kind: { type: 'enum', default: 'bubble', options: ['bubble', 'notification'], label: 'Kind', animatable: false },
    side: { type: 'enum', default: 'in', options: ['in', 'out'], label: 'Side', animatable: false, description: 'a bubble from someone (left) or sent (right, in the accent)' },
    from: text('Sam', 'From', 'the sender, or the app for a notification'),
    text: text('Are you around for a call at 4?', 'Text'),
    time: text('now', 'Time'),
    typed: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Typed', description: 'below 0.2 the typing dots, then the text appearing; key it from 0 to 1' },
  },
  (p, u) => (p.kind === 'notification' ? 78 : 22 + 18 + 22 * Math.max(1, Math.ceil(String(p.text).length / 30)) + 16) * u,
  (ctx, p, host, { u, w, h, c }) => {
    const typed = Math.min(1, Math.max(0, Number(p.typed ?? 1)));
    if (p.kind === 'notification') {
      ctx.save(); ctx.shadowColor = c.shadow; ctx.shadowBlur = 18 * u; ctx.shadowOffsetY = 6 * u; rrect(ctx, 0, 0, w, h, 18 * u); ctx.fillStyle = c.surface; ctx.fill(); ctx.restore();
      const pad = 14 * u, d = 40 * u;
      rrect(ctx, pad, (h - d) / 2, d, d, 10 * u); ctx.fillStyle = p.accent; ctx.fill();
      glyph(ctx, 'check', pad + d / 2, h / 2, d * 0.5, c.onAccent, 2.4 * u);
      const x = pad + d + 12 * u, tw = widthOf(ctx, p, host, p.time, 12 * u, 500);
      say(ctx, p, host, p.from, x, h / 2 - 11 * u, { size: 14 * u, weight: 700, color: c.text, max: w - x - pad - tw - 8 * u });
      say(ctx, p, host, p.time, w - pad, h / 2 - 11 * u, { size: 12 * u, color: c.sub, align: 'right' });
      say(ctx, p, host, p.text, x, h / 2 + 11 * u, { size: 14 * u, color: c.sub, max: w - x - pad });
      return;
    }
    const out = p.side === 'out', pad = 14 * u, maxW = w * 0.78;
    if (!out) say(ctx, p, host, p.from, 4 * u, 10 * u, { size: 12 * u, weight: 600, color: c.sub, max: w });
    const top = 22 * u;
    if (typed < 0.2) {
      // the typing dots in a small bubble, rising and falling in turn
      const bw = 64 * u, bh = 40 * u, x0 = out ? w - bw : 0;
      rrect(ctx, x0, top, bw, bh, bh / 2); ctx.fillStyle = out ? p.accent : c.track; ctx.fill();
      for (let i = 0; i < 3; i++) { const t = (host?.t ?? 0) * 3 - i * 0.25, lift = Math.max(0, Math.sin(t * Math.PI)) * 4 * u; ctx.beginPath(); ctx.arc(x0 + 18 * u + i * 14 * u, top + bh / 2 - lift, 4 * u, 0, Math.PI * 2); ctx.fillStyle = out ? c.onAccent : c.sub; ctx.fill(); }
      return;
    }
    setFont(ctx, p, host, 15 * u, 500);
    const words = String(p.text).split(/\s+/), lines = [];
    let line = '';
    for (const wd of words) { const t = line ? `${line} ${wd}` : wd; if (ctx.measureText(t).width > maxW - pad * 2 && line) { lines.push(line); line = wd; } else line = t; }
    if (line) lines.push(line);
    const bw = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2), bh = lines.length * 22 * u + 18 * u, x0 = out ? w - bw : 0;
    ctx.save(); ctx.globalAlpha *= Math.min(1, (typed - 0.2) / 0.2);
    rrect(ctx, x0, top, bw, bh, 18 * u); ctx.fillStyle = out ? p.accent : c.track; ctx.fill();
    lines.forEach((l, i) => say(ctx, p, host, l, x0 + pad, top + 9 * u + i * 22 * u + 11 * u, { size: 15 * u, weight: 500, color: out ? c.onAccent : c.text, max: bw - pad * 2 }));
    ctx.restore();
    if (p.time) say(ctx, p, host, p.time, out ? w - 4 * u : 4 * u, top + bh + 9 * u, { size: 11 * u, color: c.sub, align: out ? 'right' : 'left' });
  });

const payment = piece('ui.payment', 'Payment card',
  { when: 'a payment card on a checkout or a wallet screen: a neutral card in the accent with its chip, a masked number, a name and an expiry, a light sweeping across it', avoid: 'a real bank\'s or network\'s card, logo or a real card number' },
  {
    holder: text('ADA LEMAIRE', 'Name'),
    last4: text('4242', 'Last four', 'the only figures shown; the rest is masked'),
    expiry: text('09/29', 'Expiry'),
    label: text('Debit', 'Card label', 'a word at the top: no real brand'),
    shine: { type: 'number', default: 0, min: 0, max: 1, step: 0.001, label: 'Shine', description: 'a light crossing the card from left to right: key it from 0 to 1' },
  },
  (p) => p.width / 1.586,
  (ctx, p, host, { u, w, h, c }) => {
    const r = 18 * u, pad = 22 * u;
    ctx.save();
    rrect(ctx, 0, 0, w, h, r); ctx.clip();
    const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, p.accent); g.addColorStop(1, c.text === '#14171C' ? '#14171C' : '#0D1014');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const shine = Number(p.shine) || 0;
    if (shine > 0 && shine < 1) { const sx = -w * 0.4 + shine * w * 1.8, sg = ctx.createLinearGradient(sx - w * 0.2, 0, sx + w * 0.2, h); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.28)'); sg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h); }
    ctx.restore();
    say(ctx, p, host, p.label, pad, pad + 8 * u, { size: 14 * u, weight: 700, color: '#FFFFFF', max: w / 2 });
    // the chip, and the contactless waves beside it
    const cy = h * 0.42;
    rrect(ctx, pad, cy - 15 * u, 42 * u, 30 * u, 6 * u); ctx.fillStyle = '#E3C77A'; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = u; ctx.beginPath(); ctx.moveTo(pad + 14 * u, cy - 15 * u); ctx.lineTo(pad + 14 * u, cy + 15 * u); ctx.moveTo(pad + 28 * u, cy - 15 * u); ctx.lineTo(pad + 28 * u, cy + 15 * u); ctx.moveTo(pad, cy); ctx.lineTo(pad + 42 * u, cy); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2 * u; ctx.lineCap = 'round';
    for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(pad + 58 * u, cy, i * 6 * u, -0.7, 0.7); ctx.stroke(); }
    say(ctx, p, host, `•••• •••• •••• ${String(p.last4 ?? '').replace(/\D/g, '').slice(-4)}`, pad, h * 0.66, { size: 18 * u, weight: 700, color: '#FFFFFF', max: w - pad * 2 });
    say(ctx, p, host, p.holder, pad, h - pad - 4 * u, { size: 13 * u, weight: 600, color: 'rgba(255,255,255,0.85)', max: w * 0.6 });
    say(ctx, p, host, p.expiry, w - pad, h - pad - 4 * u, { size: 13 * u, weight: 600, color: 'rgba(255,255,255,0.85)', align: 'right' });
  });

const tilesOf = (p) => listOf(p.tiles).map((t) => ({ label: String(t?.label ?? ''), value: String(t?.value ?? ''), delta: t?.delta !== undefined ? String(t.delta) : '' }));
const dashboardH = (p, u) => (Math.ceil(tilesOf(p).length / 2) * 92 + (listOf(p.series).length > 1 ? 12 + 150 : 0)) * u;
const dashboard = piece('ui.dashboard', 'Dashboard',
  { when: 'a dashboard of key figures: in tiles two by two, their change in green or red, and a small curve drawn on under them', avoid: 'more than six tiles on a phone; figures nobody can check' },
  {
    tiles: { type: 'json', default: [{ label: 'Revenue', value: '€48.2k', delta: '+12%' }, { label: 'Orders', value: '1 284', delta: '+4%' }, { label: 'Refunds', value: '23', delta: '-8%' }, { label: 'Visitors', value: '32k', delta: '+18%' }], label: 'Tiles', animatable: false, description: '[{ label, value, delta? }, …]: a delta starting with + is green, with - red' },
    series: { type: 'json', default: [12, 18, 15, 22, 27, 25, 31, 36], label: 'Curve', animatable: false, description: 'the values of the small curve; fewer than two: none' },
    chartLabel: text('This week', 'Curve label'),
    progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: 'the tiles coming in, then the curve drawn on: key it from 0 to 1' },
  },
  dashboardH,
  (ctx, p, host, { u, w, c }) => {
    const pr = Math.min(1, Math.max(0, Number(p.progress ?? 1))), tl = tilesOf(p), gap = 12 * u, tw = (w - gap) / 2, th = 80 * u;
    tl.forEach((t, i) => {
      const a = Math.min(1, Math.max(0, pr * (tl.length + 2) - i));
      if (a <= 0) return;
      const x = (i % 2) * (tw + gap), y = Math.floor(i / 2) * (th + gap);
      ctx.save(); ctx.globalAlpha *= a;
      ctx.save(); ctx.translate(x, y); card(ctx, c, tw, th, 16 * u, u); ctx.restore();
      say(ctx, p, host, t.label, x + 14 * u, y + 20 * u, { size: 12 * u, weight: 600, color: c.sub, max: tw - 28 * u });
      say(ctx, p, host, t.value, x + 14 * u, y + 48 * u, { size: 22 * u, weight: 800, color: c.text, max: tw - 28 * u });
      if (t.delta) say(ctx, p, host, t.delta, x + tw - 14 * u, y + 20 * u, { size: 12 * u, weight: 700, color: t.delta.startsWith('-') ? c.danger : c.success, align: 'right' });
      ctx.restore();
    });
    const series = listOf(p.series).map(Number).filter(Number.isFinite);
    if (series.length < 2) return;
    const top = Math.ceil(tl.length / 2) * (th + gap), ch = 150 * u, ca = Math.min(1, Math.max(0, pr * (tl.length + 2) - tl.length + 1));
    if (ca <= 0) return;
    ctx.save(); ctx.globalAlpha *= ca; ctx.translate(0, top); card(ctx, c, w, ch, 16 * u, u); ctx.restore();
    ctx.save(); ctx.globalAlpha *= ca; say(ctx, p, host, p.chartLabel, 14 * u, top + 20 * u, { size: 12 * u, weight: 600, color: c.sub, max: w - 28 * u }); ctx.restore();
    const lo = Math.min(...series), hi = Math.max(...series), x0 = 14 * u, x1 = w - 14 * u, y0 = top + 38 * u, y1 = top + ch - 16 * u;
    const pt = (v, i) => [x0 + ((x1 - x0) * i) / (series.length - 1), y1 - ((v - lo) / (hi - lo || 1)) * (y1 - y0)];
    const draw = Math.min(1, Math.max(0, pr * (tl.length + 2) - tl.length)) * (series.length - 1);
    if (draw <= 0) return;
    ctx.strokeStyle = p.accent; ctx.lineWidth = 3 * u; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    series.forEach((v, i) => { if (i > Math.ceil(draw)) return; let [x, y] = pt(v, i); if (i > draw) { const [px, py] = pt(series[i - 1], i - 1), f = draw - (i - 1); x = px + (x - px) * f; y = py + (y - py) * f; } if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.stroke();
  });

export const nodes = [row, plan, cart, ring, bar, badge, toast, toggle, button, table, field, select, search, tabs, menu, dialog, settings, calendar, player, profile, message, payment, dashboard];

// ── laying a screen ──────────────────────────────────────────

const BY_TYPE = Object.fromEntries(nodes.map((n) => [n.type, n]));
const defaultsOf = (node) => Object.fromEntries(Object.entries(node.props).map(([k, d]) => [k, d.default]));

/** the height of a piece at a width: its own bounds, so the layout and the drawing agree */
export function pieceHeight(name, props = {}, width = 340) {
  const node = BY_TYPE[`ui.${name}`];
  if (!node) throw new Error(`"${name}" is not a piece`);
  return node.bounds({ ...defaultsOf(node), ...props, width }).h;
}

/**
 * The pieces stacked from y = 0, `gap` apart: each one's top and height. The
 * height is the piece's own at that width, unless `heightOf(piece, index)`
 * says otherwise.
 * @param {{ piece: string, props?: object }[]} pieces
 * @param {number} width
 * @param {number} gap
 * @param {(it: { piece: string, props?: object }, index: number) => number} [heightOf]
 * @returns {{ y: number, h: number }[]}
 */
export function layoutPieces(pieces, width, gap, heightOf = (it) => pieceHeight(it.piece, it.props, width)) {
  let y = 0;
  return pieces.map((it, i) => {
    const h = heightOf(it, i);
    const placed = { y, h };
    y += h + gap;
    return placed;
  });
}

const PIECES = nodes.map((n) => n.type.slice(3));
/** the pause before each piece enters, uneven so the stack does not tick like a metronome (40 to 60 ms) */
const STAGGER = [0.05, 0.04, 0.06];
const ENTER = 0.45;
const r3 = (n) => +n.toFixed(3);

/** the content group device-screen made: found by its id or its name, or from its device's group */
function contentGroup(comp, into) {
  const isContent = (l) => l?.type === 'group' && l.clip && comp.layers[l.clip]?.type === 'shape.rect' && / · screen$/.test(comp.layers[l.clip].name ?? '');
  const named = Object.entries(comp.layers).filter(([id, l]) => id === into || l.name === into || l.name === `${into} · content`);
  if (!named.length) throw new Error(`"${into}": no such layer in the composition (name the content group device-screen made, "<device> · content")`);
  for (const [id, l] of named) {
    if (isContent(l)) return { id, group: l };
    const inside = (l.children ?? []).find((k) => isContent(comp.layers[k]));
    if (inside) return { id: inside, group: comp.layers[inside] };
  }
  throw new Error(`"${into}" is not a content group: name the group device-screen made, "<device> · content", whose screen clips what is built in it`);
}

const screenTool = {
  name: 'screen', title: 'Fill a screen with pieces',
  description: 'interface pieces (rows, cards, a cart, rings, bars, toasts, toggles, buttons, tables, fields, lists, search, tabs, menus, windows, settings, a calendar, a player, a profile, messages, a payment card, a dashboard) stacked from the top of the screen device-screen made, each sized from that screen and entering in turn',
  input: {
    type: 'object',
    properties: {
      into: { type: 'string', title: 'Into', description: 'the content group device-screen made ("Phone · content"), by its id or its name' },
      theme: { enum: ['light', 'dark'], title: 'Theme', description: 'light by default; the screen takes the theme\'s colour' },
      title: { type: 'string', title: 'Title', description: 'a line above the pieces' },
      pieces: {
        type: 'array', title: 'Pieces', description: 'from the top down: { piece (one of the pack\'s pieces: row, field, tabs, calendar…), props?, at? }, the props being the content: names, figures, states',
        items: { type: 'object', properties: { piece: { enum: PIECES }, props: { type: 'object' }, at: { type: 'number', minimum: 0 } }, required: ['piece'] },
      },
      gap: { type: 'number', minimum: 0, title: 'Gap (px)', description: 'between pieces: half a margin by default' },
      font: { type: 'string', format: 'asset', assetType: 'font', title: 'Font', description: 'the film\'s typeface, for every piece' },
    },
    required: ['into', 'pieces'],
  },
  ai: {
    when: 'an interface built in layers in a phone or a browser, after device-screen: a screen is one call, its parameters are the content (names, prices, states from the brief)',
    avoid: 'drawing interface pieces by hand with rectangles and texts; more pieces than the screen holds (the tool leaves them out and says so)',
  },
  async run({ into, theme = 'light', title, pieces, gap, font }, ctx) {
    const cid = ctx.compId, comp = ctx.doc.compositions[cid];
    if (!comp) throw new Error(`unknown composition: ${cid}`);
    if (!Array.isArray(pieces) || !pieces.length) throw new Error('pieces: at least one piece is expected');
    for (const it of pieces) if (!PIECES.includes(it?.piece)) throw new Error(`"${it?.piece}" is not a piece (${PIECES.join(', ')})`);
    const { id, group } = contentGroup(comp, into);
    // the screen's size is read from the document: the clip device-screen made is the screen, reaching up under a browser's bar
    const clip = comp.layers[group.clip], [sw, sh] = clip.props.size;
    const at = (l) => (Array.isArray(l.transform?.position) ? l.transform.position : [0, 0]);
    const H = 2 * (at(clip)[1] + sh / 2 - at(group)[1]), W = sw;
    const [, parent] = Object.entries(comp.layers).find(([, l]) => l.children?.includes(id)) ?? [];
    const under = (parent?.children ?? []).map((k) => ({ k, l: comp.layers[k] })).find(({ l }) => l?.type === 'ui.device' && l.props?.part === 'under');
    const phone = under?.l.props?.device === 'phone';
    const inset = insetOf(W), top = inset + (phone ? Math.round(W * 0.05) : 0), room = H - top - inset;
    const width = Math.round(W) - 2 * inset, between = gap ?? Math.round(inset / 2);
    const accent = ctx.doc.tokens?.accent?.type === 'color';
    const merged = pieces.map((it) => ({ ...it, props: { theme, width, ...(accent ? { accent: '@accent' } : {}), ...(font ? { font } : {}), ...(it.props ?? {}) } }));
    // the screen's title within its width, on two balanced lines at most, smaller when it must be (the host's fitText; plan C1)
    const heading0 = title ? Math.round(width * 0.075) : 0;
    const titled = title && ctx.fitText ? ctx.fitText(String(title), { width, lines: 2, max: heading0, min: Math.round(heading0 * 0.6), weight: 800, font }) : null;
    const heading = titled ? Math.round(titled.size) : heading0, headingLines = titled ? titled.lines.length : 1;
    const headingH = heading ? Math.round(heading * 1.25 * headingLines) + between : 0;
    const placed = layoutPieces(merged, width, between);
    const bottom = (k) => headingH + placed[k].y + placed[k].h;
    let kept = placed.findIndex((_, k) => bottom(k) > room);
    if (kept < 0) kept = placed.length;
    const need = Math.ceil(bottom(placed.length - 1) - room);

    const token = (n) => ctx.doc.tokens?.[n]?.type === 'ease';
    const ease = token('out') ? '@out' : [0.16, 1, 0.3, 1];
    const base = parent?.in ?? 0, lift = Math.round(width * 0.06);
    const taken = new Set(Object.keys(comp.layers));
    const fresh = (stem) => { let k = stem, n = 2; while (taken.has(k)) k = `${stem}-${n++}`; taken.add(k); return k; };
    const ops = [], ids = [];
    let clock = base;
    const enter = (index, y, requested) => {
      const t0 = r3(requested ?? clock);
      clock = t0 + STAGGER[index % STAGGER.length];
      return {
        in: t0,
        transform: {
          position: { $k: [{ t: t0, v: [0, y + lift], ease }, { t: r3(t0 + ENTER), v: [0, y] }] },
          opacity: { $k: [{ t: t0, v: 0, ease: 'linear' }, { t: r3(t0 + 0.3), v: 1 }] },
        },
      };
    };
    const top0 = -H / 2 + top;
    if (title) {
      const lid = fresh('screen-title');
      const e = enter(0, top0, undefined);
      e.transform.position = { $k: [{ t: e.in, v: [-width / 2, top0 + lift], ease }, { t: r3(e.in + ENTER), v: [-width / 2, top0] }] };
      ops.push({ op: 'add', path: `/compositions/${cid}/layers/${lid}`, value: { type: 'text', name: 'Screen title', ...e, props: { text: titled ? titled.text : String(title), size: heading, weight: 800, align: 'left', baseline: 'top', color: PALETTE[theme]?.text ?? PALETTE.light.text, ...(font ? { font } : {}) } } });
      ids.push(lid);
    }
    for (let k = 0; k < kept; k++) {
      const it = merged[k], lid = fresh(`ui-${it.piece}`), y = top0 + headingH + placed[k].y;
      ops.push({ op: 'add', path: `/compositions/${cid}/layers/${lid}`, value: { type: `ui.${it.piece}`, name: it.piece[0].toUpperCase() + it.piece.slice(1), ...enter(k + (title ? 1 : 0), y, it.at), props: it.props } });
      ids.push(lid);
    }
    for (const lid of ids) ops.push({ op: 'add', path: `/compositions/${cid}/layers/${id}/children/-`, value: lid });
    if (under) ops.push({ op: 'add', path: `/compositions/${cid}/layers/${under.k}/props/fill`, value: (PALETTE[theme] ?? PALETTE.light).bg });

    const left = merged.length - kept;
    const noun = kept === 1 ? 'piece' : 'pieces';
    return {
      ops, label: `Screen · ${kept} ${noun}`,
      text: `${kept} ${noun}${title ? ' and a title' : ''} in "${group.name ?? into}", ${theme}: the screen is ${Math.round(W)} x ${Math.round(H)} px, the pieces ${width} px wide with a ${inset} px margin, ${between} px apart, entering one after the other.` +
        (left ? ` ${left} of ${merged.length} pieces left out: they need ${need} px more than the ${Math.round(room)} px the screen holds; fewer pieces, a smaller scale or a taller device would fit them.` : '') +
        ' Edit their content in the inspector.',
    };
  },
};

export const tools = [screenTool];
export const messages = {
  fr: {
    'Direction': 'Direction', "the side the layout starts from: by the project's language (auto), from the left, or from the right; its writing stays readable": 'le côté d’où part la mise en page : selon la langue du projet (auto), depuis la gauche ou depuis la droite ; ses textes restent lisibles',
    'Row': 'Ligne', 'Plan card': 'Carte d\'offre', 'Cart': 'Panier', 'Ring': 'Anneau', 'Bar': 'Barre', 'Badge': 'Pastille', 'Toast': 'Notification', 'Toggle': 'Interrupteur', 'Button': 'Bouton', 'Table': 'Tableau',
    'Text': 'Texte', 'Second line': 'Deuxième ligne', 'Done': 'Fait', 'Trailing': 'À droite', 'Check': 'Case', 'Theme': 'Thème', 'Accent': 'Accent', 'Font': 'Police', 'Width': 'Largeur', 'Scale': 'Échelle',
    'Title': 'Titre', 'Price': 'Prix', 'Period': 'Période', 'Features': 'Contenu', 'Highlight': 'Mise en avant',
    'Items': 'Articles', 'Currency': 'Devise', 'Language': 'Langue', 'Discount': 'Remise', 'Total': 'Total', 'Total label': 'Libellé du total', 'Discount label': 'Libellé de la remise',
    'Value': 'Valeur', 'Label': 'Libellé', 'Centre': 'Centre', 'Tone': 'Ton', 'Icon': 'Icône', 'On': 'Activé', 'State': 'État', 'Kind': 'Type', 'Header': 'En-tête', 'Rows': 'Lignes',
    "Result label": "Libellé du résultat",
    "the label in the success or error state; empty: the label": "le libellé dans l’état succès ou erreur ; vide : le libellé",
    "Field": "Champ",
    "the label above the box; empty: none": "le libellé au-dessus de la case ; vide : aucun",
    "what is typed in it": "ce qui y est tapé",
    "Placeholder": "Texte indicatif",
    "shown while nothing is typed": "montré tant que rien n’est tapé",
    "Typed": "Tapé",
    "how much of the value is typed: key it from 0 to 1": "la part de la valeur déjà tapée : animez-la de 0 à 1",
    "focus shows the caret and the accent border; error and success colour the border and the message": "focus montre le curseur et la bordure de l’accent ; erreur et succès colorent la bordure et le message",
    "Message": "Message",
    "a line under the box: a hint, an error or a confirmation; empty: none": "une ligne sous la case : une aide, une erreur ou une confirmation ; vide : aucune",
    "Hidden": "Masqué",
    "a password: dots in place of the letters": "un mot de passe : des points à la place des lettres",
    "Select": "Liste déroulante",
    "the option shown in the box": "le choix montré dans la case",
    "Options": "Choix",
    "the list it opens": "la liste qu’elle ouvre",
    "Open": "Ouverture",
    "0: closed, 1: the list shown in full; key it to unfold": "0 : fermée, 1 : la liste montrée en entier ; animez-la pour la déplier",
    "the option under the pointer, from 0; between two, the band slides; -1: none": "le choix sous le pointeur, à partir de 0 ; entre deux, la bande glisse ; -1 : aucun",
    "a line under the box; empty: none": "une ligne sous la case ; vide : aucune",
    "Search": "Recherche",
    "Query": "Requête",
    "what is typed": "ce qui est tapé",
    "how much of the query is typed: key it from 0 to 1; the results come once it is all typed": "la part de la requête déjà tapée : animez-la de 0 à 1 ; les résultats arrivent une fois tout tapé",
    "Results": "Résultats",
    "the lines under the bar": "les lignes sous la barre",
    "Results shown": "Résultats montrés",
    "how many of the results are in: key it to bring them one by one": "la part des résultats arrivés : animez-la pour les amener un par un",
    "Tabs": "Onglets",
    "their names, in order": "leurs noms, dans l’ordre",
    "Active": "Actif",
    "the active tab, from 0; key it and the mark slides from one tab to the next": "l’onglet actif, à partir de 0 ; animez-le et le repère glisse d’un onglet au suivant",
    "Style": "Style",
    "a line under the active tab, or a pill behind it": "un trait sous l’onglet actif, ou une pilule derrière lui",
    "Menu": "Menu",
    "[{ label, shortcut?, danger? } or { divider: true }, …]": "[{ label, shortcut?, danger? } ou { divider: true }, …]",
    "0: closed, 1: open; key it and the menu grows from its top corner": "0 : fermé, 1 : ouvert ; animez-le et le menu grandit depuis son coin du haut",
    "Opens from": "S’ouvre depuis",
    "the top corner it grows from": "le coin du haut d’où il grandit",
    "the item under the pointer, from 0 (dividers not counted); -1: none": "l’élément sous le pointeur, à partir de 0 (séparateurs non comptés) ; -1 : aucun",
    "Window": "Fenêtre",
    "one or two sentences; empty: none": "une ou deux phrases ; vide : aucune",
    "Main button": "Bouton principal",
    "Second button": "Second bouton",
    "empty: none": "vide : aucun",
    "Destructive": "Destructif",
    "the main button in the error colour": "le bouton principal dans la couleur d’erreur",
    "0: gone, 1: shown; key it and the window grows in, the screen dimming behind it": "0 : absente, 1 : montrée ; animez-la et la fenêtre grandit, l’écran s’assombrissant derrière",
    "Dim behind": "Assombrir derrière",
    "darken what is behind the window (the device's screen clips it)": "assombrir ce qui est derrière la fenêtre (l’écran de l’appareil le découpe)",
    "Settings": "Paramètres",
    "Sections": "Sections",
    "[{ title, items: [{ label, on? (0 to 1: a switch) or value? (a word and a chevron) }] }, …]": "[{ title, items: [{ label, on? (0 à 1 : un interrupteur) ou value? (un mot et un chevron) }] }, …]",
    "Flip": "Bascule",
    "slides every switch that is off towards on: key it for a setting to change on screen": "fait glisser vers « activé » chaque interrupteur éteint : animez-la pour qu’un réglage change à l’écran",
    "Calendar": "Calendrier",
    "Month": "Mois",
    "YYYY-MM": "AAAA-MM",
    "how the month and the days are named: en, fr": "la langue des noms du mois et des jours : en, fr",
    "First day": "Premier jour",
    "the day a week starts on: 1 Monday, 0 Sunday": "le jour où commence la semaine : 1 lundi, 0 dimanche",
    "Day chosen": "Jour choisi",
    "the day in the accent; key it and the mark moves from day to day; 0: none": "le jour dans l’accent ; animez-le et la marque passe de jour en jour ; 0 : aucun",
    "Days with events": "Jours avec événements",
    "the days with a dot under them": "les jours marqués d’un point",
    "Today": "Aujourd’hui",
    "the day ringed; 0: none": "le jour cerclé ; 0 : aucun",
    "Player": "Lecteur",
    "Artist": "Artiste",
    "Cover": "Pochette",
    "a square picture; empty: a gradient in the accent": "une image carrée ; vide : un dégradé de l’accent",
    "Length": "Durée",
    "Progress": "Progression",
    "how far it has played; key it to move the bar and the times": "la part déjà jouée ; animez-la pour faire avancer la barre et les temps",
    "Playing": "En lecture",
    "a pause mark while it plays, a play mark when it stops": "une marque pause pendant la lecture, une marque lecture à l’arrêt",
    "Profile": "Profil",
    "Avatar": "Avatar",
    "initials, or an image asset's id": "des initiales, ou l’identifiant d’une image",
    "Name": "Nom",
    "Handle": "Identifiant",
    "a line under the name; empty: none": "une ligne sous le nom ; vide : aucune",
    "Figures": "Chiffres",
    "[{ label, value }, …]": "[{ label, value }, …]",
    "Side": "Côté",
    "a bubble from someone (left) or sent (right, in the accent)": "une bulle reçue (à gauche) ou envoyée (à droite, dans l’accent)",
    "From": "De",
    "the sender, or the app for a notification": "l’expéditeur, ou l’application pour une notification",
    "Time": "Heure",
    "below 0.2 the typing dots, then the text appearing; key it from 0 to 1": "sous 0,2 les points de frappe, puis le texte qui apparaît ; animez-le de 0 à 1",
    "Payment card": "Carte de paiement",
    "Last four": "Quatre derniers chiffres",
    "the only figures shown; the rest is masked": "les seuls chiffres montrés ; le reste est masqué",
    "Expiry": "Expiration",
    "Card label": "Mention de la carte",
    "a word at the top: no real brand": "un mot en haut : aucune marque réelle",
    "Shine": "Reflet",
    "a light crossing the card from left to right: key it from 0 to 1": "une lumière qui traverse la carte de gauche à droite : animez-la de 0 à 1",
    "Dashboard": "Tableau de bord",
    "Tiles": "Tuiles",
    "[{ label, value, delta? }, …]: a delta starting with + is green, with - red": "[{ label, value, delta? }, …] : un écart qui commence par + est vert, par - rouge",
    "Curve": "Courbe",
    "the values of the small curve; fewer than two: none": "les valeurs de la petite courbe ; moins de deux : aucune",
    "Curve label": "Libellé de la courbe",
    "the tiles coming in, then the curve drawn on: key it from 0 to 1": "les tuiles qui arrivent, puis la courbe tracée : animez-la de 0 à 1",
    "Hover": "Survol",
    "the pointer over it, 0 to 1: a light tint; key it for the pointer to come and go": "le pointeur dessus, de 0 à 1 : une légère teinte ; animez-le pour que le pointeur vienne et reparte",
    "Press": "Appui",
    "pressed, 0 to 1: it sinks a little and darkens; key it up and down for a tap": "appuyé, de 0 à 1 : la pièce s’enfonce un peu et fonce ; animez-le aller-retour pour un toucher",
    "Phase": "Phase",
    "one number for the whole round: 0 the label, 1 loading, 2 to 3 the result arriving (success, or error with a shake); key it 0 → 1 → 2 → 3": "un nombre pour tout le parcours : 0 le libellé, 1 le chargement, de 2 à 3 le résultat qui arrive (succès, ou erreur avec une secousse) ; animez-le 0 → 1 → 2 → 3",
    "Outcome": "Issue",
    "what the phase ends on": "ce sur quoi la phase finit",
    "Shake": "Secousse",
    "an error's shake, 0 to 1: key it from 0 to 1 as the error comes": "la secousse d’une erreur, de 0 à 1 : animez-la de 0 à 1 quand l’erreur arrive",
    'Fill a screen with pieces': 'Remplir un écran de pièces', 'Into': 'Dans', 'Pieces': 'Pièces', 'Gap (px)': 'Espace (px)',
    'a smaller line under the text; empty: none': 'une ligne plus petite sous le texte ; vide : aucune',
    'ticked, and its text dimmed': 'cochée, et son texte atténué',
    'a figure or a word at the right end': 'un chiffre ou un mot au bout à droite',
    'the piece\'s width: its type, spacing and radii follow it': 'la largeur de la pièce : son texte, ses espaces et ses arrondis la suivent',
    'type and spacing, relative to the width': 'le texte et les espaces, relativement à la largeur',
    'a list of short lines': 'une liste de lignes courtes',
    'a pill at the top right; empty: none': 'une pastille en haut à droite ; vide : aucune',
    'the accent outlines the card and colours its name': 'l\'accent cerne la carte et colore son nom',
    '[{ name, qty, price }, …]': '[{ name, qty, price }, …]',
    'the code: EUR, USD, GBP': 'le code : EUR, USD, GBP',
    'how the amounts are written: en, fr': 'la façon d\'écrire les montants : en, fr',
    'the amount taken off the sum': 'le montant retiré de la somme',
    '0: the sum less the discount; key it to count up': '0 : la somme moins la remise ; keyframez-le pour compter',
    '0 to 1: key it to fill the ring': 'de 0 à 1 : keyframez-le pour remplir l\'anneau',
    'the caption under the ring': 'la légende sous l\'anneau',
    'the figure in the middle; empty: the value in percent': 'le chiffre au milieu ; vide : la valeur en pourcents',
    '0 to 1: key it to fill the bar': 'de 0 à 1 : keyframez-le pour remplir la barre',
    'a figure at the right end': 'un chiffre au bout à droite',
    'a Lucide icon among a few; the Icons pack draws any other as a layer beside the toast': 'une icône Lucide parmi quelques-unes ; le pack Icônes dessine toute autre icône en calque à côté de la notification',
    'one line under the title; empty: none': 'une ligne sous le titre ; vide : aucune',
    '0: off, 1: on; key it from 0 to 1 for the switch to slide': '0 : éteint, 1 : allumé ; keyframez-le de 0 à 1 pour faire glisser l\'interrupteur',
    'the column titles: the first at the left, the last at the right, one between them centred': 'les titres des colonnes : le premier à gauche, le dernier à droite, un entre les deux au centre',
    '[{ avatar (initials or an image asset), name, value, sub? }, …]': '[{ avatar (initiales ou une image), name, value, sub ? }, …]',
    "interface pieces (rows, cards, a cart, rings, bars, toasts, toggles, buttons, tables, fields, lists, search, tabs, menus, windows, settings, a calendar, a player, a profile, messages, a payment card, a dashboard) stacked from the top of the screen device-screen made, each sized from that screen and entering in turn": "des pièces d’interface (lignes, cartes, un panier, anneaux, barres, notifications, interrupteurs, boutons, tableaux, champs, listes, recherche, onglets, menus, fenêtres, paramètres, un calendrier, un lecteur, un profil, des messages, une carte de paiement, un tableau de bord) empilées depuis le haut de l’écran fait par device-screen, chacune dimensionnée d’après cet écran et entrant à son tour",
    'the content group device-screen made ("Phone · content"), by its id or its name': 'le groupe de contenu fait par device-screen (« Phone · content »), par son identifiant ou son nom',
    'light by default; the screen takes the theme\'s colour': 'clair par défaut ; l\'écran prend la couleur du thème',
    'a line above the pieces': 'une ligne au-dessus des pièces',
    "from the top down: { piece (one of the pack's pieces: row, field, tabs, calendar…), props?, at? }, the props being the content: names, figures, states": "de haut en bas : { piece (une des pièces du pack : row, field, tabs, calendar…), props ?, at ? }, les props étant le contenu : noms, chiffres, états",
    'between pieces: half a margin by default': 'entre les pièces : une demi-marge par défaut',
    'the film\'s typeface, for every piece': 'la police du film, pour chaque pièce',
  },
};
