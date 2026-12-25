// UI walkthrough: a phone or a browser window showing a screenshot, scrolled
// and walked through by a cursor that clicks. The `walkthrough` tool lays out
// a sequence of screens as cuts, each with its caption; the cursor is added
// and keyed by hand (or by the assistant) where the taps happen.

function drawBrowserBar(ctx, w, barH, url, font, light = false) {
  ctx.fillStyle = light ? '#EEF0F3' : '#12171D';
  ctx.beginPath(); ctx.roundRect(0, 0, w, barH, [barH * 0.35, barH * 0.35, 0, 0]); ctx.fill();
  const dots = ['#FF5F57', '#FEBC2E', '#28C840'];
  dots.forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(barH * 0.5 + i * barH * 0.42, barH * 0.5, barH * 0.11, 0, Math.PI * 2); ctx.fill(); });
  if (url) {
    ctx.fillStyle = light ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.roundRect(w * 0.24, barH * 0.2, w * 0.52, barH * 0.6, barH * 0.3); ctx.fill();
    ctx.fillStyle = light ? 'rgba(0,0,0,0.62)' : 'rgba(255,255,255,0.75)';
    ctx.font = `500 ${Math.round(barH * 0.4)}px ${font || ''}system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(url, w / 2, barH * 0.52);
  }
}

function drawWindowBar(ctx, w, barH, title, font) {
  // a title bar and tabs, no address bar: the code pack's window shares the family
  ctx.fillStyle = '#12171D';
  ctx.beginPath(); ctx.roundRect(0, 0, w, barH, [barH * 0.35, barH * 0.35, 0, 0]); ctx.fill();
  const tabW = Math.min(w * 0.32, barH * 4.6);
  const tab = (x, label, active) => {
    ctx.fillStyle = active ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.06)';
    ctx.beginPath(); ctx.roundRect(x, barH * 0.16, tabW, barH * 0.84, [barH * 0.18, barH * 0.18, 0, 0]); ctx.fill();
    if (label) {
      ctx.fillStyle = active ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.4)';
      ctx.font = `500 ${Math.round(barH * 0.32)}px ${font || ''}system-ui, sans-serif`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(String(label).slice(0, 24), x + barH * 0.22, barH * 0.62, tabW - barH * 0.4);
    }
  };
  tab(barH * 0.55, title, true);
  tab(barH * 0.55 + tabW + barH * 0.08, '', false);
}

/** a colour lightened (k > 0) or darkened (k < 0) toward white or black: the faces of a box, the deck of a laptop */
function shade(hex, k) {
  const m = /^#?([0-9a-f]{6})/i.exec(String(hex ?? ''));
  const n = m ? parseInt(m[1], 16) : 0x12171d;
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k)));
  return `rgb(${ch.join(',')})`;
}

/**
 * The frames added by plan F10, each in its box (the layer's size, its centre the origin): `screen` gives the
 * screen or the printed area, `body` draws what is under it, `over` what goes over it (a camera, a chip, the
 * curve of a mug). `cover`: a picture fills the area whole (a print), instead of fitting its width and scrolling.
 * `ratio` is the frame's width over its height when only its height is given.
 */
const KINDS = {
  'phone-punch': {
    ratio: 0.5,
    screen: (w, h) => ({ x: -w / 2 + w * 0.035, y: -h / 2 + w * 0.035, w: w * 0.93, h: h - w * 0.07, radius: w * 0.065 }),
    body(ctx, w, h, p) { ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.09); ctx.fill(); },
    over(ctx, w, h, p) { ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.arc(0, -h / 2 + w * 0.075, w * 0.025, 0, Math.PI * 2); ctx.fill(); },
  },
  'phone-home': {
    ratio: 0.5,
    screen: (w, h) => ({ x: -w / 2 + w * 0.06, y: -h / 2 + h * 0.11, w: w * 0.88, h: h * 0.78, radius: w * 0.01 }),
    body(ctx, w, h, p) {
      ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.13); ctx.fill();
      ctx.strokeStyle = shade(p.bezel, 0.25); ctx.lineWidth = Math.max(1, w * 0.008);
      ctx.beginPath(); ctx.arc(0, h / 2 - h * 0.055, w * 0.07, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = shade(p.bezel, 0.2); ctx.beginPath(); ctx.roundRect(-w * 0.09, -h / 2 + h * 0.05, w * 0.18, w * 0.022, w * 0.011); ctx.fill();
    },
  },
  tablet: {
    ratio: 4 / 3,
    screen: (w, h) => { const b = Math.min(w, h) * 0.055; return { x: -w / 2 + b, y: -h / 2 + b, w: w - b * 2, h: h - b * 2, radius: Math.min(w, h) * 0.02 }; },
    body(ctx, w, h, p) { ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.06); ctx.fill(); },
    over(ctx, w, h, p) { const b = Math.min(w, h) * 0.055; ctx.fillStyle = shade(p.bezel, 0.2); ctx.beginPath(); ctx.arc(0, -h / 2 + b / 2, b * 0.14, 0, Math.PI * 2); ctx.fill(); },
  },
  laptop: {
    ratio: 1.6,
    screen: (w, h) => { const lw = w * 0.82, lh = h * 0.86, b = lw * 0.025; return { x: -lw / 2 + b, y: -h / 2 + b * 1.6, w: lw - b * 2, h: lh - b * 1.6 - b * 2.2, radius: 0 }; },
    body(ctx, w, h, p) {
      const lw = w * 0.82, lh = h * 0.86, top = -h / 2;
      ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.roundRect(-lw / 2, top, lw, lh, [lw * 0.03, lw * 0.03, 0, 0]); ctx.fill();
      // the deck: wider than the lid, with the notch the lid opens from
      const y = top + lh, dh = h - lh;
      ctx.fillStyle = shade(p.bezel, 0.55);
      ctx.beginPath(); ctx.moveTo(-lw / 2, y); ctx.lineTo(lw / 2, y); ctx.lineTo(w / 2, y + dh * 0.7); ctx.quadraticCurveTo(w / 2, y + dh, w / 2 - dh * 0.3, y + dh); ctx.lineTo(-w / 2 + dh * 0.3, y + dh); ctx.quadraticCurveTo(-w / 2, y + dh, -w / 2, y + dh * 0.7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = shade(p.bezel, 0.35); ctx.beginPath(); ctx.roundRect(-w * 0.08, y, w * 0.16, dh * 0.28, [0, 0, dh * 0.14, dh * 0.14]); ctx.fill();
    },
    over(ctx, w, h, p) { const lw = w * 0.82, b = lw * 0.025; ctx.fillStyle = shade(p.bezel, 0.2); ctx.beginPath(); ctx.arc(0, -h / 2 + b * 0.8, b * 0.25, 0, Math.PI * 2); ctx.fill(); },
  },
  monitor: {
    ratio: 1.45,
    screen: (w, h) => { const ph = h * 0.8, b = w * 0.018; return { x: -w / 2 + b, y: -h / 2 + b, w: w - b * 2, h: ph - b - b * 2.4, radius: 0 }; },
    body(ctx, w, h, p) {
      const ph = h * 0.8, top = -h / 2;
      ctx.fillStyle = shade(p.bezel, 0.3);
      ctx.beginPath(); ctx.moveTo(-w * 0.05, top + ph); ctx.lineTo(w * 0.05, top + ph); ctx.lineTo(w * 0.04, h / 2 - h * 0.035); ctx.lineTo(-w * 0.04, h / 2 - h * 0.035); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.roundRect(-w * 0.17, h / 2 - h * 0.045, w * 0.34, h * 0.045, h * 0.02); ctx.fill();
      ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.roundRect(-w / 2, top, w, ph, w * 0.012); ctx.fill();
    },
  },
  watch: {
    ratio: 0.6,
    screen: (w, h) => { const cw = w * 0.88, ch = h * 0.5, b = cw * 0.08; return { x: -w / 2 + b, y: -ch / 2 + b, w: cw - b * 2, h: ch - b * 2, radius: cw * 0.2 }; },
    body(ctx, w, h, p) {
      const cw = w * 0.88, ch = h * 0.5, sw = cw * 0.72, cx = -w / 2 + cw / 2;
      ctx.fillStyle = shade(p.bezel, 0.18);
      ctx.beginPath(); ctx.roundRect(cx - sw / 2, -h / 2, sw, h / 2, sw * 0.18); ctx.fill();
      ctx.beginPath(); ctx.roundRect(cx - sw / 2, 0, sw, h / 2, sw * 0.18); ctx.fill();
      ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.roundRect(-w / 2, -ch / 2, cw, ch, cw * 0.28); ctx.fill();
      ctx.fillStyle = shade(p.bezel, 0.3); ctx.beginPath(); ctx.roundRect(-w / 2 + cw - cw * 0.02, -ch * 0.16, w - cw + cw * 0.02, ch * 0.2, ch * 0.04); ctx.fill();
    },
  },
  'browser-light': {
    ratio: 1100 / 720, bar: true,
    screen: (w, h) => ({ x: -w / 2, y: -h / 2 + h * 0.075, w, h: h - h * 0.075, radius: w * 0.012 }),
    body(ctx, w, h, p) { ctx.fillStyle = '#D9DDE3'; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.012); ctx.fill(); },
    over(ctx, w, h, p, font) { ctx.save(); ctx.translate(-w / 2, -h / 2); drawBrowserBar(ctx, w, h * 0.075, p.url, font, true); ctx.restore(); },
  },
  desktop: {
    ratio: 1100 / 720, bar: true,
    screen: (w, h) => ({ x: -w / 2, y: -h / 2 + h * 0.06, w, h: h - h * 0.06, radius: w * 0.008 }),
    body(ctx, w, h, p) { ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.008); ctx.fill(); },
    over(ctx, w, h, p, font) {
      const bh = h * 0.06;
      ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, bh, [w * 0.008, w * 0.008, 0, 0]); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = Math.max(1, bh * 0.06);
      const y = -h / 2 + bh / 2, s = bh * 0.16;
      // minimise, maximise, close: three plain glyphs on the right
      let x = w / 2 - bh * 2.6; ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.stroke();
      x = w / 2 - bh * 1.7; ctx.strokeRect(x - s, y - s, s * 2, s * 2);
      x = w / 2 - bh * 0.8; ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke();
      if (p.url) { ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = `500 ${Math.round(bh * 0.42)}px ${font}system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(String(p.url).slice(0, 40), -w / 2 + bh * 0.5, y, w - bh * 3.6); }
    },
  },
  card: {
    ratio: 85.6 / 54, cover: true,
    screen: (w, h) => ({ x: -w / 2, y: -h / 2, w, h, radius: w * 0.045 }),
    body(ctx, w, h, p) { ctx.fillStyle = p.fill; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.045); ctx.fill(); },
    over(ctx, w, h) {
      const cx = -w * 0.32, cy = -h * 0.04, cw = w * 0.13, ch = h * 0.17;
      ctx.fillStyle = '#D6B25E'; ctx.beginPath(); ctx.roundRect(cx - cw / 2, cy - ch / 2, cw, ch, cw * 0.15); ctx.fill();
      ctx.strokeStyle = 'rgba(110,80,20,0.55)'; ctx.lineWidth = Math.max(1, w * 0.003);
      ctx.beginPath(); ctx.moveTo(cx - cw / 2, cy); ctx.lineTo(cx + cw / 2, cy); ctx.moveTo(cx - cw * 0.15, cy - ch / 2); ctx.lineTo(cx - cw * 0.15, cy + ch / 2); ctx.moveTo(cx + cw * 0.15, cy - ch / 2); ctx.lineTo(cx + cw * 0.15, cy + ch / 2); ctx.stroke();
      // the waves of contactless payment beside the chip
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1, w * 0.006);
      for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(cx + cw * 0.9, cy, w * 0.018 * i, -0.6, 0.6); ctx.stroke(); }
    },
  },
  poster: {
    ratio: 1 / Math.SQRT2, cover: true,
    screen: (w, h) => { const m = w * 0.045; return { x: -w / 2 + m, y: -h / 2 + m, w: w - m * 2, h: h - m * 2, radius: 0 }; },
    body(ctx, w, h) { ctx.fillStyle = '#FBFAF7'; ctx.fillRect(-w / 2, -h / 2, w, h); },
    over(ctx, w, h) {
      ctx.fillStyle = 'rgba(235,228,205,0.75)';
      for (const sx of [-1, 1]) { ctx.save(); ctx.translate(sx * (w / 2 - w * 0.06), -h / 2 + w * 0.015); ctx.rotate(sx * -0.6); ctx.fillRect(-w * 0.09, -w * 0.022, w * 0.18, w * 0.044); ctx.restore(); }
    },
  },
  box: {
    ratio: 1, cover: true,
    screen: (w, h) => ({ x: -w / 2, y: -h / 2 + h * 0.22, w: w * 0.74, h: h * 0.78, radius: 0 }),
    body(ctx, w, h, p) {
      const fx = -w / 2, fy = -h / 2 + h * 0.22, fw = w * 0.74, fh = h * 0.78, dx = w * 0.26, dy = h * 0.22;
      ctx.fillStyle = shade(p.bezel, 0.25); ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + dx, fy - dy); ctx.lineTo(fx + fw + dx, fy - dy); ctx.lineTo(fx + fw, fy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = shade(p.bezel, -0.3); ctx.beginPath(); ctx.moveTo(fx + fw, fy); ctx.lineTo(fx + fw + dx, fy - dy); ctx.lineTo(fx + fw + dx, fy + fh - dy); ctx.lineTo(fx + fw, fy + fh); ctx.closePath(); ctx.fill();
    },
    over(ctx, w, h) {
      const fx = -w / 2, fy = -h / 2 + h * 0.22, fw = w * 0.74, fh = h * 0.78;
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = Math.max(1, w * 0.003); ctx.strokeRect(fx, fy, fw, fh);
    },
  },
  mug: {
    ratio: 1.15, cover: true,
    screen: (w, h) => { const bw = w * 0.72, bh = h * 0.86; return { x: -w / 2 + bw * 0.12, y: -h / 2 + (h - bh) + bh * 0.16, w: bw * 0.76, h: bh * 0.62, radius: 0 }; },
    body(ctx, w, h, p) {
      const bw = w * 0.72, bh = h * 0.86, x = -w / 2, y = -h / 2 + (h - bh);
      ctx.strokeStyle = p.bezel; ctx.lineWidth = w * 0.07;
      ctx.beginPath(); ctx.ellipse(x + bw, y + bh * 0.47, w * 0.15, bh * 0.25, 0, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + bw, y); ctx.lineTo(x + bw, y + bh - bw * 0.06); ctx.quadraticCurveTo(x + bw, y + bh, x + bw - bw * 0.08, y + bh); ctx.lineTo(x + bw * 0.08, y + bh); ctx.quadraticCurveTo(x, y + bh, x, y + bh - bw * 0.06); ctx.closePath(); ctx.fill();
    },
    over(ctx, w, h, p) {
      const bw = w * 0.72, bh = h * 0.86, x = -w / 2, y = -h / 2 + (h - bh);
      // the round of the cup: its sides darker, a highlight left of the middle, the rim and the coffee
      const g = ctx.createLinearGradient(x, 0, x + bw, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.28)'); g.addColorStop(0.18, 'rgba(0,0,0,0.05)'); g.addColorStop(0.32, 'rgba(255,255,255,0.22)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(0.82, 'rgba(0,0,0,0.08)'); g.addColorStop(1, 'rgba(0,0,0,0.32)');
      ctx.fillStyle = g; ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = shade(p.bezel, -0.25); ctx.beginPath(); ctx.ellipse(x + bw / 2, y, bw / 2, bh * 0.06, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3B2418'; ctx.beginPath(); ctx.ellipse(x + bw / 2, y + bh * 0.012, bw * 0.44, bh * 0.045, 0, 0, Math.PI * 2); ctx.fill();
    },
  },
  tshirt: {
    ratio: 1, cover: true,
    screen: (w, h) => ({ x: -w * 0.19, y: -h * 0.2, w: w * 0.38, h: h * 0.4, radius: 0 }),
    body(ctx, w, h, p) {
      ctx.fillStyle = p.bezel; ctx.beginPath();
      ctx.moveTo(-w * 0.14, -h / 2); ctx.quadraticCurveTo(0, -h / 2 + h * 0.12, w * 0.14, -h / 2);
      ctx.lineTo(w * 0.34, -h / 2 + h * 0.06); ctx.lineTo(w / 2, -h / 2 + h * 0.28); ctx.lineTo(w * 0.36, -h / 2 + h * 0.38); ctx.lineTo(w * 0.3, -h / 2 + h * 0.31);
      ctx.lineTo(w * 0.3, h / 2); ctx.lineTo(-w * 0.3, h / 2); ctx.lineTo(-w * 0.3, -h / 2 + h * 0.31); ctx.lineTo(-w * 0.36, -h / 2 + h * 0.38); ctx.lineTo(-w / 2, -h / 2 + h * 0.28); ctx.lineTo(-w * 0.34, -h / 2 + h * 0.06);
      ctx.closePath(); ctx.fill();
    },
    over(ctx, w, h, p) {
      ctx.strokeStyle = shade(p.bezel, -0.25); ctx.lineWidth = Math.max(1, w * 0.012);
      ctx.beginPath(); ctx.moveTo(-w * 0.14, -h / 2); ctx.quadraticCurveTo(0, -h / 2 + h * 0.12, w * 0.14, -h / 2); ctx.stroke();
      const g = ctx.createLinearGradient(-w * 0.3, 0, w * 0.3, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.16)'); g.addColorStop(0.3, 'rgba(0,0,0,0)'); g.addColorStop(0.7, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.16)');
      ctx.fillStyle = g; ctx.fillRect(-w * 0.3, -h / 2 + h * 0.06, w * 0.6, h * 0.94);
    },
  },
};

