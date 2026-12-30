/** Liquid Glass bends what is behind it. Chromium lets `backdrop-filter` take an
 * SVG filter, so each floating surface gets a displacement map sized to itself:
 * at the rim the backdrop is read from further inside, per colour channel by a
 * slightly different amount (the rainbow fringe of a thick lens). The middle of
 * the surface is left untouched. Other engines keep the frosted look, which the
 * theme's stylesheet already carries. Nothing runs while idle: maps are drawn
 * when a surface appears or changes size, then cached by size. */

/** the surfaces that refract: floating ones, a handful on screen at once */
export const LENS_SELECTOR = '.pill, .viewport .toolbar, .direct .composer, .brief-box, .graph-side, .graph-presets, .command-menu, .menu, .popover, .toast';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** the widest the bend reaches inward from the rim, in px */
const BEZEL = 44;
/** the farthest a backdrop pixel is read from, relative to the rim's width */
const REACH = 1.1;
/** how much less the green and blue channels bend than the red one */
const FRINGE = [1, 0.93, 0.86];
const MAX_LENSES = 48;

/** the width of the bend for a surface of this size */
export const bezelOf = (width: number, height: number) => Math.max(0, Math.min(BEZEL, Math.min(width, height) * 0.42));

/** Displacement map of a rounded rectangle: R and G hold the inward direction
 * scaled by the bend, 128 meaning no move; B stays 128, A is opaque. The bend
 * is strongest on the rim and eases to nothing at the bezel's inner edge. */
export function refractionMap(width: number, height: number, radius: number, bezel = bezelOf(width, height)): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(width * height * 4));
  const cx = width / 2, cy = height / 2, r = Math.max(0, Math.min(radius, cx, cy));
  const hx = cx - r, hy = cy - r;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const px = x + 0.5 - cx, py = y + 0.5 - cy;
      const qx = Math.abs(px) - hx, qy = Math.abs(py) - hy;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
      const inside = r - (len + Math.min(Math.max(qx, qy), 0));
      let dx = 0, dy = 0;
      if (bezel > 0 && inside > 0 && inside < bezel) {
        const t = 1 - inside / bezel;
        const bend = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
        // outward normal of the shape, then flipped to read from the inside
        let nx: number, ny: number;
        if (len > 0) { nx = ox / len; ny = oy / len; } else if (qx > qy) { nx = 1; ny = 0; } else { nx = 0; ny = 1; }
        dx = -Math.sign(px || 1) * nx * bend;
        dy = -Math.sign(py || 1) * ny * bend;
      }
      out[i] = Math.round(128 + dx * 127);
      out[i + 1] = Math.round(128 + dy * 127);
      out[i + 2] = 128;
      out[i + 3] = 255;
    }
  }
  return out;
}

