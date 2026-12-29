// The synthetic voice by scene (plan M13, voice-script.ts): the words of each
// scene, the voice, its speed and tone, the words to say another way; each
// sentence heard alone before the rest is made, made again alone, and the
// cost told before anything is paid for. The captions follow the voice.

import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { applyOps, pointer, type Op } from '@tramme/core';
import { api } from '../api.ts';
import { saveTranscript } from '../caption-edit.ts';
import { payFor } from '../confirm.ts';
import { fileProject, sameFileProject } from '../files.ts';
import { num, t } from '../i18n/index.ts';
import { prefs } from '../settings.ts';
import { commit, S, toast } from '../state.ts';
import { TEMPLATES } from '../templates.ts';
import { captionsAlive, keepMade, layScriptOps, linesOf, scenesFor, scriptOf, SPEED, spoken, toMake, transcriptOf, type Line, type VoiceScript } from '../voice-script.ts';
import { preview } from '../preview.ts';
import { Modal, Select } from './controls.tsx';
import { Icon } from './icons.tsx';
import { useListen } from './listen.ts';
import { extOf, secondsOf, useVoices } from './VoiceoverPanel.tsx';

const assetIdOf = (key: string) => `voice-${key}`;

/** the panel open, over the timeline (the voice-over popover closes as it opens) */
export const voiceScriptOpen = signal(false);
export function VoiceScriptHost() {
  return voiceScriptOpen.value ? <VoiceScriptPanel onClose={() => { voiceScriptOpen.value = false; }} /> : null;
}