/**
 * The screen of a frame of this size, in the frame's local space (its centre is
 * the origin): its rectangle, its corner radius, and the numbers the drawing
 * needs (the inset of a phone's bezel, the height of a browser's bar, the
 * frame's own radius).
 */
export function screenOf({ size: [w, h], device }) {
  const kind = KINDS[device];
  if (kind) { const s = kind.screen(w, h); return { ...s, inset: 0, bar: 0, frame: s.radius }; }
  const isPhone = device === 'phone';
  const inset = isPhone ? w * 0.035 : 0, bar = isPhone ? 0 : h * 0.075;
  const frame = isPhone ? w * 0.09 : w * 0.02;
  return { x: -w / 2 + inset, y: -h / 2 + inset + bar, w: w - inset * 2, h: h - inset * 2 - bar, radius: frame * (isPhone ? 0.72 : 0.6), inset, bar, frame };
}

const device = {
  type: 'ui.device', title: 'Device', category: 'UI',
  // added from the menu: the frame sized for a 1080 px frame, scaled with any other (plan C7)
  sized: { at: 1080, props: ['size'] },
  ai: { when: 'a phone, browser or window frame around an interface: a screenshot in screen, scrolled slowly while the voice speaks (one layer per screen, cut between them), or an interface built in layers, laid with the device-screen tool', avoid: 'scrolling faster than the eye can follow; a screenshot wider than the frame\'s screen (it fits by width)' },
  props: {
    screen: { type: 'asset', assetType: 'image', default: null, nullable: true, label: 'Screenshot', animatable: false },
    device: { type: 'enum', default: 'phone', options: ['phone', 'browser', 'window', ...Object.keys(KINDS)], label: 'Device', animatable: false },
    scroll: { type: 'number', default: 0, min: 0, max: 1, step: 0.001, label: 'Scroll', description: '0: the top of the screenshot; animate it for the pan' },
    url: { type: 'string', default: '', label: 'Address', animatable: false, description: 'browser: the address in the bar; window: the title in the bar' },
    bezel: { type: 'color', default: '#12171D', label: 'Frame', animatable: false },
    shadow: { type: 'bool', default: true, label: 'Shadow', animatable: false },
    size: { type: 'vec2', default: [560, 1120], label: 'Size', unit: 'px' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
    fill: { type: 'color', default: '#FFFFFF', label: 'Screen colour', animatable: false, description: 'the screen when there is no screenshot' },
    part: { type: 'enum', default: 'whole', options: ['whole', 'under', 'over'], label: 'Part', animatable: false, description: 'whole: the frame and its screenshot; under: the shadow, the frame and the screen; over: the notch or the bar, drawn over an interface built in layers' },
  },
  bounds: ({ size: [w, h] }) => ({ x: -w / 2, y: -h / 2, w, h }),
  path({ size: [w, h] }) { const s = new Path2D(); s.rect(-w / 2, -h / 2, w, h); return s; },
  render: {
    canvas2d(ctx, p, host) {
      const [w, h] = p.size;
      if (w <= 0 || h <= 0) return;
      const part = p.part ?? 'whole', drawUnder = part !== 'over', drawOver = part !== 'under';
      let img = null;
      try { img = host.asset(p.screen); } catch { img = null; }
      const iw = img ? (img.naturalWidth || img.width) : 0, ih = img ? (img.naturalHeight || img.height) : 0;
      let family = '';
      if (p.font) { try { family = `"${host.asset(p.font)}", `; } catch { family = ''; } }
      const kind = KINDS[p.device];
      if (kind) {
        const sc = kind.screen(w, h);
        if (drawUnder) {
          ctx.save();
          if (p.shadow) { ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = Math.min(w, h) * 0.07; ctx.shadowOffsetY = Math.min(w, h) * 0.018; }
          kind.body(ctx, w, h, p);
          ctx.restore();
          ctx.save();
          ctx.beginPath(); ctx.roundRect(sc.x, sc.y, sc.w, sc.h, sc.radius); ctx.clip();
          if (iw && ih) {
            // a print is covered whole; a screen fits the width and scrolls
            if (kind.cover) { const k = Math.max(sc.w / iw, sc.h / ih); ctx.drawImage(img, sc.x + (sc.w - iw * k) / 2, sc.y + (sc.h - ih * k) / 2, iw * k, ih * k); }
            else {
              const scale = sc.w / iw, total = ih * scale;
              if (total >= sc.h) ctx.drawImage(img, sc.x, sc.y - Math.max(0, total - sc.h) * clamp01(p.scroll), sc.w, total);
              else { const k = sc.h / ih; ctx.drawImage(img, sc.x + (sc.w - iw * k) / 2, sc.y, iw * k, sc.h); }
            }
          } else { ctx.fillStyle = p.fill; ctx.fillRect(sc.x, sc.y, sc.w, sc.h); }
          ctx.restore();
        }
        if (drawOver && kind.over) { ctx.save(); kind.over(ctx, w, h, p, family); ctx.restore(); }
        return;
      }
      const isPhone = p.device === 'phone';
      const { x: sx, y: sy, w: screenW, h: screenH, inset, bar: barH, frame: radius } = screenOf(p);

      if (drawUnder) {
        if (p.shadow) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = w * 0.08; ctx.shadowOffsetY = w * 0.02; ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, radius); ctx.fill(); ctx.restore(); }
        else { ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, radius); ctx.fill(); }
      }
      // the bars are drawn from their own top left corner: the frame's origin is its centre
      if (drawOver && !isPhone) { ctx.save(); ctx.translate(-w / 2, -h / 2); (p.device === 'window' ? drawWindowBar : drawBrowserBar)(ctx, w, barH, p.url, family); ctx.restore(); }
      // the screen: the screenshot fits the width, the scroll pans it; without one, its colour
      if (drawUnder) {
        ctx.save();
        ctx.beginPath(); ctx.roundRect(sx, sy, screenW, screenH, isPhone ? radius * 0.72 : [0, 0, radius * 0.6, radius * 0.6]); ctx.clip();
        if (iw && ih) {
          const scale = screenW / iw, total = ih * scale;
          // a screenshot taller than the screen fits its width and scrolls; a shorter picture covers the screen
          if (total >= screenH) ctx.drawImage(img, sx, sy - Math.max(0, total - screenH) * clamp01(p.scroll), screenW, total);
          else { const k = screenH / ih; ctx.drawImage(img, sx + (screenW - iw * k) / 2, sy, iw * k, screenH); }
        } else {
          ctx.fillStyle = p.fill;
          ctx.fillRect(sx, sy, screenW, screenH);
        }
        ctx.restore();
      }
      // the notch of the phone, drawn over the screen
      if (drawOver && isPhone) { ctx.fillStyle = p.bezel; ctx.beginPath(); ctx.roundRect(-w * 0.14, -h / 2 + inset * 0.45, w * 0.28, w * 0.055, w * 0.03); ctx.fill(); }
    },
  },
};

