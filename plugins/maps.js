// Maps, offline: Natural Earth (public domain) shipped beside the pack, a
// projection written here, places found by name (accents folded, aliases
// known, an ambiguous name asked back), great circles for the routes and van
// Wijk and Nuij's smooth zoom for the flights between them. The tool writes
// into the project only the shapes the map shows; everything drawn comes
// from the tokens. A still map exports as SVG.

// ── projections ──────────────────────────────────────────────
const D = Math.PI / 180;

/**
 * A longitude-latitude pair to the unit square: x and y in [-0.5, 0.5], the
 * whole world at zoom 1. `null` when the projection has no answer (the far
 * side of an orthographic globe). `center` turns the globe and shifts the
 * others.
 */
export function project(kind, lonlat, opts = {}) {
  const [lon0, lat0] = opts.center ?? [0, 0];
  const dl = lonlat[0] - lon0;
  if (kind === 'equirect') return [dl / 360 || 0, -lonlat[1] / 360 || 0];
  if (kind === 'mercator') {
    const lat = Math.max(-85, Math.min(85, lonlat[1]));
    return [dl / 360 || 0, -(Math.log(Math.tan(Math.PI / 4 + (lat * D) / 2)) / (2 * Math.PI)) || 0];
  }
  if (kind === 'naturalEarth') {
    // Natural Earth I: the polynomial is in the latitude (d3-geo's coefficients)
    const phi = lonlat[1] * D, lam = dl * D;
    const p2 = phi * phi, p4 = p2 * p2;
    const x = lam * (0.8707 - 0.131979 * p2 + p4 * (p4 * (0.003971 * p2 - 0.001529 * p4) - 0.013791));
    const y = phi * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
    return [x / 5.471, -y / 5.471];
  }
  if (kind === 'ortho') {
    const phi = lonlat[1] * D, lam = dl * D, phi0 = lat0 * D;
    const cosc = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lam);
    if (cosc < 0) {
      if (!opts.limb) return null;
      // a point on the far side laid on the rim, towards where it lies (plan P7.4): a country turning away slides off the edge
      const x = Math.cos(phi) * Math.sin(lam), y = Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lam), r = Math.hypot(x, y) || 1;
      return [x / r / 2, -y / r / 2];
    }
    return [Math.cos(phi) * Math.sin(lam) / 2 || 0, -(Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lam)) / 2 || 0];
  }
  return null;
}

// ── finding places ───────────────────────────────────────────
/** accents and case folded, so "sao paulo" finds São Paulo */
export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2019\u02bc]/g, "'").toLowerCase().trim();

const ALIASES = { nyc: 'new york', bombay: 'mumbai', pekin: 'beijing', peking: 'beijing', saigon: 'ho chi minh city', kolkata: 'calcutta', calcutta: 'kolkata' };

/** a country's centre, from the middle of its biggest ring's box */
function centroidOf(rings) {
  let best = null, bestArea = 0;
  for (const r of rings ?? []) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [x, y] of r.pts ?? r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const area = (x1 - x0) * (y1 - y0);
    if (area > bestArea) { bestArea = area; best = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }; }
  }
  return best;
}

/**
 * Places and countries by name: accents and case folded, the aliases known
 * ("NYC", "Bombay"), several answers when the name is not alone in the world
 * ("Paris"), the best first (exact name, then people, then size).
 */
export function findPlace(places, countries, query, lang = 'en') {
  const q = ALIASES[fold(query)] ?? fold(query);
  if (!q) return [];
  const fr = String(lang).toLowerCase().startsWith('fr');
  const out = [];
  for (const p of places ?? []) {
    // its English name, its other names, its French one (plan P7.2)
    const names = [p.name, ...(p.alt ?? []), ...(p.fr ? [p.fr] : [])].map(fold);
    if (!names.includes(q)) continue;
    out.push({ name: p.name, label: fr && p.fr ? p.fr : p.name, country: p.country, lon: p.lon, lat: p.lat, pop: p.pop ?? 0, kind: 'place', exact: fold(p.name) === q || (!!p.fr && fold(p.fr) === q) });
  }
  for (const c of countries ?? []) {
    if (fold(c.name) !== q && fold(countryName(c, 'fr')) !== q && fold(countryName(c, lang)) !== q) continue;
    const at = centroidOf(c.rings) ?? { x: 0, y: 0 };
    out.push({ name: c.name, label: countryName(c, lang), country: '', lon: at.x, lat: at.y, pop: 1e12, kind: 'country', exact: true });
  }
  return out.sort((a, b) => (b.exact ? 1 : 0) - (a.exact ? 1 : 0) || b.pop - a.pop);
}

/** a country's two-letter code: the atlas's, or its own where Natural Earth writes -99 (France, Norway, Kosovo) */
const NO_CODE = { france: 'FR', norway: 'NO', kosovo: 'XK' };
export const isoOf = (c) => (/^[A-Z]{2}$/.test(String(c?.iso ?? '')) ? c.iso : NO_CODE[fold(c?.name)] ?? '');
/** a country's name in a language (plan P7.2), from the names the browser itself holds; its atlas name where it has none */
const displayNames = new Map();
export function countryName(c, lang = 'en') {
  const iso = isoOf(c);
  if (!iso || !lang || String(lang).toLowerCase().startsWith('en')) return c?.name ?? '';
  try {
    if (!displayNames.has(lang)) displayNames.set(lang, new Intl.DisplayNames([lang], { type: 'region' }));
    return displayNames.get(lang).of(iso) ?? c.name;
  } catch { return c.name; }
}

// ── routes and flights ───────────────────────────────────────
/**
 * The great circle from a to b, n points: the shorter way round, unwrapped
 * so the line does not fold back across the antimeridian.
 */
export function greatCircle(a, b, n = 64) {
  const toV = ([lon, lat]) => {
    const phi = lat * D, lam = lon * D;
    return [Math.cos(phi) * Math.cos(lam), Math.cos(phi) * Math.sin(lam), Math.sin(phi)];
  };
  const A = toV(a), B = toV(b);
  const dot = Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]));
  const omega = Math.acos(dot);
  const out = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    let p;
    if (omega < 1e-9 || (1 - dot) < 1e-12) p = A;
    else {
      const s0 = Math.sin((1 - u) * omega) / Math.sin(omega), s1 = Math.sin(u * omega) / Math.sin(omega);
      p = [A[0] * s0 + B[0] * s1, A[1] * s0 + B[1] * s1, A[2] * s0 + B[2] * s1];
    }
    const lat = Math.asin(Math.max(-1, Math.min(1, p[2]))) / D;
    let lon = Math.atan2(p[1], p[0]) / D;
    out.push([lon, lat]);
  }
  // unwrapped: each step takes the shorter way (a route never folds back)
  for (let i = 1; i < out.length; i++) {
    while (out[i][0] - out[i - 1][0] > 180) out[i][0] -= 360;
    while (out[i][0] - out[i - 1][0] < -180) out[i][0] += 360;
  }
  return out;
}

/**
 * The camera's flight from one view to another, van Wijk and Nuij's smooth
 * zoom: it zooms out in the middle, travels, and lands exactly on `to`.
 * A view is { center: [lon, lat], zoom } (zoom 1 shows the whole world).
 */
export function zoomPath(from, to) {
  const w0 = 360 / (from.zoom || 1), w1 = 360 / (to.zoom || 1);
  const x0 = from.center[0], y0 = from.center[1], x1 = to.center[0], y1 = to.center[1];
  const dx = x1 - x0, dy = y1 - y0, d2 = dx * dx + dy * dy;
  const rho = Math.SQRT2;
  let fly;
  if (d2 < 1e-12) {
    const p = Math.log(w1 / w0) / rho;
    fly = (t) => [x0, y0, w0 * Math.exp(rho * t * p)];
  } else {
    const d1 = Math.sqrt(d2);
    const b0 = (w1 * w1 - w0 * w0 + 4 * d2) / (2 * w0 * 2 * d1);
    const b1 = (w1 * w1 - w0 * w0 - 4 * d2) / (2 * w1 * 2 * d1);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
    const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    const S = (r1 - r0) / rho;
    const cosh = (x) => { const e = Math.exp(x); return (e + 1 / e) / 2; };
    const sinh = (x) => { const e = Math.exp(x); return (e - 1 / e) / 2; };
    const tanh = (x) => { const e = Math.exp(2 * x); return (e - 1) / (e + 1); };
    fly = (t) => {
      const coshr0 = cosh(r0);
      const u = (w0 / (2 * d1)) * (coshr0 * tanh(rho * t * S + r0) - sinh(r0));
      return [x0 + u * dx, y0 + u * dy, w0 * coshr0 / cosh(rho * t * S + r0)];
    };
  }
  return (u) => {
    if (u >= 1) return { center: [...to.center], zoom: to.zoom };
    if (u <= 0) return { center: [...from.center], zoom: from.zoom };
    const [x, y, w] = fly(u);
    return { center: [x, y], zoom: 360 / w };
  };
}

// ── the frame ────────────────────────────────────────────────
/**
 * A place in the frame's pixels, around its centre: the projection turned or
 * shifted to the camera's centre (that point lands in the middle of the
 * frame), the whole world `w` pixels wide at zoom 1. null on the far side of
 * a globe.
 */
export function toFrame(kind, lonlat, center, zoom, w, limb = false) {
  const uv = project(kind, lonlat, { center, limb });
  if (!uv) return null;
  const c = kind === 'ortho' ? [0, 0] : (project(kind, center, { center }) ?? [0, 0]);
  return [(uv[0] - c[0]) * w * zoom, (uv[1] - c[1]) * w * zoom];
}

