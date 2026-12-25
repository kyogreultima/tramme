// The Animation section of the inspector and the layer menu's Animate entries (plan F2.3): an
// entrance, an exit and a loop for the layer, each chosen from its list, then its own settings (the
// ones the kind reads). Every change writes what the animate tool writes (animateOps), as one undo.

import { MOTIONS, motionInfo, motionOf, isLoop, type MotionKind, type MotionRole, type MotionSettings } from '@tramme/core';
import { m, t } from '../i18n/index.ts';
import { animateOps, MOTION_NAMES, ROLE_NAMES } from '../motion-tool.ts';
import { commit, S } from '../state.ts';
import { NumberField, openMenu, Select, type MenuItem } from './controls.tsx';

const ROLES: MotionRole[] = ['in', 'out', 'loop'];
/** what an empty row says (no entrance, no exit, no loop) */
const NONE: Record<MotionRole, string> = { in: m('motion.noneRole.in'), out: m('motion.noneRole.out'), loop: m('motion.noneRole.loop') };
const SETTING_NAMES: Record<keyof MotionSettings, string> = {
  duration: m('motion.setting.duration'), delay: m('motion.setting.delay'), ease: m('motion.setting.ease'), distance: m('motion.setting.distance'),
  direction: m('motion.setting.direction'), intensity: m('motion.setting.intensity'), period: m('motion.setting.period'),
};
const EASE_NAMES: Record<MotionSettings['ease'], string> = {
  linear: m('motion.ease.linear'), in: m('motion.ease.in'), out: m('motion.ease.out'), inOut: m('motion.ease.inOut'), back: m('motion.ease.back'), elastic: m('motion.ease.elastic'), bounce: m('motion.ease.bounce'),
};
const DIRECTION_NAMES: Record<MotionSettings['direction'], string> = { left: m('motion.direction.left'), right: m('motion.direction.right'), up: m('motion.direction.up'), down: m('motion.direction.down') };
const UNITS: Partial<Record<keyof MotionSettings, string>> = { duration: 's', delay: 's', period: 's', distance: 'px' };

/** the kinds a role offers */
const kindsOf = (role: MotionRole) => MOTIONS.filter((x) => (role === 'loop') === isLoop(x.kind)).map((x) => x.kind);

/** gives (or takes away, kind null) the animation of a role to these layers, as one change */
export function giveMotion(ids: readonly string[], role: MotionRole, kind: MotionKind | null, settings?: Partial<MotionSettings>) {
  const doc = S.doc.peek(), compId = S.compId.peek();
  const ops = animateOps(doc, compId, ids, { role, kind, settings }, S.registry.peek());
  commit(kind ? t('motion.given', { name: t(MOTION_NAMES[kind]) }) : t('motion.removed'), ops);
}

/** the rows of the Animation section for one layer */
export function AnimationRows({ id }: { id: string }) {
  const layer = S.doc.value.compositions[S.compId.value]?.layers[id];
  if (!layer) return null;
  const now = motionOf(layer);
  return (
    <>
      {ROLES.map((role) => {
        const has = now[role];
        const uses = has ? motionInfo(has.kind)?.uses ?? [] : [];
        const change = (k: keyof MotionSettings, v: unknown) => has && giveMotion([id], role, has.kind, { ...has.settings, [k]: v });
        return (
          <div key={role} class="motion-role" data-role={role}>
            <div class="prop"><span /><span class="plabel static" title={t(ROLE_NAMES[role])}>{t(ROLE_NAMES[role])}</span><div class="pvalue">
              <Select value={has?.kind ?? ''} title={t(ROLE_NAMES[role])}
                options={[['', t(NONE[role])], ...kindsOf(role).map((k) => [k, t(MOTION_NAMES[k])] as [string, string])]}
                onChange={(v) => giveMotion([id], role, (v || null) as MotionKind | null, has && v ? { delay: has.settings.delay } : undefined)} />
            </div><span /></div>
            {has && uses.map((k) => (
              <div key={k} class="prop sub"><span /><span class="plabel static" title={t(SETTING_NAMES[k])}>{t(SETTING_NAMES[k])}</span><div class="pvalue">
                {k === 'ease'
                  ? <Select value={has.settings.ease} options={(Object.keys(EASE_NAMES) as MotionSettings['ease'][]).map((e) => [e, t(EASE_NAMES[e])])} onChange={(v) => change('ease', v)} />
                  : k === 'direction'
                    ? <Select value={has.settings.direction} options={(Object.keys(DIRECTION_NAMES) as MotionSettings['direction'][]).map((d) => [d, t(DIRECTION_NAMES[d])])} onChange={(v) => change('direction', v)} />
                    : <NumberField value={has.settings[k] as number} unit={UNITS[k]} step={k === 'distance' ? 1 : 0.05} min={k === 'distance' ? undefined : 0} onCommit={(v) => change(k, v)} />}
              </div><span /></div>
            ))}
          </div>
        );
      })}
    </>
  );
}

/** the layer menu's Animate entries: each role's kinds, a check on the current one, and taking it away */
export function animateMenu(at: { clientX: number; clientY: number }, id: string) {
  const ids = S.selection.peek().includes(id) ? S.selection.peek() : [id];
  const layer = S.doc.peek().compositions[S.compId.peek()]?.layers[id];
  if (!layer) return;
  const now = motionOf(layer);
  const items: MenuItem[] = [];
  for (const role of ROLES) {
    items.push({ section: t(ROLE_NAMES[role]) });
    if (now[role]) items.push({ label: t(NONE[role]), icon: 'x', onClick: () => giveMotion(ids, role, null) });
    for (const kind of kindsOf(role)) items.push({ label: t(MOTION_NAMES[kind]), icon: now[role]?.kind === kind ? 'check' : undefined, onClick: () => giveMotion(ids, role, kind) });
  }
  openMenu(at, items);
}