const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

const cursor = {
  type: 'ui.cursor', title: 'Cursor', category: 'UI',
  // added from the menu: twice the size in a 1080 px frame, where a desktop pointer reads too small on video (plan C7)
  sized: { at: 540, props: ['scale'] },
  ai: { when: 'showing where to tap or click on a walkthrough: key the position between steps, and the click from 0 to 1 and back at the moment of the tap', avoid: 'a cursor without a click for more than a few seconds (the viewer loses it)' },
  props: {
    pos: { type: 'vec2', default: [0, 0], label: 'Position' },
    click: { type: 'number', default: 0, min: 0, max: 1, step: 0.01, label: 'Click', description: '0 at rest; key it up and down at each tap: it draws the ripple' },
    color: { type: 'paint', default: '#FFFFFF', label: 'Cursor' },
    scale: { type: 'number', default: 1, min: 0.2, step: 0.05, unit: 'x', label: 'Scale' },
  },
  bounds(p) { return { x: p.pos[0] - 40, y: p.pos[1] - 40, w: 120, h: 140 }; },
  render: {
    canvas2d(ctx, p, host) {
      void host;
      const [x, y] = p.pos, s = p.scale;
      // the ripple first, under the pointer
      if (p.click > 0.01) {
        const ripple = clamp01(p.click);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 1 - ripple;
        ctx.lineWidth = Math.max(2, 10 * s * (1 - ripple));
        ctx.beginPath(); ctx.arc(x + 14 * s, y + 14 * s, 14 * s + 66 * s * ripple, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // the classic pointer, tilted into place
      ctx.save();
      ctx.translate(x, y); ctx.scale(s, s);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(0, 44); ctx.lineTo(11, 33); ctx.lineTo(19, 51); ctx.lineTo(28, 47); ctx.lineTo(20, 29); ctx.lineTo(34, 28);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    },
  },
};

/** the frame's proportions when only its height is given: a phone's 1:2, a browser's 1100:720 */
const FRAME_RATIO = { phone: 0.5, browser: 1100 / 720, window: 1100 / 720, ...Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.ratio])) };
const FRAME_NAME = { phone: 'Phone', browser: 'Browser', window: 'Window', 'phone-punch': 'Phone', 'phone-home': 'Phone', tablet: 'Tablet', laptop: 'Laptop', monitor: 'Monitor', watch: 'Watch', 'browser-light': 'Browser', desktop: 'Window', card: 'Card', poster: 'Poster', box: 'Box', mug: 'Mug', tshirt: 'T-shirt' };
/** the frames that show a screen a walkthrough scrolls, and those whose bar is drawn over the content */
const SCREENS = ['phone', 'phone-punch', 'phone-home', 'tablet', 'laptop', 'monitor', 'watch', 'browser', 'browser-light', 'window', 'desktop'];
const BARRED = new Set(['browser', 'window', 'browser-light', 'desktop']);

