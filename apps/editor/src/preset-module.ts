// A preset plugin's module (plan F3): its card and its presets as JSON, and nothing that runs, so a
// .tramme-preset file is read as data before anything is installed, and never executed to be read.

import type { PresetType } from '@tramme/core';

/** what a preset plugin says of itself */
export interface PresetMeta { name: string; description?: string; licence?: string; author?: string; version?: string }

const DATA_HEAD = '// presets kept with Save as preset (Tramme): data only, no code.';

/** a preset plugin's module: its card and its presets as JSON, nothing that runs */
export function presetModule(meta: PresetMeta, presets: PresetType[]): string {
  const card = { name: meta.name, version: meta.version ?? '1.0.0', api: 1, ...(meta.description ? { description: meta.description } : {}), ...(meta.licence ? { licence: meta.licence } : {}), ...(meta.author ? { author: meta.author } : {}) };
  return `${DATA_HEAD}\nexport const meta = ${JSON.stringify(card)};\nexport const presets = ${JSON.stringify(presets)};\n`;
}

/** a preset plugin's module read back as data, never run; null when it is anything but what presetModule writes */
export function readPresetModule(code: string): { meta: PresetMeta; presets: PresetType[] } | null {
  const m = /^\/\/ [^\n]*\nexport const meta = (\{[^\n]*\});\nexport const presets = (\[[^\n]*\]);\n?$/.exec(code);
  if (!m) return null;
  try {
    const meta = JSON.parse(m[1]) as PresetMeta, presets = JSON.parse(m[2]) as PresetType[];
    if (!meta || typeof meta.name !== 'string' || !Array.isArray(presets) || !presets.length || presets.some((p) => !p || typeof p.name !== 'string')) return null;
    return { meta, presets };
  } catch { return null; }
}

