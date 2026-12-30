import { BUILTIN_CHECKS, Registry } from '@tramme/core';
import { timeShift } from './timeshift.ts';
import { extrude, gradientOverlay, longShadow, reflection, bevel, innerGlow, innerShadow, outline, sticker, bloom, blur, blurDirectional, blurRadial, blurVariable, blurZoom, bokeh, chromatic, surfaceBlur, backdrop, sharpen, deinterlace, denoiseTime, deflicker, removeObject, denoise, edges, emboss, pixelate, posterize, threshold, gradientMap, dither, halftone, crosshatch, ascii, comic, kuwahara, oil, watercolor, pencil, mosaic, stainedGlass, lowPoly, rgbSplit, scanlines, interlace, crt, glitch, vhs, oldTv, film8, datamosh, wave, ripple, twirl, bulge, pinch, lens, fisheye, polar, kaleidoscope, tile, turbulence, heatHaze, bend, perspective, liquify, mesh, lightRays, lightSweep, shimmer, spotlight, neon, lensFlare, anamorphic, halation, volumetric, echo, trail, posterizeTime, freeze, timeDisplace, slitScan, tiltShift, color, curves, depthBlur, displace, mirror, morph, exposure, glow, grade, grain, key, lut, matte, parallax, pin, reveal, shadow, smooth, tint, transition, vignette, wheels, whip } from './effects.ts';
import { GRADING } from './grading.ts';
import { COLOUR_FX } from './colour.ts';
import { KEYING } from './keying.ts';
import { codeEffect } from './codefx.ts';
import { comp } from './comp.ts';
import { particles } from './particles.ts';
import { shader } from './shader.ts';
import { GENERATORS } from './generators.ts';
import { image } from './image.ts';
import { model } from './model.ts';
import { solid } from './solid.ts';
import { sequence } from './sequence.ts';
import { video } from './video.ts';
import { webscene } from './webscene.ts';
import { callout } from './callout.ts';
import { captions } from './captions.ts';
import { receipt, tag } from './events.ts';
import { follow } from './follow.ts';
import { rope } from './rope.ts';
import { cloth } from './cloth.ts';
import { flock } from './flock.ts';
import { audio, code, group } from './misc.ts';
import { adjust } from './adjust.ts';
import { ellipse, path, rect } from './shapes.ts';
import { GEOMETRIC_SHAPES } from './outlines.ts';
import { DRAWN_SHAPES } from './outlines-drawn.ts';
import { booleanShape } from './boolean.ts';
import { counter, text } from './text.ts';
import { numberNode } from './number.ts';
import { EFFECT_NOTES, NODE_NOTES } from './notes.ts';
import { PATH_MODS } from './path-mods.ts';

export { canvasPaint, fillStroke, toPath2D } from './paint.ts';
export { arcOutline, arrowOutline, outlineNode, pieOutline, polygonOutline, ringOutline, starOutline, GEOMETRIC_SHAPES, type ArrowHead, type ArrowKind } from './outlines.ts';
export { blobOutline, bracketOutline, bubbleOutline, checkOutline, crossOutline, dropOutline, gearOutline, heartOutline, spiralOutline, waveOutline, DRAWN_SHAPES } from './outlines-drawn.ts';
export { setWebSceneSource, setWebSceneState, type WebSceneAsk, type WebSceneShot, type WebSceneState } from './webscene.ts';
export type { CodeEntry } from './misc.ts';
export const NODES = [rect, ellipse, path, ...GEOMETRIC_SHAPES, ...DRAWN_SHAPES, booleanShape, image, model, solid, sequence, video, webscene, text, captions, counter, numberNode, tag, receipt, callout, group, comp, adjust, particles, shader, follow, rope, cloth, flock, code, audio, timeShift, ...GENERATORS];
export const EFFECTS = [vignette, grain, bloom, exposure, chromatic, whip, grade, blur, blurDirectional, blurRadial, blurZoom, tiltShift, blurVariable, bokeh, surfaceBlur, backdrop, sharpen, deinterlace, denoiseTime, deflicker, removeObject, denoise, edges, emboss, pixelate, posterize, threshold, gradientMap, dither, halftone, crosshatch, ascii, comic, kuwahara, oil, watercolor, pencil, mosaic, stainedGlass, lowPoly, rgbSplit, scanlines, interlace, crt, glitch, vhs, oldTv, film8, datamosh, wave, ripple, twirl, bulge, pinch, lens, fisheye, polar, kaleidoscope, tile, turbulence, heatHaze, bend, perspective, liquify, mesh, lightRays, lightSweep, shimmer, spotlight, neon, lensFlare, anamorphic, halation, volumetric, echo, trail, posterizeTime, freeze, timeDisplace, slitScan, outline, innerShadow, innerGlow, bevel, sticker, gradientOverlay, longShadow, extrude, reflection, shadow, glow, color, tint, matte, smooth, displace, mirror, parallax, depthBlur, transition, morph, reveal, key, lut, curves, wheels, ...GRADING, ...COLOUR_FX, ...KEYING, codeEffect, pin, ...PATH_MODS];
// notes for the assistant (list_nodes)
for (const n of NODES) n.ai ??= NODE_NOTES[n.type];
for (const e of EFFECTS) e.ai ??= EFFECT_NOTES[e.type];
export { DEFAULT_SHADER } from './shader.ts';
export { CODE_PARAMS, DEFAULT_EFFECT_CODE, codeSource, glslParams, type GlslParam } from './codefx.ts';
export { WIPE_PATTERNS } from './effects.ts';
export { receiptRows, rowStarts } from './events.ts';
export { CAP, laidText, textLayout } from './text.ts';
export { numberNow, numberNode } from './number.ts';
export { localTime } from './comp.ts';
export { drawingRect } from './sequence.ts';

/** a registry holding every built-in node, effect and quality check */
export function builtinRegistry(): Registry {
  return new Registry().register(...NODES).registerEffect(...EFFECTS).registerCheck(...BUILTIN_CHECKS);
}
export { MAX_SLICES, sliceFrames, sliceSize } from './timeshift.ts';
