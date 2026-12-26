import { describe, expect, it } from 'vitest';
import { applyOps, type Transcript, type TrammeDoc } from '@tramme/core';
import { newProject } from '@tramme/project';
import { filmTexts, findTexts, replaceTexts, textChangeOps, textsCsv, textsFromCsv } from '../src/film-texts.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
/** a film where one name appears in a title, a caption's transcript, a chart's labels and a component */
function film(): { doc: TrammeDoc; transcripts: Record<string, Transcript> } {
  const doc = newProject({ name: 'Texts', width: 1280, height: 720, fps: 30, duration: 10 }).doc;
  const c = doc.compositions.main;
  doc.assets.talk = { type: 'json', src: 'assets/transcripts/talk.json' };
  c.layers = {
    title: { type: 'text', name: 'Title', in: 1, props: { text: [{ text: 'Meet ' }, { text: 'Kofi', style: { weight: 800 } }] } },
    caps: { type: 'captions', name: 'Captions', props: { transcript: 'talk' } },
    chart: { type: 'chart.bar', name: 'Sales', in: 4, props: { values: [{ label: 'Kofi', value: 3 }, { label: 'Ama', value: 5 }] } },
    card: { type: 'comp', name: 'Card', in: 6, props: { comp: 'card' }, params: { who: 'Kofi Mensah' } },
  } as never;
  c.order = ['title', 'caps', 'chart', 'card'];
  doc.compositions.card = { name: 'card', width: 400, height: 200, fps: 30, duration: 2, order: ['n'], layers: { n: { type: 'text', props: { text: 'Kofi' } } }, params: { who: { type: 'string', targets: ['n.props.text'], default: 'Kofi' } } } as never;
  const transcripts = { talk: { version: 1, duration: 3, words: [{ w: 'Hello', s: 0, e: 0.5 }, { w: 'Kofi,', s: 0.5, e: 1 }, { w: 'welcome.', s: 1, e: 1.6 }] } as Transcript };
  return { doc, transcripts };
}

describe('every text of the film (plan I15)', () => {
  it('lists the texts of every layer, data, component and transcription, with where and when', () => {
    const { doc, transcripts } = film();
    const list = filmTexts(doc, reg, (a) => transcripts[a]);
    const kofi = findTexts(list, 'Kofi', { wholeWord: true });
    expect(kofi.map((x) => [x.layer, x.field.split(' · ')[0], x.t])).toEqual([
      ['Title', 'Text', 1], ['Captions', 'transcript', 0.5], ['Sales', 'values', 4], ['Card', 'who', 6], ['card', 'who', 0], ['n', 'Text', 0],
    ]);
  });
  it('replaces a name in a title, a caption, a chart and a component in one change, undone in one', async () => {
    const { doc, transcripts } = film();
    const list = filmTexts(doc, reg, (a) => transcripts[a]);
    const r = replaceTexts(doc, list, 'kofi', 'Kwame', { wholeWord: true }, (a) => transcripts[a]);
    expect(r.count).toBe(6);
    const written: Record<string, string> = {};
    const ops = await textChangeOps(doc, r, async (path, body) => { written[path] = await body.text(); return path; });
    const after = applyOps(doc, ops).doc;
    // the runs keep their styles
    expect(after.compositions.main.layers.title.props!.text).toEqual([{ text: 'Meet ' }, { text: 'Kwame', style: { weight: 800 } }]);
    expect((after.compositions.main.layers.chart.props as any).values[0].label).toBe('Kwame');
    expect(after.compositions.main.layers.card.params!.who).toBe('Kwame Mensah');
    expect(after.compositions.card.params!.who.default).toBe('Kwame');
    // the transcription written again, its asset pointed to the new file, its punctuation kept
    const file = after.assets.talk.src!;
    expect(file).not.toBe('assets/transcripts/talk.json');
    expect(JSON.parse(written[file]).words.map((w: { w: string }) => w.w)).toEqual(['Hello', 'Kwame,', 'welcome.']);
    // one change: undone by applying its inverse once
    const undone = applyOps(after, applyOps(doc, ops).inverse).doc;
    expect(undone).toEqual(doc);
  });
  it('finds inside words or only whole ones, in their case or any', () => {
    const { doc } = film();
    const list = filmTexts(doc, reg);
    expect(findTexts(list, 'kof').length).toBeGreaterThan(0);
    expect(findTexts(list, 'kof', { wholeWord: true })).toEqual([]);
    expect(findTexts(list, 'kofi', { matchCase: true })).toEqual([]);
  });
  it('sends the texts out as a CSV and takes the new words back', () => {
    const { doc, transcripts } = film();
    const list = filmTexts(doc, reg, (a) => transcripts[a]);
    const csv = textsCsv(list);
    expect(csv.split('\n')[0]).toBe('key,composition,layer,field,time,text,new text');
    // a translator fills the last column of two rows; a third row's text changed in the film since
    const rows = csv.trim().split('\n').map((l) => l);
    const filled = rows.map((l, i) => (i === 0 ? l : l.includes('Meet Kofi') ? `${l}Rencontrez Kofi` : l.includes('Kofi Mensah') ? l.replace('Kofi Mensah', 'Someone else') + 'X' : l)).join('\n');
    const r = textsFromCsv(doc, list, filled, (a) => transcripts[a]);
    expect(r.applied).toBe(1);
    expect(r.stale).toBe(1);
    expect(applyOps(doc, r.ops).doc.compositions.main.layers.title.props!.text).toEqual([{ text: 'Rencontrez Kofi' }]);
  });
});
