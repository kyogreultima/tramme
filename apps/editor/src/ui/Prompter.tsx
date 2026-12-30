// The prompter: the project's script (meta.script) written or pasted here,
// then said to the camera while it scrolls at the pace chosen. The recording
// (camera and microphone) joins the project's files, and the assistant's box
// is given the words that ask it to keep the takes of the script (takes.ts).
// Escape or closing during a take drops it: nothing is written. Its other
// tab writes the blocks: for each sentence of the script, what to show over it
// (meta.blocks; empty: the camera), which the assistant builds (/blocks).

import { pointer } from '@tramme/core';
import { useEffect, useRef, useState } from 'preact/hooks';
import { draft } from '../attachments.ts';
import { fileProject, sameFileProject } from '../files.ts';
import { t } from '../i18n/index.ts';
import { commit, S, toast } from '../state.ts';
import { Modal, Seg } from './controls.tsx';
import { layRecording } from './recording-lay.ts';
import type { RecordSource } from '../recording.ts';
import { Icon } from './icons.tsx';
import { importFiles } from './LeftPanel.tsx';
import { sentencesOf } from '../takes.ts';

type Stage = 'write' | 'count' | 'record' | 'save';

/** the formats a browser records, the most widely read first: H.264 in an MP4 where it can, VP8 otherwise (a browser that records VP9 in an MP4 may not read it back: plan N11) */
const KINDS = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];
const kindOf = () => KINDS.find((k) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(k)) ?? '';

/** the script kept with the project when it changed */
function keepScript(script: string) {
  const doc = S.doc.peek(), had = doc.meta.script;
  if ((had ?? '') === script) return;
  commit(t('prompter.keepScript'), [{ op: had === undefined ? 'add' : 'replace', path: pointer('meta', 'script'), value: script }]);
}

/** the blocks kept with the project when they changed: one line per sentence, what to show over it */
function keepBlocks(blocks: string[]) {
  const doc = S.doc.peek(), had = doc.meta.blocks;
  if (JSON.stringify(had ?? []) === JSON.stringify(blocks)) return;
  commit(t('prompter.keepBlocks'), [{ op: had === undefined ? 'add' : 'replace', path: pointer('meta', 'blocks'), value: blocks }]);
}

/** the button that opens the prompter: in the studio's bar and in the atelier's timeline */
export function PrompterButton({ size = '' }: { size?: '' | 'sm' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button data-prompter-open class={`icon-btn${size ? ` ${size}` : ''}${open ? ' on' : ''}`} title={t('prompter.open')} aria-label={t('prompter.open')} onClick={() => setOpen(true)}><Icon name="doc" /></button>
      {open && <Prompter onClose={() => setOpen(false)} />}
    </>
  );
}

