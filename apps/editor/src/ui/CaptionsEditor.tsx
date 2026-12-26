// The captions corrected as in a word processor (plan I9): one row per group of the chosen captions layer, its
// moment (a click plays it), its words typed again with the browser's spelling check, its reading speed flagged
// past 20 characters a second, a cut at the caret, a join with the next, a nudge earlier or later, its translation
// beside it; a search and replace over every word. Each change is a new version of the transcript, one undo.

import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { cutBefore, isTranscript, joinGroups, pointer, replaceWords, retextWords, shiftWords, staticValue, translationOf, type Transcript } from '@tramme/core';
import { api } from '../api.ts';
import { captionRows, saveTranscript, wordAtCaret } from '../caption-edit.ts';
import { t } from '../i18n/index.ts';
import { layerName, timecode } from '../model.ts';
import { projectAssetUrl } from '../project-asset-url.ts';
import { comp, commit, S, toast } from '../state.ts';
import { Modal } from './controls.tsx';
import { Icon } from './icons.tsx';

/** the captions layer whose words are being corrected, while the panel is open */
export const correctingCaptions = signal<string | null>(null);

/** a JSON asset of the project read */
export async function readJson(src: string): Promise<unknown> {
  // a transcript kept in the document itself (data:), or a file of the project
  try { const r = await fetch(src.startsWith('data:') ? src : projectAssetUrl(src, S.docUrl.peek())); return r.ok ? r.json() : null; } catch { return null; }
}

export function CaptionsEditorDialog() {
  const id = correctingCaptions.value, layer = id ? comp.value.layers[id] : undefined;
  if (!id || !layer || layer.type !== 'captions') return null;
  return <CaptionsEditor key={id} id={id} />;
}

