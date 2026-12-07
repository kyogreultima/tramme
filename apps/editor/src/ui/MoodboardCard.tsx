// Interactive moodboard card shown in the conversation (or modal) so the user
// can inspect proposed visual directions, adjust notes, validate one, or ask
// Tramme to explore different directions before building.

import { useEffect, useState } from 'preact/hooks';
import type { Question } from '../confirm.ts';
import { t } from '../i18n/index.ts';
import { Icon } from './icons.tsx';

export function MoodboardCard({ q }: { q: Question }) {
  const mb = q.moodboard!;
  const [selected, setSelected] = useState(0);
  const [notes, setNotes] = useState('');
  useEffect(() => { setSelected(0); setNotes(''); }, [q]);
  const current = mb.directions[selected] ?? mb.directions[0];

  return (
    <div class="moodboard-card">
      <p class="question-text">{t('moodboard.pickText')}</p>
      <div class="moodboard-grid">
        {mb.directions.map((d, i) => {
          const active = i === selected;
          return (
            <button
              key={`${d.name}-${i}`}
              type="button"
              class={`moodboard-dir${active ? ' on' : ''}`}
              aria-pressed={active}
              onClick={() => setSelected(i)}
            >
              {d.previewUrl && <img class="moodboard-preview" src={d.previewUrl} alt={d.name} />}
              <div class="moodboard-dir-head">
                <span class="moodboard-dir-name">{d.name}</span>
              </div>
              <p class="moodboard-dir-mood">{d.mood}</p>
              {d.palette.length > 0 && (
                <div class="moodboard-swatches">
                  {d.palette.slice(0, 6).map((s, k) => (
                    <span key={`${s.role}-${k}`} class="moodboard-swatch" title={`${s.role}: ${s.hex}`}>
                      <span class="moodboard-chip" style={{ background: s.hex }} />
                      <span>{s.role}</span>
                    </span>
                  ))}
                </div>
              )}
              <div class="moodboard-specs">
                <span><strong>{t('moodboard.typeLabel')}:</strong> {d.typography}</span>
                <span><strong>{t('moodboard.materialsLabel')}:</strong> {d.materials}</span>
                <span><strong>{t('moodboard.motionLabel')}:</strong> {d.motion}</span>
              </div>
            </button>
          );
        })}
      </div>
      <div class="moodboard-notes-wrap">
        <input
          class="moodboard-notes"
          type="text"
          value={notes}
          onInput={(e) => setNotes((e.currentTarget as HTMLInputElement).value)}
          placeholder={t('moodboard.notesPlaceholder')}
        />
      </div>
      <div class="proposal-actions">
        <button
          type="button"
          class="btn sm"
          onClick={() => q.pickMoodboard?.({ chosen: null, notes })}
        >
          {t('moodboard.exploreOther')}
        </button>
        <span class="grow" />
        <button
          type="button"
          class="btn sm primary"
          disabled={!current}
          onClick={() => current && q.pickMoodboard?.({ chosen: current.name, notes })}
        >
          <Icon name="check" />
          {t('moodboard.validate')}
        </button>
      </div>
    </div>
  );
}