function ringToFrame(pts, kind, center, zoom, w) {
  const out = [];
  // a globe's ring partly behind it: its far points laid on the rim, so it is cut at the edge, not dropped whole
  const limb = kind === 'ortho';
  let near = !limb;
  for (const ll of pts) {
    if (limb && !near && project(kind, ll, { center })) near = true;
    const p = toFrame(kind, ll, center, zoom, w, limb);
    if (!p) return null;
    out.push(p);
  }
  return near ? out : null;
}

/**
 * The pins' labels kept apart: each tries the right of its pin, then the
 * left, above and below, and takes the first place that meets no label
 * already set and no other pin; a label with no free place is left out.
 * `measure(name)` gives a label's width. Returns { x, y, align } or null per pin.
 */
export function placeLabels(points, measure, size) {
  const boxes = [], out = [];
  const dot = size * 0.5;
  const hit = (b) => boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y)
    || points.some((q) => q.x > b.x - dot && q.x < b.x + b.w + dot && q.y > b.y - dot && q.y < b.y + b.h + dot && !(q === b.of));
  for (const pt of points) {
    const lw = measure(pt.name), gap = size * 0.6;
    const tries = [
      { x: pt.x + gap, y: pt.y - size / 2, align: 'left' },
      { x: pt.x - gap - lw, y: pt.y - size / 2, align: 'right' },
      { x: pt.x - lw / 2, y: pt.y - gap - size, align: 'center' },
      { x: pt.x - lw / 2, y: pt.y + gap, align: 'center' },
    ];
    const free = tries.map((c) => ({ ...c, w: lw, h: size, of: pt })).find((b) => !hit(b));
    if (free) { boxes.push(free); out.push({ x: free.align === 'left' ? free.x : free.align === 'right' ? free.x + lw : free.x + lw / 2, y: free.y + size / 2, align: free.align }); }
    else out.push(null);
  }
  return out;
}

/** the turn of a globe or the slide of a flat map at a time (plan P7.4): the centre's longitude moved by the spin, in degrees a second */
export const spunLon = (centerX, spin, t) => { const lon = centerX + (Number(spin) || 0) * Math.max(0, t); return ((((lon + 180) % 360) + 360) % 360) - 180; };

/** the relief's grey (plan P7.4) made into a picture once, kept for its asset */
const reliefPictures = new WeakMap();
function reliefPicture(relief) {
  if (!relief?.grey || typeof OffscreenCanvas === 'undefined') return null;
  if (reliefPictures.has(relief)) return reliefPictures.get(relief);
  const { width, height } = relief, bin = atob(relief.grey), img = new ImageData(width, height);
  for (let i = 0; i < width * height; i++) { const g = bin.charCodeAt(i); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = g; img.data[i * 4 + 3] = 255; }
  const c = new OffscreenCanvas(width, height);
  c.getContext('2d').putImageData(img, 0, 0);
  reliefPictures.set(relief, c);
  return c;
}

/**
 * The relief laid on the map in its projection (plan P7.4): on a flat map row by row (each row's longitudes run
 * straight across in the three flat projections), on a globe cell by cell, each a pair of triangles.
 */
function drawRelief(ctx, relief, p, center, w) {
  const pic = reliefPicture(relief);
  if (!pic) return;
  const { width: tw, height: th, north, south } = relief, zoom = p.zoom, kind = p.projection;
  const latOf = (row) => north - (row / th) * (north - south);
  if (kind !== 'ortho') {
    const band = Math.max(1, Math.round(th / 256));
    for (let r = 0; r < th; r += band) {
      const top = toFrame(kind, [center[0], latOf(r)], center, zoom, w), bottom = toFrame(kind, [center[0], latOf(Math.min(th, r + band))], center, zoom, w);
      const mid = latOf(r + band / 2);
      const west = toFrame(kind, [center[0] - 180, mid], center, zoom, w), east = toFrame(kind, [center[0] + 180, mid], center, zoom, w);
      if (!top || !bottom || !west || !east) continue;
      const span = east[0] - west[0];
      // the picture starts at 180° west: shifted by the centre, drawn twice so the seam is never in view
      const x0 = west[0] - (center[0] / 360) * span;
      for (const k of [-1, 0, 1]) ctx.drawImage(pic, 0, r, tw, band, x0 + k * span, top[1], span, bottom[1] - top[1] + 0.5);
    }
    return;
  }
  const step = 6;
  const uv = (lon, lat) => [((lon + 180) / 360) * tw, ((north - lat) / (north - south)) * th];
  for (let lat = south; lat < north; lat += step) {
    for (let lon = -180; lon < 180; lon += step) {
      const corners = [[lon, lat + step], [lon + step, lat + step], [lon + step, lat], [lon, lat]].map((q) => [q, toFrame(kind, [q[0], Math.min(north, q[1])], center, zoom, w)]);
      if (corners.some(([, f]) => !f)) continue;
      for (const tri of [[0, 1, 2], [0, 2, 3]]) {
        const [a, b, c] = tri.map((i) => corners[i]);
        const [ua, va] = uv(...a[0]), [ub, vb] = uv(...b[0]), [uc, vc] = uv(...c[0]);
        // the affine map from the picture's triangle onto the frame's
        const det = (ub - ua) * (vc - va) - (uc - ua) * (vb - va);
        if (!det) continue;
        const [xa, ya] = a[1], [xb, yb] = b[1], [xc, yc] = c[1];
        const m11 = ((xb - xa) * (vc - va) - (xc - xa) * (vb - va)) / det, m12 = ((xc - xa) * (ub - ua) - (xb - xa) * (uc - ua)) / det;
        const m21 = ((yb - ya) * (vc - va) - (yc - ya) * (vb - va)) / det, m22 = ((yc - ya) * (ub - ua) - (yb - ya) * (uc - ua)) / det;
        ctx.save();
        ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.lineTo(xc, yc); ctx.closePath(); ctx.clip();
        ctx.transform(m11, m21, m12, m22, xa - m11 * ua - m12 * va, ya - m21 * ua - m22 * va);
        ctx.drawImage(pic, 0, 0);
        ctx.restore();
      }
    }
  }
}

/** the countries and the regions of a scene (the map's, or an inset's): their rings even-odd, so a hole stays a hole */
function drawAreas(ctx, scene, p, values, w) {
  for (const c of scene.countries) {
    if (!c.rings.length) continue;
    ctx.beginPath();
    for (const r of c.rings) { r.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.closePath(); }
    ctx.fillStyle = values?.fill.get(c.name) ?? (c.hi ? p.accent : p.land); ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.stroke();
  }
  // the regions over their countries (plan P7.1): each filled by its value or its highlight, its border fine
  for (const r of scene.regions) {
    if (!r.rings.length) continue;
    ctx.beginPath();
    for (const ring of r.rings) { ring.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.closePath(); }
    const fill = values?.fill.get(r.id) ?? (r.hi ? p.accent : null);
    if (fill) { ctx.fillStyle = fill; ctx.fill('evenodd'); }
    ctx.strokeStyle = p.plate; ctx.globalAlpha = 0.55; ctx.lineWidth = Math.max(0.6, w * 0.0006); ctx.stroke(); ctx.globalAlpha = 1;
  }
}

/** how a street plan draws each kind (plan P7.5): an area's fill, or a line's width in frame widths and its look */
export const STREET_STYLE = {
  green: { area: true, fill: 'rgba(80,160,90,0.30)' },
  water: { area: true, fill: 'rgba(70,130,200,0.55)' },
  building: { area: true, fill: 'rgba(255,255,255,0.10)' },
  river: { width: 0.003, stroke: 'rgba(70,130,200,0.8)' },
  rail: { width: 0.0014, stroke: 'rgba(255,255,255,0.45)', dash: [6, 4] },
  path: { width: 0.0008, stroke: 'rgba(255,255,255,0.35)', dash: [3, 3] },
  minor: { width: 0.0016, stroke: 'rgba(255,255,255,0.55)' },
  mid: { width: 0.0028, stroke: 'rgba(255,255,255,0.75)' },
  major: { width: 0.0042, stroke: 'rgba(255,255,255,0.95)' },
};
function drawStreets(ctx, streets, p, center, w) {
  const order = ['green', 'water', 'building', 'river', 'rail', 'path', 'minor', 'mid', 'major'];
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const kind of order) {
    const st = STREET_STYLE[kind], list = streets.ways?.[kind] ?? [];
    if (!list.length) continue;
    ctx.beginPath();
    for (const way of list) {
      let pen = false;
      for (const ll of way) { const f = toFrame(p.projection, ll, center, p.zoom, w); if (!f) { pen = false; continue; } if (pen) ctx.lineTo(f[0], f[1]); else { ctx.moveTo(f[0], f[1]); pen = true; } }
      if (st.area) ctx.closePath();
    }
    if (st.area) { ctx.fillStyle = st.fill; ctx.fill('evenodd'); }
    else { ctx.strokeStyle = st.stroke; ctx.lineWidth = Math.max(0.6, w * st.width); ctx.setLineDash((st.dash ?? []).map((d) => d * Math.max(1, w / 960))); ctx.stroke(); ctx.setLineDash([]); }
  }
  ctx.restore();
}

/** where the insets stand (plan P7.5): boxes along the frame's edge from their corner, the first in the corner itself */
export function insetBoxes(insets, w, h, share = 0.22) {
  const count = {}, out = [];
  const bh = h * share, bw = bh * 1.15, gap = h * 0.02, margin = Math.min(w, h) * 0.04;
  for (const ins of insets ?? []) {
    const at = ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(ins.at) ? ins.at : 'bottom-left';
    const k = (count[at] = (count[at] ?? -1) + 1);
    const left = at.endsWith('left'), top = at.startsWith('top');
    const x = left ? -w / 2 + margin + k * (bw + gap) : w / 2 - margin - bw - k * (bw + gap);
    const y = top ? -h / 2 + margin : h / 2 - margin - bh;
    out.push({ ...ins, x, y, w: bw, h: bh });
  }
  return out;
}

