// Plain-language commands without a model (plan R12): sixty sentences, French and English, read by rules and done
// at once; what the rules do not read goes to the assistant.
import { describe, expect, it } from 'vitest';
import { applyOps, type Layer, type TrammeDoc } from '@tramme/core';
import { cutStartOps, plainCommand } from '../src/plain-commands.ts';

const film = (): TrammeDoc => ({
  schema: 'tramme/1', meta: { title: 'x' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'Main', width: 1280, height: 720, fps: 30, duration: 6, background: '#000000', order: ['title', 'note', 'box'], layers: {
    title: { type: 'text', name: 'Titre', transform: { position: [200, 600] }, props: { text: 'Mon film', size: 64, color: '#ffffff' } } as Layer,
    note: { type: 'text', name: 'Note', in: 1, out: 4, transform: { position: [640, 650] }, props: { text: 'Une note', size: 32, color: '#ffffff' } } as Layer,
    box: { type: 'shape.rect', name: 'Box', out: 1.5, transform: { position: [100, 100] }, props: { size: [100, 100], fill: '#333333' } } as Layer,
  } } },
} as unknown as TrammeDoc);
const after = (text: string, selection: string[] = []) => { const d = film(), r = plainCommand(text, d, 'main', selection); return r ? applyOps(d, r.ops).doc.compositions.main : null; };

/** each sentence and what it must leave in the composition */
const SENTENCES: [string, (c: any) => boolean][] = [
  // French
  ['titre au centre', (c) => c.layers.title.transform.position.join() === '640,360'],
  ['Mets le titre au centre.', (c) => c.layers.title.transform.position.join() === '640,360'],
  ['place le titre au milieu', (c) => c.layers.title.transform.position.join() === '640,360'],
  ['centre le titre', (c) => c.layers.title.transform.position.join() === '640,360'],
  ['titre en haut', (c) => c.layers.title.transform.position[1] < 200],
  ['mets le titre en bas', (c) => c.layers.title.transform.position[1] > 500],
  ['le titre à gauche', (c) => c.layers.title.transform.position[0] < 300],
  ['titre à droite', (c) => c.layers.title.transform.position[0] > 900],
  ['coupe les 2 premières secondes', (c) => c.duration === 4 && c.layers.note.in === 0 && !c.layers.box],
  ['enlève les deux premières secondes', (c) => c.duration === 4],
  ['coupe la première seconde', (c) => c.duration === 5],
  ['coupe les 2 dernières secondes', (c) => c.duration === 4],
  ['fond bleu nuit', (c) => c.background === '#0b1a3a'],
  ['mets le fond en noir', (c) => c.background === '#000000'],
  ['change le fond en vert', (c) => c.background === '#2bb673'],
  ['fond blanc', (c) => c.background === '#ffffff'],
  ['ajoute un fondu', (c) => JSON.stringify(c.layers.title.transform.opacity).includes('$k')],
  ['ajoute un fondu au début', (c) => c.layers.title.transform.opacity.$k.length === 2 && c.layers.title.transform.opacity.$k[0].v === 0],
  ['mets un fondu à la fin', (c) => c.layers.title.transform.opacity.$k.at(-1).v === 0 && c.layers.title.transform.opacity.$k.length === 2],
  ['fais durer le film 10 secondes', (c) => c.duration === 10],
  ['durée de 8 secondes', (c) => c.duration === 8],
  ['10 s', (c) => c.duration === 10],
  ['ajoute un titre « Bonjour »', (c) => c.layers.title2?.props.text === 'Bonjour'],
  ['écris un texte "Bienvenue"', (c) => c.layers.title2?.props.text === 'Bienvenue'],
  ['change le titre en « Salut »', (c) => c.layers.title.props.text === 'Salut'],
  ['mets le titre en rouge', (c) => c.layers.title.props.color === '#e5383b'],
  ['le titre en jaune', (c) => c.layers.title.props.color === '#ffd23f'],
  ['rends le titre plus grand', (c) => c.layers.title.props.size === 80],
  ['agrandis le titre', (c) => c.layers.title.props.size === 80],
  ['réduis le titre', (c) => c.layers.title.props.size === 51],
  // English
  ['title in the center', (c) => c.layers.title.transform.position.join() === '640,360'],
  ['center the title', (c) => c.layers.title.transform.position.join() === '640,360'],
  ['put the title in the middle', (c) => c.layers.title.transform.position.join() === '640,360'],
  ['move the title to the top', (c) => c.layers.title.transform.position[1] < 200],
  ['title at the bottom', (c) => c.layers.title.transform.position[1] > 500],
  ['title left', (c) => c.layers.title.transform.position[0] < 300],
  ['move the title to the right', (c) => c.layers.title.transform.position[0] > 900],
  ['cut the first 2 seconds', (c) => c.duration === 4 && c.layers.note.in === 0],
  ['trim the first two seconds', (c) => c.duration === 4],
  ['trim 2 s from the start', (c) => c.duration === 4],
  ['cut the last 2 seconds', (c) => c.duration === 4],
  ['background navy', (c) => c.background === '#0b1a3a'],
  ['make the background black', (c) => c.background === '#000000'],
  ['set the background to blue', (c) => c.background === '#2f6bff'],
  ['background midnight blue', (c) => c.background === '#0b1a3a'],
  ['add a fade', (c) => JSON.stringify(c.layers.title.transform.opacity).includes('$k')],
  ['add a fade in', (c) => c.layers.title.transform.opacity.$k[0].v === 0 && c.layers.title.transform.opacity.$k.length === 2],
  ['add a fade out', (c) => c.layers.title.transform.opacity.$k.at(-1).v === 0],
  ['make it 10 seconds long', (c) => c.duration === 10],
  ['duration 12 seconds', (c) => c.duration === 12],
  ['add a title "Hello"', (c) => c.layers.title2?.props.text === 'Hello'],
  ['write a text "Welcome"', (c) => c.layers.title2?.props.text === 'Welcome'],
  ['change the title to "Hi"', (c) => c.layers.title.props.text === 'Hi'],
  ['make the title red', (c) => c.layers.title.props.color === '#e5383b'],
  ['the title in green', (c) => c.layers.title.props.color === '#2bb673'],
  ['make the title bigger', (c) => c.layers.title.props.size === 80],
  ['make the title smaller', (c) => c.layers.title.props.size === 51],
  ['please center the title', (c) => c.layers.title.transform.position.join() === '640,360'],
  ['make it half transparent', (c) => c.layers.title.transform.opacity === 0.5],
  ['background white, please', (c) => c.background === '#ffffff'],
];

