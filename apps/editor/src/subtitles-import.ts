// Subtitles made elsewhere, brought in (plan N10): a .srt, .vtt, .ass, .sbv or .ttml file dropped on a video (or
// imported while one is chosen, or while the composition has only one) becomes that video's transcript, as if it had
// been transcribed here; a captions layer shows it when none did, dressed as an ASS file says when it says so.

import { applyOps, pointer, staticValue, transcriptIdOf, type Composition, type Op, type TrammeDoc } from '@tramme/core';
import { readSubtitles, subtitlesTranscript, type ReadStyle } from '@tramme/interop';
import { api } from './api.ts';
import { saveTranscript } from './caption-edit.ts';
import { fileProject, sameFileProject } from './files.ts';
import { t } from './i18n/index.ts';
import { commit, S, toast } from './state.ts';
import { TEMPLATES } from './templates.ts';

/** the video a subtitle file goes with: the one it was dropped on, the one chosen, or the composition's only one */
export function subtitleTarget(c: Composition, selection: string[], dropped?: string): string | null {
  const isVideo = (id?: string) => !!id && c.layers[id]?.type === 'video' && !!c.layers[id].props?.video;
  if (isVideo(dropped)) return dropped!;
  const chosen = selection.find(isVideo);
  if (chosen) return chosen;
  const all = Object.keys(c.layers).filter((id) => isVideo(id));
  return all.length === 1 ? all[0] : null;
}

/** an ASS file's look on a captions layer: its size, colours and place read in the composition's frame */
export function styledCaptions(props: Record<string, unknown>, style: ReadStyle | undefined, c: Composition): { props: Record<string, unknown>; y?: number } {
  if (!style) return { props };
  const k = style.frame ? c.height / style.frame[1] : 1, out = { ...props };
  if (style.size) out.size = Math.round(style.size * k);
  if (style.color) out.color = style.color;
  if (style.outline && style.outlineWidth) { out.stroke = style.outline; out.strokeWidth = Math.max(1, Math.round(style.outlineWidth * k)); delete out.box; }
  // the numpad's rows: 7 8 9 at the top, 4 5 6 in the middle, 1 2 3 at the bottom
  const row = style.align ? Math.ceil(style.align / 3) : 0, margin = (style.marginV ?? 0) * k, size = Number(out.size) || 0;
  const y = row === 3 ? margin + size : row === 2 ? c.height / 2 : row === 1 ? c.height - margin - size / 2 : undefined;
  return { props: out, ...(y !== undefined ? { y: Math.round(y) } : {}) };
}

/** the operations that make a subtitle file the transcript of a video layer's file, with a captions layer when none reads it */
export async function subtitleOps(doc: TrammeDoc, compId: string, layer: string, file: { name: string; text: string }, write: (path: string, body: Blob) => Promise<string>): Promise<{ ops: Op[]; cues: number }> {
  const c = doc.compositions[compId], l = c.layers[layer], asset = String(staticValue(l.props?.video));
  const read = readSubtitles(file.text, file.name);
  if (!read.cues.length) throw new Error(t('panel.subtitlesEmpty', { name: file.name }));
  const id = transcriptIdOf(asset), saved = await saveTranscript(doc, id, subtitlesTranscript(read, asset), write);
  const put: Op = doc.assets[id] ? saved : ({ ...saved, op: 'add' } as Op);
  let d = applyOps(doc, [put]).doc;
  const ops: Op[] = [put];
  const shown = Object.values(d.compositions[compId].layers).some((x) => x.type === 'captions' && staticValue(x.props?.transcript) === id);
  if (!shown) {
    const had = new Set(Object.keys(d.compositions[compId].layers)), built = TEMPLATES.captions.build(d, compId, { at: l.in ?? 0, transcript: id, ...(l.out !== undefined ? { duration: l.out - (l.in ?? 0) } : {}) });
    d = applyOps(d, built.ops).doc;
    ops.push(...built.ops);
    const made = Object.keys(d.compositions[compId].layers).find((x) => !had.has(x) && d.compositions[compId].layers[x].type === 'captions');
    if (made) {
      // the captions read the file's time from the video's own start; dressed as the file says
      const cap = d.compositions[compId].layers[made], { props, y } = styledCaptions({ ...cap.props, start: Number(staticValue(l.props?.start) ?? 0) }, read.style, c);
      const lp = pointer('compositions', compId, 'layers', made);
      ops.push({ op: 'replace', path: `${lp}/props`, value: props });
      if (y !== undefined) ops.push({ op: 'replace', path: `${lp}/transform`, value: { ...(cap.transform ?? {}), position: [c.width / 2, y] } });
    }
  }
  return { ops, cues: read.cues.length };
}

/** a subtitle file brought in: on the video it was dropped on, or the one chosen, or the only one; said when there is none */
export async function attachSubtitles(file: File, dropped?: string): Promise<boolean> {
  const project = fileProject(), doc = S.doc.peek(), compId = S.compId.peek();
  const layer = subtitleTarget(doc.compositions[compId], S.selection.peek(), dropped);
  if (!layer) { toast(t('panel.subtitlesNeedVideo', { name: file.name }), 'error', 8000); return false; }
  try {
    const { ops, cues } = await subtitleOps(doc, compId, layer, { name: file.name, text: await file.text() }, (path, body) => api.writeAny(project.id, path, body).then(() => path));
    if (!sameFileProject(project) || S.doc.peek() !== doc) return false;
    commit(t('panel.subtitlesAttached', { name: file.name }), ops);
    toast(t('panel.subtitlesAttachedSaid', { n: cues, name: doc.compositions[compId].layers[layer].name ?? layer }), 'info');
    return true;
  } catch (e) {
    toast(t('panel.couldNotImportName', { name: file.name, error: (e as Error).message }), 'error');
    return false;
  }
}
