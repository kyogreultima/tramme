// The starters of a new web scene (plan N17.3): twelve small scenes to begin from, four ways of drawing (CSS, SVG,
// a 2D canvas, WebGL), each a function of time with its settings declared in scene.json, so a scene added from the
// menu shows something at once and its settings show in the inspector. Each draws at the composition's size.

import { t } from './i18n/index.ts';

export type StarterKind = 'css' | 'svg' | 'canvas' | 'webgl';

/** the ways of drawing, named */
export const STARTER_KINDS: [StarterKind, () => string][] = [['css', () => t('scenes.css')], ['svg', () => t('scenes.svg')], ['canvas', () => t('scenes.canvas')], ['webgl', () => t('scenes.webgl')]];
type Param = { type: 'number'; default: number } | { type: 'string'; default: string } | { type: 'boolean'; default: boolean } | { type: 'color'; default: string };

export interface Starter {
  id: string;
  kind: StarterKind;
  /** its name, in the interface's language */
  title: () => string;
  parameters: Record<string, Param>;
  /** the page's body: its markup, its style, and the script that draws it from `t` (seconds) and `p` (the parameters) */
  body(w: number, h: number): { html: string; css: string; script: string };
}

const page = (w: number, h: number, duration: number, b: { html: string; css: string; script: string }, defaults: Record<string, unknown>) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<style>
  html, body { margin: 0; width: ${w}px; height: ${h}px; background: transparent; overflow: hidden; }
  #stage { position: relative; width: ${w}px; height: ${h}px; overflow: hidden; }
${b.css}
</style>
<div id="stage">${b.html}</div>
<script type="module">
  import { sceneController } from '/vendor/scene-runtime.js';
  const W = ${w}, H = ${h}, D = ${duration};
  const scene = sceneController(D);
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  // the settings as the host sets them, their declared defaults until it does
  const DEFAULTS = ${JSON.stringify(defaults)};
  const on = (draw) => scene.register((t, p) => draw(t, { ...DEFAULTS, ...p }));
${b.script.replaceAll('scene.register((t, p) =>', 'on((t, p) =>')}
  scene.install(window);
  window.__hf.seek(0);
