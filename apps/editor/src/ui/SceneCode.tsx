// The code of a web scene (plan N17.5): its text files as the project holds them, each editable. Saved (Ctrl+S, or
// the button), the file is written, what is wrong in it shows at its line, and the scene is drawn again from it; a
// scene.json's settings go to the layers showing it.

import { useEffect, useState } from 'preact/hooks';
import { api } from '../api.ts';
import { readProjectText } from '../plugins/read-project-text.ts';
import { SCENE_TEXT_FILE, sceneFileProblems, sceneSyncOps } from '../scene-tools.ts';
import { bumpScene } from '../webscene-preview.ts';
import { commit, S } from '../state.ts';
import { t } from '../i18n/index.ts';
import { Select } from './controls.tsx';

/** how much of a file the view edits: a scene's script is small, a pasted bundle is shown cut and not edited */
const SHOWN = 60_000;
const FOLDER = /^scenes\/[a-z0-9][a-z0-9-]{0,63}$/;

/** the scene folder a layer's `folder` names, or null when it names none that the project format admits */
export const sceneFolder = (folder: unknown): string | null => (typeof folder === 'string' && FOLDER.test(folder) ? folder : null);

export function SceneCode({ projectId, folder }: { projectId: string; folder: string }) {
  const [files, setFiles] = useState<string[] | null>(null);
  const [file, setFile] = useState('');
  const [text, setText] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [found, setFound] = useState<{ line: number; message: string }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    setFiles(null); setText(null); setProblem('');
    api.info(projectId).then((info) => {
      if (!live) return;
      const mine = info.files.map((f) => f.path).filter((p) => p.startsWith(`${folder}/`) && SCENE_TEXT_FILE.test(p)).sort();
      setFiles(mine);
      setFile((now) => (mine.includes(now) ? now : mine.find((p) => p.endsWith('/index.html')) ?? mine[0] ?? ''));
    }).catch((error: Error) => { if (live) { setFiles([]); setProblem(error.message); } });
    return () => { live = false; };
  }, [projectId, folder]);

  useEffect(() => {
    setDraft(null); setFound([]);
    if (!file) { setText(null); return; }
    let live = true;
    readProjectText(projectId, file).then((body) => { if (live) { setText(body ?? ''); setProblem(''); void sceneFileProblems(file, body ?? '').then((p) => { if (live) setFound(p); }); } })
      .catch((error: Error) => { if (live) { setText(null); setProblem(error.message); } });
    return () => { live = false; };
  }, [projectId, file]);

  const save = async () => {
    if (draft === null || draft === text || saving) return;
    setSaving(true);
    try {
      await api.write(projectId, file, new Blob([draft], { type: 'text/plain' }));
      setText(draft); setDraft(null);
      const problems = await sceneFileProblems(file, draft);
      setFound(problems);
      // the scene drawn again from what was saved; a scene.json's settings to the layers showing it
      bumpScene();
      if (file.endsWith('/scene.json') && !problems.length) {
        const ops = sceneSyncOps(S.doc.peek(), folder, JSON.parse(draft) as { parameters: Record<string, unknown> });
        if (ops.length) commit(t('inspector.sceneSettings'), ops);
      }
    } catch (error) { setProblem((error as Error).message); } finally { setSaving(false); }
  };

  if (files && !files.length) return <div class="scene-code-empty">{problem || t('inspector.sceneNoFiles', { folder })}</div>;
  const shown = draft ?? text, long = (text ?? '').length > SHOWN;
  return (
    <div class="scene-code">
      <Select value={file} options={(files ?? []).map((p) => [p, p.slice(folder.length + 1)] as [string, string])} onChange={setFile} title={t('inspector.sceneFile')} />
      {problem ? <div class="scene-code-empty">{problem}</div>
        : shown === null ? <pre tabIndex={0}>{t('inspector.sceneLoading')}</pre>
        : long ? <pre tabIndex={0} aria-label={t('inspector.sceneCodeOf', { file: file.slice(folder.length + 1) })}>{`${shown.slice(0, SHOWN)}\n…`}</pre>
        : <textarea class="scene-code-text" data-scene-code spellcheck={false} value={shown} rows={Math.min(24, Math.max(6, shown.split('\n').length + 1))}
            aria-label={t('inspector.sceneCodeOf', { file: file.slice(folder.length + 1) })} aria-invalid={found.length ? true : undefined}
            onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); }
              if (e.key === 'Tab') { e.preventDefault(); const el = e.target as HTMLTextAreaElement; el.setRangeText('  ', el.selectionStart, el.selectionEnd, 'end'); setDraft(el.value); }
            }} />}
      {found.map((f, i) => <div key={i} class="prop-note err" role="alert" data-scene-problem={f.line}>{t('inspector.sceneProblemAt', { line: f.line, message: f.message })}</div>)}
      {!long && <div class="scene-code-actions"><button class="btn sm" data-scene-save disabled={draft === null || draft === text || saving} onClick={() => { void save(); }}>{t('inspector.sceneSave')}</button><span class="faint">{t('inspector.sceneSaveHint')}</span></div>}
    </div>
  );
}
