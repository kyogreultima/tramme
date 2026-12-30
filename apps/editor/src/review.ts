// Looking at the work as a whole: the quality checks with a contact sheet of
// the moments that matter, and a strip of frames to judge a movement. Both
// are tools of the editor's vocabulary, run by the assistant before it sums
// up (use_tool) or by the user from the / menu.

import { groupIssues, likeness, motionReport, pictureDiff, REPORT_MAX, reportCounts, reportHead, reportLines, ToolError, type MotionReport, type QualityIssue, type ToolContext, type ToolType, type TrammeDoc } from '@tramme/core';
import { qualityChecksOf } from './isolated-checks.ts';
import { editorEvaluator } from './evaluator.ts';
import { sandboxedDoc } from './installed.ts';
import { pixelsOf, flowLines } from './flow.ts';
import { canvas } from './perception.ts';
import { checkData } from './picture-reading.ts';
import { masterText, SOUND_TEXTS, soundReport } from './mixing.ts';
import { cutTimes, emptiness, frameDiff, jumps, lumaOf, repeatedEntrance } from './viewer-sense.ts';
import { FILM_PLAN_PATH, parsePlan } from './filmplan.ts';
import { formLinesForReview } from './forms.ts';
import { t } from './i18n/index.ts';
import { prefs } from './settings.ts';
import { fitLongest } from './model.ts';

/** the longest side of a cell of a sheet or a strip: a portrait frame costs the model what a landscape one does */
export const CELL = 360;

/** Numeric motion figures for the strip, evaluated where project code runs. */
export async function motionReportOf(ctx: ToolContext, from: number, to: number): Promise<MotionReport> {
  if (!sandboxedDoc(ctx.doc) && !prefs.peek().sandboxPreview) return motionReport(editorEvaluator(ctx.doc, ctx.registry), ctx.compId, from, to, { limit: 6 });
  const [{ fileProject, requireFileProject }, { preview }, { pluginHost }, { ensureDeclared, ensureSandboxDoc, moduleItemsOf }] = await Promise.all([
    import('./files.ts'), import('./preview.ts'), import('./plugins/index.ts'), import('./plugins/sandbox-draw.ts'),
  ]);
  const project = fileProject(), renderer = preview.renderer;
  if (!renderer) throw new Error('preview is not ready for isolated motion figures');
  const base = new URL(project.docUrl, location.href).href, host = pluginHost(base);
  await ensureDeclared(host, moduleItemsOf(ctx.doc, base));
  requireFileProject(project);
  ensureSandboxDoc(host, { doc: ctx.doc, docUrl: base, loaded: (id) => { try { return renderer.assets.get(id); } catch { return null; } } });
  const report = await host.motionReport(ctx.compId, from, to);
  requireFileProject(project);
  return report;
}

/** pictures side by side, `cols` to a row, each w × h with its label in a corner (a JPEG data URL) */
export function sheetOf(cells: { image: CanvasImageSource; label: string }[], w: number, h: number, cols: number): string {
  const gap = 6, rows = Math.ceil(cells.length / cols), { c, g } = canvas(cols * w + (cols + 1) * gap, rows * h + (rows + 1) * gap);
  g.fillStyle = '#0b0f12'; g.fillRect(0, 0, c.width, c.height);
  g.font = '600 13px system-ui, sans-serif';
  cells.forEach(({ image, label }, i) => {
    const x = gap + (i % cols) * (w + gap), y = gap + Math.floor(i / cols) * (h + gap);
    g.drawImage(image, x, y, w, h);
    const lw = g.measureText(label).width + 12;
    g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(x + 6, y + h - 26, lw, 20);
    g.fillStyle = '#fff'; g.fillText(label, x + 12, y + h - 11);
  });
  return c.toDataURL('image/jpeg', 0.85);
}

