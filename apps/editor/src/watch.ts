// The film watched full screen (plan K21): Shift+F or the transport's button; a black ground, controls that fade, a loop
// at will, a social vertical's interface drawn over it at will, a second screen when the browser offers one, and Escape
// back to the picture the editing was on.

import { signal } from '@preact/signals';
import type { Composition } from '@tramme/core';
import { DESTINATIONS } from './destinations.ts';

/** the social interfaces that can be drawn over the film: their areas are the destinations' (destinations.ts) */
export const WATCH_UIS = ['none', 'tiktok', 'reels', 'youtube-shorts'] as const;
export type WatchUi = (typeof WATCH_UIS)[number];

/** the film watched: the time it was opened at (Escape comes back to it) and the interface drawn over it */
export const watching = signal<{ from: number } | null>(null);
export const watchUi = signal<WatchUi>('none');

/** one shape of a drawn interface, in the composition's pixels */
export type UiShape = { kind: 'bar' | 'button' | 'line'; x: number; y: number; w: number; h: number };

/**
 * The shapes of a social interface over a frame, from the areas its app covers: the bar at the top, the column of
 * buttons on the right, the account and the caption at the bottom. Plain shapes, no app's own marks: they show what
 * the interface hides, not the app.
 */
export function interfaceShapes(ui: WatchUi, c: Pick<Composition, 'width' | 'height'>): UiShape[] {
  const hidden = ui === 'none' ? undefined : DESTINATIONS.find((d) => d.id === ui)?.hidden;
  if (!hidden) return [];
  const W = c.width, H = c.height, u = Math.min(W, H) / 1080;
  const top = hidden.top * H, right = hidden.right * W, bottom = hidden.bottom * H, left = hidden.left * W;
  const out: UiShape[] = [{ kind: 'bar', x: W * 0.3, y: top * 0.35, w: W * 0.4, h: 36 * u }];
  // the column of buttons: four round ones, a little above the caption
  const size = Math.min(right * 0.6, 96 * u), cx = W - right / 2 - size / 2;
  for (let i = 0; i < 4; i++) out.push({ kind: 'button', x: cx, y: H - bottom - (4 - i) * size * 1.6, w: size, h: size });
  // the account and two lines of caption
  const lineH = 28 * u, from = left, width = W - left - right * 1.4;
  out.push({ kind: 'line', x: from, y: H - bottom * 0.62, w: width * 0.45, h: lineH * 1.2 });
  out.push({ kind: 'line', x: from, y: H - bottom * 0.62 + lineH * 2, w: width * 0.9, h: lineH });
  out.push({ kind: 'line', x: from, y: H - bottom * 0.62 + lineH * 3.5, w: width * 0.7, h: lineH });
  return out;
}

/** the orientation a phone turns to for this film */
export const orientationOf = (c: Pick<Composition, 'width' | 'height'>): 'landscape' | 'portrait' => (c.width > c.height ? 'landscape' : 'portrait');

type ScreenDetailed = Screen & { isPrimary?: boolean; label?: string };
interface ScreenDetails { screens: ScreenDetailed[]; currentScreen: ScreenDetailed }

/** the screens other than this one, where the browser can say (the window management permission); [] elsewhere */
export async function otherScreens(): Promise<ScreenDetailed[]> {
  const w = window as Window & { getScreenDetails?: () => Promise<ScreenDetails> };
  if (!w.getScreenDetails || !(screen as Screen & { isExtended?: boolean }).isExtended) return [];
  try {
    const d = await w.getScreenDetails();
    return d.screens.filter((s) => s !== d.currentScreen);
  } catch { return []; }
}

/** whether the browser could show the film on another screen (asked only when the person chooses it) */
export const canUseOtherScreen = () => typeof window !== 'undefined' && 'getScreenDetails' in window && !!(screen as Screen & { isExtended?: boolean }).isExtended;

/** the element shown full screen, on a screen chosen or this one; false when the browser refuses (the view still fills the window) */
export async function goFullScreen(el: HTMLElement, on?: Screen): Promise<boolean> {
  if (!el.requestFullscreen) return false;
  try {
    await el.requestFullscreen(on ? ({ screen: on } as FullscreenOptions) : undefined);
    return true;
  } catch { return false; }
}

/** a phone turned the film's way, where the browser lets a page do it (full screen only) */
export async function turnTo(o: 'landscape' | 'portrait'): Promise<void> {
  const so = (screen as Screen & { orientation?: ScreenOrientation & { lock?: (o: string) => Promise<void> } }).orientation;
  try { await so?.lock?.(o); } catch { /* not a phone, or not allowed: the browser follows the phone */ }
}