const walkthrough = {
  name: 'walkthrough', title: 'Lay out a walkthrough',
  description: 'a sequence of screenshots in a phone or a browser frame, one composition, a cut per screen, each with an optional caption and a slow scroll',
  input: {
    type: 'object',
    properties: {
      screens: { type: 'array', title: 'Screens', description: 'the screenshots, in the order they are shown', items: { type: 'string', format: 'asset', assetType: 'image' } },
      device: { enum: SCREENS, title: 'Device', description: 'phone by default; a phone, a tablet, a watch: a vertical film; the others: a horizontal one' },
      seconds: { type: 'number', title: 'Seconds per screen', description: '2.5 by default' },
      captions: { type: 'array', title: 'Captions', description: 'one line per screen, said under it (same order)', items: { type: 'string' } },
    },
    required: ['screens'],
  },
  async run({ screens, device = 'phone', seconds = 2.5, captions }, ctx) {
    const ids = (screens ?? []).filter((s) => ctx.doc.assets[s]?.type === 'image');
    if (!ids.length) throw new Error('at least one image asset of the project is expected in screens');
    if (!SCREENS.includes(device)) throw new Error(`unknown device: ${device} (${SCREENS.join(', ')})`);
    const tall = FRAME_RATIO[device] < 1, [w, h] = tall ? [1080, 1920] : [1920, 1080];
    // the frame: the phone's and the browser's sizes of before, the others fitted in the same room
    const sizeOf = () => {
      if (device === 'phone') return [Math.round(w * 0.52), Math.round(w * 1.04)];
      if (device === 'browser') return [Math.round(w * 0.5), Math.round(h * 0.62)];
      const r = FRAME_RATIO[device], [bw, bh] = tall ? [w * 0.8, h * 0.585] : [w * 0.62, h * 0.66];
      return bw / bh > r ? [Math.round(bh * r), Math.round(bh)] : [Math.round(bw), Math.round(bw / r)];
    };
    const fps = ctx.doc.compositions[ctx.compId]?.fps ?? 30;
    const dur = +((ids.length * seconds) + 0.4).toFixed(3);
    const taken = { ...ctx.doc.compositions };
    let cid = `walkthrough-${device}`, k = 2;
    while (taken[cid]) cid = `walkthrough-${device}-${k++}`;
    taken[cid] = 1;
    const ops = [], order = [], layers = {};
    const fresh = (base) => { let id = base, n = 2; while (layers[id]) id = `${base}-${n++}`; layers[id] = 1; return id; };
    ids.forEach((asset, i) => {
      const id = fresh(`screen-${i + 1}`);
      const from = +(i * seconds).toFixed(3), to = +((i + 1) * seconds).toFixed(3);
      layers[id] = {
        type: 'ui.device', name: `Screen ${i + 1}`, in: from, out: to,
        transform: { position: [w / 2, h / 2] },
        props: { screen: asset, device, size: sizeOf() },
      };
      order.push(id);
      if (captions?.[i]) {
        const tid = fresh(`step-${i + 1}`);
        // the caption within the frame's safe area, on two balanced lines at most, where the host fits text (plan C1)
        const area = ctx.safeArea?.(w, h), size0 = Math.round(Math.min(w, h) * 0.045);
        const fitted = ctx.fitText?.(String(captions[i]), { width: area ? area.w : w * 0.9, lines: 2, max: size0, min: Math.round(size0 * 0.6), weight: 700 });
        const size = fitted ? Math.round(fitted.size) : size0, rows = fitted ? fitted.lines.length : 1;
        const y = Math.round(Math.min(h * (tall ? 0.88 : 0.9), area ? area.y + area.h - size * (0.2 + (rows - 1) * 1.2) : h));
        layers[tid] = { type: 'text', name: `Step ${i + 1}`, in: from + 0.15, out: to, transform: { position: [area ? Math.round(area.x + area.w / 2) : w / 2, y] }, props: { text: fitted ? fitted.text : String(captions[i]), size, weight: 700, align: 'center', color: '#FFFFFF' } };
        order.push(tid);
      }
    });
    const comp = { name: `Walkthrough · ${device}`, width: w, height: h, fps, duration: dur, layers, order };
    ops.push({ op: 'add', path: `/compositions/${cid}`, value: comp });
    return {
      ops, label: `Walkthrough · ${ids.length} screen(s)`,
      text: `${ids.length} screen(s) in a ${device} frame, ${seconds} s each (the composition "${comp.name}" is ${dur.toFixed(1)} s). Add a ui.cursor layer and key its position and click over the taps; the scroll of each screen is a property, animatable for a slow pan.`,
    };
  },
};


