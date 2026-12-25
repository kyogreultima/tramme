// How long an export takes on this device (plan D20): the pace of the last
// films exported here, by the pixels drawn, so the panel can say when a film
// is long for this machine and offer the online render, without imposing it.

/** ms a megapixel of a frame takes here, before any export measured it: a laptop's, in 8 bits */
export const DEFAULT_MS_PER_MEGAPIXEL = 12;
/** past this, a film is long for this device: the online render is offered */
export const LONG_EXPORT_SECONDS = 10 * 60;
/** megapixels a frame may weigh for this much memory (GB): a 4K frame and its buffers want more than a small device has */
const MEGAPIXELS_PER_GB = 2.2;

const KEY = 'tramme.export.pace';

/** the pace measured here, ms a megapixel; the default before any */
export function exportPace(): number {
  try { const v = Number(localStorage.getItem(KEY)); return v > 0 && v < 10_000 ? v : DEFAULT_MS_PER_MEGAPIXEL; } catch { return DEFAULT_MS_PER_MEGAPIXEL; }
}

/** an export just made: its pace weighs in with the ones before (a single slow export moves it, never all of it) */
export function recordExportPace(width: number, height: number, frames: number, seconds: number) {
  const mp = (width * height * frames) / 1e6;
  if (mp <= 0 || seconds <= 0) return;
  const pace = (seconds * 1000) / mp, before = exportPace();
  try { localStorage.setItem(KEY, String(Math.round((before === DEFAULT_MS_PER_MEGAPIXEL ? pace : before * 0.6 + pace * 0.4) * 100) / 100)); } catch { /* private mode: the default next time */ }
}

/** what the device says of itself (the browser's, where it says it) */
export interface Device { memoryGb?: number }
export const thisDevice = (): Device => ({ memoryGb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory });

/** why a film is heavy for this device, and how long it would take here; null when it is not */
export function heavyHere(width: number, height: number, frames: number, pace = exportPace(), device: Device = {}): { seconds: number; why: 'long' | 'memory' } | null {
  const seconds = ((width * height * frames) / 1e6) * pace / 1000;
  if (device.memoryGb && (width * height) / 1e6 > device.memoryGb * MEGAPIXELS_PER_GB) return { seconds, why: 'memory' };
  return seconds > LONG_EXPORT_SECONDS ? { seconds, why: 'long' } : null;
}
