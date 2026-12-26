// The caption style rows of the inspector (plan F8): a style picked for a captions layer, laid on that layer only or
// on every captions layer of the film, in one change (the family brought in the way of the / menu).

import { useState } from 'preact/hooks';
import { listCommands } from '../ai/commands.ts';
import { runCommand } from '../ai/conversation.ts';
import { CAPTION_STYLES } from '../caption-styles.ts';
import { CAPTION_STYLE_NAMES } from '../caption-style-names.ts';
import { t, tr } from '../i18n/index.ts';
import { S, select } from '../state.ts';
import { Select } from './controls.tsx';

export function CaptionStyleRows({ id }: { id: string }) {
  const [style, setStyle] = useState(CAPTION_STYLES[0].id);
  const lay = (scope: 'selection' | 'film') => {
    const cmd = listCommands(S.registry.peek()).find((c) => c.name === 'caption-style');
    if (!cmd) return;
    if (scope === 'selection') select([id]);
    void runCommand(cmd, { style, scope }, t('captionStyle.said', { name: tr(CAPTION_STYLE_NAMES[style]?.title ?? style) }));
  };
  return (
    <>
      <div class="prop"><span /><span class="plabel static" title={t('captionStyle.style')}>{t('captionStyle.style')}</span><div class="pvalue">
        <Select value={style} title={t('captionStyle.style')} options={CAPTION_STYLES.map((s) => [s.id, tr(CAPTION_STYLE_NAMES[s.id]?.title ?? s.title)] as [string, string])} onChange={setStyle} />
      </div><span /></div>
      <div class="look-actions caption-style-actions">
        <button class="btn ghost sm caption-style-layer" onClick={() => lay('selection')}>{t('captionStyle.thisLayer')}</button>
        <button class="btn ghost sm caption-style-film" onClick={() => lay('film')}>{t('captionStyle.allCaptions')}</button>
      </div>
    </>
  );
}
