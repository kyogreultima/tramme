// Gradients ready to use (plan J9.4): forty of them, linear, radial, conic and mesh, each laid over the layer's own
// box when chosen (a linear one across it at its angle, a radial or conic one at its middle, a mesh over all of it),
// mixed in OKLab so none goes grey in the middle.

import type { Paint } from '@tramme/core';
import { m } from './i18n/index.ts';

type Box = { x: number; y: number; w: number; h: number };
type Stops = [number, string][];
export type GradientPreset =
  | { id: string; name: string; kind: 'linear'; angle: number; stops: Stops }
  | { id: string; name: string; kind: 'radial'; stops: Stops }
  | { id: string; name: string; kind: 'conic'; angle: number; stops: Stops }
  | { id: string; name: string; kind: 'mesh'; columns: number; rows: number; colors: string[] };

const s = (...cs: string[]): Stops => cs.map((c, i) => [Math.round((i / (cs.length - 1)) * 1000) / 1000, c]);

export const GRADIENT_PRESETS: GradientPreset[] = [
  // linear
  { id: 'sunset', name: m('gradients.sunset'), kind: 'linear', angle: 90, stops: s('#FF5F6D', '#FFC371') },
  { id: 'dawn', name: m('gradients.dawn'), kind: 'linear', angle: 90, stops: s('#2B1055', '#D53A9D', '#FDB99B') },
  { id: 'ocean', name: m('gradients.ocean'), kind: 'linear', angle: 45, stops: s('#2E3192', '#1BFFFF') },
  { id: 'forest', name: m('gradients.forest'), kind: 'linear', angle: 90, stops: s('#134E5E', '#71B280') },
  { id: 'lavender', name: m('gradients.lavender'), kind: 'linear', angle: 0, stops: s('#C471F5', '#FA71CD') },
  { id: 'peach', name: m('gradients.peach'), kind: 'linear', angle: 0, stops: s('#FFDDE1', '#EE9CA7') },
  { id: 'mint', name: m('gradients.mint'), kind: 'linear', angle: 45, stops: s('#D4FC79', '#96E6A1') },
  { id: 'fire', name: m('gradients.fire'), kind: 'linear', angle: -90, stops: s('#F12711', '#F5AF19') },
  { id: 'ice', name: m('gradients.ice'), kind: 'linear', angle: 90, stops: s('#E0EAFC', '#CFDEF3', '#8EC5FC') },
  { id: 'gold', name: m('gradients.gold'), kind: 'linear', angle: 45, stops: s('#BF953F', '#FCF6BA', '#B38728', '#FBF5B7', '#AA771C') },
  { id: 'steel', name: m('gradients.steel'), kind: 'linear', angle: 90, stops: s('#E6E9F0', '#9AA5B1', '#4B5563') },
  { id: 'candy', name: m('gradients.candy'), kind: 'linear', angle: 0, stops: s('#FF9A9E', '#FECFEF', '#A18CD1') },
  { id: 'night', name: m('gradients.night'), kind: 'linear', angle: 90, stops: s('#0F2027', '#203A43', '#2C5364') },
  { id: 'coral', name: m('gradients.coral'), kind: 'linear', angle: -45, stops: s('#FF4F79', '#FF9966') },
  { id: 'lime', name: m('gradients.lime'), kind: 'linear', angle: 0, stops: s('#A8E063', '#56AB2F') },
  { id: 'aurora', name: m('gradients.aurora'), kind: 'linear', angle: 70, stops: s('#00C9A7', '#845EC2', '#FF6F91') },
  // radial
  { id: 'spotlight', name: m('gradients.spotlight'), kind: 'radial', stops: s('#FFFFFF', '#FFFFFF00') },
  { id: 'glow', name: m('gradients.glow'), kind: 'radial', stops: s('#FFE29F', '#FFA99F', '#FF719A00') },
  { id: 'softVignette', name: m('gradients.softVignette'), kind: 'radial', stops: s('#00000000', '#00000000', '#000000CC') },
  { id: 'sun', name: m('gradients.sun'), kind: 'radial', stops: s('#FFF6B7', '#F6416C') },
  { id: 'bubble', name: m('gradients.bubble'), kind: 'radial', stops: s('#E0F7FA', '#80DEEA', '#006064') },
  { id: 'pearl', name: m('gradients.pearl'), kind: 'radial', stops: s('#FFFFFF', '#E8E2F4', '#BFB7D8') },
  { id: 'neonCore', name: m('gradients.neonCore'), kind: 'radial', stops: s('#FFFFFF', '#00F5FF', '#7B2FF700') },
  { id: 'ember', name: m('gradients.ember'), kind: 'radial', stops: s('#FFD200', '#F7971E', '#3A0A00') },
  // conic
  { id: 'colourWheel', name: m('gradients.colourWheel'), kind: 'conic', angle: 0, stops: s('#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#FF0000') },
  { id: 'pastelWheel', name: m('gradients.pastelWheel'), kind: 'conic', angle: 0, stops: s('#FFB3BA', '#FFDFBA', '#FFFFBA', '#BAFFC9', '#BAE1FF', '#E0BBFF', '#FFB3BA') },
  { id: 'chrome', name: m('gradients.chrome'), kind: 'conic', angle: 30, stops: s('#F5F5F5', '#8E9EAB', '#FFFFFF', '#5D6D7E', '#F5F5F5') },
  { id: 'radar', name: m('gradients.radar'), kind: 'conic', angle: 0, stops: [[0, '#00FF8800'], [0.85, '#00FF8833'], [1, '#00FF88']] },
  { id: 'sunburst', name: m('gradients.sunburst'), kind: 'conic', angle: 0, stops: s('#FFC857', '#FF4F79', '#FFC857', '#FF4F79', '#FFC857', '#FF4F79', '#FFC857') },
  { id: 'duotone', name: m('gradients.duotone'), kind: 'conic', angle: 45, stops: s('#2EC4B6', '#FF4F79', '#2EC4B6') },
  { id: 'goldRing', name: m('gradients.goldRing'), kind: 'conic', angle: 0, stops: s('#AA771C', '#FCF6BA', '#B38728', '#FCF6BA', '#AA771C') },
  { id: 'rose', name: m('gradients.rose'), kind: 'conic', angle: 180, stops: s('#F857A6', '#FF5858', '#FFB199', '#F857A6') },
  // mesh
  { id: 'iris', name: m('gradients.iris'), kind: 'mesh', columns: 2, rows: 2, colors: ['#7F7FD5', '#86A8E7', '#91EAE4', '#C471F5'] },
  { id: 'lagoon', name: m('gradients.lagoon'), kind: 'mesh', columns: 3, rows: 2, colors: ['#43E97B', '#38F9D7', '#4FACFE', '#00F2FE', '#43E97B', '#2E3192'] },
  { id: 'sorbet', name: m('gradients.sorbet'), kind: 'mesh', columns: 2, rows: 2, colors: ['#FF9A8B', '#FF6A88', '#FFE29F', '#FF99AC'] },
  { id: 'nebula', name: m('gradients.nebula'), kind: 'mesh', columns: 3, rows: 3, colors: ['#0B0C2A', '#3A1C71', '#0B0C2A', '#D76D77', '#FFAF7B', '#3A1C71', '#0B0C2A', '#2B5876', '#0B0C2A'] },
  { id: 'meadow', name: m('gradients.meadow'), kind: 'mesh', columns: 2, rows: 3, colors: ['#C6FFDD', '#FBD786', '#A8E063', '#F7797D', '#56AB2F', '#2F7336'] },
  { id: 'dusk', name: m('gradients.dusk'), kind: 'mesh', columns: 3, rows: 2, colors: ['#2C3E50', '#FD746C', '#FF9068', '#4CA1AF', '#2C3E50', '#C779D0'] },
  { id: 'opal', name: m('gradients.opal'), kind: 'mesh', columns: 3, rows: 3, colors: ['#E0C3FC', '#8EC5FC', '#E0C3FC', '#FBC2EB', '#FFFFFF', '#A6C1EE', '#E0C3FC', '#8EC5FC', '#FBC2EB'] },
  { id: 'citrus', name: m('gradients.citrus'), kind: 'mesh', columns: 2, rows: 2, colors: ['#F7FF00', '#FDC830', '#F37335', '#DB36A4'] },
];

