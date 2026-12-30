// The studio voice in the inspector (plan M8): one button that repairs,
// cleans, shapes and levels a voice, and a before/after that plays the voice
// as it was (a draft) while it is held on.

import { useEffect, useState } from 'preact/hooks';
import { pointer, staticValue, type Op } from '@tramme/core';
import { cancelDraft, draft, S } from '../state.ts';
import { listCommands } from '../ai/commands.ts';
import { runCommand } from '../ai/conversation.ts';
import { Icon } from './icons.tsx';
import { t } from '../i18n/index.ts';

/** the ops that put back what the studio voice changed (a draft for the before/after) */
export function beforeOps(compId: string, id: string, before: Record<string, unknown>, props: Record<string, unknown>): Op[] {
  const base = pointer('compositions', compId, 'layers', id, 'props');
  return Object.entries(before).flatMap(([k, v]): Op[] => v === null || v === undefined
    ? (k in props ? [{ op: 'remove', path: `${base}/${k}` }] : [])
    : [{ op: 'add', path: `${base}/${k}`, value: v }]);
}

export function VoiceStudio({ id }: { id: string }) {
  const compId = S.compId.value, layer = S.doc.value.compositions[compId]?.layers[id];
  const [comparing, setComparing] = useState(false);
  useEffect(() => () => { if (comparing) cancelDraft(); }, [comparing]);
  if (!layer) return null;
  const before = staticValue(layer.props?.studioBefore) as Record<string, unknown> | null | undefined;
  const run = () => {
    const cmd = listCommands(S.registry.peek()).find((x) => x.name === 'studio_voice');
    if (cmd) void runCommand(cmd, { layer: id }, t('voiceStudio.said', { name: layer.name ?? id }));
  };
  const compare = () => {
    if (comparing) { cancelDraft(); setComparing(false); return; }
    if (!before) return;
    draft(beforeOps(compId, id, before, layer.props ?? {}));
    setComparing(true);
  };
  return (
    <div class="voice-studio" data-studio>
      <button class="btn small primary" data-studio-run onClick={run}><Icon name="wand" size={12} />{t('voiceStudio.run')}</button>
      {before && <button class={`btn small${comparing ? ' on' : ''}`} data-studio-compare aria-pressed={comparing} title={t('voiceStudio.compareHint')} onClick={compare}>{comparing ? t('voiceStudio.before') : t('voiceStudio.after')}</button>}
    </div>
  );
}
