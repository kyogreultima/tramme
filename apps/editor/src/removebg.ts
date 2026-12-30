// Removing a picture's background: the U²-Net matte (the person, or the main
// subject) becomes the alpha of a PNG saved as a new image asset, and placed
// in the composition as its own layer — titles can pass behind it.

import { pointer, ToolError, type Op, type ToolContext, type ToolType } from '@tramme/core';
import { canvas, loadImage } from './perception.ts';
import { averaged, decontaminate, mirrored, refineAlpha } from './matte-refine.ts';
import { encodePng } from './png-encode.ts';
import { keep, matteModel, matting, stillMatteModel } from './cutout.ts';
import { madeBy } from './models.ts';
import { freshId, isToolAsset, linkedTransform, mediaAssetsOf, siblingsOf } from './model.ts';
import { t } from './i18n/index.ts';

/**
 * A picture with its background cut out. The network's matte (read twice, the
 * picture and its mirror, and averaged) is snapped to the picture's own edge,
 * made a pixel or two wide, taken in a little, cleaned of specks; the colours
 * of the edge are the subject's own, not the old ground's, so the cut sits on
 * any ground without an outline. `kept` is the share of the picture the
 * subject covers (0 to 1), which says when a cutout looks wrong.
 */
export async function cutoutBlob(source: Blob, subject: 'any' | 'person', progress?: (n: number, of: number, what: string) => void): Promise<{ blob: Blob; kept: number; width: number; height: number }> {
  const url = URL.createObjectURL(source);
  try {
    const img = await loadImage(url);
    const width = img.naturalWidth || img.width, height = img.naturalHeight || img.height;
    const { c, g } = canvas(width, height);
    g.drawImage(img, 0, 0, width, height);
    progress?.(1, 5, t('removebg.reading'));
    const run = await matting(subject, stillMatteModel(subject));
    const first = await run(c);
    progress?.(2, 5, t('removebg.reading'));
    const mirror = canvas(width, height);
    mirror.g.translate(width, 0); mirror.g.scale(-1, 1); mirror.g.drawImage(c, 0, 0);
    const matte = keep(averaged(first, mirrored(await run(mirror.c), width, height)), null);
    progress?.(3, 5, t('removebg.refining'));
    const px = g.getImageData(0, 0, width, height);
    const alpha = refineAlpha(px.data, matte, width, height);
    progress?.(4, 5, t('removebg.refining'));
    const rgba = decontaminate(px.data, alpha, width, height);
    let opaque = 0;
    for (let i = 0; i < alpha.length; i++) if (alpha[i] >= 0.5) opaque++;
    return { blob: await encodePng(rgba, width, height), kept: opaque / alpha.length, width, height };
  } finally { URL.revokeObjectURL(url); }
}

/** one picture of the project cut out and saved as its own image asset: the operation that adds it (or replaces an earlier cut), and its size */
async function cutAsset(id: string, subject: 'any' | 'person', ctx: ToolContext): Promise<{ nid: string; had: boolean; op: Op; width: number; height: number }> {
  const res = await fetch(ctx.assetUrl(id));
  if (!res.ok) throw new Error(`${id}: the picture could not be read (HTTP ${res.status})`);
  const { blob, width, height } = await cutoutBlob(await res.blob(), subject, ctx.progress);
  const path = await ctx.writeFile(`assets/cutout/${id}.png`, blob);
  const nid = `${id}-cut`.slice(0, 64);
  const had = !!ctx.doc.assets[nid];
  const op: Op = { op: had ? 'replace' : 'add', path: pointer('assets', nid), value: { type: 'image', src: path, name: ctx.doc.assets[id].name ? `${ctx.doc.assets[id].name} cut out` : nid, madeBy: [madeBy(matteModel(subject))] } };
  return { nid, had, op, width, height };
}

