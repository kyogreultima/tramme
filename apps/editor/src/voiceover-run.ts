// Recording a voice-over in the timeline: a count-in, then the film plays from
// the playhead while the microphone records; stopped, the take is made a
// sound file of the project and laid on the sound track (voiceover.ts). Escape
// cancels, and a cancelled take leaves nothing behind.

import { signal } from '@preact/signals';
import { encodeWav } from '@tramme/render';
import { api } from './api.ts';
import { comp, commit, S, select, setTime, toast } from './state.ts';
import { prefs } from './settings.ts';
import { mixComposition } from '@tramme/render';
import { preview } from './preview.ts';
import { freshId, snap } from './model.ts';
import { echoScore, takeOps } from './voiceover.ts';
import { defaultTrackOf } from './ui/timeline/tracks.ts';
import { t } from './i18n/index.ts';
import { fileProject, sameFileProject } from './files.ts';

/** where the recording is: counting in (n seconds left), recording, or being saved */
export const recording = signal<({ stage: 'count'; n: number } | { stage: 'record' } | { stage: 'save' }) & { /** where the take starts */ at?: number } | null>(null);

let stopNow: (() => void) | null = null, cancelNow: (() => void) | null = null;

/** the take's sound as a WAV (the browser's own format is kept for nothing: the mixer reads WAV everywhere) */
async function wavOf(blob: Blob): Promise<{ wav: Blob; seconds: number }> {
  const buf = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await blob.arrayBuffer());
  return { wav: new Blob([encodeWav(buf) as BlobPart], { type: 'audio/wav' }), seconds: buf.duration };
}

/** a press starts a take; a press while it runs ends it */
export async function toggleVoiceover(): Promise<void> {
  if (recording.peek()) { stopNow?.(); return; }
  const project = fileProject();
  const compId = S.compId.peek(), at = snap(S.time.peek(), comp.peek().fps);
  let stream: MediaStream;
  const pr = prefs.peek(), preRoll = Math.min(at, pr.preRoll);
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() }); } catch { toast(t('timeline.noMicrophone'), 'error'); return; }
  let cancelled = false, ended = false;
  const chunks: Blob[] = [];
  const release = () => { for (const track of stream.getTracks()) track.stop(); };
  if (!sameFileProject(project)) { release(); return; }
  cancelNow = () => { cancelled = true; stopNow?.(); };
  // three seconds to get ready, the film not yet playing; or, with a pre-roll, the film playing before the take (a punch-in)
  for (let n = preRoll > 0 ? 0 : 3; n > 0 && !cancelled; n--) {
    recording.value = { stage: 'count', n, at };
    await new Promise<void>((r) => { stopNow = () => { ended = true; r(); }; setTimeout(r, 1000); });
    if (ended || !sameFileProject(project)) break;
  }
  if (cancelled || ended || !sameFileProject(project)) { release(); recording.value = null; stopNow = cancelNow = null; return; }
  const rec = new MediaRecorder(stream);
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<void>((r) => { rec.onstop = () => r(); });
  stopNow = () => { if (rec.state !== 'inactive') rec.stop(); else if (!ended) { ended = true; rec.onstop?.(new Event('stop')); } };
  if (preRoll > 0) {
    // the film from a little before: the take starts at the playhead, the voice joins where it was stopped
    setTime(at - preRoll);
    recording.value = { stage: 'count', n: Math.ceil(preRoll), at };
    S.playing.value = true;
    await new Promise<void>((r) => { const tick = () => { if (ended || cancelled || S.time.peek() >= at - 0.01 || !S.playing.peek()) r(); else requestAnimationFrame(tick); }; tick(); });
    if (ended || cancelled) { S.playing.value = false; release(); recording.value = null; stopNow = cancelNow = null; return; }
    rec.start();
  } else {
    rec.start();
    S.playing.value = true;
  }
  recording.value = { stage: 'record', at };
  await stopped;
  S.playing.value = false;
  release();
  stopNow = null;
  if (cancelled || !chunks.length || !sameFileProject(project)) { recording.value = null; cancelNow = null; return; }
  recording.value = { stage: 'save' };
  try {
    const { wav, seconds } = await wavOf(new Blob(chunks, { type: rec.mimeType }));
    if (!sameFileProject(project) || cancelled) return;
    const doc = S.doc.peek(), id = freshId(doc.assets, 'voice'), path = `assets/voice/${id}-${Date.now()}.wav`;
    const r = takeOps(doc, compId, id, { src: path, name: t('timeline.voiceTake', { n: Object.keys(doc.assets).filter((a) => a.startsWith('voice')).length + 1 }), duration: Math.round(seconds * 1000) / 1000 }, at, defaultTrackOf(doc.compositions[compId], true, S.selection.peek()[0]) ?? 'A1');
    if (!r) { toast(t('timeline.cannotRecordHere'), 'error'); return; }
    await api.writeAny(project.id, path, wav);
    if (sameFileProject(project) && !cancelled && commit(t('timeline.recordVoiceover'), r.ops)) {
      select([r.id]);
      // the film heard in the take: headphones next time
      void echoIn(wav, compId, at, seconds, r.id).then((echo) => { if (echo) toast(t('timeline.echoHeard'), 'info'); });
    }
  } catch (e) { toast((e as Error).message, 'error'); } finally { recording.value = null; cancelNow = null; }
}

/** Escape while a take runs: it is dropped, nothing is written */
export function cancelVoiceover(): boolean {
  if (!recording.peek() || !cancelNow) return false;
  cancelNow();
  return true;
}

/** what the microphone is asked for (plan M11): the one chosen, the browser's noise reduction as set, its echo cancelling always */
export function micConstraints(): MediaTrackConstraints {
  const p = prefs.peek();
  return { ...(p.micId ? { deviceId: { exact: p.micId } } : {}), noiseSuppression: p.micNoiseSuppression, echoCancellation: true, autoGainControl: false };
}

/**
 * Whether the film's own sound came back into the take (the speakers heard
 * by the microphone, plan M11): the take against the mix of what played
 * then, without it, compared at 8 kHz over lags up to 300 ms; a correlation
 * over 0.3 is an echo.
 */
export async function echoIn(take: Blob, compId: string, at: number, seconds: number, without: string): Promise<boolean> {
  try {
    const r = preview.renderer;
    if (!r) return false;
    const len = Math.min(4, seconds);
    const mix = await mixComposition(S.doc.peek(), compId, (id) => r.assets.url(id), { master: false, from: at, to: at + len, only: (c) => c.layerId !== without });
    if (!mix) return false;
    const rec = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await take.arrayBuffer());
    const down = (b: AudioBuffer) => { const ctx = new OfflineAudioContext(1, Math.ceil(len * 8000), 8000), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(); return ctx.startRendering().then((x) => x.getChannelData(0)); };
    const [a, b] = await Promise.all([down(mix), Promise.resolve(rec.getChannelData(0).subarray(0, Math.ceil(len * 8000)))]);
    return echoScore(a, b, 8000) > 0.3;
  } catch { return false; }
}