</script>
`;

/** a canvas as large as the scene, its 2D context `g` */
const CANVAS = { html: '<canvas id="c"></canvas>', css: '  canvas { position: absolute; inset: 0; }' };
const canvasSetup = `  const c = document.getElementById('c'); c.width = W; c.height = H; const g = c.getContext('2d');`;
/** a WebGL canvas drawing one fragment shader over the scene; uT the time, uRes the size, uColor the colour parameter */
const glScript = (frag: string) => `  const c = document.getElementById('c'); c.width = W; c.height = H;
  const gl = c.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false });
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\\nvoid main(){ vec2 q = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, \`#version 300 es
precision highp float; uniform float uT; uniform vec2 uRes; uniform vec3 uColor; uniform float uSpeed; out vec4 o;
${frag}\`));
  gl.linkProgram(prog); gl.useProgram(prog); gl.bindVertexArray(gl.createVertexArray());
  const hex = (s) => [1, 3, 5].map((i) => parseInt(String(s).slice(i, i + 2), 16) / 255);
  scene.register((t, p) => {
    gl.viewport(0, 0, W, H);
    gl.uniform1f(gl.getUniformLocation(prog, 'uT'), t);
    gl.uniform2f(gl.getUniformLocation(prog, 'uRes'), W, H);
    gl.uniform3fv(gl.getUniformLocation(prog, 'uColor'), hex(p.color ?? '#3366ff'));
    gl.uniform1f(gl.getUniformLocation(prog, 'uSpeed'), Number(p.speed ?? 1));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });`;

export const STARTERS: Starter[] = [
  {
    id: 'title-rise', kind: 'css', title: () => t('scenes.titleRise'),
    parameters: { text: { type: 'string', default: 'Your title' }, color: { type: 'color', default: '#ffffff' } },
    body: (w, h) => ({
      html: '<h1 id="t"></h1>',
      css: `  h1 { position: absolute; inset: 0; margin: 0; display: flex; align-items: center; justify-content: center; font: 800 ${Math.round(h * 0.12)}px system-ui, sans-serif; }
  h1 span { display: inline-block; white-space: pre; }`,
      script: `  const el = document.getElementById('t');
  scene.register((t, p) => {
    const text = String(p.text ?? ''); if (el.dataset.text !== text) { el.dataset.text = text; el.innerHTML = [...text].map((ch) => '<span>' + ch.replace(/[&<>]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[x]) + '</span>').join(''); }
    el.style.color = p.color;
    [...el.children].forEach((s, i) => { const k = ease((t - i * 0.05) / 0.6); s.style.opacity = k; s.style.transform = 'translateY(' + ((1 - k) * H * 0.08) + 'px)'; });
  });`,
    }),
  },
  {
    id: 'lower-third', kind: 'css', title: () => t('scenes.lowerThird'),
    parameters: { name: { type: 'string', default: 'Jane Doe' }, role: { type: 'string', default: 'Director' }, color: { type: 'color', default: '#ff4f79' } },
    body: (w, h) => ({
      html: '<div id="bar"></div><div id="name"></div><div id="role"></div>',
      css: `  #bar { position: absolute; left: ${Math.round(w * 0.06)}px; bottom: ${Math.round(h * 0.12)}px; height: ${Math.round(h * 0.13)}px; width: ${Math.round(w * 0.36)}px; transform-origin: left; }
  #name, #role { position: absolute; left: ${Math.round(w * 0.075)}px; color: #fff; font-family: system-ui, sans-serif; }
  #name { bottom: ${Math.round(h * 0.18)}px; font-weight: 700; font-size: ${Math.round(h * 0.05)}px; }
  #role { bottom: ${Math.round(h * 0.135)}px; font-size: ${Math.round(h * 0.03)}px; opacity: 0.85; }`,
      script: `  const bar = document.getElementById('bar'), name = document.getElementById('name'), role = document.getElementById('role');
  scene.register((t, p) => {
    bar.style.background = p.color; bar.style.transform = 'scaleX(' + ease(t / 0.5) + ')';
    name.textContent = p.name; role.textContent = p.role;
    name.style.opacity = ease((t - 0.3) / 0.4); role.style.opacity = 0.85 * ease((t - 0.45) / 0.4);
  });`,
    }),
  },
  {
    id: 'counter', kind: 'css', title: () => t('scenes.counter'),
    parameters: { to: { type: 'number', default: 1000 }, suffix: { type: 'string', default: '+' }, color: { type: 'color', default: '#ffffff' } },
    body: (w, h) => ({
      html: '<div id="n"></div>',
      css: `  #n { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font: 800 ${Math.round(h * 0.2)}px system-ui, sans-serif; font-variant-numeric: tabular-nums; }`,
      script: `  const n = document.getElementById('n');
  scene.register((t, p) => { n.style.color = p.color; n.textContent = Math.round(Number(p.to) * ease(t / (D * 0.7))).toLocaleString() + p.suffix; });`,
    }),
  },
  {
    id: 'gradient-sweep', kind: 'css', title: () => t('scenes.gradientSweep'),
    parameters: { from: { type: 'color', default: '#2430aa' }, to: { type: 'color', default: '#ee65a1' } },
    body: () => ({
      html: '<div id="g"></div>',
      css: '  #g { position: absolute; inset: 0; }',
      script: `  const el = document.getElementById('g');
  scene.register((t, p) => { el.style.background = 'linear-gradient(' + (120 + t * 40) + 'deg, ' + p.from + ', ' + p.to + ')'; });`,
    }),
  },
  {
    id: 'line-draw', kind: 'svg', title: () => t('scenes.lineDraw'),
    parameters: { color: { type: 'color', default: '#fef4d8' }, width: { type: 'number', default: 8 } },
    body: (w, h) => ({
      html: `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><path id="p" fill="none" stroke-linecap="round" d="M ${w * 0.1} ${h * 0.7} C ${w * 0.3} ${h * 0.1}, ${w * 0.5} ${h * 0.9}, ${w * 0.7} ${h * 0.3} S ${w * 0.85} ${h * 0.4}, ${w * 0.9} ${h * 0.35}"/></svg>`,
      css: '  svg { position: absolute; inset: 0; }',
      script: `  const path = document.getElementById('p'), L = path.getTotalLength();
  path.style.strokeDasharray = L;
  scene.register((t, p) => { path.style.stroke = p.color; path.style.strokeWidth = p.width; path.style.strokeDashoffset = L * (1 - ease(t / (D * 0.8))); });`,
    }),
  },
  {
    id: 'donut', kind: 'svg', title: () => t('scenes.donut'),
    parameters: { percent: { type: 'number', default: 72 }, color: { type: 'color', default: '#2ec4b6' } },
    body: (w, h) => {
      const r = Math.min(w, h) * 0.3;
      return {
        html: `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><circle cx="${w / 2}" cy="${h / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="${r * 0.22}"/><circle id="arc" cx="${w / 2}" cy="${h / 2}" r="${r}" fill="none" stroke-width="${r * 0.22}" stroke-linecap="round" transform="rotate(-90 ${w / 2} ${h / 2})"/><text id="v" x="${w / 2}" y="${h / 2}" text-anchor="middle" dominant-baseline="central" fill="#fff" font-family="system-ui, sans-serif" font-weight="800" font-size="${r * 0.5}"></text></svg>`,
        css: '  svg { position: absolute; inset: 0; }',
        script: `  const arc = document.getElementById('arc'), v = document.getElementById('v'), C = 2 * Math.PI * ${r};
  arc.style.strokeDasharray = C;
  scene.register((t, p) => { const k = Math.max(0, Math.min(100, Number(p.percent))) / 100 * ease(t / (D * 0.7)); arc.style.stroke = p.color; arc.style.strokeDashoffset = C * (1 - k); v.textContent = Math.round(k * 100) + ' %'; });`,
      };
    },
  },
  {
    id: 'check-pop', kind: 'svg', title: () => t('scenes.checkPop'),
    parameters: { color: { type: 'color', default: '#22c55e' } },
    body: (w, h) => {
      const r = Math.min(w, h) * 0.18, cx = w / 2, cy = h / 2;
      return {
        html: `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><circle id="c" cx="${cx}" cy="${cy}" r="${r}"/><path id="k" fill="none" stroke="#fff" stroke-width="${r * 0.16}" stroke-linecap="round" stroke-linejoin="round" d="M ${cx - r * 0.45} ${cy} L ${cx - r * 0.1} ${cy + r * 0.35} L ${cx + r * 0.5} ${cy - r * 0.35}"/></svg>`,
        css: '  svg { position: absolute; inset: 0; } #c { transform-box: fill-box; transform-origin: center; }',
        script: `  const circle = document.getElementById('c'), check = document.getElementById('k'), L = check.getTotalLength();
  check.style.strokeDasharray = L;
  scene.register((t, p) => {
    const s = t < 0.4 ? ease(t / 0.4) * 1.15 : 1.15 - 0.15 * ease((t - 0.4) / 0.2);
    circle.style.fill = p.color; circle.style.transform = 'scale(' + s + ')';
    check.style.strokeDashoffset = L * (1 - ease((t - 0.35) / 0.4));
  });`,
      };
    },
  },
  {
    id: 'particles', kind: 'canvas', title: () => t('scenes.particles'),
    parameters: { count: { type: 'number', default: 120 }, color: { type: 'color', default: '#ffd166' } },
    body: () => ({
      ...CANVAS,
      script: `${canvasSetup}
  // the same sparks at every seek: each one's path is a function of its number and of t
  const rand = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  scene.register((t, p) => {
    g.clearRect(0, 0, W, H); g.fillStyle = p.color;
    const n = Math.max(1, Math.min(2000, Math.round(Number(p.count))));
    for (let i = 0; i < n; i++) {
      const a = rand(i, 1) * Math.PI * 2, v = (0.2 + rand(i, 2)) * Math.min(W, H) * 0.6, life = 0.6 + rand(i, 3) * 1.2;
      const k = t / life; if (k > 1) continue;
      const x = W / 2 + Math.cos(a) * v * k, y = H / 2 + Math.sin(a) * v * k + 0.5 * Math.min(W, H) * 0.5 * k * k;
      g.globalAlpha = 1 - k; g.beginPath(); g.arc(x, y, Math.max(1, Math.min(W, H) * 0.006), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  });`,
    }),
  },
  {
    id: 'bars', kind: 'canvas', title: () => t('scenes.bars'),
    parameters: { values: { type: 'string', default: '3, 5, 2, 8, 6' }, color: { type: 'color', default: '#4f7cff' } },
    body: () => ({
      ...CANVAS,
      script: `${canvasSetup}
  scene.register((t, p) => {
    g.clearRect(0, 0, W, H);
    const v = String(p.values).split(/[ ,;]+/).map(Number).filter((x) => Number.isFinite(x) && x >= 0), most = Math.max(1, ...v);
    const gap = W * 0.03, bw = (W * 0.8 - gap * (v.length - 1)) / Math.max(1, v.length);
    g.fillStyle = p.color;
    v.forEach((x, i) => { const hh = (x / most) * H * 0.7 * ease((t - i * 0.12) / 0.6); g.fillRect(W * 0.1 + i * (bw + gap), H * 0.85 - hh, bw, hh); });
  });`,
    }),
  },
  {
    id: 'waves', kind: 'canvas', title: () => t('scenes.waves'),
    parameters: { lines: { type: 'number', default: 6 }, color: { type: 'color', default: '#7dd3fc' } },
    body: () => ({
      ...CANVAS,
      script: `${canvasSetup}
  scene.register((t, p) => {
    g.clearRect(0, 0, W, H); g.strokeStyle = p.color; g.lineWidth = Math.max(1, H * 0.006);
    const n = Math.max(1, Math.min(30, Math.round(Number(p.lines))));
    for (let k = 0; k < n; k++) {
      g.globalAlpha = 0.3 + 0.7 * (k + 1) / n; g.beginPath();
      for (let x = 0; x <= W; x += 6) { const y = H / 2 + Math.sin(x * 0.012 + t * 2 + k * 0.6) * H * 0.12 * (1 - k / (n + 1)); x ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
    g.globalAlpha = 1;
  });`,
    }),
  },
  {
    id: 'plasma', kind: 'webgl', title: () => t('scenes.plasma'),
    parameters: { color: { type: 'color', default: '#6d28d9' }, speed: { type: 'number', default: 1 } },
    body: () => ({
      ...CANVAS,
      script: glScript(`void main(){ vec2 u = gl_FragCoord.xy / uRes; float t = uT * uSpeed;
  float v = sin(u.x * 10.0 + t) + sin((u.y * 10.0 + t) * 0.7) + sin((u.x + u.y) * 8.0 + t * 1.3);
  o = vec4(mix(uColor * 0.3, uColor + 0.3, 0.5 + 0.5 * sin(v)), 1.0); }`),
    }),
  },
  {
    id: 'noise-field', kind: 'webgl', title: () => t('scenes.noiseField'),
    parameters: { color: { type: 'color', default: '#0ea5e9' }, speed: { type: 'number', default: 0.5 } },
    body: () => ({
      ...CANVAS,
      script: glScript(`float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main(){ vec2 u = gl_FragCoord.xy / uRes.y * 4.0; float t = uT * uSpeed;
  float v = 0.5 * n(u + t) + 0.25 * n(u * 2.0 - t) + 0.125 * n(u * 4.0 + t * 0.5);
  o = vec4(uColor * (0.3 + v), 1.0); }`),
    }),
  },
];

/** a starter's files for a scene of w × h lasting `duration` seconds */
export function starterFiles(s: Starter, w: number, h: number, duration = 4): { path: string; content: string }[] {
  const size: [number, number] = [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
  return [
    { path: 'scene.json', content: JSON.stringify({ duration, size, entry: 'index.html', parameters: s.parameters }, null, 1) },
    { path: 'index.html', content: page(size[0], size[1], duration, s.body(size[0], size[1]), Object.fromEntries(Object.entries(s.parameters).map(([k, v]) => [k, v.default]))) },
  ];
}