export const REMOVEBG_TOOLS: ToolType[] = [
  {
    name: 'remove-bg',
    title: 'Remove the background',
    description: 'cuts the background out of a picture: a PNG with transparency (the person or the main subject kept), added to the project',
    input: {
      type: 'object',
      properties: {
        image: { type: 'string', format: 'asset', assetType: 'image', title: 'Image' },
        subject: { type: 'string', enum: ['any', 'person'], title: 'Subject', description: 'the main subject, or a person only' },
        place: { type: 'boolean', title: 'Place it', description: 'add the cut picture to the composition as its own layer (yes by default)' },
        images: { type: 'array', items: { type: 'string', format: 'asset', assetType: 'image' }, title: 'Images', description: 'several pictures cut out in one call, each saved as its own asset and none placed (instead of one call per picture)' },
      },
    },
    ai: { when: 'a picture whose background must go (a product, a person on a busy background): titles and graphics then pass behind the subject; a whole set of product shots at once with images', avoid: 'a subject cut by the edges of the picture; a video (cutout does videos)' },
    async run({ image: wanted, subject = 'any', place = true, images: many }, ctx: ToolContext) {
      if (Array.isArray(many) && many.length) {
        const missing = many.filter((x: string) => ctx.doc.assets[x]?.type !== 'image');
        if (missing.length) throw new Error(`not pictures of the project: ${missing.join(', ')}`);
        const cuts = [];
        for (const id of [...new Set(many as string[])]) cuts.push({ id, ...(await cutAsset(id, subject, ctx)) });
        return {
          ops: cuts.map((c) => c.op), reload: cuts.filter((c) => c.had).map((c) => c.nid), label: t('removebg.doneMany', { n: cuts.length }),
          text: [`${cuts.length} backgrounds cut out, none placed:`, ...cuts.map((c) => `- "${c.id}" → "${c.nid}" (${c.width}×${c.height})`)].join('\n'),
          notice: t('removebg.doneMany', { n: cuts.length }),
        };
      }
      const images = Object.entries(ctx.doc.assets).filter(([, a]) => a.type === 'image');
      const id = wanted ?? mediaAssetsOf(ctx.doc, ctx.compId, ctx.selection, ['image'])[0] ?? images.filter(([aid, a]) => !isToolAsset(aid, a)).at(-1)?.[0];
      if (!id) throw new ToolError('needs-image', 'the project has no picture: bring one in first');
      const { nid, had, op, width: iw, height: ih } = await cutAsset(id, subject, ctx);
      const ops: Op[] = [op];
      const comp = ctx.doc.compositions[ctx.compId];
      // run again, the layer that already shows the cut keeps showing it (its asset is replaced and reloaded): no second copy
      const shown = Object.keys(comp.layers).find((x) => comp.layers[x].type === 'image' && comp.layers[x].props?.image === nid);
      const over = place && !shown ? Object.keys(comp.layers).find((x) => comp.layers[x].type === 'image' && comp.layers[x].props?.image === id) : undefined;
      if (place && !shown) {
        const taken: Record<string, unknown> = { ...comp.layers };
        const lid = freshId(taken, nid);
        // the cut picture follows the layer the image sits in (its frame and transform, like the cutout's subject); without one it is centred
        const l = over ? comp.layers[over] : null;
        const k = Math.min(1, (comp.width * 0.92) / iw, (comp.height * 0.92) / ih);
        const transform = l
          ? linkedTransform(over!, l)
          : { position: [Math.round(comp.width / 2), Math.round(comp.height / 2)] };
        const props: Record<string, unknown> = l
          ? { image: nid, size: { $link: `${over}.size` }, fit: { $link: `${over}.fit` }, focus: { $link: `${over}.focus` }, zoom: { $link: `${over}.zoom` }, offset: { $link: `${over}.offset` }, ...(l.props?.box !== undefined ? { box: l.props.box } : {}), crop: { $link: `${over}.crop` } }
          : { image: nid, size: [Math.round(iw * k), Math.round(ih * k)], fit: 'contain' };
        const timing = l
          ? { ...(l.in !== undefined ? { in: l.in } : {}), ...(l.out !== undefined ? { out: l.out } : {}) }
          : { in: ctx.time };
        const layer = { type: 'image', name: ctx.doc.assets[id].name ? `${ctx.doc.assets[id].name} cut out` : nid, ...timing, transform, props };
        if (l) {
          const { path: where, list: was } = siblingsOf(comp, over!);
          const list = [...was];
          list.splice(list.indexOf(over!) + 1, 0, lid);
          ops.push(
            { op: 'add', path: pointer('compositions', ctx.compId, 'layers', lid), value: layer },
            { op: 'replace', path: pointer('compositions', ctx.compId, ...where), value: list },
          );
        } else {
          ops.push(
            { op: 'add', path: pointer('compositions', ctx.compId, 'layers', lid), value: layer },
            { op: 'replace', path: pointer('compositions', ctx.compId, 'order'), value: [...comp.order, lid] },
          );
        }
      }
      return {
        ops, reload: had ? [nid] : [], label: t('removebg.done', { name: ctx.doc.assets[id].name ?? id }),
        text: [
          `The background of "${id}" is cut out: the subject kept, saved as the image asset "${nid}" (${iw}×${ih}, transparent elsewhere).`,
          ...(shown ? [`The layer "${shown}" already shows it: it now shows the new cut.`] : place ? [over
            ? `Placed right above "${over}", following its frame and transform: titles put under it in the stack pass behind the subject.`
            : `Placed as its own layer at ${ctx.time.toFixed(2)} s, centred. Titles put under it in the stack pass behind the subject.`] : []),
          'Run it again to read the matte again (the model runs on the GPU, on the processor when it refuses). For a video, the cutout tool cuts every frame instead.',
        ].join('\n'),
        notice: t('removebg.done', { name: ctx.doc.assets[id].name ?? id }),
      };
    },
  },
];
