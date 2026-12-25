// Ten turns of the assistant written as a model makes them (plan E16): what the person asks, then the
// tools called one after another, each input written from what the tools before it answered. Their
// answers and the proposal they end on are recorded in apps/editor/test/turns/<name>.json by
// `TRAMME_TURNS_ACCEPT=1 pnpm vitest run apps/editor/test/assistant-replay.test.ts`; the test plays
// them again and compares. Real turns (scripts/assistant/record-turn.ts) sit beside them.

export interface Scripted { name: string; prompt: string; size: [number, number]; duration: number; calls: { tool: string; input: Record<string, unknown> }[] }

const box = (id: string, extra: Record<string, unknown> = {}) => ({ op: 'add', path: `/compositions/main/layers/${id}`, value: { type: 'shape.rect', name: id, props: { size: [400, 120], fill: '#2EC4B6', ...extra } } });
const front = (id: string) => ({ op: 'add', path: '/compositions/main/order/-', value: id });

export const SCRIPTED: Scripted[] = [
  { name: 'title', prompt: 'Ajoute un titre « Lancement » au début', size: [1920, 1080], duration: 6, calls: [
    { tool: 'get_document', input: {} },
    { tool: 'apply_template', input: { template: 'title', at: 0.5, text: 'Lancement', subtitle: 'Le 12 mars' } },
    { tool: 'evaluate', input: { address: 'title.transform.opacity', t: 1.5 } },
  ] },
  { name: 'background', prompt: 'Un fond bleu nuit derrière tout', size: [1920, 1080], duration: 6, calls: [
    { tool: 'list_nodes', input: { types: ['shape.rect'] } },
    { tool: 'propose_changes', input: { label: 'Fond bleu nuit', ops: [{ op: 'add', path: '/compositions/main/layers/bg', value: { type: 'shape.rect', name: 'Fond', props: { size: [1920, 1080], fill: '#0B1B3A' } } }, { op: 'add', path: '/compositions/main/order/0', value: 'bg' }] } },
  ] },
  { name: 'lower-third', prompt: 'Le nom de l\'intervenante en bas, Awa Diallo, directrice', size: [1920, 1080], duration: 8, calls: [
    { tool: 'read_guide', input: { name: 'speaking' } },
    { tool: 'apply_template', input: { template: 'lower-third', at: 1, text: 'Awa Diallo', subtitle: 'Directrice' } },
  ] },
  { name: 'recolour', prompt: 'Mets le bandeau en orange', size: [1280, 720], duration: 5, calls: [
    { tool: 'propose_changes', input: { label: 'Bandeau', ops: [box('band'), front('band')] } },
    { tool: 'get_document', input: { path: '/compositions/main/layers/band/props' } },
    { tool: 'propose_changes', input: { label: 'Bandeau orange', ops: [{ op: 'replace', path: '/compositions/main/layers/band/props/fill', value: '#F59E0B' }] } },
  ] },
  { name: 'countdown', prompt: 'Un compte à rebours de 10 à 0', size: [1080, 1920], duration: 10, calls: [
    { tool: 'list_nodes', input: { query: 'counter' } },
    { tool: 'list_nodes', input: { types: ['text.counter'] } },
    // the first try gives numbers where the counter takes words; the tools say so and the second is right
    { tool: 'propose_changes', input: { label: 'Compte à rebours', ops: [{ op: 'add', path: '/compositions/main/layers/count', value: { type: 'text.counter', name: 'Compte', props: { from: 10, to: 0, size: 300 } } }, front('count')] } },
    { tool: 'propose_changes', input: { label: 'Compte à rebours', ops: [{ op: 'add', path: '/compositions/main/layers/count', value: { type: 'text.counter', name: 'Compte', props: { from: '10', to: '00', direction: 'down', size: 300, progress: { $k: [{ t: 0, v: 0 }, { t: 10, v: 1 }] } } } }, front('count')] } },
  ] },
  { name: 'particles', prompt: 'Des étincelles derrière le titre', size: [1920, 1080], duration: 6, calls: [
    { tool: 'apply_template', input: { template: 'title', at: 0.5, text: 'Étincelles' } },
    { tool: 'list_nodes', input: { query: 'particles sparks' } },
    { tool: 'propose_changes', input: { label: 'Étincelles', ops: [{ op: 'add', path: '/compositions/main/layers/sparks', value: { type: 'particles', name: 'Étincelles' } }, { op: 'add', path: '/compositions/main/order/0', value: 'sparks' }] } },
  ] },
  { name: 'shorter', prompt: 'Raccourcis le film à 4 secondes', size: [1920, 1080], duration: 8, calls: [
    { tool: 'get_document', input: { path: '/compositions/main/duration' } },
    { tool: 'propose_changes', input: { label: 'Film de 4 s', ops: [{ op: 'replace', path: '/compositions/main/duration', value: 4 }] } },
  ] },
  { name: 'start-over', prompt: 'Non, plutôt un cercle, et recommence', size: [1280, 720], duration: 4, calls: [
    { tool: 'propose_changes', input: { label: 'Carré', ops: [box('square'), front('square')] } },
    { tool: 'discard_proposal', input: {} },
    { tool: 'propose_changes', input: { label: 'Cercle', ops: [{ op: 'add', path: '/compositions/main/layers/dot', value: { type: 'shape.ellipse', name: 'Cercle', props: { size: [300, 300], fill: '#FF4F79' } } }, front('dot')] } },
  ] },
  { name: 'keyword', prompt: 'Fais ressortir le mot « Gratuit » à 2 s', size: [1080, 1920], duration: 6, calls: [
    { tool: 'apply_template', input: { template: 'keyword', at: 2, text: 'Gratuit' } },
    { tool: 'evaluate', input: { address: 'keyword.transform.scale', t: 2.3 } },
  ] },
  { name: 'mistakes', prompt: 'Ajoute un texte qui bouge', size: [1280, 720], duration: 4, calls: [
    // a model's first try that the tools refuse, then the right one
    { tool: 'propose_changes', input: { label: 'Texte', ops: [{ op: 'add', path: '/compositions/main/layers/words', value: { type: 'text', props: { text: 'Bonjour', size: 'big' } } }, front('words')] } },
    { tool: 'evaluate', input: { address: 'nothing.transform.position', t: 1 } },
    { tool: 'propose_changes', input: { label: 'Texte', ops: [{ op: 'add', path: '/compositions/main/layers/words', value: { type: 'text', props: { text: 'Bonjour', size: 96 }, transform: { position: { $k: [{ t: 0, v: [200, 360] }, { t: 2, v: [1080, 360] }] } } } }, front('words')] } },
  ] },
];
