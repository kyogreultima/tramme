// A vector export (SVG still, animated SVG, Lottie) beside a renderer that
// opened the document (plan D16): the layers drawn by code are recorded with
// its hosts, or come as its pictures, so nothing the film shows is left out.
// Used by the editor's exports and by the command line's render page.

import { fetchAssetReader, toAnimatedSvg, toLottie, toSvg } from '@tramme/interop';
import { codeDrawing, type Renderer } from '@tramme/render';
import type { VectorOptions } from './plugins/protocol.ts';

export async function vectorWithRenderer(r: Renderer, base: string, format: 'svg' | 'lottie', t: number, compId: string, opts: VectorOptions = {}): Promise<{ text: string; warnings: string[] }> {
  // the assets of the frame loaded, and the simulations stepped there: what the drawings read
  await r.renderComplete(format === 'lottie' ? 0 : t);
  const doc = r.doc;
  const readAsset = await fetchAssetReader(doc, base);
  const code = codeDrawing(r.vectorScope());
  if (format === 'lottie') {
    const { lottie, warnings } = toLottie(doc, r.registry, { compId, readAsset, code });
    return { text: JSON.stringify(lottie), warnings };
  }
  const svgOpts = { compId, readAsset, code, text: opts.text ?? 'embed' };
  const { svg, warnings } = opts.animated ? toAnimatedSvg(doc, r.registry, svgOpts) : toSvg(doc, r.registry, t, svgOpts);
  return { text: svg, warnings };
}
