// A page with the inspector's JSON editors at a phone's width (plan C8), for render-json-editor-narrow.test.ts.
import { h, render } from 'preact';
import '../../../../apps/editor/src/theme/tokens.css';
import '../../../../apps/editor/src/theme/base.css';
import '../../../../apps/editor/src/theme/components.css';
import '../../../../apps/editor/src/screens/atelier.css';
import { JsonEditor } from '../../../../apps/editor/src/ui/JsonEditor.tsx';

const tokens = { accent: { type: 'color', value: '#2EC4B6' }, text: { type: 'color', value: '#F4F5F7' } } as never;
const cases: [string, unknown, Record<string, unknown>][] = [
  ['table', [{ avatar: 'AB', name: 'Ada Lovelace', value: '12 400', sub: 'London' }, { avatar: 'GH', name: 'Grace Hopper', value: '9 100', sub: 'Arlington' }], {}],
  ['rig', { segments: [{ id: 'torso', parent: null, length: 64, angle: 0, thickness: 8, color: '#0d99ff' }, { id: 'head', parent: 'torso', length: 44, angle: 0, thickness: 5, kind: 'circle', color: '#0d99ff' }] }, {}],
  ['race', [{ period: '2020', values: { Lisbon: 3, Porto: 2 } }, { period: '2021', values: { Lisbon: 4, Porto: 5 } }], {}],
  ['colours', ['#E5402A', '#2EC4B6', '@accent'], {}],
  ['size', [100, 120, 80], { default: [100, 100, 100] }],
  ['bodies', [{ kind: 'box', x: 100, y: 200, w: 80, h: 40, angle: 12, static: false, restitution: 0.4 }], {}],
];
render(h('div', { class: 'inspector', style: { width: '360px', boxSizing: 'border-box', padding: '0 10px' } },
  cases.map(([id, value, def]) => h('div', { id, class: 'prop-case', style: { margin: '12px 0' } }, h(JsonEditor, { def, value, tokens, onCommit: () => {} })))), document.body);
(window as any).READY = true;
