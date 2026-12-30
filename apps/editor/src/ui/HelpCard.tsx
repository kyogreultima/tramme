// The help shown on hover over a property's or an effect's name (plan S9.3): its sentence, and its small example playing
// in a loop, beside the name after a short rest of the pointer, gone when the pointer leaves.

import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { PropDef, TrammeDoc } from '@tramme/core';
import { playLoop, copyFrame, type Play } from '../hover-play.ts';
import { t, tr } from '../i18n/index.ts';
import { effectExample, EXAMPLE_SECONDS, EXAMPLE_W, propExample } from '../prop-example.ts';
import { effectHelpText, propHelpText, type HelpOwner } from '../prop-help.ts';
import { S } from '../state.ts';

interface Card { x: number; y: number; text: string; doc: TrammeDoc | null; name?: string }
export const helpCard = signal<Card | null>(null);
/** the rest of the pointer on a name before its help shows (ms) */
const REST = 450;
let timer: ReturnType<typeof setTimeout> | null = null;

/** what a property at `path` belongs to: the transform, its layer's kind, or one of its effects */
export function ownerOf(doc: TrammeDoc, path: string): HelpOwner | null {
  const p = path.split('/');
  if (p[1] !== 'compositions' || p[3] !== 'layers') return null;
  const layer = doc.compositions[p[2]]?.layers[p[4]];
  if (!layer) return null;
  if (p[5] === 'transform') return { kind: 'transform', type: 'transform' };
  if (p[5] === 'props') return { kind: 'node', type: layer.type };
  if (p[5] === 'effects') { const fx = layer.effects?.[Number(p[6])]; return fx ? { kind: 'effect', type: fx.type } : null; }
  return null;
}

/** the handlers that show a help after a rest of the pointer on an element, and hide it when the pointer leaves */
export function helpOnHover(make: () => { text: string; doc: TrammeDoc | null; name?: string } | null) {
  const leave = () => { if (timer) clearTimeout(timer); timer = null; helpCard.value = null; };
  return {
    // the name in full heads the card: a name cut short in a narrow panel reads there (the interface's audit counts it as its tooltip)
    'data-help': '',
    onPointerEnter: (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = e.currentTarget as HTMLElement;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const made = make();
        if (!made || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        helpCard.value = { x: r.left, y: r.bottom + 6, ...made };
      }, REST);
    },
    onPointerLeave: leave,
  };
}

/** a property's help on hover */
export const propHelpOnHover = (doc: TrammeDoc, path: string, name: string, def: PropDef, label: string) => helpOnHover(() => {
  const owner = ownerOf(doc, path);
  if (!owner) return null;
  return { name: label, text: propHelpText(owner, name, def, label), doc: propExample(S.registry.peek(), owner, name, def) };
});

/** an effect's help on hover */
export const effectHelpOnHover = (type: string, def: { title?: string; description?: string }) => helpOnHover(() => ({ name: def.title ? tr(def.title) : type, text: effectHelpText(type, def), doc: effectExample(S.registry.peek(), type) }));

/** the card, where the help asked to show */
export function HelpCardHost() {
  const card = helpCard.value;
  const canvas = useRef<HTMLCanvasElement>(null);
  // a press anywhere puts the help away (a name dragged to change its number, a click elsewhere)
  useEffect(() => {
    if (!card) return;
    const away = () => { helpCard.value = null; };
    addEventListener('pointerdown', away, true);
    return () => removeEventListener('pointerdown', away, true);
  }, [card]);
  useEffect(() => {
    if (!card?.doc) return;
    const run: Play = { stop: false };
    // drawn at the card's width, played over and over while it shows; a film that cannot be drawn leaves the sentence alone
    void playLoop(card.doc, S.registry.peek(), location.href, { compId: card.doc.root, scale: 240 / EXAMPLE_W }, EXAMPLE_SECONDS, run, (from) => copyFrame(canvas.current, from)).catch(() => { if (canvas.current) canvas.current.hidden = true; });
    return () => { run.stop = true; };
  }, [card]);
  if (!card) return null;
  const left = Math.min(card.x, innerWidth - 268), top = card.y + 200 > innerHeight ? Math.max(8, card.y - 230) : card.y;
  return (
    <div class="help-card" role="tooltip" data-help-card style={{ left, top }}>
      {card.name && <strong class="help-card-name">{card.name}</strong>}
      <p>{card.text}</p>
      {card.doc && <canvas ref={canvas} width={240} height={135} aria-label={t('propHelp.example')} data-help-example />}
    </div>
  );
}