export function Prompter({ onClose }: { onClose: () => void }) {
  const [script, setScript] = useState(String(S.doc.peek().meta.script ?? ''));
  const [stage, setStage] = useState<Stage>('write');
  const [tab, setTab] = useState<'script' | 'blocks'>('script');
  const [blocks, setBlocks] = useState<string[]>(Array.isArray(S.doc.peek().meta.blocks) ? (S.doc.peek().meta.blocks as unknown[]).map(String) : []);
  const sentences = sentencesOf(script);
  const [count, setCount] = useState(3);
  const [speed, setSpeed] = useState(40);
  const camera = useRef<HTMLVideoElement>(null), roll = useRef<HTMLDivElement>(null);
  // what is recorded: the camera, the screen, or both side by side, the screen with the computer's sound when asked (plan N11)
  const [source, setSource] = useState<RecordSource>('camera');
  const [systemSound, setSystemSound] = useState(true);
  const live = useRef<{ streams: MediaStream[]; recs: { rec: MediaRecorder; part: 'camera' | 'screen'; started: number }[]; dropped?: boolean; frame?: number; mix?: AudioContext } | null>(null);
  const pace = useRef(speed);
  pace.current = speed;

  const release = () => {
    const l = live.current;
    if (!l) return;
    if (l.frame) cancelAnimationFrame(l.frame);
    for (const s of l.streams) for (const track of s.getTracks()) track.stop();
    void l.mix?.close().catch(() => {});
    live.current = null;
  };
  const stopAll = () => { for (const r of live.current?.recs ?? []) if (r.rec.state === 'recording') r.rec.stop(); };
  useEffect(() => () => { if (live.current) { live.current.dropped = true; stopAll(); } release(); }, []);

  const kept = () => { keepScript(script); keepBlocks(sentences.map((_, i) => (blocks[i] ?? '').trim())); };
  const close = () => { if (live.current) live.current.dropped = true; stopAll(); release(); kept(); onClose(); };
  // the blocks to the assistant: its box given the workflow that builds them
  const build = () => { kept(); draft.value = '/blocks '; onClose(); };

  const start = async () => {
    // a camera take says the script; a screen may be recorded without one
    if (!script.trim() && source === 'camera') { toast(t('prompter.noScript'), 'error'); return; }
    if (script.trim()) keepScript(script);
    const project = fileProject(), streams: MediaStream[] = [];
    let cam: MediaStream | null = null, screen: MediaStream | null = null, mix: AudioContext | undefined;
    try {
      if (source !== 'screen') { cam = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); streams.push(cam); }
      if (source !== 'camera') {
        const shown = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: systemSound });
        streams.push(shown);
        if (source === 'screen') {
          // the screen alone: the voice heard with it, and the computer's sound when the browser gives it, as one sound
          const mic = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
          if (mic) streams.push(mic);
          const sounds = [mic, shown].filter((x): x is MediaStream => !!x && x.getAudioTracks().length > 0);
          if (sounds.length > 1) {
            mix = new AudioContext();
            const out = mix.createMediaStreamDestination();
            for (const x of sounds) mix.createMediaStreamSource(x).connect(out);
            screen = new MediaStream([...shown.getVideoTracks(), ...out.stream.getAudioTracks()]);
          } else screen = new MediaStream([...shown.getVideoTracks(), ...(sounds[0]?.getAudioTracks() ?? [])]);
        } else screen = shown;
        if (systemSound && !shown.getAudioTracks().length) toast(t('prompter.noSystemSound'), 'info');
      }
    } catch {
      for (const x of streams) for (const tr of x.getTracks()) tr.stop();
      void mix?.close().catch(() => {});
      toast(source === 'camera' ? t('prompter.noCamera') : t('prompter.noScreen'), 'error');
      return;
    }
    live.current = { streams, recs: [], mix };
    if (camera.current) { camera.current.srcObject = cam ?? screen; void camera.current.play().catch(() => {}); }
    setStage('count');
    for (let n = 3; n > 0; n--) { setCount(n); await new Promise((r) => setTimeout(r, 1000)); if (!live.current) return; }
    const kind = kindOf(), parts: { part: 'camera' | 'screen'; stream: MediaStream }[] = [...(screen ? [{ part: 'screen' as const, stream: screen }] : []), ...(cam ? [{ part: 'camera' as const, stream: cam }] : [])];
    const done = parts.map(({ part, stream }) => {
      const chunks: Blob[] = [], rec = new MediaRecorder(stream, kind ? { mimeType: kind } : undefined), entry = { rec, part, started: 0 };
      live.current!.recs.push(entry);
      rec.onstart = () => { entry.started = performance.now(); };
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      return new Promise<{ part: 'camera' | 'screen'; blob: Blob | null; started: number; type: string }>((resolve) => { rec.onstop = () => resolve({ part, blob: chunks.length ? new Blob(chunks, { type: rec.mimeType }) : null, started: entry.started, type: rec.mimeType }); });
    });
    // every recorder started in the same moment; each says when it truly began, to lay them in step
    for (const r of live.current.recs) r.rec.start(1000);
    void Promise.all(done).then(async (takes) => {
      // a take is dropped by Escape or closing (dropped set), or when the window is already gone
      const dropped = !live.current || !!live.current.dropped;
      release();
      const kept = takes.filter((x) => x.blob);
      if (dropped || !kept.length || !sameFileProject(project)) { setStage('write'); return; }
      setStage('save');
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
      try {
        const files = kept.map((x) => new File([x.blob!], `${x.part}-${stamp}.${x.type.includes('mp4') ? 'mp4' : 'webm'}`, { type: x.type }));
        const ids = await importFiles(files);
        if (!sameFileProject(project)) return;
        await layRecording(kept.map((x, i) => ({ part: x.part, asset: ids[i], started: x.started })).filter((x) => x.asset));
        // the assistant's box, ready: it transcribes the take and keeps the script's
        if (script.trim() && cam) draft.value = t('prompter.askTakes');
        onClose();
      } catch (e) { toast((e as Error).message, 'error'); setStage('write'); }
    });
    setStage('record');
    // the script scrolls at the pace chosen, from its top
    if (roll.current) roll.current.scrollTop = 0;
    let last = performance.now();
    const step = (now: number) => {
      const el = roll.current, l = live.current;
      if (!el || !l) return;
      el.scrollTop += (pace.current * (now - last)) / 1000;
      last = now;
      l.frame = requestAnimationFrame(step);
    };
    live.current.frame = requestAnimationFrame(step);
  };
  const stop = () => { stopAll(); };

  return (
    <Modal title={t('prompter.title')} onClose={close} wide>
      <div class={`prompter ${stage}`}>
        {stage === 'write' && (
          <div class="prompter-tabs">
            <button class={`btn sm${tab === 'script' ? ' on' : ' ghost'}`} onClick={() => setTab('script')}>{t('prompter.tabScript')}</button>
            <button class={`btn sm${tab === 'blocks' ? ' on' : ' ghost'}`} disabled={!sentences.length} onClick={() => setTab('blocks')}>{t('prompter.tabBlocks', { n: sentences.length })}</button>
          </div>
        )}
        {stage === 'write' && tab === 'blocks' ? (
          <div class="prompter-blocks">
            {sentences.map((s, i) => (
              <label key={i} class="prompter-block">
                <span class="prompter-sentence"><span class="mono faint">{i + 1}</span>{s}</span>
                <input value={blocks[i] ?? ''} placeholder={t('prompter.blockCamera')} onInput={(e) => { const next = [...blocks]; next[i] = (e.target as HTMLInputElement).value; setBlocks(next); }} />
              </label>
            ))}
          </div>
        ) : stage === 'write' ? (
          <textarea class="prompter-script" value={script} placeholder={t('prompter.placeholder')} onInput={(e) => setScript((e.target as HTMLTextAreaElement).value)} />
        ) : (
          <div class="prompter-stage">
            <video ref={camera} class="prompter-camera" muted playsInline />
            <div class="prompter-roll" ref={roll}>{script.split('\n').map((line, i) => <p key={i}>{line || ' '}</p>)}<div class="prompter-tail" /></div>
            {stage === 'count' && <div class="prompter-count mono">{count}</div>}
          </div>
        )}
        <div class="prompter-bar">
          {stage === 'write' && (
            <span data-record-source={source}><Seg size="sm" value={source} options={[['camera', t('prompter.camera')], ['screen', t('prompter.screen')], ['both', t('prompter.both')]]} onChange={(v) => setSource(v as RecordSource)} /></span>
          )}
          {stage === 'write' && source !== 'camera' && (
            <label class="prompter-sound"><input type="checkbox" checked={systemSound} onChange={(e) => setSystemSound((e.target as HTMLInputElement).checked)} />{t('prompter.systemSound')}</label>
          )}
          <label class="prompter-speed"><span class="faint">{t('prompter.speed')}</span><input type="range" min={10} max={120} value={speed} onInput={(e) => setSpeed(Number((e.target as HTMLInputElement).value))} /></label>
          <span class="grow" />
          {stage === 'write' && tab === 'blocks' && <button class="btn primary" onClick={build}><Icon name="wand" />{t('prompter.build')}</button>}
          {stage === 'write' && tab === 'script' && <button data-prompter-record class="btn primary" onClick={() => { void start(); }}><Icon name="mic" />{t('prompter.record')}</button>}
          {stage === 'record' && <button data-prompter-stop class="btn primary" onClick={stop}><Icon name="stop" />{t('prompter.stop')}</button>}
          {stage === 'save' && <span class="faint"><Icon name="spinner" /> {t('prompter.saving')}</span>}
        </div>
      </div>
    </Modal>
  );
}
