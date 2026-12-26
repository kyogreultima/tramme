import { describe, expect, it } from 'vitest';
import { applyOps, Evaluator } from '@tramme/core';
import { newProject } from '@tramme/project';
import { freeVariableName, variableName, variableRows, variablesOps } from '../src/variables.ts';
import { editorRegistry } from '../src/vocabulary.ts';

describe('the project\'s variables (plan I13)', () => {
  it('writes rows back as one operation, a sample only where there is one', () => {
    let doc = newProject({ name: 'V', width: 640, height: 360, fps: 30, duration: 4 }).doc;
    expect(variableRows(doc)).toEqual([]);
    expect(freeVariableName(doc)).toBe('value');
    doc = applyOps(doc, variablesOps(doc, [{ name: 'prix', value: '12', sample: '' }, { name: 'invité', value: '', sample: 'Ada' }, { name: 'prix', value: 'x', sample: '' }])).doc;
    expect(doc.meta.variables).toEqual({ prix: '12', invité: { sample: 'Ada' } });
    expect(variableRows(doc)).toEqual([{ name: 'prix', value: '12', sample: '' }, { name: 'invité', value: '', sample: 'Ada' }]);
    expect(freeVariableName(doc, 'prix')).toBe('prix-2');
    expect(variableName(' prix {{total}} ')).toBe('prix_total');
    // the sample reads in a text until the value comes
    doc.compositions.main.layers.t = { type: 'text', props: { text: 'Bonjour {{invité}}' } } as never;
    doc.compositions.main.order.push('t');
    expect(new Evaluator(doc, editorRegistry()).frame(0).layers.at(-1)!.props.text).toBe('Bonjour Ada');
    doc = applyOps(doc, variablesOps(doc, [])).doc;
    expect(doc.meta.variables).toBeUndefined();
  });
});
