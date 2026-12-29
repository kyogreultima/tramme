// Files joined to a message for the assistant. Each becomes a file of the
// project (assets/chat/), images, sounds and videos also an asset of the
// document so the assistant can place them. Images are shown to Claude;
// what sounds and videos say is read through its tools once the user has
// transcribed them (the Transcribe button on the file, or a yes when the
// assistant asks); documents (PDF) are read with the sources tool. A picture,
// sound or video already in the project is attached as the asset that has it,
// nothing written again.

import { effect, signal } from '@preact/signals';
import { pointer, type TrammeDoc } from '@tramme/core';
import { api } from './api.ts';
import { safeName, takenPaths, upload } from './files.ts';
import { assetWithHash, contentHash } from './hash.ts';
import { loadImage } from './perception.ts';
import { kindOf, shrunk, type FileKind } from './sources.ts';
import { freshId } from './model.ts';
import { transcriptIdOf, transcriptions } from './speech.ts';
import { commit, S, toast } from './state.ts';
import { t } from './i18n/index.ts';
import { checkMedia, knownName } from './file-checks.ts';

export interface Attachment {
  path: string;
  name: string;
  kind: FileKind;
  size: number;
  /** its asset in the document (images, sounds, videos) */
  asset?: string;
}

/** files joined to the message being written */
export const pending = signal<Attachment[]>([]);
let pendingProject = '';
effect(() => {
  const project = `${S.project.value?.id ?? ''}\n${S.docUrl.value}`;
  if (pendingProject && project !== pendingProject) pending.value = [];
  pendingProject = project;
});
/** files still being sent */
export const attaching = signal(0);
/** words put in the message box for the user to send (a workflow ready to run), taken by the box when it shows */
export const draft = signal('');

export async function attachFiles(files: File[]) {
  const project = `${S.project.peek()?.id ?? ''}\n${S.docUrl.peek()}`;
  const current = () => `${S.project.peek()?.id ?? ''}\n${S.docUrl.peek()}` === project;
  const taken = await takenPaths();
  for (let f of files) {
    if (!current()) break;
    f = await knownName(f);
    const kind = kindOf(f);
    if (kind === 'file' && !/\.(json|svg|js|mjs)$/i.test(f.name)) { toast(t('attachments.nameImageSoundVideo', { name: f.name }), 'error'); continue; }
    attaching.value++;
    try {
      // a video or a sound this browser cannot decode: refused now, with what to do (plan C17)
      if (kind === 'video' || kind === 'audio') {
        const verdict = await checkMedia(f, kind);
        if (verdict && 'refuse' in verdict) { toast(verdict.refuse, 'error', 12000); continue; }
        if (verdict) toast(verdict.warn, 'info', 10000);
      }
      const media = kind !== 'file' && kind !== 'document';
      const hash = media ? await contentHash(f) : undefined;
      if (!current()) throw new Error(t('common.projectChangedDuringFile'));
      const have = hash ? assetWithHash(S.doc.peek(), hash) : undefined;
      if (have) {
        pending.value = [...pending.peek(), { path: S.doc.peek().assets[have].src, name: f.name, kind, size: f.size, asset: have }];
        continue;
      }
      const path = await upload(taken, `assets/chat/${safeName(f.name)}`, f);
      if (!current()) throw new Error(t('common.projectChangedDuringFile'));
      let asset: string | undefined;
      if (media) {
        const doc = S.doc.peek();
        asset = freshId(doc.assets, safeName(f.name).replace(/\.[^.]+$/, '').slice(0, 40) || kind);
        commit(t('attachments.attachmentName', { name: f.name }), [{ op: 'add', path: pointer('assets', asset), value: { type: kind, src: path, name: f.name.replace(/\.[^.]+$/, ''), hash } }]);
      }
      pending.value = [...pending.peek(), { path, name: f.name, kind, size: f.size, asset }];
    } catch (e) {
      toast(`${f.name} : ${(e as Error).message}`, 'error');
    } finally {
      attaching.value--;
    }
  }
}

export const removePending = (path: string) => { pending.value = pending.peek().filter((a) => a.path !== path); };

/** where a file of the project is served */
export const attachmentUrl = (a: Attachment) => api.fileUrl(S.project.peek().id, a.path);

/** the images of a message as Claude sees them: at most 1568 px, JPEG */
export async function imageBlocks(atts: Attachment[]): Promise<{ mediaType: string; data: string }[]> {
  const out: { mediaType: string; data: string }[] = [];
  for (const a of atts.filter((x) => x.kind === 'image')) {
    try {
      const img = await loadImage(attachmentUrl(a));
      out.push({ mediaType: 'image/jpeg', data: shrunk(img, img.naturalWidth, img.naturalHeight, 1568).split(',')[1] });
    } catch (e) { console.warn('[tramme] image jointe :', (e as Error).message); }
  }
  return out;
}

const mb = (n: number) => `${(n / 1e6).toFixed(1)} Mo`;

/** the files of a message, told to the assistant */
export function describe(atts: Attachment[], doc: TrammeDoc): string[] {
  if (!atts.length) return [];
  const lines = ['Files attached to this message:'];
  for (const a of atts) {
    const where = a.asset ? `asset "${a.asset}", file ${a.path}` : `file ${a.path}`;
    if (a.kind === 'image') lines.push(`- image ${a.name} (${where}): attached above, you can see it.`);
    else if (a.kind === 'audio' || a.kind === 'video') {
      const t = a.asset ? transcriptIdOf(a.asset) : '';
      const state = t && doc.assets[t] ? `transcript ready (asset "${t}")` : transcriptions.peek().some((j) => j.id === a.asset) ? 'transcription in progress' : 'not transcribed (the user starts it; get_transcript asks them)';
      lines.push(`- ${a.kind === 'video' ? 'video' : 'sound'} ${a.name} (${where}, ${mb(a.size)}): ${state}. Read what is said with get_transcript, see the video with media_frame.`);
    } else if (a.kind === 'document') {
      const md = /\.(md|markdown)$/i.test(a.name);
      lines.push(`- document ${a.name} (${where}, ${mb(a.size)}): read it ${md ? 'whole' : 'page by page'} with use_tool "sources" (source "${a.path}").`);
    } else if (a.kind === 'model') {
      lines.push(`- 3D model ${a.name} (${where}, ${mb(a.size)}): place it with the model tool (asset "${a.asset}"); it draws with the model.3d node.`);
    }
    else lines.push(`- file ${a.name} (${where}): readable with read_file.`);
  }
  return lines;
}
