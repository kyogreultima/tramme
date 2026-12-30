// SVG to paths: a logo or an icon becomes a group of ordinary path layers
// with their fills and strokes, its own groups kept with their names, so its
// strokes can draw themselves with the trim and every vertex stays editable.
// A filled shape keeps its holes; an outline is one contour per layer, the
// kit's curves for the draw-on.

import { pointer, ToolError, type Op, type ToolType } from '@tramme/core';
import { readSvg, type SvgItem, type SvgShape } from '@tramme/interop';
import { adder } from './templates.ts';
import { freshId } from './model.ts';
import { VECTORIZE_TOOLS } from './vectorize.ts';
import { compOf, r, style } from './recipes.ts';

const svgPaths: ToolType<{
  asset: string;
  at?: number;
  scale?: number;
  width?: number;
  drawOn?: boolean | 'auto';
  name?: string;
}> = {
  name: 'svg-paths', title: 'SVG to paths',
  description: 'turns an SVG in the assets (a logo, an icon, a drawing) into a group of editable path layers with their fills and strokes, so its strokes can draw themselves with the trim',
  input: {
    type: 'object',
    properties: {
      asset: { type: 'string', format: 'asset', assetType: 'image', title: 'SVG' },
      at: { type: 'number', minimum: 0, title: 'Start (s)', description: 'when the draw-on begins' },
      scale: { type: 'number', minimum: 0.01, title: 'Scale' },
      width: { type: 'number', minimum: 8, title: 'Fit width (px)', description: 'the drawing is scaled to this width in the composition' },
      drawOn: { type: ['boolean', 'string'], enum: [true, false, 'auto'], title: 'Draw on', description: 'auto (the default): the strokes without a fill draw themselves; true: every stroke does; false: none' },
      name: { type: 'string', title: 'Name' },
    },
    required: ['asset'],
  },
  ai: {
    when: 'a logo, an icon or an illustration given as an SVG that has to move: its groups stay groups and each shape its own layer, so parts can enter one after another and strokes can draw themselves; the layers keep the SVG\'s colours and gradients, its texts become text layers, its embedded pictures image layers, its clips, masks, blurs and shadows the project\'s own',
    avoid: 'an SVG whose patterns, linked pictures or unusual filters matter (they are left out and reported); a very large file: hundreds of contours make hundreds of layers',
    example: { asset: 'logo', width: 480, drawOn: 'auto' },
  },
  run(a, ctx) {
    const asset = ctx.doc.assets[a.asset];
    if (!asset) throw new ToolError('needs-svg', `unknown asset: ${a.asset}`);
    return (async () => {
      const text = await ctx.readText(asset.src);
      if (!text) throw new Error(`"${asset.src}" is not a text file of the project`);
      const { shapes, tree, width, height, warnings } = readSvg(text);
      if (!tree.length) throw new Error(`the SVG holds nothing drawn${warnings.length ? ` (${warnings.join('; ')})` : ''}`);
      const c = compOf(ctx), doc = ctx.doc, s = style(doc), at = r(a.at ?? ctx.time);
      const fit = a.width && a.width > 0 ? a.width / width : a.scale && a.scale > 0 ? a.scale : Math.min((c.width * 0.8) / width, (c.height * 0.8) / height);
      const { add, done } = adder(doc, ctx.compId);
      // the draw-on: the strokes without a fill (auto), every stroke, or none; one after the other, a little uneven
      const mode = a.drawOn === undefined ? 'auto' : String(a.drawOn);
      const drawables = shapes.filter((sh) => sh.stroke && sh.strokeWidth !== 0 && (mode === 'true' || (mode === 'auto' && !sh.fill)));
      const pace = Math.min(0.8, Math.max(0.4, (typeof s.pace === 'number' ? s.pace : 0.7) * 0.8));
      const stagger = typeof s.stagger === 'number' ? s.stagger : 0.07;
      const jitter = [1, 1.35, 0.8, 1.15, 0.9, 1.2, 1.05, 0.85];
      const enter = s.enter;
      let drawn = 0, paths = 0, groups = 0;
      const shapeLayer = (sh: SvgShape, it: SvgItem) => {
        const props: Record<string, unknown> = { path: sh.path, fill: sh.fill ?? null, stroke: sh.stroke ?? null };
        if (sh.stroke) {
          props.strokeWidth = sh.strokeWidth ?? 1;
          if (sh.lineCap) props.lineCap = sh.lineCap;
          if (sh.lineJoin) props.lineJoin = sh.lineJoin;
          if (sh.dash) { props.dash = sh.dash.length; props.dashGap = sh.dash.gap; if (sh.dash.offset) props.dashOffset = sh.dash.offset; }
        }
        if (drawables.includes(sh)) {
          const d = drawn++;
          const span = pace * jitter[d % jitter.length];
          props.trimStart = 0;
          props.trimEnd = { $k: [{ t: r(at + d * stagger * 3), v: 0, ease: enter }, { t: r(at + d * stagger * 3 + span), v: 1 }] };
        }
        const k = ++paths;
        return add(`svg-${k}`, dressed(it, { type: 'shape.path', name: sh.name ?? `Path ${k}`, in: at, ...(sh.opacity !== undefined ? { transform: { opacity: r(sh.opacity) } } : {}), props }), false);
      };
      // pictures the SVG holds (data URLs): written into the project, each an image asset (plan J12.3)
      const assetOps: Op[] = [];
      const takenAssets: Record<string, unknown> = { ...doc.assets };
      let pictures = 0, texts = 0;
      const pictureAsset = async (href: string, name: string): Promise<string | null> => {
        const m = href.match(/^data:(image\/([\w+.-]+))(;base64)?,(.*)$/is);
        if (!m) return null;
        const bytes = m[3] ? Uint8Array.from(atob(m[4].replace(/\s+/g, '')), (ch) => ch.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(m[4]));
        const ext = m[2].toLowerCase() === 'svg+xml' ? 'svg' : m[2].toLowerCase() === 'jpeg' ? 'jpg' : m[2].toLowerCase();
        const id = freshId(takenAssets, `svg-image-${++pictures}`);
        takenAssets[id] = 1;
        const src = await ctx.writeFile(`assets/svg/${a.asset}-${id}.${ext}`, new Blob([bytes as BlobPart], { type: m[1] }));
        assetOps.push({ op: 'add', path: pointer('assets', id), value: { type: 'image', src, name } });
        return id;
      };
      const fontOf = (family?: string) => family && Object.entries(doc.assets).find(([, x]) => x.type === 'font' && [x.family, x.name].some((n) => n?.toLowerCase() === family.toLowerCase()))?.[0];
      // what cuts a layer or changes how it shows: its mask, its effects; a clip is a hidden path beside it
      const dressed = (it: SvgItem, layer: Record<string, unknown>) => {
        if (it.masks) layer.masks = it.masks.map((mk, k) => ({ id: `m${k + 1}`, props: { path: mk.path, mode: mk.mode, ...(mk.opacity < 1 ? { opacity: mk.opacity } : {}) } }));
        if (it.effects) layer.effects = it.effects.map((fx, k) => ({ id: `fx${k + 1}`, type: fx.type, props: fx.props }));
        return layer;
      };
      // the SVG's groups kept as groups, with their names and opacities; the points already in the drawing's space
      const build = async (items: SvgItem[]): Promise<string[]> => {
        const out: string[] = [];
        for (const it of items) {
          const clip = it.clip ? add('svg-clip', { type: 'shape.path', name: 'Clip', visible: false, props: { path: it.clip, fill: '#000000' } }, false) : null;
          if (clip) out.push(clip);
          let id: string | null = null;
          if (it.kind === 'shape') id = shapeLayer(it.shape, it);
          else if (it.kind === 'text') {
            const tx = it.text, k = ++texts, font = fontOf(tx.family);
            if (tx.family && !font) skipped.add(`the font "${tx.family}" (not in the project: the default font is used)`);
            id = add(`svg-text-${k}`, dressed(it, { type: 'text', name: tx.name ?? tx.text.split('\n')[0].slice(0, 32), in: at, transform: { position: tx.at, ...(tx.rotation ? { rotation: tx.rotation } : {}), ...(tx.opacity !== undefined ? { opacity: r(tx.opacity) } : {}) }, props: { text: tx.text, size: tx.size, weight: tx.weight, ...(tx.italic ? { italic: true } : {}), ...(tx.tracking ? { tracking: tx.tracking } : {}), color: tx.fill ?? null, align: tx.align, ...(font ? { font } : {}) } }), false);
          } else if (it.kind === 'image') {
            const im = it.image, pic = await pictureAsset(im.href, im.name ?? `${asset.name ?? a.asset} picture`);
            if (pic) id = add('svg-image', dressed(it, { type: 'image', name: im.name ?? 'Image', in: at, transform: { position: im.center, ...(im.rotation ? { rotation: im.rotation } : {}), ...(im.opacity !== undefined ? { opacity: r(im.opacity) } : {}) }, props: { image: pic, size: im.size, fit: im.fit } }), false);
          } else {
            const children = await build(it.children), k = ++groups;
            // a group's opacity is the whole group's, as SVG composes it: its layers put together first
            id = add(`svg-group-${k}`, dressed(it, { type: 'group', name: it.name ?? `Group ${k}`, ...(it.opacity < 1 ? { transform: { opacity: r(it.opacity) }, props: { isolate: true } } : {}), children }), false);
          }
          if (!id) continue;
          if (clip) {
            // the clip's layer goes with its own (its id set once the layer is made)
            ops0.push({ op: 'add', path: pointer('compositions', ctx.compId, 'layers', id, 'clip'), value: clip });
          }
          out.push(id);
        }
        return out;
      };
      const skipped = new Set<string>();
      const ops0: Op[] = [];
      const ids = await build(tree);
      const gid = add(a.name ?? asset.name ?? 'SVG', {
        type: 'group', name: a.name ?? asset.name ?? 'SVG',
        transform: { anchor: [r(width / 2), r(height / 2)], position: [r(c.width / 2), r(c.height / 2)], scale: [r(fit), r(fit)] },
        children: ids,
      });
      const drawnNote = drawables.length ? `, ${drawables.length} stroke(s) drawing themselves from ${at} s` : '';
      const notes = [...warnings, ...skipped];
      const warn = notes.length ? ` Left out or changed: ${notes.join('; ')}.` : '';
      return {
        ops: [...assetOps, ...done(), ...ops0], label: a.name ?? asset.name ?? 'SVG to paths',
        text: `"${a.name ?? asset.name ?? a.asset}": ${shapes.length} shape(s)${texts ? `, ${texts} text(s)` : ''}${pictures ? `, ${pictures} picture(s)` : ''}${groups ? ` in ${groups} group(s)` : ''} from ${r(width)}×${r(height)} px, at ×${r(fit)}, each a path layer under the group "${gid}"${drawnNote}.${warn} The contours keep the SVG's colours; edit them vertex by vertex, or keyframe their trim.`,
      };
    })();
  },
};

export const SVG_TOOLS: ToolType[] = [svgPaths, ...VECTORIZE_TOOLS];