/** what covers a screen: a picture or a video sized to it (covering), or a composition scaled to cover it, centred on the screen */
function fillLayer(doc, fill, s, scroll) {
  const a = doc.assets[fill];
  // a long picture scrolled (plan F14.5): cropped to the screen, its focal point travels from its top to its bottom, eased
  const travel = scroll && a?.type === 'image' ? { focus: { $k: [{ t: +scroll[0].toFixed(3), v: [0.5, 0], ease: [0.45, 0, 0.55, 1] }, { t: +scroll[1].toFixed(3), v: [0.5, 1] }] } } : {};
  if (a?.type === 'image' || a?.type === 'video') return { type: a.type, name: a.name || fill, transform: { position: [0, 0] }, props: { [a.type]: fill, size: [s.w, s.h], fit: 'cover', ...travel } };
  const c = doc.compositions[fill], k = Math.max(s.w / c.width, s.h / c.height);
  return { type: 'comp', name: c.name || fill, transform: { position: [0, 0], scale: [+k.toFixed(4), +k.toFixed(4)] }, props: { comp: fill } };
}

/** when a scroll runs on a layer that lasts from `from` to `to`: after a short look at the top, until a short look at the bottom */
const scrollSpan = (from, to) => { const pause = Math.min(0.6, (to - from) * 0.15); return [from + pause, Math.max(from + pause + 0.1, to - pause)]; };

/** the group built as a frame (its under part, the screen that clips, the content, its over part) that this layer is or is in, if any */
function frameGroupOf(comp, id) {
  const isFrame = (g) => g?.type === 'group' && (g.children ?? []).some((k) => comp.layers[k]?.type === 'ui.device' && comp.layers[k].props?.part === 'under') && (g.children ?? []).some((k) => comp.layers[k]?.type === 'group' && comp.layers[k].clip);
  if (isFrame(comp.layers[id])) return id;
  return Object.keys(comp.layers).find((g) => isFrame(comp.layers[g]) && (comp.layers[g].children.includes(id) || comp.layers[g].children.some((k) => comp.layers[k]?.children?.includes(id))));
}

/**
 * An existing frame filled (the device-screen tool's frame input): a device layer drawn whole becomes, under
 * its own id and where it stands, the group of its under part, its screen, its content and its over part; a
 * frame already built that way keeps its parts. The fill, if any, covers the screen in place of what was there.
 */