/** the share of the progress each route draws in: route i from i/n to (i+1)/n */
export const routeShare = (progress, i, n) => Math.max(0, Math.min(1, progress * Math.max(1, n) - i));

/** a colour between two hex colours, t from 0 to 1 */
export function mix(a, b, t) {
  const h = (c) => [1, 3, 5].map((i) => parseInt(String(c).slice(i, i + 2), 16) || 0);
  const [x, y] = [h(a), h(b)], k = Math.max(0, Math.min(1, t));
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`;
}

/**
 * The countries coloured by a value (plan P4.6): a table's rows matched to the countries by their ISO code or their
 * name, each filled between the lowest and the highest colour by where its value stands; the range, for a legend.
 */
export function valuesByCountry(table, p, countries, regions = []) {
  const rows = Array.isArray(table) ? table : Array.isArray(table?.rows) ? table.rows : [];
  const cols = Array.isArray(table?.columns) ? table.columns.map((c) => c.key) : [...new Set(rows.flatMap((r) => Object.keys(r ?? {})))];
  const named = (k) => cols.find((c) => c.toLowerCase() === String(k ?? '').trim().toLowerCase());
  const code = named(p.codeColumn) ?? named('iso') ?? named('country') ?? cols.find((c) => rows.some((r) => typeof r[c] === 'string'));
  const value = named(p.valueColumn) ?? named('value') ?? cols.find((c) => rows.some((r) => typeof r[c] === 'number'));
  const out = new Map();
  if (!code || !value) return { fill: out, lo: 0, hi: 0 };
  const byKey = new Map();
  // a country by its code, its name or its French name (plan P7.2)
  for (const c of countries ?? []) { const iso = isoOf(c); if (iso) byKey.set(iso.toLowerCase(), c.name); byKey.set(String(countryName(c, 'fr')).toLowerCase(), c.name); byKey.set(String(c.name).toLowerCase(), c.name); }
  // a region (plan P7.1) by its code (FR-29, US-TX) or its name, kept apart from a country of the same name
  for (const r of regions ?? []) { const id = regionId(r); if (r.code) byKey.set(String(r.code).toLowerCase(), id); if (!byKey.has(String(r.name).toLowerCase())) byKey.set(String(r.name).toLowerCase(), id); }
  const found = [];
  for (const r of rows) { const name = byKey.get(String(r?.[code] ?? '').trim().toLowerCase()); if (name && typeof r[value] === 'number') found.push([name, r[value]]); }
  const lo = Math.min(...found.map((f) => f[1])), hi = Math.max(...found.map((f) => f[1]));
  for (const [name, v] of found) out.set(name, mix(p.low, p.high, hi > lo ? (v - lo) / (hi - lo) : 1));
  return { fill: out, lo: found.length ? lo : 0, hi: found.length ? hi : 0, matched: found.length, rows: rows.length, found, cols };
}

/**
 * The values as bubbles (plan P7.3): each row at its country's or its region's middle, or at its own longitude and
 * latitude when the table has them, its area in proportion to its value; biggest first, so a small one stays on top.
 */
export function bubblesOf(table, p, shapes) {
  const v = valuesByCountry(table, p, shapes?.countries, shapes?.regions);
  const out = [];
  const where = new Map();
  for (const c of shapes?.countries ?? []) where.set(c.name, c.rings);
  for (const r of shapes?.regions ?? []) where.set(regionId(r), (r.rings ?? []).map(unpackRing));
  for (const [id, value] of v.found ?? []) {
    const at = centroidOf(where.get(id));
    if (at) out.push({ name: id.startsWith('region:') ? (shapes.regions.find((r) => regionId(r) === id)?.name ?? id) : id, value, lon: at.x, lat: at.y });
  }
  // rows placed by their own coordinates
  const rows = Array.isArray(table) ? table : Array.isArray(table?.rows) ? table.rows : [];
  const col = (...names) => (v.cols ?? []).find((c) => names.includes(String(c).toLowerCase()));
  const lon = col('lon', 'lng', 'longitude'), lat = col('lat', 'latitude');
  const value = (v.cols ?? []).find((c) => String(c).toLowerCase() === String(p.valueColumn || 'value').toLowerCase()) ?? (v.cols ?? []).find((c) => c !== lon && c !== lat && rows.some((r) => typeof r[c] === 'number'));
  const name = (v.cols ?? []).find((c) => rows.some((r) => typeof r[c] === 'string'));
  if (lon && lat && value) for (const r of rows) if ([r[lon], r[lat], r[value]].every((x) => typeof x === 'number')) out.push({ name: name ? String(r[name]) : '', value: r[value], lon: r[lon], lat: r[lat] });
  const hi = Math.max(0, ...out.map((b) => Math.abs(b.value)));
  return { bubbles: out.sort((a, b) => Math.abs(b.value) - Math.abs(a.value)), hi };
}

/** a route brought in (tramme/track, plan P7.3), cut to its progress along its length: the lines drawn so far, their head */
export function trackSoFar(lines, progress) {
  const len = (l) => l.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) : 0), 0);
  const total = lines.reduce((s, l) => s + len(l), 0);
  let left = total * Math.max(0, Math.min(1, progress));
  const out = [];
  for (const l of lines) {
    if (left <= 0) break;
    const part = [l[0]];
    for (let i = 1; i < l.length; i++) {
      const d = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]);
      if (d <= left) { part.push(l[i]); left -= d; continue; }
      const k = d > 0 ? left / d : 0;
      part.push([l[i - 1][0] + (l[i][0] - l[i - 1][0]) * k, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * k]);
      left = 0;
      break;
    }
    if (part.length > 1) out.push(part);
  }
  return out;
}

/** a region's own key among the values and the highlights: its code, else its country and its name */
export const regionId = (r) => `region:${r.code || `${r.country}/${r.name}`}`;
/** a region packed small by the atlas (whole numbers at 1e-3°, each point the step from the one before) to its points */
export function unpackRing(list) {
  if (!Array.isArray(list) || typeof list[0] !== 'number') return list?.pts ?? list;
  const out = [];
  let x = 0, y = 0;
  for (let i = 0; i + 1 < list.length; i += 2) { x += list[i]; y += list[i + 1]; out.push([x / 1000, y / 1000]); }
  return out;
}
/** whether a region is named among the highlights: by its name, its code or the group it belongs to (Bretagne: its four départements) */
export const regionNamed = (r, names) => (names ?? []).some((n) => { const f = fold(n); return f && (f === fold(r.name) || f === fold(r.code) || (r.group && f === fold(r.group))); });

/** what a map draws at its props: the countries' rings, the routes so far with their heads, the pins and their labels, in frame pixels */
function sceneOf(p, shapes, w, measure, labelSize) {
  const center = [p.centerX, p.centerY], zoom = p.zoom;
  // the time the spin has turned for, where the layer gives it (plan P7.4)
  if (p.spin && Number.isFinite(p.time)) center[0] = spunLon(p.centerX, p.spin, p.time);
  const countries = (shapes?.countries ?? []).map((c) => ({
    name: c.name,
    hi: (p.highlight ?? []).some((n) => String(n).toLowerCase() === String(c.name).toLowerCase()),
    rings: (c.rings ?? []).map((r) => ringToFrame(r.pts ?? r, p.projection, center, zoom, w)).filter(Boolean),
  }));
  const regions = (shapes?.regions ?? []).map((r) => ({
    id: regionId(r), name: r.name, code: r.code, hi: regionNamed(r, p.highlight),
    rings: (r.rings ?? []).map((q) => ringToFrame(unpackRing(q), p.projection, center, zoom, w)).filter(Boolean),
  }));
  const routes = (Array.isArray(p.routes) ? p.routes : []).map((r, i, all) => {
    const line = greatCircle(r.from, r.to, 64);
    const u = routeShare(p.progress ?? 1, i, all.length);
    if (u <= 0) return null;
    const pts = ringToFrame(line.slice(0, Math.max(2, Math.ceil(line.length * u))), p.projection, center, zoom, w);
    return pts && pts.length > 1 ? pts : null;
  }).filter(Boolean);
  const pins = (Array.isArray(p.pins) ? p.pins : []).map((pin) => {
    const at = toFrame(p.projection, [pin.lon, pin.lat], center, zoom, w);
    return at ? { name: String(pin.name ?? ''), x: at[0], y: at[1] } : null;
  }).filter(Boolean);
  // the route brought in, drawn on along its length, its named points among the pins (plan P7.3)
  const track = shapes?.trackFile?.format === 'tramme/track' ? shapes.trackFile : null;
  const trackLines = track ? trackSoFar(track.lines ?? [], p.trackProgress ?? 1).map((l) => ringToFrame(l, p.projection, center, zoom, w)).filter((l) => l && l.length > 1) : [];
  if (track) for (const pt of track.points ?? []) { const at = toFrame(p.projection, [pt.lon, pt.lat], center, zoom, w); if (at && pt.name) pins.push({ name: String(pt.name), x: at[0], y: at[1] }); }
  const labels = p.labels ? placeLabels(pins, measure, labelSize) : pins.map(() => null);
  return { countries, regions, routes, pins, labels, trackLines };
}

// ── the node ─────────────────────────────────────────────────
const mapView = {
  type: 'map.view', title: 'Map', category: 'Maps',
  description: 'a map of the shapes the tool saved: countries filled from the tokens, the chosen ones in the accent, pins with their labels, routes as great circles drawn on',
  ai: { when: 'places in the world: offices on a map, a journey drawn as a great circle, one country highlighted; the tool saves the shapes the map shows, so the project stays small', avoid: 'a map nobody reads at a glance (too many pins), a flight faster than the eye follows (the check says so), labels on every pin' },
  props: {
    shapes: { type: 'asset', assetType: 'json', default: null, nullable: true, packFile: 'countries-110m.json', label: 'Shapes', animatable: false, description: 'the asset the tool writes: the countries this map shows' },
    projection: { type: 'enum', default: 'naturalEarth', options: ['equirect', 'naturalEarth', 'mercator', 'ortho'], label: 'Projection', animatable: false },
    centerX: { type: 'number', default: 0, min: -180, max: 180, unit: '°', label: 'Centre lon' },
    centerY: { type: 'number', default: 20, min: -90, max: 90, unit: '°', label: 'Centre lat' },
    zoom: { type: 'number', default: 1, min: 0.5, max: 200000, step: 0.01, unit: 'x', label: 'Zoom', description: '1: the whole world fits the frame; tens of thousands: a street plan' },
    spin: { type: 'number', default: 0, min: -90, max: 90, unit: '°/s', label: 'Spin', animatable: false, description: 'the globe turning (or the map sliding) this many degrees a second; negative: westwards' },
    graticule: { type: 'bool', default: false, label: 'Meridians and parallels', animatable: false },
    relief: { type: 'asset', assetType: 'json', default: null, nullable: true, label: 'Relief', animatable: false, description: 'the shaded relief the tool writes (from NASA Blue Marble), lighting and shading the map' },
    reliefAmount: { type: 'number', default: 0.6, min: 0, max: 1, step: 0.01, label: 'Relief strength' },
    highlight: { type: 'json', shape: 'list', items: { type: 'string', default: '' }, default: [], label: 'Highlight', animatable: false, description: 'the countries, regions (by name, code or group) filled in the accent' },
    pins: { type: 'json', shape: 'table', items: { name: { type: 'string', default: '' }, lon: { type: 'number', default: 0 }, lat: { type: 'number', default: 0 } }, default: [], label: 'Pins', animatable: false, description: '[{ name, lon, lat }]' },
    routes: { type: 'json', shape: 'list', items: { from: { type: 'json', default: [0, 0] }, to: { type: 'json', default: [0, 0] } }, default: [], label: 'Routes', animatable: false, description: '[{ from: [lon, lat], to: [lon, lat] }], drawn on with the progress' },
    progress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Progress', description: 'the routes draw themselves on, one after the other' },
    land: { type: 'paint', default: '#2B3440', label: 'Land' },
    plate: { type: 'paint', default: '#0E1420', label: 'Sea' },
    accent: { type: 'paint', default: '@accent', label: 'Accent' },
    ink: { type: 'paint', default: '@text', label: 'Labels' },
    labels: { type: 'bool', default: true, label: 'Pin labels', animatable: false },
    data: { type: 'asset', assetType: 'json', default: null, nullable: true, label: 'Values', group: 'Values', animatable: false, description: 'a table of the project: a value for some countries, which colours them' },
    codeColumn: { type: 'string', format: 'column', columnsOf: 'data', default: '', label: 'Country column', group: 'Values', animatable: false, description: 'the column of the countries (ISO code such as FR, or English name); empty: the first column of words' },
    valueColumn: { type: 'string', format: 'column', columnsOf: 'data', default: '', label: 'Value column', group: 'Values', animatable: false, description: 'the column of the numbers; empty: the first column of numbers' },
    low: { type: 'color', default: '#1D3A55', label: 'Lowest', group: 'Values', animatable: false },
    high: { type: 'color', default: '#2EC4B6', label: 'Highest', group: 'Values', animatable: false },
    legend: { type: 'bool', default: true, label: 'Legend', group: 'Values', animatable: false },
    valueShape: { type: 'enum', default: 'fill', options: ['fill', 'bubbles'], label: 'Show values as', group: 'Values', animatable: false, description: 'the countries or regions filled, or a bubble on each whose area is its value (also at a row\'s own lon and lat)' },
    bubbleSize: { type: 'number', default: 1, min: 0.1, max: 4, step: 0.05, unit: 'x', label: 'Bubble size', group: 'Values' },
    streets: { type: 'asset', assetType: 'json', default: null, nullable: true, label: 'Street plan', animatable: false, description: 'an OpenStreetMap export brought in (.osm): its streets, water, parks and buildings, with the credit its licence asks for' },
    insets: { type: 'json', shape: 'table', items: { name: { type: 'string', default: '' }, lon: { type: 'number', default: 0 }, lat: { type: 'number', default: 0 }, zoom: { type: 'number', default: 20 }, at: { type: 'string', default: 'bottom-left' } }, default: [], label: 'Insets', animatable: false, description: '[{ name, lon, lat, zoom, at }]: far places in boxes along a corner (at: bottom-left, bottom-right, top-left, top-right)' },
    track: { type: 'asset', assetType: 'json', default: null, nullable: true, label: 'Route', group: 'Route', animatable: false, description: 'a GPX, KML or GeoJSON brought in: its line drawn, its named points pinned' },
    trackProgress: { type: 'number', default: 1, min: 0, max: 1, step: 0.001, label: 'Route drawn', group: 'Route', description: 'how much of the route is drawn, along its length' },
    font: { type: 'asset', assetType: 'font', default: null, nullable: true, label: 'Font', animatable: false },
  },
  bounds(p, host) { return { x: -host.width / 2, y: -host.height / 2, w: host.width, h: host.height }; },
  render: {
    canvas2d(ctx, p, host) {
      const w = host.width, h = host.height;
      // no shapes yet: the preview asks for them (the engine's NothingChosen, which a pack cannot import; plan C6)
      if (!p.shapes) throw Object.assign(new Error('no shapes chosen'), { failure: 'choose', what: 'file', prop: 'shapes' });
      let shapes = null;
      try { shapes = p.shapes ? host.asset(p.shapes) : null; } catch { shapes = null; }
      const family = p.font ? (() => { try { return `"${host.asset(p.font)}", `; } catch { return ''; } })() : '';
      const labelSize = Math.max(14, Math.min(w, h) * 0.034);
      ctx.font = `600 ${Math.round(labelSize)}px ${family}system-ui, sans-serif`;
      let trackFile = null;
      if (p.track) { try { trackFile = host.asset(p.track); } catch { trackFile = null; } }
      const time = host.t - (host.layerIn ?? 0);
      const scene = sceneOf({ ...p, time }, trackFile ? { ...shapes, trackFile } : shapes, w, (s) => ctx.measureText(s).width, labelSize);
      const center = [p.spin ? spunLon(p.centerX, p.spin, time) : p.centerX, p.centerY];
      let table = null;
      if (p.data) { try { table = host.asset(p.data); } catch { table = null; } }
      const bubbling = p.valueShape === 'bubbles';
      const values = table && !bubbling ? valuesByCountry(table, p, shapes?.countries, shapes?.regions) : null;
      const bubbles = table && bubbling ? bubblesOf(table, p, shapes) : null;
      const radius = Math.min(24, w * 0.03);
      ctx.fillStyle = p.plate;
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, radius); ctx.fill();
      ctx.save();
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, radius); ctx.clip();
      // a globe: its sea a disk a shade lighter than the space round it, its rim drawn (plan P7.4)
      if (p.projection === 'ortho') {
        ctx.beginPath(); ctx.arc(0, 0, (w * p.zoom) / 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = Math.max(1, w * 0.0015); ctx.stroke();
      }
      // the meridians and parallels every 30°
      if (p.graticule) {
        ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = Math.max(0.6, w * 0.0007);
        const line = (pts) => { let pen = false; ctx.beginPath(); for (const ll of pts) { const f = toFrame(p.projection, ll, center, p.zoom, w); if (!f) { pen = false; continue; } if (pen) ctx.lineTo(f[0], f[1]); else { ctx.moveTo(f[0], f[1]); pen = true; } } ctx.stroke(); };
        for (let lon = -180; lon < 180; lon += 30) line(Array.from({ length: 61 }, (_, i) => [lon, -90 + i * 3]));
        for (let lat = -60; lat <= 60; lat += 30) line(Array.from({ length: 121 }, (_, i) => [-180 + i * 3, lat]));
      }
      let reliefData = null;
      if (p.relief) { try { reliefData = host.asset(p.relief); } catch { reliefData = null; } }
      drawAreas(ctx, scene, p, values, w);
      // a street plan (plan P7.5): its areas, then its ways by size
      let streets = null;
      if (p.streets) { try { streets = host.asset(p.streets); } catch { streets = null; } }
      if (streets?.format === 'tramme/streets') drawStreets(ctx, streets, p, center, w);
      // the relief over land and sea, lighting and shading what is under it
      if (reliefData && (p.reliefAmount ?? 0.6) > 0) {
        ctx.save();
        if (p.projection === 'ortho') { ctx.beginPath(); ctx.arc(0, 0, (w * p.zoom) / 2, 0, Math.PI * 2); ctx.clip(); }
        ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = Math.min(1, p.reliefAmount ?? 0.6);
        drawRelief(ctx, reliefData, p, center, w);
        ctx.restore();
      }
      // the route brought in: its line, a dot at its head (plan P7.3)
      if (scene.trackLines.length) {
        ctx.strokeStyle = p.accent; ctx.fillStyle = p.accent; ctx.lineWidth = Math.max(2.5, w * 0.0045); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (const l of scene.trackLines) { ctx.beginPath(); l.forEach(([x, y], k) => { if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke(); }
        const last = scene.trackLines[scene.trackLines.length - 1], head = last[last.length - 1];
        if ((p.trackProgress ?? 1) < 1) { ctx.beginPath(); ctx.arc(head[0], head[1], Math.max(4, w * 0.007), 0, Math.PI * 2); ctx.fill(); }
      }
      // the bubbles: their area as their value, see-through so the map shows under them
      if (bubbles?.hi > 0) {
        const rMax = Math.min(w, h) * 0.07 * Math.max(0.1, p.bubbleSize ?? 1);
        for (const b of bubbles.bubbles) {
          const at = toFrame(p.projection, [b.lon, b.lat], center, p.zoom, w);
          if (!at) continue;
          const r = rMax * Math.sqrt(Math.abs(b.value) / bubbles.hi);
          ctx.beginPath(); ctx.arc(at[0], at[1], r, 0, Math.PI * 2);
          ctx.globalAlpha = 0.6; ctx.fillStyle = p.high; ctx.fill(); ctx.globalAlpha = 1;
          ctx.strokeStyle = p.high; ctx.lineWidth = Math.max(1, w * 0.0012); ctx.stroke();
        }
      }
      // the routes: great circles drawn on, a dot at their head
      ctx.strokeStyle = p.accent; ctx.fillStyle = p.accent;
      ctx.lineWidth = Math.max(2, w * 0.004); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const r of scene.routes) {
        ctx.beginPath(); r.forEach(([x, y], k) => { if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
        const head = r[r.length - 1];
        ctx.beginPath(); ctx.arc(head[0], head[1], Math.max(3, w * 0.006), 0, Math.PI * 2); ctx.fill();
      }
      // the pins, and their labels where they find room
      for (const pin of scene.pins) {
        if (Math.abs(pin.x) > w * 0.55 || Math.abs(pin.y) > h * 0.55) continue;
        ctx.fillStyle = p.accent;
        ctx.beginPath(); ctx.arc(pin.x, pin.y, Math.max(4, w * 0.007), 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = p.plate; ctx.lineWidth = Math.max(1.5, w * 0.002); ctx.stroke();
      }
      ctx.fillStyle = p.ink; ctx.textBaseline = 'middle';
      scene.pins.forEach((pin, i) => {
        const l = scene.labels[i];
        if (!l) return;
        ctx.textAlign = l.align;
        ctx.fillText(pin.name, l.x, l.y);
      });
      ctx.restore();
      // the legend of the values: a band from the lowest to the highest colour, its two ends written
      if (values && p.legend && values.matched) {
        const lw = Math.min(w * 0.28, 320), lh = Math.max(10, h * 0.018), x = -w / 2 + w * 0.04, y = h / 2 - h * 0.06 - lh;
        const grad = ctx.createLinearGradient(x, 0, x + lw, 0); grad.addColorStop(0, p.low); grad.addColorStop(1, p.high);
        ctx.fillStyle = grad; ctx.fillRect(x, y, lw, lh);
        ctx.fillStyle = p.ink; ctx.textBaseline = 'bottom'; ctx.font = `600 ${Math.round(labelSize * 0.8)}px ${family}system-ui, sans-serif`;
        const n = (v) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10));
        ctx.textAlign = 'left'; ctx.fillText(n(values.lo), x, y - 4); ctx.textAlign = 'right'; ctx.fillText(n(values.hi), x + lw, y - 4);
      }
      // the insets (plan P7.5): far places in their own boxes, drawn from the same shapes at their own centre and zoom
      for (const box of insetBoxes(Array.isArray(p.insets) ? p.insets : [], w, h)) {
        ctx.save();
        ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, Math.min(10, box.w * 0.05));
        ctx.fillStyle = p.plate; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = Math.max(1, w * 0.0012); ctx.stroke(); ctx.clip();
        ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
        const inset = sceneOf({ ...p, centerX: Number(box.lon) || 0, centerY: Number(box.lat) || 0, zoom: Number(box.zoom) || 1, pins: [], routes: [], labels: false }, shapes, box.w, () => 0, labelSize);
        drawAreas(ctx, inset, p, values, box.w);
        if (box.name) { ctx.fillStyle = p.ink; ctx.font = `600 ${Math.round(labelSize * 0.65)}px ${family}system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(String(box.name), -box.w / 2 + box.w * 0.06, -box.h / 2 + box.h * 0.05); }
        ctx.restore();
      }
      // the credit OpenStreetMap's licence asks for, wherever its streets show
      if (streets?.format === 'tramme/streets') {
        ctx.font = `500 ${Math.round(Math.max(11, labelSize * 0.55))}px ${family}system-ui, sans-serif`; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
        ctx.fillStyle = p.ink; ctx.globalAlpha = 0.8; ctx.fillText(streets.attribution || '© OpenStreetMap contributors', w / 2 - Math.min(w, h) * 0.025, h / 2 - Math.min(w, h) * 0.02); ctx.globalAlpha = 1;
      }
      // the legend of the bubbles: the biggest, with its value
      if (bubbles?.hi > 0 && p.legend) {
        const r = Math.min(w, h) * 0.07 * Math.max(0.1, p.bubbleSize ?? 1), x = -w / 2 + w * 0.04 + r, y = h / 2 - h * 0.05 - r;
        ctx.strokeStyle = p.ink; ctx.lineWidth = Math.max(1, w * 0.001); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = p.ink; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.font = `600 ${Math.round(labelSize * 0.8)}px ${family}system-ui, sans-serif`;
        ctx.fillText(String(Number.isInteger(bubbles.hi) ? bubbles.hi : Math.round(bubbles.hi * 10) / 10), x + r + labelSize * 0.4, y);
      }
    },
  },
  export: {
    svg(p, host) {
      // a still map: the sea, the countries the asset holds, the routes so far, the pins and their labels
      const w = host?.width ?? 1920, h = host?.height ?? 1080;
      const shapes = p.shapes ? host?.json?.(p.shapes) : null;
      const colour = (c, fallback) => (typeof c === 'string' ? c : fallback);
      const r1 = (v) => Math.round(v * 10) / 10;
      const labelSize = Math.max(14, Math.min(w, h) * 0.034);
      const trackFile = p.track ? host?.json?.(p.track) : null;
      const table = p.data ? host?.json?.(p.data) : null, values = table && p.valueShape !== 'bubbles' ? valuesByCountry(table, p, shapes?.countries, shapes?.regions) : null;
      const bubbles = table && p.valueShape === 'bubbles' ? bubblesOf(table, p, shapes) : null;
      const scene = sceneOf(p, trackFile ? { ...shapes, trackFile } : shapes, w, (s) => s.length * labelSize * 0.56, labelSize);
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const d = (pts, close) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)},${r1(y)}`).join('') + (close ? 'Z' : '');
      const parts = [`<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${r1(Math.min(24, w * 0.03))}" fill="${colour(p.plate, '#0E1420')}"/>`];
      for (const c of scene.countries) if (c.rings.length) parts.push(`<path d="${c.rings.map((r) => d(r, true)).join('')}" fill="${values?.fill.get(c.name) ?? colour(c.hi ? p.accent : p.land, '#2B3440')}" fill-rule="evenodd" stroke="#000" stroke-opacity="0.25" stroke-width="1"/>`);
      for (const r of scene.regions) if (r.rings.length) { const fill = values?.fill.get(r.id) ?? (r.hi ? colour(p.accent, '#2EC4B6') : 'none'); parts.push(`<path d="${r.rings.map((q) => d(q, true)).join('')}" fill="${fill}" fill-rule="evenodd" stroke="${colour(p.plate, '#0E1420')}" stroke-opacity="0.55" stroke-width="${r1(Math.max(0.6, w * 0.0006))}"/>`); }
      for (const l of scene.trackLines) parts.push(`<path d="${d(l, false)}" fill="none" stroke="${colour(p.accent, '#2EC4B6')}" stroke-width="${r1(Math.max(2.5, w * 0.0045))}" stroke-linecap="round" stroke-linejoin="round"/>`);
      if (bubbles?.hi > 0) for (const b of bubbles.bubbles) { const at = toFrame(p.projection, [b.lon, b.lat], [p.centerX, p.centerY], p.zoom, w); if (at) parts.push(`<circle cx="${r1(at[0])}" cy="${r1(at[1])}" r="${r1(Math.min(w, h) * 0.07 * Math.max(0.1, p.bubbleSize ?? 1) * Math.sqrt(Math.abs(b.value) / bubbles.hi))}" fill="${colour(p.high, '#2EC4B6')}" fill-opacity="0.6" stroke="${colour(p.high, '#2EC4B6')}"/>`); }
      for (const r of scene.routes) parts.push(`<path d="${d(r, false)}" fill="none" stroke="${colour(p.accent, '#2EC4B6')}" stroke-width="${r1(Math.max(2, w * 0.004))}" stroke-linecap="round" stroke-linejoin="round"/>`);
      scene.pins.forEach((pin, i) => {
        parts.push(`<circle cx="${r1(pin.x)}" cy="${r1(pin.y)}" r="${r1(Math.max(4, w * 0.007))}" fill="${colour(p.accent, '#2EC4B6')}"/>`);
        const l = scene.labels[i];
        if (l) parts.push(`<text x="${r1(l.x)}" y="${r1(l.y)}" font-family="system-ui, sans-serif" font-weight="600" font-size="${Math.round(labelSize)}" dominant-baseline="middle" text-anchor="${l.align === 'left' ? 'start' : l.align === 'right' ? 'end' : 'middle'}" fill="${colour(p.ink, '#F4F5F7')}">${esc(pin.name)}</text>`);
      });
      return parts.join('');
    },
  },
};

