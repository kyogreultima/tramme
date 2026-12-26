// The film watched full screen (plan K21): opened by Shift+F or the transport's button, it fills the screen on a black
// ground; its controls fade while the film plays and come back when the pointer moves; Escape, or leaving full screen,
// comes back to the editor on the picture it was opened at.

import { useEffect, useRef, useState } from 'preact/hooks';
import { comp, S, setTime } from '../state.ts';
import { t } from '../i18n/index.ts';
import { timecode } from '../model.ts';
import { DESTINATIONS } from '../destinations.ts';
import { canUseOtherScreen, goFullScreen, interfaceShapes, orientationOf, otherScreens, turnTo, WATCH_UIS, watching, watchUi, type WatchUi } from '../watch.ts';
import { Icon } from './icons.tsx';

/** the view the film is watched in: the editor's picture, which registers its element here */
export const watchHost: { el: HTMLElement | null } = { el: null };

/** the film watched full screen, from the picture it is on now; `elsewhere`: on another screen, where the browser offers one */
export async function enterWatch(elsewhere = false) {
  const el = watchHost.el;
  if (!el || watching.peek()) return;
  watching.value = { from: S.time.peek() };
  const other = elsewhere ? (await otherScreens())[0] : undefined;
  if (await goFullScreen(el, other)) await turnTo(orientationOf(comp.peek()));
}

/** back to the editor, on the picture the film was opened at */
export function leaveWatch() {
  const w = watching.peek();
  if (!w) return;
  watching.value = null;
  S.playing.value = false;
  setTime(w.from);
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
}

/** the name of a social interface, as the publishing destinations call it */
const uiName = (ui: WatchUi) => (ui === 'none' ? t('watch.noInterface') : t(DESTINATIONS.find((d) => d.id === ui)?.label ?? ui));

/** the social interface drawn over the film, in the composition's pixels */
export function WatchInterface() {
  const c = comp.value, shapes = interfaceShapes(watchUi.value, c);
  if (!shapes.length) return null;
  return (
    <svg class="watch-ui" viewBox={`0 0 ${c.width} ${c.height}`} preserveAspectRatio="none" aria-hidden="true">
      {shapes.map((s, i) => s.kind === 'button'
        ? <circle key={i} cx={s.x + s.w / 2} cy={s.y + s.h / 2} r={s.w / 2} />
        : <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.h / 2} />)}
    </svg>
  );
}

/** the controls over the film: they fade while it plays and the pointer rests */
export function WatchControls() {
  const [idle, setIdle] = useState(false), timer = useRef(0);
  const c = comp.value, playing = S.playing.value;
  const wake = () => {
    setIdle(false);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setIdle(true), 2500);
  };
  useEffect(() => {
    wake();
    // leaving full screen by the browser's own way (Escape, its button) comes back to the editor too
    const left = () => { if (!document.fullscreenElement) leaveWatch(); };
    document.addEventListener('fullscreenchange', left);
    addEventListener('pointermove', wake);
    return () => { clearTimeout(timer.current); document.removeEventListener('fullscreenchange', left); removeEventListener('pointermove', wake); };
  }, []);
  return (
    <div class={`watch-bar${idle && playing ? ' idle' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      <button class="icon-btn" title={t('timeline.playSpace')} aria-label={t('timeline.playSpace')} onClick={() => { S.playing.value = !playing; }}><Icon name={playing ? 'pause' : 'play'} /></button>
      <span class="watch-time">{timecode(S.time.value, c.fps)} / {timecode(c.duration, c.fps)}</span>
      <button class={`icon-btn${S.loop.value ? ' on' : ''}`} title={t('timeline.loop')} aria-pressed={S.loop.value} onClick={() => { S.loop.value = !S.loop.peek(); }}><Icon name="loop" /></button>
      <select class="select watch-pick" aria-label={t('watch.interface')} value={watchUi.value} onChange={(e) => { watchUi.value = (e.target as HTMLSelectElement).value as WatchUi; }}>
        {WATCH_UIS.map((ui) => <option key={ui} value={ui}>{uiName(ui)}</option>)}
      </select>
      {canUseOtherScreen() && <button class="icon-btn" title={t('watch.otherScreen')} aria-label={t('watch.otherScreen')} onClick={() => { void (async () => { const el = watchHost.el, other = (await otherScreens())[0]; if (el && other) await goFullScreen(el, other); })(); }}><Icon name="frame" /></button>}
      <button class="icon-btn" title={t('watch.leave')} aria-label={t('watch.leave')} onClick={leaveWatch}><Icon name="x" /></button>
    </div>
  );
}
