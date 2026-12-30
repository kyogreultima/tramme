// A phone's HDR video shown in SDR (plan N12.3): a frame written in HLG or PQ (BT.2020) taken back to the light it
// stands for, SDR white at BT.2408's reference white (75 % of an HLG signal, 203 cd/m² in PQ), the colours brought
// into Rec.709, and what is brighter than white eased in under it instead of clipping (a shoulder from 80 % up), so
// skin and a white shirt keep their tone. The browser hands the frame's signal over as it is (measured in Chrome 2026-12:
// a 75 % grey of an HLG file drawn as 74 %), so the curves are undone here, once per frame, on the graphics card.
// The frame is read at 16 bits a channel where the card allows it, so a 10-bit signal keeps its steps.

import { noteGpuLoss } from '@tramme/core';
import { VERT } from './frame-shrink.ts';
import { HDR_GLSL } from './hdr-glsl.ts';

/** the HDR curve a video is written with, or null for SDR */
export type HdrTransfer = 'hlg' | 'pq';

export const hdrTransferOf = (transfer: string | null | undefined): HdrTransfer | null =>
  transfer === 'hlg' || transfer === 'arib-std-b67' ? 'hlg' : transfer === 'pq' || transfer === 'smpte2084' ? 'pq' : null;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D tex;
uniform int pqIn;
in vec2 uv;
out vec4 color;
${HDR_GLSL}
// what is brighter than 80 % eased in under white
float shoulder(float x) { return x <= 0.8 ? x : 0.8 + 0.2 * (1.0 - exp(-(x - 0.8) / 0.2)); }
vec3 screen(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec4 s = texture(tex, uv);
  vec3 light = pqIn == 1 ? pqNits(s.rgb) / 203.0 : hlgScene(s.rgb) / HLG_WHITE;
  vec3 c = FROM2020 * light;
  // a colour outside Rec.709 pulled toward the grey of its brightness until it fits
  float Y = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0), lo = min(c.r, min(c.g, c.b));
  if (lo < 0.0) c = mix(vec3(Y), c, Y / max(Y - lo, 1e-6));
  // the brightness through the shoulder, the hue kept; a channel still past white eased toward it
  float Yt = shoulder(Y);
  c = Y > 1e-6 ? c * (Yt / Y) : vec3(0.0);
  float hi = max(c.r, max(c.g, c.b));
  if (hi > 1.0) c = Yt + (c - Yt) * (1.0 - Yt) / max(hi - Yt, 1e-6);
  color = vec4(screen(clamp(c, 0.0, 1.0)), 1.0);
}`;

interface Converter { canvas: HTMLCanvasElement | OffscreenCanvas; gl: WebGL2RenderingContext; tex: WebGLTexture; pqIn: WebGLUniformLocation | null; half: boolean }

let converter: Converter | null | undefined;

function make(): Converter | null {
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(8, 8) : null;
  const gl = canvas?.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true }) as WebGL2RenderingContext | null;
  if (!canvas || !gl) return null;
  const shader = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram()!;
  gl.attachShader(p, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  gl.useProgram(p);
  gl.bindVertexArray(gl.createVertexArray());
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.uniform1i(gl.getUniformLocation(p, 'tex'), 0);
  canvas.addEventListener('webglcontextlost', () => { noteGpuLoss(); converter = undefined; });
  return { canvas, gl, tex, pqIn: gl.getUniformLocation(p, 'pqIn'), half: true };
}

/**
 * `picture` (a decoded frame, or a canvas it was turned into) shown in SDR, as a frame of its own the caller closes;
 * null when the graphics card cannot (no WebGL2, a lost context): the caller shows the picture as it is.
 */
export function hdrToSdr(picture: VideoFrame | HTMLCanvasElement | OffscreenCanvas, transfer: HdrTransfer, timestamp: number): VideoFrame | null {
  if (typeof VideoFrame === 'undefined') return null;
  if (converter === undefined) converter = make();
  const c = converter;
  if (!c || c.gl.isContextLost()) return null;
  const w = picture instanceof VideoFrame ? picture.displayWidth : picture.width, h = picture instanceof VideoFrame ? picture.displayHeight : picture.height;
  if (!w || !h) return null;
  const { gl, canvas } = c;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h);
  gl.bindTexture(gl.TEXTURE_2D, c.tex);
  const upload = (half: boolean) => half ? gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, picture) : gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  try {
    upload(c.half);
    if (c.half && gl.getError() !== gl.NO_ERROR) { c.half = false; upload(false); }
  } catch { return null; }
  gl.uniform1i(c.pqIn, transfer === 'pq' ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return new VideoFrame(canvas, { timestamp });
}