// ── the tool ─────────────────────────────────────────────────
const SHOWN_MAX = 40;

/** France's overseas départements for the insets (plan P7.5): their name, their centre and how many degrees each box spans */
const OVERSEAS = [['Guadeloupe', -61.45, 16.15, 1.2], ['Martinique', -61.02, 14.64, 0.8], ['Guyane', -53.1, 4.0, 4.6], ['La Réunion', 55.53, -21.13, 0.9], ['Mayotte', 45.15, -12.82, 0.5]];

/** the zoom at which points (lon, lat) fill `share` of a w×h frame around their centre, for a projection */
export function fitZoom(kind, points, center, w, h, share = 0.8) {
  const px = points.map((ll) => toFrame(kind, ll, center, 1, w)).filter(Boolean);
  if (!px.length) return 1;
  const xs = px.map((q) => q[0]), ys = px.map((q) => q[1]);
  const spanX = Math.max(1e-6, 2 * Math.max(...xs.map(Math.abs))), spanY = Math.max(1e-6, 2 * Math.max(...ys.map(Math.abs)));
  return Math.min((share * w) / spanX, (share * h) / spanY);
}

/**
 * The camera's flight along a route: on each place in turn (`near` zoom),
 * riding the smooth zoom between them, then out to the whole map. Keys of
 * centre and zoom, the time of each leg long enough that the zoom never
 * changes faster than the check allows (1.5 doublings a second).
 */