/** the stills of the given times, loaded (the sheet and the flow read the same images) */
export async function stills(ctx: ToolContext, times: number[], compId: string) {
  const out: HTMLImageElement[] = [];
  for (const at of times) {
    if (ctx.signal.aborted) throw new Error('stopped');
    const image = new Image();
    image.src = await ctx.renderStill(at, compId);
    await image.decode();
    out.push(image);
  }
  return out;
}

/** a picture of several stills side by side, each labelled with its time */
async function sheet(ctx: ToolContext, times: number[], cols: number, compId: string): Promise<string> {
  const c = ctx.doc.compositions[compId];
  const images = await stills(ctx, times, compId);
  return sheetOf(images.map((image, i) => ({ image, label: `${times[i].toFixed(2)} s` })), ...fitLongest(c.width, c.height, CELL), cols);
}

/** the moments worth looking at: just after entrances, markers, problems, and enough to cover the whole */
export function keyTimes(doc: TrammeDoc, compId: string, issues: QualityIssue[], n: number): number[] {
  const c = doc.compositions[compId], end = Math.max(0, c.duration - 0.1);
  const raw = [
    ...Object.values(c.layers).map((l) => (l.in ?? 0) + 0.5),
    ...(c.markers ?? []).map((m) => m.t),
    ...issues.map((i) => i.t ?? -1),
  ].filter((x) => x >= 0 && x <= end);
  const near = (list: number[], x: number) => list.some((y) => Math.abs(x - y) < Math.max(0.3, c.duration / (n * 3)));
  let picked: number[] = [];
  for (const x of raw.sort((a, b) => a - b)) if (!near(picked, x)) picked.push(x);
  // too many: keep them evenly; too few: fill the gaps evenly
  if (picked.length > n) picked = Array.from({ length: n }, (_, i) => picked[Math.round((i * (picked.length - 1)) / Math.max(1, n - 1))]);
  // the gaps are filled where they are widest, so the sheet covers the whole duration
  const fill = Array.from({ length: n * 3 }, (_, i) => (end * (i + 0.5)) / (n * 3));
  const gap = (x: number) => Math.min(...picked.map((y) => Math.abs(x - y)), Infinity);
  while (picked.length < n) {
    const best = fill.reduce((a, b) => (gap(b) > gap(a) ? b : a), fill[0]);
    if (gap(best) < 0.05) break;
    picked.push(best);
  }
  return [...new Set(picked.map((x) => +x.toFixed(2)))].sort((a, b) => a - b).slice(0, n);
}

/** the issues of a check as lines: for the model, grouped by cause with the worst of each; for the user, the same groups in their language */
export function issueReport(issues: QualityIssue[], doc: TrammeDoc, compId: string): { lines: string[]; notice: string[] } {
  const groups = groupIssues(issues);
  const { lines, hidden } = reportLines(groups, { doc, compId });
  const notice = groups.slice(0, REPORT_MAX).map((g) => `- ${g.worst.say ? t(g.worst.say.text, g.worst.say.params) : g.worst.message}${g.count > 1 ? ` ${t('review.similar', { n: g.count - 1 })}` : ''}`);
  if (hidden) notice.push(`- ${t('review.moreKinds', { n: hidden })}`);
  return { lines, notice };
}

/** the warnings a proposal's answer shows at most: the rest is counted, the check tool has it all */
const ANSWER_WARNINGS = 4;

/**
 * The picture's quality checks of the context's composition as a proposal's
 * answer carries them: the counts and the first warnings only, without the
 * notes, the contact sheet or the sound (the check tool gives those). A piece
 * still being built has warnings it is about to fix: a short line keeps the
 * model from chasing each of them call by call.
 */
export async function checksText(ctx: ToolContext): Promise<string> {
  const issues = await qualityChecksOf(ctx, ctx.compId, await checkData(ctx));
  const warnings = issues.filter((i) => i.severity === 'warning');
  const lines = reportLines(groupIssues(warnings), { doc: ctx.doc, compId: ctx.compId, max: ANSWER_WARNINGS });
  return [reportHead(issues), ...lines.lines, ...(lines.hidden ? [`(${lines.hidden} more kinds of warning: use_tool "check")`] : [])].join('\n');
}

