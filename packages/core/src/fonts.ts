// Variable fonts and OpenType features (plan I4): a font file's axes read from its fvar table, the weights a
// variable font covers (so the layer's weight drives its wght axis rather than a faked bold), and a variant of a
// family made with the browser's own FontFace descriptors for the axes and features a layer asks for.

export interface FontAxis { tag: string; min: number; default: number; max: number }

const view = (bytes: ArrayBuffer | Uint8Array) => (bytes instanceof Uint8Array ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new DataView(bytes));
const tagAt = (d: DataView, at: number) => String.fromCharCode(d.getUint8(at), d.getUint8(at + 1), d.getUint8(at + 2), d.getUint8(at + 3));
const fixed = (d: DataView, at: number) => d.getInt32(at) / 65536;

/** the axes of a TrueType or OpenType font file (WOFF and WOFF2 are compressed: none read there) */
export function fontAxes(bytes: ArrayBuffer | Uint8Array): FontAxis[] {
  try {
    const d = view(bytes), magic = d.getUint32(0);
    if (magic !== 0x00010000 && magic !== 0x4f54544f && magic !== 0x74727565) return [];
    const tables = d.getUint16(4);
    for (let i = 0; i < tables; i++) {
      const rec = 12 + i * 16;
      if (tagAt(d, rec) !== 'fvar') continue;
      const at = d.getUint32(rec + 8), first = at + d.getUint16(at + 4), count = d.getUint16(at + 8), size = d.getUint16(at + 10);
      return Array.from({ length: count }, (_, k) => { const a = first + k * size; return { tag: tagAt(d, a), min: fixed(d, a + 4), default: fixed(d, a + 8), max: fixed(d, a + 12) }; });
    }
  } catch { /* not a font this reads */ }
  return [];
}

/** the weight a font face is registered for: its wght axis's range for a variable font, else the asset's own or 400 */
export function faceWeight(bytes: ArrayBuffer | Uint8Array, declared?: string): string {
  if (declared) return declared;
  const w = fontAxes(bytes).find((a) => a.tag === 'wght');
  return w ? `${Math.round(w.min)} ${Math.round(w.max)}` : '400';
}

/** the settings that shape a layer's type: its axes beyond the weight, and its OpenType features */
export interface FontSettings { wdth?: number | null; slnt?: number | null; opsz?: number | null; axes?: unknown; features?: string | null }

const AXIS = /^[A-Za-z0-9 ]{4}$/, FEATURE = /^-?[a-z0-9]{4}$/;

/** the CSS strings for a layer's axes and features ('' when it asks for none): `"wdth" 80, "GRAD" 50` and `"tnum" 1, "liga" 0` */
export function fontSettings(p: FontSettings): { variation: string; feature: string } {
  const axes: [string, number][] = [];
  for (const tag of ['wdth', 'slnt', 'opsz'] as const) { const v = p[tag]; if (typeof v === 'number' && Number.isFinite(v)) axes.push([tag, v]); }
  if (p.axes && typeof p.axes === 'object' && !Array.isArray(p.axes)) for (const [tag, v] of Object.entries(p.axes as Record<string, unknown>)) if (AXIS.test(tag) && typeof v === 'number' && Number.isFinite(v) && !axes.some(([t]) => t === tag)) axes.push([tag, v]);
  const feats = String(p.features ?? '').split(/[\s,]+/).filter((f) => FEATURE.test(f)).map((f) => (f.startsWith('-') ? `"${f.slice(1)}" 0` : `"${f}" 1`));
  return { variation: axes.map(([t, v]) => `"${t}" ${+v.toFixed(3)}`).join(', '), feature: feats.join(', ') };
}

/** the font files a family was made from, to make its variants (kept by whoever loads fonts: the page, a worker) */
const sources = new Map<string, { bytes: ArrayBuffer | Uint8Array; weight: string; style: string }>();
const variants = new Map<string, string>();

/** keep a family's file, so a layer can ask for its axes and features */
export function keepFontSource(family: string, bytes: ArrayBuffer | Uint8Array, weight = '400', style = 'normal') { sources.set(family, { bytes, weight, style }); }

/**
 * A family with axes and features of its own (plan I4): a second face of the same file, registered with the
 * browser's variationSettings and featureSettings descriptors, loaded at once (its bytes are here). The family
 * itself when nothing is asked, its file is not kept, or the browser has no FontFace.
 */
export function fontVariant(family: string, s: { variation: string; feature: string }): string {
  if (!s.variation && !s.feature) return family;
  const key = `${family}|${s.variation}|${s.feature}`;
  const have = variants.get(key);
  if (have) return have;
  const src = sources.get(family), FF = (globalThis as { FontFace?: typeof FontFace }).FontFace;
  const set = (globalThis as { document?: Document }).document?.fonts ?? (globalThis as unknown as { fonts?: FontFaceSet }).fonts;
  if (!src || !FF || !set) return family;
  const name = `${family} ~${variants.size + 1}`;
  try {
    const face = new FF(name, src.bytes as ArrayBuffer, { weight: src.weight, style: src.style, ...(s.variation ? { variationSettings: s.variation } : {}), ...(s.feature ? { featureSettings: s.feature } : {}) } as FontFaceDescriptors);
    set.add(face);
    void face.load().catch(() => {});
  } catch { return family; }
  variants.set(key, name);
  return name;
}

/** a font file's own family name (name table, typographic family first) and what its licence lets a project do with it (OS/2 fsType) */
export function fontNames(bytes: ArrayBuffer | Uint8Array): { family: string | null; fsType: number | null } | null {
  try {
    const d = view(bytes), magic = d.getUint32(0);
    if (magic !== 0x00010000 && magic !== 0x4f54544f && magic !== 0x74727565) return null;
    const tables = d.getUint16(4), at: Record<string, number> = {};
    for (let i = 0; i < tables; i++) at[tagAt(d, 12 + i * 16)] = d.getUint32(12 + i * 16 + 8);
    let family: string | null = null;
    if (at.name !== undefined) {
      const base = at.name, count = d.getUint16(base + 2), strings = base + d.getUint16(base + 4);
      const found: Record<number, string> = {};
      for (let i = 0; i < count; i++) {
        const r = base + 6 + i * 12, platform = d.getUint16(r), encoding = d.getUint16(r + 2), id = d.getUint16(r + 6), len = d.getUint16(r + 8), off = d.getUint16(r + 10);
        if ((id !== 1 && id !== 16) || found[id]) continue;
        if (platform === 3 && (encoding === 1 || encoding === 10)) { let s = ''; for (let k = 0; k < len; k += 2) s += String.fromCharCode(d.getUint16(strings + off + k)); found[id] = s; }
        else if (platform === 1 && encoding === 0) { let s = ''; for (let k = 0; k < len; k++) s += String.fromCharCode(d.getUint8(strings + off + k)); found[id] ??= s; }
      }
      family = (found[16] || found[1] || '').trim() || null;
    }
    const fsType = at['OS/2'] !== undefined ? d.getUint16(at['OS/2'] + 8) : null;
    return { family, fsType };
  } catch { return null; }
}

/** a font whose licence lets it travel in a project: not restricted (fsType 2 alone) and not bitmaps only */
export const embeddable = (fsType: number | null) => fsType === null || (!((fsType & 0x000f) === 0x0002) && !(fsType & 0x0200));