function fillFrame(doc, cid, id, fill, name, scroll) {
  const comp = doc.compositions[cid], at = `/compositions/${cid}/layers`;
  const taken = new Set(Object.keys(comp.layers));
  const fresh = (base) => { let k = base, n = 2; while (taken.has(k)) k = `${base}-${n++}`; taken.add(k); return k; };
  const built = frameGroupOf(comp, id);
  if (built) {
    const g = comp.layers[built], contentId = g.children.find((k) => comp.layers[k]?.type === 'group' && comp.layers[k].clip), content = comp.layers[contentId];
    const device = comp.layers[g.children.find((k) => comp.layers[k]?.type === 'ui.device')];
    if (fill === undefined) return { ops: [], text: `${g.name ?? built} is already a frame; give fill to put a picture, a video or a composition on its screen.` };
    const s = screenOf(device.props), m = fresh(`${built}-fill`), span = scroll ? scrollSpan(g.in ?? 0, g.out ?? comp.duration) : undefined;
    // what the screen showed goes: the layers in the content, unless something else still points to them
    const old = (content.children ?? []).filter((k) => !Object.entries(comp.layers).some(([o, l]) => o !== contentId && (l.children?.includes(k) || l.clip === k)));
    return {
      ops: [{ op: 'add', path: `${at}/${m}`, value: fillLayer(doc, fill, s, span) }, { op: 'replace', path: `${at}/${contentId}/children`, value: [m] }, ...old.map((k) => ({ op: 'remove', path: `${at}/${k}` }))],
      label: `${g.name ?? built} · ${fill}`, select: [built],
      text: `${fill} covers the screen of ${g.name ?? built} (${Math.round(s.w)} x ${Math.round(s.h)} px)${old.length ? `, in place of ${old.join(', ')}` : ''}.`,
    };
  }
  const frame = comp.layers[id];
  if (frame?.type !== 'ui.device') throw new Error(`${id}: no device frame in this composition`);
  const p = frame.props ?? {}, device = p.device ?? 'phone', s = screenOf({ size: p.size ?? [560, 1120], device });
  const label = String(name || frame.name || FRAME_NAME[device] || 'Device');
  const under = fresh(`${id}-frame`), clipId = fresh(`${id}-screen`), content = fresh(`${id}-content`), over = fresh(`${id}-over`);
  const reach = BARRED.has(device) ? s.radius : 0, cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const own = Object.fromEntries(Object.entries(frame).filter(([k]) => k !== 'type' && k !== 'props' && k !== 'children'));
  const part = (which) => ({ type: 'ui.device', name: `${label} · ${which}`, props: { ...p, screen: null, part: which } });
  const layers = {
    [under]: part('under'),
    [clipId]: { type: 'shape.rect', name: `${label} · screen`, visible: false, transform: { position: [cx, cy - reach / 2] }, props: { size: [s.w, s.h + reach], radius: s.radius } },
    [content]: { type: 'group', name: `${label} · content`, clip: clipId, transform: { position: [cx, cy] }, children: [] },
    [over]: part('over'),
  };
  if (fill !== undefined) { const m = fresh(`${id}-fill`); layers[m] = fillLayer(doc, fill, s, scroll ? scrollSpan(frame.in ?? 0, frame.out ?? comp.duration) : undefined); layers[content].children = [m]; }
  return {
    ops: [
      ...Object.entries(layers).map(([k, value]) => ({ op: 'add', path: `${at}/${k}`, value })),
      { op: 'replace', path: `${at}/${id}`, value: { ...own, type: 'group', name: label, children: [under, clipId, content, over] } },
    ],
    label: `${label} · ${fill ?? 'frame'}`, select: [id],
    text: `${label}: the frame now holds its screen as a group (content "${label} · content")${fill !== undefined ? `, covered by ${fill}` : ''}. Its screen is ${Math.round(s.w)} x ${Math.round(s.h)} px.`,
  };
}

const deviceScreen = {
  name: 'device-screen', title: 'Frame for an interface built in layers',
  description: 'a phone, browser or window frame whose screen holds layers you build: the frame under and over an empty content group that the screen clips',
  input: {
    type: 'object',
    properties: {
      device: { enum: Object.keys(FRAME_RATIO), title: 'Device', description: 'phone by default; also a tablet, a laptop, a monitor, a watch, a light browser, a desktop window, a bank card, a poster, a box, a mug or a T-shirt (their printed area is the screen)' },
      height: { type: 'number', minimum: 100, title: 'Height (px)', description: '86 % of the composition by default' },
      name: { type: 'string', title: 'Name', description: 'the group\'s name; the device\'s by default' },
      frame: { type: 'string', format: 'layer', title: 'Frame', description: 'a device layer already in the composition (or its group): it is turned into the frame and its screen, where it stands' },
      fill: { type: 'string', title: 'Fill', description: 'an image or a video of the project, or one of its compositions: it covers the screen (in place of what was there)' },
      scroll: { type: 'boolean', title: 'Scroll', description: 'a long picture (a page, a feed) scrolls from its top to its bottom on the screen, over the frame\'s time' },
      at: { type: 'number', minimum: 0, title: 'Starts at (s)' },
      duration: { type: 'number', minimum: 0.1, title: 'Lasts (s)' },
    },
  },
  ai: { when: 'an interface drawn in layers (rows, cards, buttons, prices) inside a phone, a browser or a window; build the layers in the content group it returns and the screen clips them', avoid: 'a screenshot of the interface exists (ui.device with screen shows it as it is)' },
  async run({ device = 'phone', height, name, at, duration, frame: frameId, fill, scroll }, ctx) {
    const cid = ctx.compId, comp = ctx.doc.compositions[cid];
    if (!comp) throw new Error(`unknown composition: ${cid}`);
    if (fill !== undefined && !(ctx.doc.assets[fill]?.type === 'image' || ctx.doc.assets[fill]?.type === 'video' || (ctx.doc.compositions[fill] && fill !== cid))) throw new Error(`${fill}: no image, video or composition of the project by that name`);
    if (frameId !== undefined) return fillFrame(ctx.doc, cid, frameId, fill, name, scroll);
    const label = String(name || FRAME_NAME[device] || 'Device');
    if (!FRAME_RATIO[device]) throw new Error(`unknown device: ${device} (${Object.keys(FRAME_RATIO).join(', ')})`);
    // as tall as asked (86 % of the composition by default), never wider than 92 % of it
    let h = Math.round(height ?? comp.height * 0.86), w = Math.round(h * FRAME_RATIO[device]);
    if (height === undefined && w > comp.width * 0.92) { w = Math.round(comp.width * 0.92); h = Math.round(w / FRAME_RATIO[device]); }
    const s = screenOf({ size: [w, h], device });
    const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
    // a browser's clip reaches up under its bar, which is drawn over the content, so the screen's top corners are never cut into the interface
    const reach = BARRED.has(device) ? s.radius : 0;
    const fresh = (base) => { let id = base, n = 2; while (comp.layers[id] || ids.includes(id)) id = `${base}-${n++}`; ids.push(id); return id; };
    const ids = [];
    const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'device';
    const gid = fresh(key), under = fresh(`${key}-frame`), clipId = fresh(`${key}-screen`), content = fresh(`${key}-content`), over = fresh(`${key}-over`);
    const timing = { ...(at !== undefined ? { in: +at.toFixed(3) } : {}), ...(duration !== undefined ? { out: +((at ?? 0) + duration).toFixed(3) } : {}) };
    const frame = (part) => ({ type: 'ui.device', name: `${label} · ${part}`, props: { device, size: [w, h], part } });
    const layers = {
      [gid]: { type: 'group', name: label, ...timing, transform: { position: [Math.round(comp.width / 2), Math.round(comp.height / 2)] }, children: [under, clipId, content, over] },
      [under]: frame('under'),
      [clipId]: { type: 'shape.rect', name: `${label} · screen`, visible: false, transform: { position: [cx, cy - reach / 2] }, props: { size: [s.w, s.h + reach], radius: s.radius } },
      [content]: { type: 'group', name: `${label} · content`, clip: clipId, transform: { position: [cx, cy] }, children: [] },
      [over]: frame('over'),
    };
    if (fill !== undefined) { const m = fresh(`${key}-fill`); layers[m] = fillLayer(ctx.doc, fill, s, scroll ? scrollSpan(at ?? 0, duration !== undefined ? (at ?? 0) + duration : comp.duration) : undefined); layers[content].children = [m]; }
    const ops = [
      ...Object.entries(layers).map(([id, value]) => ({ op: 'add', path: `/compositions/${cid}/layers/${id}`, value })),
      { op: 'add', path: `/compositions/${cid}/order/-`, value: gid },
    ];
    return {
      ops, label: `${label} · frame`,
      text: `${label}: a ${device} frame ${w} x ${h} px, centred in the composition. Build the interface in the group "${label} · content" (add layers to its children): its screen is ${Math.round(s.w)} x ${Math.round(s.h)} px, clips what goes past it, and layers built there use the screen's centre as their origin (x from ${-Math.round(s.w / 2)} to ${Math.round(s.w / 2)}, y from ${-Math.round(s.h / 2)} to ${Math.round(s.h / 2)}). Move or animate the whole "${label}" group to push in on a detail; a ui.cursor layer goes over it, in the composition.`,
    };
  },
};

