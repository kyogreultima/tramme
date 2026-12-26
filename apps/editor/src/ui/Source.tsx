// The source monitor: a media played alone, with an in point and an out point
// set on it (I and O), and the part between them put on the timeline (insert,
// overwrite) or kept under a name (a sub-clip). The file is the project's own,
// played by the browser: nothing is copied.

import { useEffect, useRef, useState } from 'preact/hooks';
import { comp, commit, S, toast } from '../state.ts';
import { preview } from '../preview.ts';
import { mediaOf, subclipOps, clipFromRange } from '../subclips.ts';
import { timecode } from '../model.ts';
import { t } from '../i18n/index.ts';
import { Icon } from './icons.tsx';
import { assetLayer, insertLayer } from './LeftPanel.tsx';
import { placeRange } from './timeline/place.ts';
import { replaceClipOps, threePoint, timelineMarks } from '../three-point.ts';
import { mediaPropOf } from '../layer-ops.ts';
import { sourceOpen } from './timeline/assets-drag.ts';
import { defaultTrackOf } from './timeline/tracks.ts';
import { projectAssetUrl } from '../project-asset-url.ts';
import { fileProject, sameFileProject } from '../files.ts';

export function SourceMonitor() {
  const id = sourceOpen.value;
  const doc = S.doc.value, a = id ? doc.assets[id] : undefined;
  const media = id ? mediaOf(doc, id) : '', file = media ? doc.assets[media] : undefined;
  const el = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [marks, setMarks] = useState<{ in: number | null; out: number | null }>({ in: null, out: null });
  const [naming, setNaming] = useState<string | null>(null);
  // the file's length, once the browser has read it: the fourth mark of a three-point edit can follow it
  const [length, setLength] = useState<number | undefined>(undefined);
  // opened on a sub-clip, its range is the marks to begin with
  useEffect(() => { setMarks(a?.range ? { in: a.range[0], out: a.range[1] } : { in: null, out: null }); setNaming(null); }, [id]);
  if (!id || !a || !file || (file.type !== 'video' && file.type !== 'audio')) return null;
  let url = '', urlError = '';
  try {
    const approved = projectAssetUrl(file.src, S.docUrl.peek());
    try { url = preview.renderer?.assets.url(media) ?? approved; } catch { url = approved; }
  } catch (e) { urlError = (e as Error).message; }
  const c = comp.value, fps = c.fps, now = () => Math.round((el.current?.currentTime ?? 0) * fps) / fps;
  const range = marks.in !== null && marks.out !== null && marks.out > marks.in ? [marks.in, marks.out] as [number, number] : null;
  const asked = () => { toast(t('source.needRange'), 'error'); };
  // three of the four marks: the source's and the timeline's in and out (plan L17.2)
  const edit = threePoint({ srcIn: marks.in, srcOut: marks.out, length, ...timelineMarks(c), playhead: S.time.value });
  const to = (mode: 'insert' | 'overwrite') => {
    if (!edit) return asked();
    const track = defaultTrackOf(S.doc.peek().compositions[S.compId.peek()], file.type === 'audio', S.selection.peek()[0]);
    if (track) void placeRange(media, edit.from, edit.to, edit.at, track, mode);
  };
  // the chosen clip plays this media from the in mark, its length and its effects kept
  const chosen = S.selection.value.find((x) => c.layers[x] && mediaPropOf(c.layers[x])?.type === file.type);
  const replace = () => {
    const ops = chosen ? replaceClipOps(S.doc.peek(), S.compId.peek(), chosen, media, marks.in, marks.out) : [];
    if (ops.length) commit(t('source.replaceClip'), ops);
  };
  const addLayer = async () => {
    if (!range) return asked();
    const project = fileProject(), compId = S.compId.peek();
    const built = await assetLayer(media, file);
    if (!sameFileProject(project) || S.compId.peek() !== compId) { toast(t('common.projectChangedDuringFile'), 'error'); return; }
    if (built) insertLayer(clipFromRange(built.layer, range[0], range[1]), media, built.ops);
  };
  const save = (name: string) => {
    const r = range && name.trim() ? subclipOps(S.doc.peek(), media, name.trim(), range[0], range[1]) : null;
    if (r && commit(t('source.saveSubclip'), r.ops)) toast(t('source.subclipSaved', { name: name.trim() }), 'info', 2000);
    setNaming(null);
  };
  const key = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key.toLowerCase() === 'i') { e.preventDefault(); e.stopPropagation(); setMarks((m) => ({ ...m, in: now() })); }
    else if (e.key.toLowerCase() === 'o') { e.preventDefault(); e.stopPropagation(); setMarks((m) => ({ ...m, out: now() })); }
  };
  return (
    <div class="source-monitor" role="dialog" aria-label={t('source.title')} tabIndex={-1} onKeyDown={key}>
      <div class="source-head"><Icon name="film" size={13} /><span class="name">{a.name || id}</span><button class="icon-btn xs" title={t('source.close')} onClick={() => { sourceOpen.value = null; }}><Icon name="x" /></button></div>
      {urlError ? <div role="alert" class="prop-note err">{urlError}</div> : file.type === 'video'
        ? <video ref={el} src={url} controls playsInline preload="metadata" onLoadedMetadata={(e) => { const d = (e.target as HTMLVideoElement).duration; setLength(Number.isFinite(d) ? d : undefined); }} />
        : <audio ref={el} src={url} controls preload="metadata" onLoadedMetadata={(e) => { const d = (e.target as HTMLAudioElement).duration; setLength(Number.isFinite(d) ? d : undefined); }} />}
      <div class="source-marks">
        <button class="btn sm" title={t('source.setIn')} onClick={() => setMarks((m) => ({ ...m, in: now() }))}>{t('source.markIn', { time: marks.in === null ? '—' : timecode(marks.in, fps) })}</button>
        <button class="btn sm" title={t('source.setOut')} onClick={() => setMarks((m) => ({ ...m, out: now() }))}>{t('source.markOut', { time: marks.out === null ? '—' : timecode(marks.out, fps) })}</button>
        {range && <span class="faint mono">{t('source.range', { length: `${(range[1] - range[0]).toFixed(2)} s` })}</span>}
      </div>
      <div class="source-actions">
        {c.tracks
          ? <><button class="btn sm" data-source-insert disabled={!edit} title={edit ? t('source.editAt', { length: `${(edit.to - edit.from).toFixed(2)} s`, time: timecode(edit.at, fps) }) : t('source.needRange')} onClick={() => to('insert')}>{t('source.insert')}</button><button class="btn sm" data-source-overwrite disabled={!edit} onClick={() => to('overwrite')}>{t('source.overwrite')}</button>
            <button class="btn sm" data-source-replace disabled={!chosen} title={t('source.replaceHint')} onClick={replace}>{t('source.replaceClip')}</button></>
          : <button class="btn sm" disabled={!range} onClick={() => void addLayer()}>{t('source.addToTimeline')}</button>}
        {naming === null
          ? <button class="btn sm ghost" disabled={!range} onClick={() => setNaming('')}>{t('source.saveSubclip')}</button>
          : <input class="name-input" value={naming} autoFocus placeholder={t('source.subclipName')} spellcheck={false}
              onInput={(e) => setNaming((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => { if (e.key === 'Enter') save(naming); if (e.key === 'Escape') setNaming(null); e.stopPropagation(); }} onBlur={() => setNaming(null)} />}
      </div>
    </div>
  );
}