/** a ready gradient laid over a box (the layer's own, in its space) */
export function presetPaint(p: GradientPreset, box: Box): Exclude<Paint, string | null> {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, r1 = (v: number) => Math.round(v * 10) / 10 + 0;
  if (p.kind === 'mesh') return { type: 'mesh', box: [box.x, box.y, box.w, box.h], columns: p.columns, rows: p.rows, colors: [...p.colors], space: 'oklab' };
  if (p.kind === 'radial') return { type: 'radial', center: [r1(cx), r1(cy)], radius: r1(Math.max(box.w, box.h) / 2), stops: p.stops.map((x) => [...x] as [number, string]), space: 'oklab' };
  if (p.kind === 'conic') return { type: 'conic', center: [r1(cx), r1(cy)], angle: p.angle, stops: p.stops.map((x) => [...x] as [number, string]), space: 'oklab' };
  // across the box at its angle (0: left to right, 90: top to bottom: a CSS angle less 90), from one edge to the other
  const a = (p.angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a), half = (Math.abs(dx) * box.w + Math.abs(dy) * box.h) / 2;
  return { type: 'linear', from: [r1(cx - dx * half), r1(cy - dy * half)], to: [r1(cx + dx * half), r1(cy + dy * half)], stops: p.stops.map((x) => [...x] as [number, string]), space: 'oklab' };
}
