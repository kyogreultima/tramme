import { describe, expect, it } from 'vitest';
import { editRuns, isRuns, plainText, quickStyle, runsIssue, simplifyRuns, styleOf, styleRuns, textRuns, validate } from '../src/index.ts';
import { builtinRegistry } from '@tramme/nodes';
import { Evaluator, runChecks, sampleAt } from '../src/index.ts';

const RUNS = [{ text: 'Big ' }, { text: 'news', style: { weight: 800, color: '#E5402A' } }, { text: ' today', style: { size: 0.8, shift: 0.3 } }];
const doc = (text: unknown, type = 'text') => ({
  schema: 'tramme/1', meta: { title: 'runs' }, tokens: {}, assets: {}, root: 'main',
  compositions: { main: { name: 'main', width: 1280, height: 720, fps: 30, duration: 2, order: ['t'], layers: { t: { type, transform: { position: [100, 200] }, props: { text, size: 64 } } } } },
}) as never;

describe('a text in several styles (plan I3)', () => {
  it('reads either form by its words', () => {
    expect(plainText(RUNS)).toBe('Big news today');
    expect(plainText('plain')).toBe('plain');
    expect(plainText(undefined)).toBe('');
    expect(isRuns(RUNS)).toBe(true);
    expect(isRuns('x')).toBe(false);
    expect(textRuns('one')).toEqual([{ text: 'one' }]);
  });

  it('accepts runs on the text layer, refuses a bad run with where it is, and keeps other texts as strings', () => {
    const reg = builtinRegistry();
    expect(validate(doc(RUNS), reg)).toEqual([]);
    const bad = validate(doc([{ text: 'a' }, { text: 'b', style: { size: 'big' } }]), reg);
    expect(bad.map((i) => i.message).join(' ')).toMatch(/run 1: size is not a number/);
    expect(runsIssue([{ text: 'a', style: { glow: 1 } }])).toMatch(/unknown style "glow"/);
    expect(runsIssue([{ words: 'a' }])).toMatch(/run 0/);
    // a counter's values are no rich text
    const counter = { ...(doc('x', 'text.counter') as any) };
    counter.compositions.main.layers.t.props = { from: RUNS, to: '9' };
    expect(validate(counter, reg).length).toBeGreaterThan(0);
  });

  it('gives the checks the plain words of a text in runs', async () => {
    const reg = builtinRegistry(), d = doc(RUNS);
    const placed = sampleAt(new Evaluator(d, reg), 'main', 0).layers.find((p) => p.id === 't')!;
    expect(placed.text).toBe('Big news today');
    expect(placed.box!.w).toBeGreaterThan(200);
    const issues = await runChecks(d, reg);
    expect(issues.some((i) => /object Object/.test(i.message))).toBe(false);
  });

  it('turns typed marks into runs, and leaves a text with none as it is', () => {
    expect(quickStyle('A **bold** _move_ and ==this==')).toEqual([
      { text: 'A ' }, { text: 'bold', style: { weight: 700 } }, { text: ' ' }, { text: 'move', style: { italic: true } }, { text: ' and ' }, { text: 'this', style: { box: '#FFE066' } },
    ]);
    expect(quickStyle('snake_case_name stays')).toBe('snake_case_name stays');
    expect(quickStyle('no marks here')).toBe('no marks here');
    expect(quickStyle('**open only')).toBe('**open only');
    expect(simplifyRuns([{ text: 'a' }, { text: 'b' }])).toBe('ab');
  });
});

describe('editing runs (plan I3)', () => {
  const runs = [{ text: 'Big ' }, { text: 'news', style: { weight: 800 } }, { text: ' today' }];
  it('keeps the runs when words are typed, the typed ones in the style before them', () => {
    expect(editRuns(runs, 8, 8, '!')).toEqual([{ text: 'Big ' }, { text: 'news!', style: { weight: 800 } }, { text: ' today' }]);
    expect(editRuns(runs, 0, 3, 'Good')).toEqual([{ text: 'Good ' }, { text: 'news', style: { weight: 800 } }, { text: ' today' }]);
    expect(editRuns(runs, 4, 8, '')).toBe('Big  today');
    expect(editRuns('plain', 0, 0, 'A ')).toBe('A plain');
  });
  it('lays a style on a passage, takes it off, and reads what a passage shares', () => {
    const bold = styleRuns('make this bold', 5, 9, { weight: 700 });
    expect(bold).toEqual([{ text: 'make ' }, { text: 'this', style: { weight: 700 } }, { text: ' bold' }]);
    expect(styleRuns(bold, 5, 9, { weight: undefined })).toBe('make this bold');
    expect(styleRuns(bold, 0, 14, null)).toBe('make this bold');
    expect(styleOf(bold, 5, 9)).toEqual({ weight: 700 });
    expect(styleOf(bold, 3, 9)).toEqual({});
  });
});