export function VoiceScriptPanel({ onClose }: { onClose: () => void }) {
  const compId = S.compId.value, c = S.doc.value.compositions[compId];
  const { provider, list } = useVoices();
  const [s, setS] = useState<VoiceScript>(() => { const had = scriptOf(S.doc.peek()); return { ...had, scenes: scenesFor(S.doc.peek().compositions[compId], had.scenes) }; });
  const [busy, setBusy] = useState<string | null>(null);
  const [captions, setCaptions] = useState(true);
  const [word, setWord] = useState(['', '']);
  const { playing, play } = useListen();
  const voice = s.voice && list.some((v) => v.id === s.voice) ? s.voice : list[0]?.id;
  const script: VoiceScript = { ...s, provider: provider ?? undefined, voice };
  const lines = linesOf(script), left = toMake(script);
  const set = (more: Partial<VoiceScript>) => setS({ ...s, ...more });
  const urlOf = (asset: string) => { const r = preview.renderer; try { return r ? r.assets.url(asset) : ''; } catch { return ''; } };

  /** one sentence made by the provider and written as a file of the project: the op of its asset, its length */
  const makeLine = async (line: Line, again = false): Promise<{ op: Op; made: { asset: string; seconds: number } }> => {
    const project = fileProject();
    const blob = (await api.generate({ kind: 'voice', prompt: spoken(line.text, script.say), voice: script.voice, provider: script.provider, ...(script.style ? { style: script.style } : {}), ...(prefs.peek().voiceModel ? { model: prefs.peek().voiceModel } : {}) })).blob;
    if (!sameFileProject(project)) throw new Error(t('voiceScript.projectChanged'));
    const id = again ? `${assetIdOf(line.key)}-${Date.now().toString(36)}` : assetIdOf(line.key), path = `assets/voice/${id}.${extOf(blob.type)}`;
    await api.writeAny(project.id, path, blob);
    return { op: { op: 'add', path: pointer('assets', id), value: { type: 'audio', src: path, name: line.text.slice(0, 60) } }, made: { asset: id, seconds: await secondsOf(blob) } };
  };

  /** the script laid on the timeline with the sentences made, the captions written; one change */
  const lay = async (next: VoiceScript, assetOps: Op[], label: string) => {
    const project = fileProject();
    let d = applyOps(S.doc.peek(), assetOps).doc;
    const laid = layScriptOps(d, compId, { ...next, made: keepMade(next) }, (l) => l.text.slice(0, 40));
    let ops = [...assetOps, ...laid.ops], kept = laid.script;
    d = applyOps(d, laid.ops).doc;
    if (captions && laid.script.layers?.length) {
      const id = laid.script.captions?.asset ?? 'voice-captions';
      const op = await saveTranscript(d, id, transcriptOf(laid.script), (path, body) => api.writeAny(project.id, path, body).then(() => path));
      const put: Op = d.assets[id] ? op : { ...op, op: 'add' } as Op;
      d = applyOps(d, [put]).doc;
      ops.push(put);
      if (!captionsAlive(d.compositions[compId], laid.script)) {
        const had = new Set(Object.keys(d.compositions[compId].layers)), built = TEMPLATES.captions.build(d, compId, { at: 0, transcript: id });
        d = applyOps(d, built.ops).doc;
        const layer = Object.keys(d.compositions[compId].layers).find((x) => !had.has(x) && d.compositions[compId].layers[x].type === 'captions');
        ops.push(...built.ops);
        if (layer) { kept = { ...kept, captions: { layer, asset: id } }; ops.push({ op: 'add', path: pointer('meta', 'voiceScript'), value: kept }); }
      }
    }
    if (sameFileProject(project)) commit(label, ops);
    setS(kept);
  };

  const makeAll = async () => {
    if (!script.provider || !script.voice) return;
    setBusy('all');
    try {
      if (left.lines.length) await payFor(t('voiceScript.payTitle'), t('voiceScript.payText', { n: left.lines.length, chars: left.characters }), t('voiceScript.payYes'), 'record the voice-over with the microphone', left.lines.length);
      const made = { ...script.made }, ops: Op[] = [];
      for (const line of left.lines) { const r = await makeLine(line); made[line.key] = r.made; ops.push(r.op); }
      await lay({ ...script, made }, ops, t('voiceScript.label'));
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(null); }
  };

  /** a sentence heard: made first when it is not (that one alone, kept), or made again alone */
  const hear = async (line: Line, again = false) => {
    const had = script.made[line.key];
    if (had && !again) { play(line.key, urlOf(had.asset)); return; }
    if (!script.provider || !script.voice) return;
    setBusy(line.key);
    try {
      await payFor(t('voiceScript.payTitle'), t('voiceScript.payText', { n: 1, chars: spoken(line.text, script.say).length }), t('voiceScript.payYes'), 'record the voice-over with the microphone');
      const r = await makeLine(line, again), next = { ...script, made: { ...script.made, [line.key]: r.made } };
      // once the voice is on the timeline, the sentence takes its place there; before, it is only kept
      if (script.layers?.length) await lay(next, [r.op], t('voiceScript.again'));
      else { commit(t('voiceScript.one'), [r.op, { op: 'add', path: pointer('meta', 'voiceScript'), value: next }]); setS(next); }
      setTimeout(() => play(line.key, urlOf(r.made.asset)), 50);
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(null); }
  };

  const addWord = () => { if (!word[0].trim() || !word[1].trim()) return; set({ say: { ...s.say, [word[0].trim()]: word[1].trim() } }); setWord(['', '']); };
  return (
    <Modal title={t('voiceScript.title')} onClose={onClose} wide>
      <div class="voice-script" data-voice-script>
        {provider === null && <p class="faint">{t('voiceover.noProvider')}</p>}
        <div class="voice-script-head">
          <label><span class="faint">{t('voiceScript.voice')}</span>
            <Select value={voice ?? ''} options={list.map((v) => [v.id, v.name] as [string, string])} onChange={(v) => set({ voice: v })} title={t('voiceScript.voice')} /></label>
          <label><span class="faint">{t('voiceScript.speed')}</span>
            <input type="range" data-voice-speed min={SPEED.min} max={SPEED.max} step={0.05} value={s.speed} onInput={(e) => set({ speed: Number((e.target as HTMLInputElement).value) })} /><span class="mono">{num(s.speed, 2)}×</span></label>
          <label class="grow"><span class="faint">{t('voiceScript.tone')}</span>
            <input class="field" data-voice-tone value={s.style} placeholder={t('voiceScript.tonePlaceholder')} onChange={(e) => set({ style: (e.target as HTMLInputElement).value })} /></label>
        </div>
        <div class="voice-script-say">
          <span class="faint">{t('voiceScript.say')}</span>
          {Object.entries(s.say).map(([w, as]) => <span class="chip" key={w}>{w} → {as}<button class="icon-btn xs" aria-label={t('voiceScript.removeWord', { word: w })} onClick={() => { const { [w]: _, ...rest } = s.say; set({ say: rest }); }}><Icon name="x" /></button></span>)}
          <input class="field" data-say-word value={word[0]} placeholder={t('voiceScript.word')} onInput={(e) => setWord([(e.target as HTMLInputElement).value, word[1]])} />
          <input class="field" data-say-as value={word[1]} placeholder={t('voiceScript.sayAs')} onInput={(e) => setWord([word[0], (e.target as HTMLInputElement).value])} onKeyDown={(e) => { if (e.key === 'Enter') addWord(); }} />
          <button class="btn sm ghost" data-say-add onClick={addWord}>{t('voiceScript.addWord')}</button>
        </div>
        <div class="voice-script-scenes">
          {s.scenes.map((scene, i) => (
            <div class="voice-scene" key={scene.at} data-scene={i}>
              <div class="faint mono">{t('voiceScript.scene', { n: i + 1, at: num(scene.at, 1) })}</div>
              <textarea rows={2} value={scene.text} placeholder={i ? '' : t('voiceScript.wordsPlaceholder')} aria-label={t('voiceScript.scene', { n: i + 1, at: num(scene.at, 1) })}
                onInput={(e) => set({ scenes: s.scenes.map((x, k) => (k === i ? { ...x, text: (e.target as HTMLTextAreaElement).value } : x)) })} />
              {lines.filter((l) => l.scene === i).map((l) => (
                <div class="voice-line" key={l.key} data-line={l.key} data-made={script.made[l.key] ? 'yes' : 'no'}>
                  <button class="icon-btn sm" disabled={busy !== null} title={script.made[l.key] ? t('voiceScript.hear') : t('voiceScript.hearFirst')} aria-label={t('voiceScript.hear')} onClick={() => { void hear(l); }}>
                    <Icon name={busy === l.key ? 'spinner' : playing === l.key ? 'stop' : 'play'} size={12} /></button>
                  <span class="grow">{l.text}{l.pause ? <span class="faint"> · {t('voiceScript.pause', { s: num(l.pause, 1) })}</span> : null}</span>
                  {script.made[l.key] && <button class="btn sm ghost" data-line-again disabled={busy !== null} onClick={() => { void hear(l, true); }}>{t('voiceScript.redo')}</button>}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div class="voice-script-foot">
          <label class="row"><input type="checkbox" checked={captions} onChange={(e) => setCaptions((e.target as HTMLInputElement).checked)} />{t('voiceScript.captions')}</label>
          <span class="faint grow" data-voice-cost={left.characters}>{left.lines.length ? t('voiceScript.cost', { n: left.lines.length, chars: left.characters }) : lines.length ? t('voiceScript.allMade') : t('voiceScript.nothing')}</span>
          <button class="btn sm primary" data-voice-make disabled={!provider || !voice || !lines.length || busy !== null} onClick={() => { void makeAll(); }}>
            <Icon name={busy === 'all' ? 'spinner' : 'check'} />{left.lines.length ? t('voiceScript.make', { n: left.lines.length }) : t('voiceScript.lay')}</button>
        </div>
      </div>
    </Modal>
  );
}