export const meta = { id: 'tramme/walkthrough', name: 'walkthrough', version: '1.4.0', description: 'Frames for screenshots or for an interface built in layers (phones, a tablet, a laptop, a monitor, a watch, browsers and windows) and mockups whose print is filled (a bank card, a poster, a box, a mug, a T-shirt), a clicking cursor, and tools that lay out the walkthrough and the frame', api: 1 };
export const nodes = [device, cursor];
export const tools = [walkthrough, deviceScreen];
export { frameGroupOf };
export const presets = [
  { name: 'ui-phone', title: 'Phone with screenshot', category: 'UI', description: 'a phone frame, its screen to fill', relative: true, layer: { type: 'ui.device', name: 'Phone', props: { device: 'phone', size: [0.5185, 1.037] } } },
  { name: 'ui-browser', title: 'Browser with screenshot', category: 'UI', description: 'a browser window with its address bar', relative: true, layer: { type: 'ui.device', name: 'Browser', props: { device: 'browser', size: [1.0185, 0.6667], url: 'tramme.app' } } },
  { name: 'ui-phone-punch', title: 'Phone with a camera hole', category: 'UI', description: 'a phone with a round camera in its screen, the screen to fill', relative: true, layer: { type: 'ui.device', name: 'Phone', props: { device: 'phone-punch', size: [0.5185, 1.037] } } },
  { name: 'ui-phone-home', title: 'Phone with a home button', category: 'UI', description: 'a phone with wide borders and a round button, the screen to fill', relative: true, layer: { type: 'ui.device', name: 'Phone', props: { device: 'phone-home', size: [0.5185, 1.037] } } },
  { name: 'ui-tablet', title: 'Tablet', category: 'UI', description: 'a tablet held across, the screen to fill', relative: true, layer: { type: 'ui.device', name: 'Tablet', props: { device: 'tablet', size: [0.8, 0.6] } } },
  { name: 'ui-laptop', title: 'Laptop', category: 'UI', description: 'an open laptop, the screen to fill', relative: true, layer: { type: 'ui.device', name: 'Laptop', props: { device: 'laptop', size: [0.9, 0.5625] } } },
  { name: 'ui-monitor', title: 'Monitor', category: 'UI', description: 'a desk monitor on its stand, the screen to fill', relative: true, layer: { type: 'ui.device', name: 'Monitor', props: { device: 'monitor', size: [0.85, 0.586] } } },
  { name: 'ui-watch', title: 'Watch', category: 'UI', description: 'a smart watch on its strap, the screen to fill', relative: true, layer: { type: 'ui.device', name: 'Watch', props: { device: 'watch', size: [0.36, 0.6] } } },
  { name: 'ui-browser-light', title: 'Light browser', category: 'UI', description: 'a light browser window with its address bar', relative: true, layer: { type: 'ui.device', name: 'Browser', props: { device: 'browser-light', size: [1.0185, 0.6667], url: 'tramme.app' } } },
  { name: 'ui-desktop', title: 'Desktop window', category: 'UI', description: 'a desktop window with its title and its three buttons', relative: true, layer: { type: 'ui.device', name: 'Window', props: { device: 'desktop', size: [1.0185, 0.6667], url: 'Tramme' } } },
  { name: 'ui-card', title: 'Bank card', category: 'UI', description: 'a payment card with its chip, its face to fill', relative: true, layer: { type: 'ui.device', name: 'Card', props: { device: 'card', size: [0.6, 0.378], fill: '#1F3A5F' } } },
  { name: 'ui-poster', title: 'Poster', category: 'UI', description: 'a poster taped to the wall, its print to fill', relative: true, layer: { type: 'ui.device', name: 'Poster', props: { device: 'poster', size: [0.55, 0.778], fill: '#2E4057', shadow: true } } },
  { name: 'ui-box', title: 'Box', category: 'UI', description: 'a cardboard box seen at an angle, its front to fill', relative: true, layer: { type: 'ui.device', name: 'Box', props: { device: 'box', size: [0.6, 0.6], bezel: '#C89B6A', fill: '#D9B98C' } } },
  { name: 'ui-mug', title: 'Mug', category: 'UI', description: 'a mug of coffee, its print to fill', relative: true, layer: { type: 'ui.device', name: 'Mug', props: { device: 'mug', size: [0.7, 0.609], bezel: '#F2F2EF', fill: '#F2F2EF' } } },
  { name: 'ui-tshirt', title: 'T-shirt', category: 'UI', description: 'a T-shirt laid flat, its chest print to fill', relative: true, layer: { type: 'ui.device', name: 'T-shirt', props: { device: 'tshirt', size: [0.8, 0.8], bezel: '#2B3A55', fill: '#2B3A55' } } },
  { name: 'ui-cursor', title: 'Cursor', category: 'UI', description: 'a pointer with its click ripple', relative: true, layer: { type: 'ui.cursor', name: 'Cursor', props: {} } },
];
export const messages = {
  fr: {
    "Screens": "Écrans",
    "the screenshots, in the order they are shown": "les captures, dans l’ordre où elles sont montrées",
    "phone by default": "téléphone par défaut",
    "Seconds per screen": "Secondes par écran",
    "2.5 by default": "2,5 par défaut",
    "Captions": "Légendes",
    "one line per screen, said under it (same order)": "une ligne par écran, dite dessous (même ordre)",
    'Device': 'Appareil', 'Cursor': 'Curseur', 'Screenshot': 'Capture', 'Scroll': 'Défilement', 'Address': 'Adresse',
    'Frame': 'Cadre', 'Shadow': 'Ombre', 'Size': 'Taille', 'Font': 'Police', 'Position': 'Position', 'Click': 'Clic',
    'Color': 'Couleur', 'Scale': 'Échelle', 'Lay out a walkthrough': 'Monter une visite guidée',
    '0: the top of the screenshot; animate it for the pan': '0 : le haut de la capture ; animez-le pour le panoramique',
    'browser only: the address in the bar': 'navigateur seulement : l\'adresse dans la barre',
    'browser: the address in the bar; window: the title in the bar': 'navigateur : l\'adresse dans la barre ; fenêtre : le titre dans la barre',
    '0 at rest; key it up and down at each tap: it draws the ripple': '0 au repos ; keyframez-le en haut et en bas à chaque tap : il dessine l\'onde',
    'a sequence of screenshots in a phone or a browser frame, one composition, a cut per screen, each with an optional caption and a slow scroll': 'une suite de captures dans un cadre de téléphone ou de navigateur, une composition, une coupe par écran, chacune avec une légende optionnelle et un défilement lent',
    'Frame for an interface built in layers': 'Cadre pour une interface construite en calques',
    'a phone, browser or window frame whose screen holds layers you build: the frame under and over an empty content group that the screen clips': 'un cadre de téléphone, de navigateur ou de fenêtre dont l\'écran porte les calques que vous construisez : le cadre dessous et dessus un groupe de contenu vide que l\'écran découpe',
    'Height (px)': 'Hauteur (px)', 'Starts at (s)': 'Début (s)', 'Lasts (s)': 'Durée (s)', 'Name': 'Nom',
    '86 % of the composition by default': '86 % de la composition par défaut',
    'the group\'s name; the device\'s by default': 'le nom du groupe ; celui de l\'appareil par défaut',
    'Screen colour': 'Couleur de l\'écran', 'Part': 'Partie',
    'the screen when there is no screenshot': 'l\'écran quand il n\'y a pas de capture',
    'whole: the frame and its screenshot; under: the shadow, the frame and the screen; over: the notch or the bar, drawn over an interface built in layers': 'whole : le cadre et sa capture ; under : l\'ombre, le cadre et l\'écran ; over : l\'encoche ou la barre, dessinée par-dessus une interface construite en calques',
    'Phone with screenshot': 'Téléphone avec capture',
    'a phone frame, its screen to fill': 'un cadre de téléphone, son écran à remplir',
    'Browser with screenshot': 'Navigateur avec capture',
    'a browser window with its address bar': 'une fenêtre de navigateur avec sa barre d\'adresse',
    'a pointer with its click ripple': 'un pointeur avec l\'onde de son clic',
    'a device layer already in the composition (or its group): it is turned into the frame and its screen, where it stands': 'un calque d’appareil déjà dans la composition (ou son groupe) : il devient le cadre et son écran, là où il est',
    'Fill': 'Remplissage',
    'a long picture (a page, a feed) scrolls from its top to its bottom on the screen, over the frame\'s time': 'une longue image (une page, un fil) défile de son haut jusqu\'à son bas sur l\'écran, pendant la durée du cadre',
    'an image or a video of the project, or one of its compositions: it covers the screen (in place of what was there)': 'une image ou une vidéo du projet, ou l’une de ses compositions : elle couvre l’écran (à la place de ce qu’il montrait)',
    'phone by default; also a tablet, a laptop, a monitor, a watch, a light browser, a desktop window, a bank card, a poster, a box, a mug or a T-shirt (their printed area is the screen)': 'téléphone par défaut ; aussi une tablette, un portable, un écran, une montre, un navigateur clair, une fenêtre de bureau, une carte bancaire, une affiche, une boîte, une tasse ou un tee-shirt (leur zone imprimée est l’écran)',
    'phone by default; a phone, a tablet, a watch: a vertical film; the others: a horizontal one': 'téléphone par défaut ; un téléphone, une tablette, une montre : un film vertical ; les autres : un film horizontal',
    'Phone with a camera hole': 'Téléphone à caméra ronde',
    'a phone with a round camera in its screen, the screen to fill': 'un téléphone avec une caméra ronde dans l’écran, l’écran à remplir',
    'Phone with a home button': 'Téléphone à bouton',
    'a phone with wide borders and a round button, the screen to fill': 'un téléphone à larges bords et bouton rond, l’écran à remplir',
    'Tablet': 'Tablette',
    'a tablet held across, the screen to fill': 'une tablette tenue en largeur, l’écran à remplir',
    'Laptop': 'Ordinateur portable',
    'an open laptop, the screen to fill': 'un ordinateur portable ouvert, l’écran à remplir',
    'Monitor': 'Écran',
    'a desk monitor on its stand, the screen to fill': 'un écran de bureau sur son pied, l’écran à remplir',
    'Watch': 'Montre',
    'a smart watch on its strap, the screen to fill': 'une montre connectée sur son bracelet, l’écran à remplir',
    'Light browser': 'Navigateur clair',
    'a light browser window with its address bar': 'une fenêtre de navigateur claire avec sa barre d’adresse',
    'Desktop window': 'Fenêtre de bureau',
    'a desktop window with its title and its three buttons': 'une fenêtre de bureau avec son titre et ses trois boutons',
    'Bank card': 'Carte bancaire',
    'a payment card with its chip, its face to fill': 'une carte de paiement avec sa puce, sa face à remplir',
    'Poster': 'Affiche',
    'a poster taped to the wall, its print to fill': 'une affiche scotchée au mur, son impression à remplir',
    'Box': 'Boîte',
    'a cardboard box seen at an angle, its front to fill': 'une boîte en carton vue de biais, sa face avant à remplir',
    'Mug': 'Tasse',
    'a mug of coffee, its print to fill': 'une tasse de café, son impression à remplir',
    'T-shirt': 'Tee-shirt',
    'a T-shirt laid flat, its chest print to fill': 'un tee-shirt à plat, son impression sur la poitrine à remplir',
  },
};