describe('sixty plain commands', () => {
  it('counts sixty, thirty in each language', () => {
    expect(SENTENCES).toHaveLength(60);
  });
  for (const [text, holds] of SENTENCES) {
    it(text, () => {
      const c = after(text);
      expect(c, text).not.toBe(null);
      expect(holds(c), text).toBe(true);
    });
  }
  it('acts on the layer chosen', () => {
    expect((after('en rouge', ['note'])?.layers.note.props as { color?: string } | undefined)?.color).toBe('#e5383b');
    expect(after('supprime', ['note'])?.layers.note).toBeUndefined();
    expect(after('à moitié transparent', ['box'])?.layers.box.transform?.opacity).toBe(0.5);
  });
  it('leaves the rest to the assistant', () => {
    for (const text of ['Fais-moi une pub de 15 secondes pour une appli de sport', 'pourquoi le titre clignote ?', 'make it feel more premium', 'fond qui respire doucement', 'supprime']) expect(after(text), text).toBe(null);
  });
  it('keeps what plays where it was when the first seconds go', () => {
    const d = film();
    d.compositions.main.layers.clip = { type: 'video', in: 0.5, out: 5, props: { video: 'v', start: 0 } } as unknown as Layer;
    d.compositions.main.order.push('clip');
    const c = applyOps(d, cutStartOps(d, 'main', 2)).doc.compositions.main;
    expect([c.layers.clip.in, c.layers.clip.out, (c.layers.clip.props as { start: number }).start]).toEqual([0, 3, 1.5]);
  });
});