/** The filter element of one lens size: the map, three channel displacements, put back together. */
function lensFilter(doc: Document, id: string, width: number, height: number, href: string, bezel: number): SVGFilterElement {
  const make = <K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>) => {
    const node = doc.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    return node;
  };
  const filter = make('filter', { id, x: 0, y: 0, width, height, filterUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' });
  const image = make('feImage', { href, x: 0, y: 0, width, height, preserveAspectRatio: 'none', result: 'map' });
  filter.append(image);
  const peak = bezel * REACH * 2;
  const keep = ['1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0', '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0', '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'];
  FRINGE.forEach((amount, channel) => {
    filter.append(
      make('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: (peak * amount).toFixed(2), xChannelSelector: 'R', yChannelSelector: 'G', result: `d${channel}` }),
      make('feColorMatrix', { in: `d${channel}`, type: 'matrix', values: keep[channel], result: `c${channel}` }),
    );
  });
  filter.append(
    make('feBlend', { in: 'c0', in2: 'c1', mode: 'screen', result: 'rg' }),
    make('feBlend', { in: 'rg', in2: 'c2', mode: 'screen' }),
  );
  return filter;
}

/** Chromium alone draws SVG filters in backdrop-filter, and says so. */
export function canRefract(win: Window & typeof globalThis): boolean {
  const brands = (win.navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands;
  return !!brands?.some((b) => b.brand === 'Chromium') && typeof win.ResizeObserver === 'function';
}

// ── what refraction costs this computer (plan S11.1) ──
/** where this computer's verdict is kept: slow when bending the picture cost the interface its frames */
export const REFRACTION_KEY = 'tramme.refraction';
/** the share of the frosted look's frames refraction may cost; past it the frosted look stays (measured: a software-drawn page lost 45 %) */
export const REFRACTION_COST = 0.25;
/** slow when the refracted page drew fewer than three quarters of the frosted one's frames */
export const refractionVerdict = (frosted: number, refracted: number): 'slow' | 'ok' => (refracted < frosted * (1 - REFRACTION_COST) ? 'slow' : 'ok');
export const refractionSlow = (store: Pick<Storage, 'getItem'> | undefined) => { try { return store?.getItem(REFRACTION_KEY) === 'slow'; } catch { return false; } };

/**
 * Frames drawn with and without the bend, in turns of 600 ms, a few seconds after it starts: the verdict is kept for
 * this computer. A page hidden meanwhile draws no frames, so it gives no verdict and the next start measures again.
 */
function weighFrames(win: Window & typeof globalThis, doc: Document, done: (verdict: 'slow' | 'ok') => void): () => void {
  let stopped = false, timer = 0, frame = 0;
  const counts = { frosted: 0, refracted: 0 };
  const turns: ('frosted' | 'refracted')[] = ['frosted', 'refracted', 'frosted', 'refracted'];
  const turn = (i: number) => {
    if (stopped) return;
    if (i === turns.length) {
      doc.documentElement.dataset.refraction = '';
      if (doc.visibilityState === 'visible') done(refractionVerdict(counts.frosted, counts.refracted));
      return;
    }
    const kind = turns[i];
    if (kind === 'frosted') delete doc.documentElement.dataset.refraction; else doc.documentElement.dataset.refraction = '';
    const start = win.performance.now();
    const tick = (now: number) => {
      if (stopped) return;
      if (now - start < 600) { counts[kind]++; frame = win.requestAnimationFrame(tick); } else turn(i + 1);
    };
    // the first frame after the switch carries the new style's cost
    frame = win.requestAnimationFrame(tick);
  };
  timer = win.setTimeout(() => { if (doc.visibilityState === 'visible') turn(0); }, 4000);
  return () => { stopped = true; win.clearTimeout(timer); win.cancelAnimationFrame(frame); };
}

/**
 * Start refracting the surfaces; the returned function stops it and takes everything it added away. On a computer
 * where it was found to cost too many frames it does not start, and the first time it measures that: slow, it stops
 * and says so through onSlow (the frosted look stays, the same colours).
 */
export function installRefraction(doc: Document, onSlow?: () => void): () => void {
  const win = doc.defaultView;
  if (!win || !canRefract(win)) return () => {};
  const store = (() => { try { return win.localStorage; } catch { return undefined; } })();
  if (refractionSlow(store)) return () => {};
  const canvas = doc.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return () => {};

  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
  const defs = doc.createElementNS(SVG_NS, 'defs');
  svg.append(defs);
  doc.body.append(svg);
  doc.documentElement.dataset.refraction = '';

  const maps = new Map<string, string>();
  const watched = new Set<HTMLElement>();
  /**
   * The maps drawn, by a size rounded to 8 px (the filter stretches a map to its surface: a surface that grows by a few
   * pixels while the page settles needs no new one), encoded off the main thread: a PNG encoded on it cost four seconds
   * of an opening drawn in software (plan S13.1).
   */
  const pictures = new Map<string, Promise<string>>(), urls: string[] = [];
  let stopped = false;
  const mapUrl = (width: number, height: number, radius: number): Promise<string> => {
    // a big surface needs no pixel-sharp map: the filter stretches it
    const shrink = Math.max(1, Math.ceil(Math.max(width, height) / 360));
    const step = 8 * shrink;
    const qw = Math.max(step, Math.round(width / step) * step), qh = Math.max(step, Math.round(height / step) * step);
    const key = `${qw}x${qh}r${radius}`;
    const known = pictures.get(key);
    if (known) return known;
    const w = Math.max(1, Math.round(qw / shrink)), h = Math.max(1, Math.round(qh / shrink));
    canvas.width = w;
    canvas.height = h;
    const pixels = refractionMap(w, h, radius / shrink, bezelOf(qw, qh) / shrink);
    context.putImageData(new ImageData(pixels, w, h), 0, 0);
    const made = new Promise<string>((done, fail) => canvas.toBlob((blob) => {
      if (!blob) { fail(new Error('no map')); return; }
      const url = URL.createObjectURL(blob);
      if (stopped) URL.revokeObjectURL(url); else urls.push(url);
      done(url);
    }, 'image/png'));
    pictures.set(key, made);
    made.catch(() => pictures.delete(key));
    return made;
  };

  const prune = () => {
    if (defs.childElementCount <= MAX_LENSES) return;
    const used = new Set(Array.from(doc.querySelectorAll<HTMLElement>('[data-glass-lens]'), (el) => el.dataset.glassLens));
    for (const filter of Array.from(defs.children)) if (!used.has(filter.id)) { maps.delete(filter.id); filter.remove(); }
  };

  const fit = (element: HTMLElement) => {
    if (!element.isConnected) { watched.delete(element); observer.unobserve(element); return; }
    const rect = element.getBoundingClientRect();
    const width = Math.round(element.offsetWidth || rect.width), height = Math.round(element.offsetHeight || rect.height);
    if (width < 8 || height < 8) return;
    const radius = Math.round(parseFloat(win.getComputedStyle(element).borderTopLeftRadius) || 0);
    const id = `lg-${width}x${height}r${radius}`;
    const show = () => {
      if (stopped || !element.isConnected || element.dataset.glassLens === id) return;
      element.dataset.glassLens = id;
      element.style.setProperty('--glass-refract', `url(#${id})`);
      prune();
    };
    if (maps.has(id)) { show(); return; }
    // the surface keeps the frosted look until its map is there
    void mapUrl(width, height, radius).then((href) => {
      if (stopped) return;
      if (!maps.has(id)) {
        maps.set(id, href);
        defs.append(lensFilter(doc, id, width, height, href, bezelOf(width, height)));
      }
      show();
    }, () => {});
  };

  const observer = new win.ResizeObserver((entries) => { for (const entry of entries) fit(entry.target as HTMLElement); });
  let frame = 0;
  const scan = () => {
    frame = 0;
    for (const element of doc.querySelectorAll<HTMLElement>(LENS_SELECTOR)) {
      if (watched.has(element)) continue;
      watched.add(element);
      observer.observe(element);
    }
  };
  const schedule = () => { if (!frame) frame = win.requestAnimationFrame(scan); };
  const mutations = new win.MutationObserver(schedule);
  mutations.observe(doc.body, { childList: true, subtree: true });
  scan();

  let measured = false;
  const stopWeighing = store?.getItem(REFRACTION_KEY) ? () => {} : weighFrames(win, doc, (verdict) => {
    measured = true;
    try { store?.setItem(REFRACTION_KEY, verdict); } catch { /* kept for this visit only */ }
    if (verdict === 'slow') onSlow?.();
  });

  return () => {
    stopped = true;
    for (const url of urls) URL.revokeObjectURL(url);
    if (!measured) stopWeighing();
    if (frame) win.cancelAnimationFrame(frame);
    mutations.disconnect();
    observer.disconnect();
    for (const element of watched) { delete element.dataset.glassLens; element.style.removeProperty('--glass-refract'); }
    watched.clear();
    svg.remove();
    delete doc.documentElement.dataset.refraction;
  };
}