const check: ToolType<{ frames?: number }> = {
  name: 'check', title: 'Check the composition', description: "runs the quality checks (readability, safe zone, overlaps, pacing; the sound: the master's loudness and peak, each effect on its cue and heard over the bed, the music under the voice, dips and silences) and shows a contact sheet of the key moments and the picture of the mix",
  input: { type: 'object', properties: { frames: { type: 'integer', minimum: 2, maximum: 12, title: 'Frames' } } },
  ai: { when: 'before summing up any change, and whenever the user asks if it looks right; read the issues, look at the sheet, fix what matters', avoid: 'dismissing a warning: fix it, or say why it stays' },
  async run({ frames = 8 }, ctx) {
    const sound = await soundReport(ctx, { image: true });
    const issues = [...await qualityChecksOf(ctx, ctx.compId, await checkData(ctx)), ...sound.issues];
    const times = keyTimes(ctx.doc, ctx.compId, issues, frames);
    const url = await sheet(ctx, times, Math.min(4, times.length), ctx.compId);
    const { warnings, notes } = reportCounts(issues);
    const { lines, notice: shown } = issueReport(issues, ctx.doc, ctx.compId);
    const head = reportHead(issues);
    // the form each scene is built in: notes beside the issues, which the cap above does not count
    const forms = await formLinesForReview(ctx, parsePlan(await ctx.readText(FILM_PLAN_PATH).catch(() => null)));
    // the sound: its master, the picture of the mix, and the moments a human checks by ear
    const listen = sound.listen.map((x) => `${x.toFixed(2)} s`).join(', ');
    const heard = sound.master ? `\n${masterText(sound.master)} The picture of the mix shows the master's waveform and spectrogram over the motion of the picture, a line at each effect (heroes red): an effect away from a motion, two hits in one place, a hit with no body show there.${listen ? ` Ask the user to listen at ${listen}: you cannot hear, they do the final listen.` : ''}` : '';
    return {
      text: `${head}\n${lines.join('\n')}${forms.map((l) => `\n${l}`).join('')}\nContact sheet at ${times.map((x) => `${x} s`).join(', ')}: judge the composition, the hierarchy and the rhythm.${heard}`,
      notice: [issues.length ? t('review.issues', { warnings, notes }) : t('review.noIssue'), ...shown, ...(listen ? [t('review.listen', { times: listen })] : [])].join('\n'),
      images: [{ url, caption: t('review.contactSheet') }, ...(sound.image ? [{ url: sound.image, caption: t('review.mixPicture') }] : [])],
    };
  },
};

