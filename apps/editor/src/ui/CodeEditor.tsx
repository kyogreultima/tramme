// The GLSL code editor (plan H15.2), the same for an effect written by hand and for a shader layer: the code in
// colour under a plain text area that takes the typing, the line a compile error names marked with its message,
// and examples to start from. The code is committed when the field is left, or with Ctrl+Enter.

import { useRef, useState } from 'preact/hooks';
import { glslError, glslTokens, type GlslToken } from '../glsl.ts';
import { t, tr } from '../i18n/index.ts';
import { Select } from './controls.tsx';

/** one line of coloured pieces (a piece across lines cut at each line) */
function lines(tokens: GlslToken[]): GlslToken[][] {
  const out: GlslToken[][] = [[]];
  for (const tok of tokens) tok.text.split('\n').forEach((part, i) => { if (i > 0) out.push([]); if (part) out[out.length - 1].push({ kind: tok.kind, text: part }); });
  return out;
}

export function CodeEditor({ value, onCommit, error, examples }: { value: string; onCommit: (v: string) => void; error?: string | null; examples?: { title: string; code: string }[] }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? value;
  const pre = useRef<HTMLPreElement>(null);
  const done = () => { if (text !== null && text !== value) onCommit(text); setText(null); };
  // an error is read for the code as committed: while it is being edited, the line may have moved
  const bad = text === null ? glslError(error) : null;
  const rows = Math.min(24, Math.max(4, shown.split('\n').length + 1));
  return (
    <div class="code-editor">
      {examples?.length ? (
        <div class="code-examples">
          <Select value="" title={t('glsl.examples')} options={[['', t('glsl.examples')], ...examples.map((x, i) => [String(i), tr(x.title)] as [string, string])]} onChange={(v) => { if (v !== '') { setText(null); onCommit(examples[Number(v)].code); } }} />
        </div>
      ) : null}
      <div class={`code-field${bad ? ' has-error' : ''}`} style={{ '--rows': rows } as Record<string, number>}>
        <pre ref={pre} class="code-colours" aria-hidden="true">{lines(glslTokens(shown)).map((line, i) => (
          <div key={i} class={`code-line${bad?.line === i + 1 ? ' bad' : ''}`}>{line.length ? line.map((tok, j) => tok.kind === 'plain' ? tok.text : <span key={j} class={`tok-${tok.kind}`}>{tok.text}</span>) : '\u200b'}</div>
        ))}</pre>
        <textarea value={shown} spellcheck={false} rows={rows} aria-label={t('glsl.code')} aria-invalid={bad ? true : undefined}
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} onBlur={done}
          onScroll={(e) => { if (pre.current) { pre.current.scrollTop = (e.target as HTMLTextAreaElement).scrollTop; pre.current.scrollLeft = (e.target as HTMLTextAreaElement).scrollLeft; } }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); done(); (e.target as HTMLElement).blur(); }
            if (e.key === 'Escape') { setText(null); (e.target as HTMLElement).blur(); }
            if (e.key === 'Tab') { e.preventDefault(); const el = e.target as HTMLTextAreaElement; el.setRangeText('  ', el.selectionStart, el.selectionEnd, 'end'); setText(el.value); }
          }} />
      </div>
      {bad && <div class="prop-note err" role="alert">{t('glsl.errorAt', { line: bad.line, message: bad.message })}</div>}
    </div>
  );
}