function CaptionsEditor({ id }: { id: string }) {
  const layer = comp.value.layers[id], doc = S.doc.value;
  const prop = (k: string, d: unknown) => staticValue(layer.props?.[k]) ?? d;
  const asset = prop('transcript', null) as string | null, trAsset = prop('translation', null) as string | null;
  const [tr, setTr] = useState<Transcript | null>(null);
  const [second, setSecond] = useState<string[] | null>(null);
  const [find, setFind] = useState(''), [by, setBy] = useState('');
  const src = asset ? doc.assets[asset]?.src : undefined, trSrc = trAsset ? doc.assets[trAsset]?.src : undefined;
  useEffect(() => { let live = true; if (src) void readJson(src).then((x) => { if (live) setTr(isTranscript(x) ? x : null); }); return () => { live = false; }; }, [src]);
  const rows = tr ? captionRows(tr.words, { maxWords: Number(prop('maxWords', 4)), maxChars: Number(prop('maxChars', 28)) }) : [];
  useEffect(() => {
    let live = true;
    if (!trSrc) { setSecond(null); return; }
    void readJson(trSrc).then((x) => { if (live && isTranscript(x)) setSecond(rows.map((r) => x.words.find((w) => w.s < r.group.e && w.e > r.group.s)?.w ?? '')); });
    return () => { live = false; };
  }, [trSrc, tr]);
  const close = () => { correctingCaptions.value = null; };
  const project = S.project.peek()?.id;
  const write = async (path: string, body: Blob) => { if (!project) throw new Error('no project'); await api.write(project, path, body); return path; };

  /** a new version of the words: saved and pointed at, one undo */
  const change = async (label: string, words: Transcript['words']) => {
    if (!tr || !asset) return;
    const next = { ...tr, words };
    setTr(next);
    try { commit(label, [await saveTranscript(S.doc.peek(), asset, next, write)]); } catch (e) { toast((e as Error).message, 'error'); }
  };
  /** the translation of the rows saved, made the layer's when it had none */
  const changeSecond = async (texts: string[]) => {
    if (!tr) return;
    setSecond(texts);
    const name = trAsset ?? `${asset ?? 'captions'}-translation`.slice(0, 64);
    const data = translationOf(rows.map((r) => r.group), texts);
    try {
      const op = await saveTranscript(S.doc.peek(), name, data as Transcript, write);
      const ops = trAsset ? [op] : [{ ...op, op: 'add' as const, value: { ...(op as { value: object }).value, name: t('captionsEditor.translationName') } }, { op: layer.props?.translation === undefined ? 'add' as const : 'replace' as const, path: pointer('compositions', S.compId.peek(), 'layers', id, 'props', 'translation'), value: name }];
      commit(t('captionsEditor.translated'), ops);
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  const fps = comp.value.fps, start = Number(prop('start', 0)), tin = layer.in ?? 0;
  /** where a transcript time plays on the timeline */
  const at = (s: number) => tin + (s - start);
  const play = (s: number) => { S.time.value = Math.max(0, at(s)); S.playing.value = true; };

  return (
    <Modal title={t('captionsEditor.title', { name: layerName(id, layer) })} onClose={close} wide>
      <div class="modal-body captions-editor">
        {!tr ? <p class="faint">{asset ? t('captionsEditor.loading') : t('captionsEditor.noTranscript')}</p> : <>
          <div class="captions-find">
            <input class="field" value={find} placeholder={t('captionsEditor.find')} aria-label={t('captionsEditor.find')} onInput={(e) => setFind((e.target as HTMLInputElement).value)} />
            <input class="field" value={by} placeholder={t('captionsEditor.replaceBy')} aria-label={t('captionsEditor.replaceBy')} onInput={(e) => setBy((e.target as HTMLInputElement).value)} />
            <button class="btn sm" disabled={!find.trim()} onClick={() => { const r = replaceWords(tr.words, find, by); if (!r.count) { toast(t('captionsEditor.noneFound')); return; } void change(t('captionsEditor.replaced'), r.words); toast(t('captionsEditor.replacedN', { n: r.count })); }}>{t('captionsEditor.replaceAll')}</button>
          </div>
          <ol class="captions-rows">
            {rows.map((r) => (
              <li key={`${r.from}-${r.text}`} class={`captions-row${r.fast ? ' fast' : ''}`} data-row={r.index}>
                <button class="icon-btn xs" title={t('captionsEditor.play')} onClick={() => play(r.group.s)}><Icon name="play" /></button>
                <span class="mono when">{timecode(at(r.group.s), fps)}</span>
                <input class="field words" spellcheck lang={tr.language} defaultValue={r.text} aria-label={t('captionsEditor.words')}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  onBlur={(e) => { const v = (e.target as HTMLInputElement).value; if (v !== r.text) void change(t('captionsEditor.retyped'), retextWords(tr.words, r.from, r.to, v)); }} />
                {second && <input class="field second" defaultValue={second[r.index] ?? ''} placeholder={t('captionsEditor.translation')} aria-label={t('captionsEditor.translation')}
                  onBlur={(e) => { const v = (e.target as HTMLInputElement).value; if (v !== (second[r.index] ?? '')) { const next = rows.map((_, k) => (k === r.index ? v : second[k] ?? '')); void changeSecond(next); } }} />}
                <span class={`tag${r.fast ? ' warn' : ''}`} title={r.fast ? t('captionsEditor.tooFast') : t('captionsEditor.speed')}>{t('captionsEditor.cps', { n: Math.round(r.speed) })}</span>
                <button class="icon-btn xs" title={t('captionsEditor.cut')} onClick={(e) => {
                  const input = (e.currentTarget as HTMLElement).parentElement!.querySelector<HTMLInputElement>('.words')!, k = wordAtCaret(input.value, input.selectionStart ?? 0);
                  if (k <= 0 || k >= r.to - r.from) { toast(t('captionsEditor.cutWhere')); return; }
                  void change(t('captionsEditor.cut'), cutBefore(tr.words, r.from + k));
                }}><Icon name="split" /></button>
                <button class="icon-btn xs" title={t('captionsEditor.join')} disabled={r.index >= rows.length - 1} onClick={() => void change(t('captionsEditor.join'), joinGroups(tr.words, rows.map((x) => x.group), r.index))}><Icon name="link" /></button>
                <button class="icon-btn xs" title={t('captionsEditor.earlier')} onClick={() => void change(t('captionsEditor.shifted'), shiftWords(tr.words, r.from, r.to, -0.1))}><Icon name="prev" /></button>
                <button class="icon-btn xs" title={t('captionsEditor.later')} onClick={() => void change(t('captionsEditor.shifted'), shiftWords(tr.words, r.from, r.to, 0.1))}><Icon name="next" /></button>
              </li>
            ))}
          </ol>
          {!second && <button class="btn sm ghost" onClick={() => setSecond(rows.map(() => ''))}>{t('captionsEditor.addTranslation')}</button>}
        </>}
      </div>
    </Modal>
  );
}
