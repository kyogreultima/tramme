// Moodboard exploration & reference DNA extraction: lets the assistant inspect
// user images/videos, synthesize 1-3 distinct creative directions (palettes,
// typography, materials, motion feel), and present them for user validation
// before building.

import { pointer, ToolError, type Op, type ToolContext, type ToolOutput, type ToolType, type TrammeDoc } from '@tramme/core';
import { alone, askMoodboard } from './confirm.ts';
import { t } from './i18n/index.ts';
import { slug } from './model.ts';
import { canvas, hex, jpegOf, loadImage, paletteOf } from './perception.ts';
import { openVideo } from './reading/frames.ts';
import { formatOf } from '@tramme/project';

export const MOODBOARD_PATH = 'assets/moodboard.json';

export interface MoodboardSwatch {
  role: string;
  hex: string;
}

export interface MoodboardDirection {
  name: string;
  mood: string;
  palette: MoodboardSwatch[];
  typography: string;
  materials: string;
  motion: string;
  references?: string[];
  previewUrl?: string;
}

export interface MoodboardReference {
  asset: string;
  kind: string;
  palette?: string[];
  notes?: string;
}

export interface Moodboard {
  version: 1;
  kind: 'moodboard';
  updated: string;
  sourceReferences?: MoodboardReference[];
  directions: MoodboardDirection[];
  chosen?: string;
  userNotes?: string;
  validated: boolean;
}

export const isMoodboard = (x: unknown): x is Moodboard =>
  !!x && typeof x === 'object' && (x as Moodboard).kind === 'moodboard' && Array.isArray((x as Moodboard).directions);

export function parseMoodboard(raw: string | null | undefined): Moodboard | null {
  try {
    const p = JSON.parse(raw ?? 'null');
    return isMoodboard(p) ? p : null;
  } catch {
    return null;
  }
}

export function moodboardOp(doc: TrammeDoc, path = MOODBOARD_PATH): Op {
  const value = { type: 'json' as const, src: path };
  return doc.assets.moodboard ? { op: 'replace', path: pointer('assets', 'moodboard'), value } : { op: 'add', path: pointer('assets', 'moodboard'), value };
}

export function moodboardText(m: Moodboard): string {
  const picked = (m.chosen ? m.directions.find((d) => d.name === m.chosen) : undefined) ?? m.directions[0];
  if (!picked) return '';
  const swatches = picked.palette.map((s) => `${s.role}: ${s.hex}`).join(', ');
  const lines = [
    `Status: ${m.validated ? `validated by user (${picked.name})` : `pending validation (${picked.name})`}`,
    `Mood: ${picked.mood}`,
    swatches ? `Palette: ${swatches}` : '',
    `Typography: ${picked.typography}`,
    `Materials: ${picked.materials}`,
    `Motion: ${picked.motion}`,
  ];
  if (m.userNotes) lines.push(`User feedback: ${m.userNotes}`);
  if (m.sourceReferences?.length) {
    lines.push(`Source references: ${m.sourceReferences.map((r) => `${r.asset} (${r.kind}${r.palette?.length ? `: ${r.palette.join(', ')}` : ''})`).join('; ')}`);
  }
  return lines.filter(Boolean).join('\n');
}

const TOKEN_COLOR_HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function moodboardPaletteOps(doc: TrammeDoc, direction: MoodboardDirection, from = MOODBOARD_PATH): Op[] {
  const ops: Op[] = [];
  const seen = new Set<string>();
  const setToken = (name: string, value: string, description?: string) => {
    if (!name || seen.has(name) || !TOKEN_COLOR_HEX.test(value.trim())) return;
    seen.add(name);
    const tok = { type: 'color' as const, value: value.trim(), ...(description ? { description } : {}) };
    ops.push({ op: doc.tokens?.[name] ? 'replace' : 'add', path: pointer('tokens', name), value: tok });
  };

  for (const s of direction.palette) {
    const role = slug(s.role);
    if (!role) continue;
    if (role === 'plate' || role === 'background' || role === 'bg') setToken('plate', s.hex, `from moodboard ${direction.name}`);
    else if (role === 'ink' || role === 'text' || role === 'fg' || role === 'foreground') setToken('ink', s.hex, `from moodboard ${direction.name}`);
    else if (role === 'accent' || role === 'signal' || role === 'highlight') setToken('accent', s.hex, `from moodboard ${direction.name}`);
    setToken(role, s.hex, `${s.role} (${from})`);
  }
  return ops;
}