const motion: ToolType<{ t: number; span?: number; steps?: number }> = {
  name: 'motion', title: 'Look at a movement', description: 'a strip of frames over a short span, to judge a movement (timing, easing, overshoot, and the flow of pixels between the frames)',
  input: {
    type: 'object',
    properties: {
      t: { type: 'number', minimum: 0, title: 'Start (s)' },
      span: { type: 'number', minimum: 0.1, maximum: 5, title: 'Span (s)' },
      steps: { type: 'integer', minimum: 3, maximum: 12, title: 'Frames' },
    },
    required: ['t'],
  },
  ai: { when: 'checking an entrance, a transition or a bounce: span 0.4 to 1 s, 6 to 8 frames. The figures say how far it travels, how fast at the peak, whether the speed is even (the linear tell), how it turns, how far it overshoots and when it settles: judge with them, not only the spacing. The Pixels lines read the frames themselves: a background that moves when it should hold, something crossing against the move', avoid: 'spans over 2 s: the frames are too far apart to read a movement' },
  async run({ t: from, span = 0.6, steps = 6 }, ctx) {
    const c = ctx.doc.compositions[ctx.compId];
    const to = Math.min(c.duration, from + span);
    const times = Array.from({ length: steps }, (_, i) => +Math.min(c.duration - 0.01, from + (span * i) / (steps - 1)).toFixed(3));
    const images = await stills(ctx, times, ctx.compId);
    const url = sheetOf(images.map((image, i) => ({ image, label: `${times[i].toFixed(2)} s` })), ...fitLongest(c.width, c.height, CELL), Math.min(steps, 6));
    // the same evaluation the render uses, so the figures are the movement's
    const report = await motionReportOf(ctx, from, to);
    const figs = report.figures.map(({ address, figures: f }) => {
      const pace = f.evenness > 0.92 ? 'constant speed (the linear tell: ease it)' : f.evenness > 0.6 ? 'eased' : 'strongly eased';
      const way = f.turns === 0 ? 'one way' : `${f.turns} turn(s)`;
      const over = f.overshoot > 0 ? `, overshoots its end by ${f.overshoot.toFixed(2)} u` : '';
      const end = f.settle === undefined ? ', still moving at the end of the span' : `, settled at ${(from + f.settle).toFixed(2)} s`;
      return `- ${address}: ${f.travel.toFixed(1)} u over ${f.span.toFixed(2)} s, peak ${f.peak.toFixed(1)} u/s at ${(from + f.peakAt).toFixed(2)} s, ${pace}, ${way}${over}${end}`;
    });
    // the pixels between the two first frames: what no property can say (a background that should hold, a crossing)
    let flow: string[] | null = null;
    if (images.length >= 2) {
      const w = 240, h = Math.max(2, Math.round((c.height * w) / c.width));
      const a = pixelsOf(images[0], w, h), b = pixelsOf(images[1], w, h);
      flow = a && b ? flowLines(a, b, times[1] - times[0], c.width) : null;
    }
    return {
      text: `Frames at ${times.join(', ')} s (left to right, top to bottom): check the spacing between frames, it shows the easing.${figs.length ? `\nMotion in the span, biggest travels first (u: the property's units):\n${figs.join('\n')}` : ''}${flow ? `\n${flow.join('\n')}` : ''}`,
      notice: t('review.motionStrip', { from: from.toFixed(2), to: to.toFixed(2) }),
      images: [{ url, caption: t('review.motionStrip', { from: from.toFixed(2), to: to.toFixed(2) }) }],
    };
  },
};

/** the part of a picture of src's size that covers a frame of dst's proportions: its whole when they match, else centred */
export function coverRect(src: { w: number; h: number }, dst: { w: number; h: number }): { sx: number; sy: number; sw: number; sh: number } {
  const k = Math.max(dst.w / src.w, dst.h / src.h), sw = dst.w / k, sh = dst.h / k;
  return { sx: (src.w - sw) / 2, sy: (src.h - sh) / 2, sw, sh };
}

/** a sentence when the target is not the render's shape (empty when it is, within a few percent) */
export function proportionNote(render: { w: number; h: number }, target: { w: number; h: number }): string {
  const a = render.w / render.h, b = target.w / target.h;
  return Math.abs(a - b) / a < 0.03 ? '' : `The proportions differ (render ${render.w}:${render.h}, target ${target.w}:${target.h}): the target is fitted to cover the render, so its edges are cut.`;
}

const SIDE = 480;

const compare: ToolType<{ target?: string; t?: number; compId?: string }> = {
  name: 'compare', title: 'Compare with a picture', description: "draws the render of a moment beside a target picture (the kept style frame, or any image) and their difference, and scores how alike they are in palette, layout and light, with what differs most in words",
  input: {
    type: 'object',
    properties: {
      target: { type: 'string', title: 'Target', description: 'an image asset of the project or a path in it; by default the style frame kept in the film plan' },
      t: { type: 'number', minimum: 0, title: 'At (s)', description: 'the moment of the render (the editor time by default)' },
      compId: { type: 'string', title: 'Composition' },
    },
  },
  ai: { when: 'after rebuilding a scene from the kept style frame: compare the render with it, read what differs most, fix that, compare again. The score is a guide to look in the same direction, never a goal to push to 100', avoid: 'comparing a scene with a frame that shows other content as if the content should match; chasing the score once palette, layout and light are near' },
  async run({ target, t: at, compId }, ctx) {
    const plan = parsePlan(await ctx.readText(FILM_PLAN_PATH).catch(() => null));
    const want = target ?? plan?.target;
    if (!want) throw new ToolError('needs-target', 'give a target: an image asset of the project or a path in it, or keep a style frame in the film plan first (use_tool style-frames)');
    const asset = ctx.doc.assets[want];
    let url: string;
    if (asset?.type === 'image') url = ctx.assetUrl(want);
    else if ((await ctx.files()).some((f) => f.path === want)) url = ctx.fileUrl(want);
    else throw new Error(`the target "${want}" is neither an image asset nor a file of the project`);
    const id = compId ?? ctx.compId, comp = ctx.doc.compositions[id];
    if (!comp) throw new Error(`unknown composition: ${id}`);
    const time = Math.max(0, Math.min(at ?? ctx.time, comp.duration));
    const { a, b, pa, pb, goal, W, H } = await renderAndTarget(ctx, url, id, time);
    const { image } = pictureDiff(pa, pb, { diff: true });
    const d = canvas(W, H);
    d.g.putImageData(new ImageData(new Uint8ClampedArray(image!), W, H), 0, 0);
    const like = likeness(pa, pb);
    const url2 = sheetOf([{ image: a, label: `${time.toFixed(2)} s` }, { image: b, label: 'target' }, { image: d.c, label: 'difference' }], W, H, 3);
    const note = proportionNote({ w: comp.width, h: comp.height }, { w: goal.naturalWidth, h: goal.naturalHeight });
    return {
      text: `Likeness to the target ${like.score}/100: palette ${like.palette}, layout ${like.layout}, light ${like.light}. ${like.words.length ? `What differs most: ${like.words.join('; ')}.` : 'Nothing stands out.'}${note ? ` ${note}` : ''} The sheet shows the render, the target and their difference (red). The score is a guide: the frame is a target in look, not in content, so judge by eye first.`,
      notice: t('review.compared', { score: like.score }),
      images: [{ url: url2, caption: t('review.compareSheet') }],
    };
  },
};

/**
 * The render of a moment and a target picture on one canvas size, the render's
 * shape, the target fitted to cover it: both canvases and their pixels, and the
 * target as it was (for its proportions). The compare tool and the critic read
 * the same pair.
 */
export async function renderAndTarget(ctx: ToolContext, url: string, compId: string, time: number) {
  const comp = ctx.doc.compositions[compId];
  const [render, goal] = await Promise.all([ctx.renderStill(time, compId).then(decode), decode(url)]);
  const W = comp.width >= comp.height ? SIDE : Math.round((SIDE * comp.width) / comp.height), H = comp.width >= comp.height ? Math.round((SIDE * comp.height) / comp.width) : SIDE;
  const a = canvas(W, H), b = canvas(W, H), c = coverRect({ w: goal.naturalWidth, h: goal.naturalHeight }, { w: W, h: H });
  a.g.drawImage(render, 0, 0, W, H);
  b.g.drawImage(goal, c.sx, c.sy, c.sw, c.sh, 0, 0, W, H);
  const pa = { data: a.g.getImageData(0, 0, W, H).data, width: W, height: H }, pb = { data: b.g.getImageData(0, 0, W, H).data, width: W, height: H };
  return { a: a.c, b: b.c, pa, pb, goal, W, H };
}

/** an image at an address, decoded */
async function decode(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** frames over the film read at even steps, small, for what a viewer sees at once (plan R8) */
const VIEW_W = 96, VIEW_MAX = 48;

/** consecutive times whose test holds, as stretches of at least `least` seconds */
function stretches(times: number[], on: boolean[], step: number, least: number): [number, number][] {
  const out: [number, number][] = [];
  let from: number | null = null;
  times.forEach((x, i) => {
    if (on[i] && from === null) from = x;
    if ((!on[i] || i === times.length - 1) && from !== null) { const to = on[i] ? x + step : x; if (to - from >= least - 1e-6) out.push([from, to]); from = null; }
  });
  return out;
}

const viewer: ToolType<Record<string, never>> = {
  name: 'viewer', title: 'Watch it as a viewer', description: 'what a person sees at once over the whole composition, which stills hide: the picture left empty, jumps between neighbouring frames that are no cut, text on screen too briefly to be read, the voice over the music, the same entrance again and again',
  input: { type: 'object', properties: {} },
  ai: { when: 'once a film or a long change is built, before summing up; and when the user says it feels off without saying where', avoid: 'judging the composition of a frame with it: the check tool and its contact sheet do that' },
  async run(_input, ctx) {
    const c = ctx.doc.compositions[ctx.compId];
    const step = Math.max(0.25, +(c.duration / VIEW_MAX).toFixed(3));
    const times: number[] = [];
    for (let x = 0; x < c.duration - 1e-6 && times.length < VIEW_MAX; x += step) times.push(+x.toFixed(3));
    const h = Math.max(2, Math.round((c.height * VIEW_W) / c.width));
    const frames = (await stills(ctx, times, ctx.compId)).map((im) => { const px = pixelsOf(im, VIEW_W, h); return px ? lumaOf(px) : null; });
    const lines: string[] = [];
    // nothing on screen for a second and more; a third of the picture left empty for three seconds and more
    const empty = frames.map((f) => (f ? emptiness(f) : { share: 0, where: null }));
    for (const [from, to] of stretches(times, empty.map((e) => e.share >= 0.97), step, 1)) lines.push(`- Empty picture from ${from.toFixed(2)} s to ${to.toFixed(2)} s: the frame holds nothing.`);
    for (const where of ['top', 'bottom', 'left', 'right'] as const) {
      for (const [from, to] of stretches(times, empty.map((e) => e.share < 0.97 && e.where === where), step, 3)) lines.push(`- The ${where} third of the picture stays empty from ${from.toFixed(2)} s to ${to.toFixed(2)} s: the layout leans to one side.`);
    }
    // jumps between neighbouring frames that are no cut
    const diffs = frames.slice(1).map((f, i) => (f && frames[i] ? frameDiff(frames[i]!, f) : 0));
    for (const at of jumps(times, diffs, cutTimes(ctx.doc, ctx.compId), step)) lines.push(`- A jump at ${at.toFixed(2)} s: the picture changes at once between two neighbouring frames, and no layer begins or ends there (a key too close to the next, a move with no ease).`);
    // the reading time and the voice over the music, as the checks measure them
    const issues = await qualityChecksOf(ctx, ctx.compId, await checkData(ctx));
    for (const i of issues.filter((x) => x.check === 'text-time')) lines.push(`- ${i.message}`);
    const sound = await soundReport(ctx);
    for (const i of sound.issues.filter((x) => x.say?.text === SOUND_TEXTS.voice)) lines.push(`- ${i.message}`);
    // the same entrance again and again
    const same = repeatedEntrance(ctx.doc, ctx.compId);
    if (same) lines.push(`- The same entrance ("${same.kind}") on ${same.layers.length} of the ${same.of} layers that have one: vary it by role (the title, the lines, the details).`);
    return {
      text: lines.length ? `What a viewer sees at once, over ${times.length} frames ${step.toFixed(2)} s apart:\n${lines.join('\n')}` : `Nothing a viewer would notice at once, over ${times.length} frames ${step.toFixed(2)} s apart: no empty picture, no jump, every text long enough to read${sound.issues.length ? '' : ', no voice under the music'}, the entrances varied.`,
      notice: lines.length ? t('review.viewerFound', { n: lines.length }) : t('review.viewerFine'),
    };
  },
};

export const REVIEW_TOOLS: ToolType[] = [check, motion, compare, viewer];