export function flightKeys(places, near, overview, start = 0.6) {
  const keys = [];
  let t = start;
  const steps = 8;
  const at = (view) => keys.push({ t: +t.toFixed(3), x: +view.center[0].toFixed(3), y: +view.center[1].toFixed(3), z: +view.zoom.toFixed(3) });
  const views = places.map((p) => ({ center: [p.lon, p.lat], zoom: near }));
  at(views[0]);
  const legs = [];
  const fly = (from, to, hold) => {
    const path = zoomPath(from, to);
    const samples = Array.from({ length: steps + 1 }, (_, k) => path(k / steps));
    let worst = 0;
    for (let k = 1; k < samples.length; k++) worst = Math.max(worst, Math.abs(Math.log2(samples[k].zoom / samples[k - 1].zoom)));
    const dur = Math.max(1.8, (worst * steps) / 1.4);
    const t0 = t;
    for (let k = 1; k <= steps; k++) { t = t0 + (dur * k) / steps; at(samples[k]); }
    legs.push({ from: t0, to: t });
    t += hold;
    at(to);
  };
  for (let i = 1; i < views.length; i++) fly(views[i - 1], views[i], 0.5);
  fly(views[views.length - 1], overview, 0);
  return { keys, legs, end: t };
}

const map = {
  name: 'map', title: 'Draw a map',
  description: 'places named in words found offline among the shipped places and countries, the projection and the framing chosen from what is shown, the project holding only the shapes the map shows',
  input: {
    type: 'object',
    properties: {
      places: { type: 'string', title: 'Places', description: 'the places or countries to show, separated with commas ("Lyon, Montreal, Dakar", "Brazil", "NYC")' },
      route: { type: 'boolean', title: 'Route', description: 'the places joined as great circles, drawn on in order, the camera flying from one to the next' },
      track: { type: 'string', title: 'Route', description: 'a route brought in (a GPX, KML or GeoJSON file, by its asset id or name): the map framed on it, its line drawn on over the shot' },
      streets: { type: 'string', title: 'Street plan', description: 'an OpenStreetMap export brought in (.osm, by its asset id or name): the map framed on its streets, with the credit its licence asks for' },
      overseas: { type: 'boolean', title: 'Overseas', description: 'France with its overseas départements (Guadeloupe, Martinique, Guyane, La Réunion, Mayotte) in insets along the bottom left' },
      relief: { type: 'boolean', title: 'Relief', description: 'the mountains and the sea floor shaded on the map (NASA Blue Marble)' },
      spin: { type: 'number', title: 'Spin', description: 'the globe turning, in degrees a second (negative: westwards)' },
      regions: { type: 'boolean', title: 'Regions', description: 'the states, provinces or départements of the countries shown, each drawn with its border; a name among them (or a group, such as Bretagne) is highlighted' },
      detail: { enum: ['110m', '50m'], title: 'Detail', description: 'the small world at 110m, the cities at 50m; picked from the zoom by default' },
      projection: { enum: ['equirect', 'naturalEarth', 'mercator', 'ortho'], title: 'Projection', description: 'picked from what is shown by default: a globe for the world, Mercator for a city' },
      seconds: { type: 'number', title: 'Seconds', description: 'how long the map holds; a flight takes its time from it' },
    },
  },
  ai: { when: 'a map of places found offline by name ("our offices in Lyon, Montreal and Dakar"): the tool finds the places offline, frames them, and the project carries only those countries; a route joins the places the way a plane flies, the camera travelling with it', avoid: 'more than about eight pins on one map, an ambiguous name answered with a guess (the tool asks back), a world map when three countries tell the story' },
  async run(a, ctx) {
    const comp = ctx.doc.compositions[ctx.compId];
    const asks = String(a.places ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    // a route brought in (plan P7.3): its asset by id or name, its points framing the map
    let track = null, trackId = null;
    if (a.track) {
      const want = fold(a.track);
      trackId = Object.keys(ctx.doc.assets).find((id) => fold(id) === want || fold(ctx.doc.assets[id].name) === want) ?? null;
      const text = trackId ? await ctx.readText(ctx.doc.assets[trackId].src) : null;
      try { track = text ? JSON.parse(text) : null; } catch { track = null; }
      if (track?.format !== 'tramme/track') throw new Error(`"${a.track}" is no route brought in — import a GPX, KML or GeoJSON file first`);
    }
    // a street plan brought in (plan P7.5): the same lookup, its box framing the map
    let streets = null, streetsId = null;
    if (a.streets) {
      const want = fold(a.streets);
      streetsId = Object.keys(ctx.doc.assets).find((id) => fold(id) === want || fold(ctx.doc.assets[id].name) === want) ?? null;
      const text = streetsId ? await ctx.readText(ctx.doc.assets[streetsId].src) : null;
      try { streets = text ? JSON.parse(text) : null; } catch { streets = null; }
      if (streets?.format !== 'tramme/streets') throw new Error(`"${a.streets}" is no street plan brought in — export the area from openstreetmap.org (Export, .osm) and import the file first`);
      const [bw, bs, be, bn] = streets.bounds;
      track = { lines: [[[bw, bs], [be, bn]]], points: [], ...(track ?? {}), name: track?.name ?? streets.name };
      if (!a.track) trackId = null;
    }
    // France with its overseas: its regions, which hold the overseas départements
    if (a.overseas) { a = { ...a, regions: true }; if (!asks.some((x) => fold(x) === 'france')) asks.push('France'); }
    if (!asks.length && !track) throw new Error('name the places to show');
    const title = asks.length ? asks.join(', ') : String(track.name || a.track);
    // the names written on the map in the project's language (plan P7.2)
    const lang = typeof ctx.doc.meta?.lang === 'string' ? ctx.doc.meta.lang : 'en';
    const placesData = JSON.parse(await ctx.packFile('places.json'));
    const countries110 = JSON.parse(await ctx.packFile('countries-110m.json'));
    // an ambiguous name is a question, never a guess
    const found = [], later = [];
    for (const ask of asks) {
      const hits = findPlace(placesData.places, countries110.countries, ask, lang);
      // with the regions asked, a name the atlas does not hold may be one of them, looked up once the countries are known
      if (!hits.length && a.regions) { later.push(ask); continue; }
      if (!hits.length) throw new Error(`"${ask}" is in no place or country of the atlas — check the spelling, or say the country after it`);
      if (hits.length > 1 && fold(hits[0].name) === fold(hits[1].name) && hits[0].kind === hits[1].kind) {
        return { ops: [], text: `"${ask}" is ambiguous: ${hits.slice(0, 4).map((x) => `${x.name}${x.country ? ` (${x.country})` : ''}`).join(', ')}. Say which one (a country after the name: "Paris, France").` };
      }
      found.push(hits[0]);
    }
    // the countries the map shows: those the pins stand in, the ones named, the neighbours nothing
    const detail = a.detail ?? (found.some((f) => f.kind === 'country') ? '110m' : '50m');
    const countriesData = detail === '50m' ? JSON.parse(await ctx.packFile('countries-50m.json')) : countries110;
    const keep = new Set();
    for (const f of found) if (f.kind === 'country') keep.add(fold(f.name)); else if (f.country) keep.add(fold(f.country));
    // the route's box, and the countries it crosses
    const trackPts = track ? [...(track.lines ?? []).flatMap((l) => l.filter((_, i) => i % Math.max(1, Math.floor(l.length / 200)) === 0 || i === l.length - 1)), ...(track.points ?? []).map((q) => [q.lon, q.lat])] : [];
    if (trackPts.length) {
      const bx0 = Math.min(...trackPts.map((q) => q[0])), bx1 = Math.max(...trackPts.map((q) => q[0])), by0 = Math.min(...trackPts.map((q) => q[1])), by1 = Math.max(...trackPts.map((q) => q[1]));
      for (const c of countriesData.countries) {
        const all = c.rings.flatMap((r) => r.pts ?? r);
        if (Math.min(...all.map((q) => q[0])) <= bx1 && Math.max(...all.map((q) => q[0])) >= bx0 && Math.min(...all.map((q) => q[1])) <= by1 && Math.max(...all.map((q) => q[1])) >= by0) keep.add(fold(c.name));
      }
    }
    const used = countriesData.countries.filter((c) => keep.has(fold(c.name)));
    // the regions of the countries shown (plan P7.1), from their own files, unpacked into the shapes the map keeps
    let regions = [];
    const regionNames = [];
    if (a.regions) {
      const index = JSON.parse(await ctx.packFile('regions/index.json'));
      // by its code, or its name where the atlas has no code for it (Natural Earth writes -99 for France and Norway)
      const isos = [...keep].map((name) => Object.keys(index).find((iso) => fold(index[iso].country) === name) ?? countries110.countries.find((c) => fold(c.name) === name && index[c.iso])?.iso).filter(Boolean);
      for (const iso of isos) {
        const file = JSON.parse(await ctx.packFile(`regions/${iso}.json`));
        regions.push(...file.regions.map((r) => ({ name: r.name, code: r.code, ...(r.group ? { group: r.group } : {}), country: file.country, rings: r.rings.map(unpackRing).map((pts) => ({ pts })) })));
      }
      for (const ask of later) {
        const hit = regions.filter((r) => regionNamed(r, [ask]));
        if (!hit.length) throw new Error(`"${ask}" is in no place, country or region of the countries shown — check the spelling, or name its country too ("Bretagne, France")`);
        regionNames.push(ask);
      }
      if (!regions.length) throw new Error('the atlas holds no regions for the countries shown');
    }
    if (!found.length && !track) throw new Error('name a place or a country, so the map knows where to look');
    // the frame: what is shown (the pins, the whole of a country named), fitted in the projection chosen
    const lons = [...found.map((f) => f.lon), ...trackPts.map((q) => q[0])], lats = [...found.map((f) => f.lat), ...trackPts.map((q) => q[1])];
    const shown = [...found.map((f) => [f.lon, f.lat]), ...trackPts, ...used.filter((c) => found.some((f) => f.kind === 'country' && fold(f.name) === fold(c.name))).flatMap((c) => c.rings.flatMap((r) => r.pts ?? r))];
    const spanLon = Math.max(...shown.map((q) => q[0])) - Math.min(...shown.map((q) => q[0]));
    const projection = a.projection ?? (streets ? 'mercator' : spanLon > 200 ? (spanLon > 320 ? 'ortho' : 'naturalEarth') : spanLon < 12 ? 'mercator' : 'naturalEarth');
    const r2 = (v) => Math.round(v * 1000) / 1000;
    const center = [r2(lons.reduce((s, x) => s + x, 0) / lons.length), r2(Math.max(-75, Math.min(75, lats.reduce((s, x) => s + x, 0) / lats.length)))];
    const fit = fitZoom(projection, shown.length > 1 ? shown : [...shown, [center[0] + 10, center[1] + 6], [center[0] - 10, center[1] - 6]], center, comp.width, comp.height);
    // a city at most, or a few streets on a street plan
    const camZoom = +Math.min(streets ? 200000 : 48, Math.max(0.6, fit)).toFixed(3);
    const pins = found.map((f) => ({ name: f.label ?? f.name, lon: f.lon, lat: f.lat }));
    const routes = a.route && pins.length > 1 ? pins.slice(0, -1).map((p, i) => ({ from: [p.lon, p.lat], to: [pins[i + 1].lon, pins[i + 1].lat] })) : [];
    // the asset holds only the shapes shown
    const data = { source: 'natural-earth', detail, countries: used.slice(0, SHOWN_MAX).map((c) => ({ name: c.name, rings: c.rings })), ...(regions.length ? { regions } : {}), places: pins };
    const path = await ctx.writeFile(`assets/maps/atlas-${Date.now().toString(36)}.json`, JSON.stringify(data));
    const cid = `map-${Date.now().toString(36)}`;
    const ops = [];
    let sid;
    for (const [id, x] of Object.entries(ctx.doc.assets)) if (x.src === path) { sid = id; break; }
    if (!sid) {
      sid = `atlas-${Date.now().toString(36)}`;
      ops.push({ op: 'add', path: `/assets/${sid}`, value: { type: 'json', src: path, name: `Atlas · ${title}` } });
    }
    // the flight: the camera on each place in turn, the route drawing as it flies, then the whole map
    let camera = { centerX: center[0], centerY: center[1], zoom: camZoom }, progress = {}, seconds = Math.max(2.5, a.seconds ?? 4);
    // the relief (plan P7.4): the pack's file copied once into the project, shared by every map
    let reliefProps = {};
    if (a.relief) {
      const reliefPath = 'assets/maps/relief-1024.json';
      let rid = Object.entries(ctx.doc.assets).find(([, x]) => x.src === reliefPath)?.[0];
      if (!rid) {
        const src = await ctx.writeFile(reliefPath, await ctx.packFile('relief-1024.json'));
        rid = 'maps-relief';
        for (let n = 2; ctx.doc.assets[rid]; n++) rid = `maps-relief-${n}`;
        ops.push({ op: 'add', path: `/assets/${rid}`, value: { type: 'json', src, name: 'Relief (NASA Blue Marble)' } });
      }
      reliefProps = { relief: rid };
    }
    const spinProps = Number.isFinite(a.spin) && a.spin ? { spin: a.spin } : {};
    const streetsProps = streets ? { streets: streetsId } : {};
    // the overseas départements, each framed in its box
    const insets = [];
    if (a.overseas) {
      const bh = comp.height * 0.22, bw = bh * 1.15;
      for (const [name, lon, lat, span] of OVERSEAS) insets.push({ name, lon, lat, zoom: +fitZoom(projection, [[lon - span / 2, lat - span / 2], [lon + span / 2, lat + span / 2]], [lon, lat], bw, bh, 0.85).toFixed(2), at: 'bottom-left' });
    }
    const insetProps = insets.length ? { insets } : {};
    // the route draws itself on over most of the shot
    const trackProps = track && trackId ? { track: trackId, trackProgress: { $k: [{ t: 0.3, v: 0 }, { t: +(seconds * 0.85).toFixed(2), v: 1 }] } } : {};
    if (routes.length) {
      const near = +Math.min(48, Math.max(camZoom * 2.5, 3)).toFixed(3);
      const flight = flightKeys(pins, near, { center, zoom: camZoom });
      camera = {
        centerX: { $k: flight.keys.map((k) => ({ t: k.t, v: k.x })) },
        centerY: { $k: flight.keys.map((k) => ({ t: k.t, v: k.y })) },
        zoom: { $k: flight.keys.map((k) => ({ t: k.t, v: k.z })) },
      };
      // route i draws over leg i of the flight
      progress = { progress: { $k: flight.legs.slice(0, routes.length).flatMap((l, i) => [{ t: +l.from.toFixed(3), v: r2(i / routes.length) }, { t: +l.to.toFixed(3), v: r2((i + 1) / routes.length) }]) } };
      seconds = Math.max(seconds, +(flight.end + 1.2).toFixed(2));
    }
    const layer = {
      type: 'map.view', name: `Map · ${title}`, in: 0, out: seconds,
      transform: { position: [Math.round(comp.width / 2), Math.round(comp.height / 2)] },
      props: {
        shapes: sid, projection, ...camera,
        highlight: regionNames.length ? regionNames : found.filter((f) => f.kind === 'country').map((f) => f.name),
        pins, routes, ...progress, ...trackProps, ...reliefProps, ...spinProps, ...streetsProps, ...insetProps,
      },
    };
    ops.push({ op: 'add', path: `/compositions/${cid}`, value: { name: `Map · ${title}`, width: comp.width, height: comp.height, fps: comp.fps ?? 30, duration: seconds, background: comp.background, layers: { map: layer }, order: ['map'] } });
    return {
      ops, label: `Map · ${title}`,
      text: `${found.length ? found.map((f) => f.name).join(', ') : title} on a ${detail} map, ${projection} at ${camZoom}× centred ${center[0]}°, ${center[1]}°. The atlas asset holds the ${used.length} countr${used.length === 1 ? 'y' : 'ies'} shown — nothing else. ${routes.length ? `The camera flies from one place to the next on a smooth zoom while the route draws itself, then pulls out to the whole map (${seconds} s); retime it on the layer's centre, zoom and progress keys.` : 'Move the framing with the camera (centre and zoom, both animatable); a `route: true` joins the pins the way a plane flies.'}`,
    };
  },
};

// ── the check ────────────────────────────────────────────────
const mapLegibility = {
  name: 'map-legibility', title: 'Map legibility',
  description: 'highlighted countries too small to see at their zoom, labels with no room to stand apart, a flight faster than the eye follows (the camera doubling in under 0.6 s)',
  run(ctx) {
    const out = [];
    const seen = new Set();
    const W = ctx.comp.width, H = ctx.comp.height;
    const labelSize = Math.max(14, Math.min(W, H) * 0.034);
    for (const sample of ctx.samples) {
      for (const placed of sample.layers) {
        if (placed.node.type !== 'map.view' || placed.opacity < 0.5) continue;
        const name = placed.layer.name ?? placed.id;
        const p = placed.props;
        let shapes = null;
        try { shapes = p.shapes ? ctx.data(p.shapes) : null; } catch { shapes = null; }
        const scene = sceneOf({ ...p, labels: true }, shapes, W, (s) => s.length * labelSize * 0.56, labelSize);
        // a highlighted country smaller than a pin at this zoom is not seen
        for (const c of scene.countries) {
          if (!c.hi || !c.rings.length || seen.has(`${placed.id}:small:${c.name}`)) continue;
          const xs = c.rings.flat().map((q) => q[0]), ys = c.rings.flat().map((q) => q[1]);
          if (Math.max(...xs) - Math.min(...xs) < 12 && Math.max(...ys) - Math.min(...ys) < 12) {
            seen.add(`${placed.id}:small:${c.name}`);
            out.push({ check: 'map-legibility', severity: 'warning', t: sample.t, message: `${name}: ${c.name} is a few pixels at this zoom — zoom in on it, or pin it instead` });
          }
        }
        // the labels that found no room
        const lost = scene.pins.filter((_, i) => !scene.labels[i]);
        if (lost.length && !seen.has(`${placed.id}:labels`)) {
          seen.add(`${placed.id}:labels`);
          out.push({ check: 'map-legibility', severity: 'warning', t: sample.t, message: `${name}: the labels of ${lost.map((x) => `"${x.name}"`).join(', ')} have no room beside their pins at this zoom — show fewer, or zoom in` });
        }
        // the flight: the camera doubling faster than the eye follows
        const zoomK = placed.layer.props?.zoom?.$k;
        if (Array.isArray(zoomK) && !seen.has(`${placed.id}:flight`)) {
          seen.add(`${placed.id}:flight`);
          for (let k = 1; k < zoomK.length; k++) {
            const dt = Number(zoomK[k].t) - Number(zoomK[k - 1].t);
            const z0 = Number(zoomK[k - 1].v), z1 = Number(zoomK[k].v);
            if (dt > 0.05 && z0 > 0 && z1 > 0 && Math.abs(Math.log2(z1 / z0)) / dt > 1.7) out.push({ check: 'map-legibility', severity: 'warning', t: Number(zoomK[k].t), message: `${name}: the zoom doubles in ${(dt / Math.abs(Math.log2(z1 / z0))).toFixed(2)} s — faster than the eye follows; give the flight ${Math.ceil(Math.abs(Math.log2(z1 / z0)) / 1.2)} s` });
          }
        }
      }
    }
    return out;
  },
};

export const meta = { id: 'tramme/maps', name: 'maps', version: '1.6.0', description: 'Maps, offline: Natural Earth shipped beside the pack, places found by name, great circles and a smooth zoom for the flights', api: 1 };
export const nodes = [mapView];
export const tools = [map];
export const checks = [mapLegibility];
export const messages = {
  fr: {
    "1: the whole world fits the frame; tens of thousands: a street plan": "1 : le monde entier dans le cadre ; des dizaines de milliers : un plan de rues",
    "Street plan": "Plan de rues", "Insets": "Encarts", "Overseas": "Outre-mer",
    "an OpenStreetMap export brought in (.osm): its streets, water, parks and buildings, with the credit its licence asks for": "un export OpenStreetMap importé (.osm) : ses rues, eaux, parcs et bâtiments, avec le crédit que demande sa licence",
    "[{ name, lon, lat, zoom, at }]: far places in boxes along a corner (at: bottom-left, bottom-right, top-left, top-right)": "[{ name, lon, lat, zoom, at }] : des lieux lointains dans des encarts le long d’un coin (at : bottom-left, bottom-right, top-left, top-right)",
    "an OpenStreetMap export brought in (.osm, by its asset id or name): the map framed on its streets, with the credit its licence asks for": "un export OpenStreetMap importé (.osm, par son identifiant ou son nom) : la carte cadrée sur ses rues, avec le crédit que demande sa licence",
    "France with its overseas départements (Guadeloupe, Martinique, Guyane, La Réunion, Mayotte) in insets along the bottom left": "la France avec ses départements d’outre-mer (Guadeloupe, Martinique, Guyane, La Réunion, Mayotte) en encarts en bas à gauche",
    "Spin": "Rotation", "Meridians and parallels": "Méridiens et parallèles", "Relief": "Relief", "Relief strength": "Force du relief",
    "the globe turning (or the map sliding) this many degrees a second; negative: westwards": "le globe qui tourne (ou la carte qui glisse) de tant de degrés par seconde ; négatif : vers l’ouest",
    "the shaded relief the tool writes (from NASA Blue Marble), lighting and shading the map": "le relief ombré que l’outil écrit (d’après Blue Marble de la NASA), qui éclaire et ombre la carte",
    "the mountains and the sea floor shaded on the map (NASA Blue Marble)": "les montagnes et les fonds marins ombrés sur la carte (Blue Marble de la NASA)",
    "the globe turning, in degrees a second (negative: westwards)": "le globe qui tourne, en degrés par seconde (négatif : vers l’ouest)",
    "Show values as": "Valeurs en", "fill": "aplat", "bubbles": "bulles", "Bubble size": "Taille des bulles", "Route": "Itinéraire", "Route drawn": "Itinéraire tracé",
    "the countries or regions filled, or a bubble on each whose area is its value (also at a row's own lon and lat)": "les pays ou régions remplis, ou une bulle sur chacun dont l’aire est sa valeur (aussi à la longitude et latitude d’une ligne)",
    "a GPX, KML or GeoJSON brought in: its line drawn, its named points pinned": "un GPX, KML ou GeoJSON importé : son tracé dessiné, ses points nommés épinglés",
    "how much of the route is drawn, along its length": "la part de l’itinéraire tracée, le long de sa longueur",
    "a route brought in (a GPX, KML or GeoJSON file, by its asset id or name): the map framed on it, its line drawn on over the shot": "un itinéraire importé (un fichier GPX, KML ou GeoJSON, par son identifiant ou son nom) : la carte cadrée dessus, son tracé dessiné pendant le plan",
    "Regions": "Régions",
    "the states, provinces or départements of the countries shown, each drawn with its border; a name among them (or a group, such as Bretagne) is highlighted": "les États, provinces ou départements des pays montrés, chacun avec sa frontière ; un nom parmi eux (ou un groupe, comme Bretagne) est mis en avant",
    "the countries, regions (by name, code or group) filled in the accent": "les pays et régions (par leur nom, leur code ou leur groupe) remplis de la couleur d’accent",
    "the routes draw themselves on, one after the other": "les routes se tracent seules, l’une après l’autre",
    "the places joined as great circles, drawn on in order, the camera flying from one to the next": "les lieux joints en arcs de grand cercle, tracés dans l’ordre, la caméra volant de l’un à l’autre",
    "highlighted countries too small to see at their zoom, labels with no room to stand apart, a flight faster than the eye follows (the camera doubling in under 0.6 s)": "des pays à l’accent trop petits à leur zoom, des étiquettes sans place pour se tenir à part, un vol plus vite que l’œil ne suit (le zoom qui double en moins de 0,6 s)",
    'Map': 'Carte', 'Draw a map': 'Dessiner une carte', 'Map legibility': 'Lisibilité d’une carte',
    'Shapes': 'Formes', 'Projection': 'Projection', 'Centre lon': 'Centre lon', 'Centre lat': 'Centre lat', 'Zoom': 'Zoom',
    'Highlight': 'À l’accent', 'Pins': 'Épingles', 'Routes': 'Routes', 'Progress': 'Progression', 'Land': 'Terre', 'Sea': 'Mer',
    'Accent': 'Accent', 'Labels': 'Étiquettes', 'Pin labels': 'Étiquettes des épingles', 'Font': 'Police', 'Places': 'Lieux',
    'Route': 'Route', 'Detail': 'Détail', 'Seconds': 'Secondes',
    'the asset the tool writes: the countries this map shows': 'l’asset que l’outil écrit : les pays que cette carte montre',
    'Values': 'Valeurs', 'Country column': 'Colonne des pays', 'Value column': 'Colonne des valeurs', 'Lowest': 'Le plus bas', 'Highest': 'Le plus haut', 'Legend': 'Légende',
    'a table of the project: a value for some countries, which colours them': 'un tableau du projet : une valeur pour des pays, qui les colore',
    'the column of the countries (ISO code such as FR, or English name); empty: the first column of words': 'la colonne des pays (code ISO comme FR, ou nom anglais) ; vide : la première colonne de mots',
    'the column of the numbers; empty: the first column of numbers': 'la colonne des nombres ; vide : la première colonne de nombres',
    '[{ name, lon, lat }]': '[{ name, lon, lat }]',
    '[{ from: [lon, lat], to: [lon, lat] }], drawn on with the progress': '[{ from: [lon, lat], to: [lon, lat] }], tracées avec la progression',
    'the routes draw themselves on': 'les routes se tracent seules',
    'a map of the shapes the tool saved: countries filled from the tokens, the chosen ones in the accent, pins with their labels, routes as great circles drawn on': 'une carte des formes que l’outil a sauvegardées : les pays remplis depuis les tokens, les choisis à l’accent, des épingles avec leurs étiquettes, des routes en arcs de grand cercle qui se tracent',
    'places in the world: offices on a map, a journey drawn as a great circle, one country highlighted; the tool saves the shapes the map shows, so the project stays small': 'des lieux dans le monde : des bureaux sur une carte, un voyage en arc de grand cercle, un pays à l’accent ; l’outil sauvegarde les formes montrées, le projet reste petit',
    'a map nobody reads at a glance (too many pins), a flight faster than the eye follows (the check says so), labels on every pin': 'une carte que personne ne lit d’un coup d’œil (trop d’épingles), un vol plus vite que l’œil ne suit (la vérification le dit), des étiquettes sur chaque épingle',
    'the places or countries to show, separated with commas ("Lyon, Montreal, Dakar", "Brazil", "NYC")': 'les lieux ou pays à montrer, séparés par des virgules (« Lyon, Montreal, Dakar », « Brazil », « NYC »)',
    'the places joined as great circles, drawn on in order': 'les lieux joints en arcs de grand cercle, tracés dans l’ordre',
    'the small world at 110m, the cities at 50m; picked from the zoom by default': 'le petit monde en 110m, les villes en 50m ; choisi d’après le zoom par défaut',
    'picked from what is shown by default: a globe for the world, Mercator for a city': 'choisie d’après ce qui est montré par défaut : un globe pour le monde, Mercator pour une ville',
    'how long the map holds; a flight takes its time from it': 'combien de temps la carte tient ; un vol prend son temps de là',
    'places named in words found offline among the shipped places and countries, the projection and the framing chosen from what is shown, the project holding only the shapes the map shows': 'des lieux nommés en mots, trouvés hors ligne parmi les lieux et pays livrés, la projection et le cadrage choisis d’après ce qui est montré, le projet ne tenant que les formes que la carte montre',
    '"our offices in Lyon, Montreal and Dakar": the tool finds the places offline, frames them, and the project carries only those countries; a route joins two places the way a plane flies': '« nos bureaux à Lyon, Montréal et Dakar » : l’outil trouve les lieux hors ligne, les cadre, et le projet ne porte que ces pays ; une route joint deux lieux comme vole un avion',
    'more than about eight pins on one map, an ambiguous name answered with a guess (the tool asks back), a world map when three countries tell the story': 'plus de huit épingles environ sur une carte, un nom ambigu répondu au hasard (l’outil demande), une carte du monde quand trois pays racontent l’histoire',
    'pins too small to see at their zoom, labels overlapping, a flight faster than the eye follows (the camera doubling in under 0.6 s)': 'des épingles trop petites à leur zoom, des étiquettes qui se chevauchent, un vol plus vite que l’œil ne suit (le zoom qui double en moins de 0,6 s)',
  },
};