function resolveRefUrl(ctx: ToolContext, ref: string): { url: string; kind: 'image' | 'video' } | null {
  const asset = ctx.doc.assets[ref];
  if (asset) {
    if (asset.type === 'video') return { url: ctx.assetUrl(ref), kind: 'video' };
    if (asset.type === 'image') return { url: ctx.assetUrl(ref), kind: 'image' };
    return null;
  }
  if (/^(assets|scenes|plugins)\//i.test(ref)) {
    const kind = formatOf(ref)?.kind === 'video' ? 'video' : 'image';
    return { url: ctx.fileUrl(ref), kind };
  }
  return null;
}

async function blobDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(s)}`;
}

async function sampleImageRef(url: string): Promise<{ palette: string[]; roles: { plate: string; ink: string; accent: string }; previewUrl: string }> {
  const { g } = canvas(96, 96);
  let source: CanvasImageSource;
  let w = 96;
  let h = 96;
  if (typeof createImageBitmap === 'function') {
    const blob = await (await fetch(url, { cache: 'no-store' })).blob();
    const bitmap = await createImageBitmap(blob);
    w = bitmap.width || 96;
    h = bitmap.height || 96;
    g.drawImage(bitmap, 0, 0, 96, 96);
    const pal = paletteOf(g, 96, 96);
    let previewUrl: string;
    try {
      const scale = Math.min(1, 512 / Math.max(w, h));
      previewUrl = jpegOf(bitmap, w, h, scale);
    } catch {
      previewUrl = await blobDataUrl(blob);
    } finally {
      bitmap.close();
    }
    return {
      palette: pal.colours.slice(0, 5).map((c) => hex(c.rgb)),
      roles: { plate: pal.plate, ink: pal.ink, accent: pal.accent },
      previewUrl,
    };
  }
  const img = await loadImage(url);
  source = img;
  w = img.naturalWidth || 96;
  h = img.naturalHeight || 96;
  g.drawImage(source, 0, 0, 96, 96);
  const pal = paletteOf(g, 96, 96);
  const scale = Math.min(1, 512 / Math.max(w, h));
  return {
    palette: pal.colours.slice(0, 5).map((c) => hex(c.rgb)),
    roles: { plate: pal.plate, ink: pal.ink, accent: pal.accent },
    previewUrl: jpegOf(source, w, h, scale),
  };
}

async function sampleVideoRef(url: string): Promise<{ palette: string[]; roles: { plate: string; ink: string; accent: string }; previews: { url: string; t: number }[] }> {
  const src = await openVideo(url);
  try {
    const dur = Math.max(0.2, src.duration || 1);
    const times = [+(dur * 0.15).toFixed(2), +(dur * 0.5).toFixed(2), +(dur * 0.85).toFixed(2)];
    const w = 384;
    const h = Math.max(144, Math.round((w * (src.height || 9)) / Math.max(1, src.width || 16)));
    const previews: { url: string; t: number }[] = [];
    let roles = { plate: '#111111', ink: '#F4F1EA', accent: '#FF4D1F' };
    let palette: string[] = [];
    let idx = 0;
    for await (const frame of src.frames(times, w, h)) {
      const t = times[idx++] ?? 0;
      if (!frame) continue;
      if (previews.length === 1 || !palette.length) {
        const { g } = canvas(96, 96);
        g.drawImage(frame, 0, 0, 96, 96);
        const pal = paletteOf(g, 96, 96);
        roles = { plate: pal.plate, ink: pal.ink, accent: pal.accent };
        palette = pal.colours.slice(0, 5).map((c) => hex(c.rgb));
      }
      previews.push({ url: jpegOf(frame, w, h, 1), t });
    }
    return { palette, roles, previews };
  } finally {
    src.dispose();
  }
}

const extractMoodboard: ToolType<{ assets: string[]; notes?: string }> = {
  name: 'extract-moodboard',
  title: 'Extract moodboard from references',
  description: 'inspects up to 6 image or video reference assets/paths, extracts their colour DNA and representative frames so you can synthesize moodboard directions for user validation',
  input: {
    type: 'object',
    properties: {
      assets: {
        type: 'array',
        items: { type: 'string' },
        minItems: 1,
        maxItems: 6,
        title: 'References',
        description: 'image or video asset ids, or project paths such as assets/frames/... or assets/chat/...',
      },
      notes: { type: 'string', title: 'Notes', description: 'what the user liked or asked to take from these references' },
    },
    required: ['assets'],
  },
  ai: {
    when: 'the user brings reference image(s) or video(s) for mood, look, colour, lighting, or motion style; inspect them first, then present 2-3 directions with use_tool "moodboard"',
    avoid: 'copying reference content verbatim; extract visual DNA (palette, light, texture, pacing, typography feel)',
  },
  async run(input, ctx): Promise<ToolOutput> {
    const refs = (input.assets ?? []).slice(0, 6);
    if (!refs.length) throw new ToolError('needs-reference', 'give at least one image or video asset id or path');
    const images: { url: string; caption: string }[] = [];
    const lines: string[] = [];
    for (const ref of refs) {
      const resolved = resolveRefUrl(ctx, ref);
      if (!resolved) {
        lines.push(`- ${ref}: not an image or video asset/path`);
        continue;
      }
      try {
        if (resolved.kind === 'video') {
          const sampled = await sampleVideoRef(resolved.url);
          lines.push(`- ${ref} (video): plate ${sampled.roles.plate}, ink ${sampled.roles.ink}, accent ${sampled.roles.accent}; dominant: ${sampled.palette.join(', ')}`);
          for (const p of sampled.previews) images.push({ url: p.url, caption: `${ref} @ ${p.t} s` });
        } else {
          const sampled = await sampleImageRef(resolved.url);
          lines.push(`- ${ref} (image): plate ${sampled.roles.plate}, ink ${sampled.roles.ink}, accent ${sampled.roles.accent}; dominant: ${sampled.palette.join(', ')}`);
          images.push({ url: sampled.previewUrl, caption: ref });
        }
      } catch (e) {
        lines.push(`- ${ref} (${resolved.kind}): could not sample pixels (${(e as Error).message})`);
      }
    }
    return {
      ops: [],
      label: t('moodboard.extracted', { count: refs.length }),
      text: [
        `Reference DNA extracted from ${refs.length} item(s)${input.notes ? ` (${input.notes})` : ''}:`,
        ...lines,
        'Next: synthesize 2-3 distinct moodboard directions from these visuals and present them to the user with use_tool "moodboard" for validation before building.',
      ].join('\n'),
      ...(images.length ? { images } : {}),
    };
  },
};

const moodboardTool: ToolType<{
  directions: MoodboardDirection[];
  sourceReferences?: MoodboardReference[];
  chosen?: string;
  present?: boolean;
}> = {
  name: 'moodboard',
  title: 'Moodboard & visual exploration',
  description: 'presents 1 to 3 visual directions (mood, colour swatches, typography, materials, motion feel) to the user for interactive validation before building, saves assets/moodboard.json, and sets palette tokens from the validated direction',
  input: {
    type: 'object',
    properties: {
      directions: {
        type: 'array',
        minItems: 1,
        maxItems: 3,
        title: 'Directions',
        description: '1 to 3 distinct visual universes to explore and present to the user',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'evocative direction name' },
            mood: { type: 'string', description: 'atmosphere, emotional tone, and visual concept' },
            palette: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  role: { type: 'string', description: 'e.g. plate, ink, accent, secondary' },
                  hex: { type: 'string', description: 'hex colour e.g. #0A0B0E' },
                },
                required: ['role', 'hex'],
              },
            },
            typography: { type: 'string', description: 'font pairing, hierarchy, scale contrast, treatment' },
            materials: { type: 'string', description: 'lighting, surfaces, 3D/shader/texture treatment' },
            motion: { type: 'string', description: 'pacing, rhythm, fps, easing feel, transitions' },
            references: { type: 'array', items: { type: 'string' }, description: 'optional asset ids or project paths anchoring this direction' },
          },
          required: ['name', 'mood', 'palette', 'typography', 'materials', 'motion'],
        },
      },
      sourceReferences: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            asset: { type: 'string' },
            kind: { type: 'string' },
            palette: { type: 'array', items: { type: 'string' } },
            notes: { type: 'string' },
          },
          required: ['asset', 'kind'],
        },
      },
      chosen: { type: 'string', description: 'recommended direction name (used when unattended or pre-selected)' },
      present: { type: 'boolean', description: 'true (default) to ask the user in the UI; false to save directly' },
    },
    required: ['directions'],
  },
  ai: {
    when: 'after understanding the brief or extracting reference DNA, before building the film: propose 2-3 contrasting directions so the user picks or refines their moodboard first',
    avoid: 'building scenes before the user validates a direction when they are present',
  },
  async run(input, ctx): Promise<ToolOutput> {
    const dirs = input.directions ?? [];
    if (dirs.length < 1 || dirs.length > 3) {
      throw new ToolError('needs-items', `Give 1 to 3 moodboard directions (got ${dirs.length}).`, { min: 1 });
    }
    const stored: MoodboardDirection[] = dirs.map(({ previewUrl: _previewUrl, ...rest }) => rest);
    const resolved: MoodboardDirection[] = dirs.map((d) => {
      const firstImg = d.references?.map((r) => resolveRefUrl(ctx, r)).find((r) => r?.kind === 'image');
      const previewUrl = d.previewUrl ?? firstImg?.url;
      return { ...d, ...(previewUrl ? { previewUrl } : {}) };
    });

    const save = async (data: Moodboard) => {
      await ctx.writeFile(MOODBOARD_PATH, JSON.stringify(data, null, 2));
    };

    if (input.present !== false && !alone()) {
      const answer = await askMoodboard(resolved, input.sourceReferences);
      if (answer?.chosen) {
        const picked = resolved.find((d) => d.name === answer.chosen) ?? resolved[0];
        const board: Moodboard = {
          version: 1,
          kind: 'moodboard',
          updated: new Date().toISOString(),
          ...(input.sourceReferences?.length ? { sourceReferences: input.sourceReferences } : {}),
          directions: stored,
          chosen: picked.name,
          ...(answer.notes.trim() ? { userNotes: answer.notes.trim() } : {}),
          validated: true,
        };
        await save(board);
        const palOps = moodboardPaletteOps(ctx.doc, picked);
        return {
          ops: [moodboardOp(ctx.doc), ...palOps],
          label: t('moodboard.validated', { name: picked.name }),
          notice: t('moodboard.validated', { name: picked.name }),
          text: `Moodboard validated by user: "${picked.name}" saved at ${MOODBOARD_PATH}${board.userNotes ? ` (User notes: "${board.userNotes}")` : ''}. Palette tokens updated (${palOps.length} token op(s)). Proceed to plan and build in this direction.`,
        };
      }
      const notes = answer?.notes?.trim() ?? '';
      const board: Moodboard = {
        version: 1,
        kind: 'moodboard',
        updated: new Date().toISOString(),
        ...(input.sourceReferences?.length ? { sourceReferences: input.sourceReferences } : {}),
        directions: stored,
        ...(notes ? { userNotes: notes } : {}),
        validated: false,
      };
      await save(board);
      return {
        ops: [moodboardOp(ctx.doc)],
        label: t('moodboard.declined'),
        text: `The user asked to explore other directions${notes ? ` with this feedback: "${notes}"` : ''}. Saved draft at ${MOODBOARD_PATH}. Propose fresh contrasting moodboard directions taking this feedback into account before building.`,
      };
    }

    const picked = (input.chosen ? resolved.find((d) => d.name === input.chosen) : undefined) ?? resolved[0];
    const board: Moodboard = {
      version: 1,
      kind: 'moodboard',
      updated: new Date().toISOString(),
      ...(input.sourceReferences?.length ? { sourceReferences: input.sourceReferences } : {}),
      directions: stored,
      chosen: picked.name,
      validated: true,
    };
    await save(board);
    const palOps = moodboardPaletteOps(ctx.doc, picked);
    return {
      ops: [moodboardOp(ctx.doc), ...palOps],
      label: t('moodboard.validated', { name: picked.name }),
      notice: t('moodboard.validated', { name: picked.name }),
      text: `Moodboard saved at ${MOODBOARD_PATH} with direction "${picked.name}" (${palOps.length} palette token op(s)). Build the film in this visual universe.`,
    };
  },
};

export const MOODBOARD_TOOLS: ToolType[] = [
  extractMoodboard as unknown as ToolType,
  moodboardTool as unknown as ToolType,
];
