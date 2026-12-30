// "Ask…" on a layer (plan R6): the usual gestures done at once without a model (align, length, colour, repeat), then
// requests ready for the layer's kind, sent to the assistant about that layer alone (its proposals are kept to it,
// ToolRunner.layerScope), and a request of one's own written in the box with the same reach.

import { signal } from '@preact/signals';
import { pointer, type Op } from '@tramme/core';
import { aiRoute } from '../ai/index.ts';
import { send } from '../ai/conversation.ts';
import { m, t } from '../i18n/index.ts';
import { layerName } from '../model.ts';
import { canRepeat, repeatOps } from '../repeater.ts';
import { commit, comp, S, select } from '../state.ts';
import { openMenu, type MenuItem } from './controls.tsx';
import { alignMenu } from './layer-actions.ts';

/** the layers the next message written in the box is about, alone ("Other request…"); null for the whole film */
export const askingAbout = signal<{ layers: string[]; names: string[] } | null>(null);

/** the requests ready for a kind of layer: what the person reads and sends */
const READY: Record<string, ReturnType<typeof m>[]> = {
  text: [m('askLayer.readable'), m('askLayer.shorter'), m('askLayer.entrance'), m('askLayer.variants')],
  picture: [m('askLayer.reframe'), m('askLayer.entrance'), m('askLayer.variants')],
  shape: [m('askLayer.colours'), m('askLayer.entrance'), m('askLayer.variants')],
  sound: [m('askLayer.underVoice'), m('askLayer.fades')],
  other: [m('askLayer.entrance'), m('askLayer.variants')],
};
const kindOf = (type: string) => (type.startsWith('text') || type === 'captions' ? 'text' : type === 'image' || type === 'video' ? 'picture' : type.startsWith('shape.') ? 'shape' : type === 'audio' ? 'sound' : 'other');
/** the request whose answer is three variants (plan R6.2) */
export const VARIANTS = m('askLayer.variants');

/** the prop that is a layer's main colour, if it has one: a text's ink, a shape's fill */
function colourProp(type: string, props: Record<string, unknown>): string | null {
  if ((type.startsWith('text') || type === 'captions') && 'color' in props) return 'color';
  if (type.startsWith('shape.') && 'fill' in props && props.fill !== null) return 'fill';
  return null;
}

/** a request sent about these layers alone */
export function askAbout(ids: string[], text: string, opts: { variants?: boolean } = {}) {
  void send(text, { anchor: { layers: ids, ...(opts.variants ? { variants: true } : {}) } });
}

export function askMenu(at: { clientX: number; clientY: number }, id: string) {
  const c = comp.peek(), l = c.layers[id];
  if (!l) return;
  select([id]);
  const name = layerName(id, l), from = l.in ?? 0, path = pointer('compositions', S.compId.peek(), 'layers', id);
  const length = (d: number | null): Op[] => {
    const out = d === null ? c.duration : Math.min(c.duration, from + d);
    return out > from ? [{ op: l.out === undefined ? 'add' : 'replace', path: `${path}/out`, value: Math.round(out * 1000) / 1000 }] : [];
  };
  const colour = colourProp(l.type, (l.props ?? {}) as Record<string, unknown>);
  const tokens = Object.entries(S.doc.peek().tokens).filter(([, tk]) => tk.type === 'color');
  const ready = aiRoute.peek() !== null;
  const items: MenuItem[] = [
    { section: t('askLayer.direct') },
    ...(l.transform ? [{ label: t('askLayer.align'), icon: 'grid' as const, onClick: () => alignMenu(at) }] : []),
    { label: t('askLayer.length'), icon: 'clock' as const, onClick: () => openMenu(at, [
      ...[1, 2, 3, 5].map((d): MenuItem => ({ label: t('askLayer.seconds', { n: d }), check: Math.abs((l.out ?? c.duration) - from - d) < 0.01, onClick: () => commit(t('askLayer.lengthStep', { name }), length(d)) })),
      { label: t('askLayer.toEnd'), onClick: () => commit(t('askLayer.lengthStep', { name }), length(null)) },
    ]) },
    ...(colour && tokens.length ? [{ label: t('askLayer.colour'), icon: 'palette' as const, onClick: () => openMenu(at, tokens.map(([k, tk]): MenuItem => ({
      label: k, detail: String(tk.value), check: (l.props as Record<string, unknown>)[colour] === `@${k}`,
      onClick: () => commit(t('askLayer.colourStep', { name }), [{ op: 'replace', path: `${path}/props/${colour}`, value: `@${k}` }]),
    }))) }] : []),
    ...(canRepeat(S.doc.peek(), S.compId.peek(), id) ? [{ label: t('panel.repeat'), icon: 'grid' as const, onClick: () => {
      const made = repeatOps(S.doc.peek(), S.registry.peek(), S.compId.peek(), id);
      if (made && commit(t('panel.repeat'), made.ops)) select([made.instance]);
    } }] : []),
    { section: t('askLayer.assistant') },
    ...READY[kindOf(l.type)].map((r): MenuItem => ({ label: t(r), disabled: !ready, onClick: () => askAbout([id], t(r), { variants: r === VARIANTS }) })),
    { label: t('askLayer.other'), icon: 'chat' as const, disabled: !ready, onClick: () => {
      askingAbout.value = { layers: [id], names: [name] };
      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus());
    } },
  ];
  openMenu(at, items);
}
