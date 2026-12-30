// Inspector generated from the node schemas: one row per property, a field
// by type, and the property's state (static, keyframes, expression, link)
// shown by colour and switched from its menu.

import { effectHelpOnHover, propHelpOnHover } from './HelpCard.tsx';
import { rateOptions } from '../rates.ts';
import { TEXT_ANIMATION_NAMES } from '../text-animation-names.ts';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { applyOps, BLEND_MODES, CAMERA_SCHEMA, type ColorSpace, curveTable, docLanguage, docTypography, type EvaluatedLayer, Evaluator, fitContentOps, getAt, IMAGE_FITS, MASK_SCHEMA, MOTION_BLUR_SCHEMA, type Op, type Paint, paintColors, type PathValue, PATTERN_REPEATS, pointer, type Prop, type PropDef, propKind, propPath, type PropSchema, rateLabel, sheetIssues, SOUND_MIX_SCHEMA, staticValue, takesPathMods, type Token, type TrammeDoc, TRANSFORM_SCHEMA, typesetValue, type Vec2 } from '@tramme/core';
import { comp, commit, draft, cancelDraft, S, viewDoc, select, toast, uiTime } from '../state.ts';
import { decomposeOps, defaultLayout, REPEAT_LAYOUTS, type RepeatLayout } from '../repeater.ts';
import { assetData, previewReady } from '../preview.ts';
import { readyRenderer } from '../render-message.ts';
import { sandboxedDoc } from '../installed.ts';
import { pluginHost } from '../plugins/index.ts';
import { ensureDeclared, ensureSandboxDoc, moduleItemsOf } from '../plugins/sandbox-draw.ts';
import { fileProject, sameFileProject } from '../files.ts';
import { prefs } from '../settings.ts';
import { lockOps, layerLocked } from '../layer-ops.ts';
import { layerName } from '../model.ts';
import { isCorner, pickedVertices, placeVertex, toggleSmooth } from '../vertices.ts';
import { paintEdit } from '../paint-handles.ts';
import { GRADIENT_PRESETS, presetPaint } from '../gradient-presets.ts';
import { bakeOps, linkAddresses, addressType } from '../expressions.ts';
import { ExprEditor, setWireType, startWire } from './ExprEditor.tsx';
import { addModifierOps, editAtOps, layerPropPointer, fixedOps, joinOps, separateOps, folderOf, imagesIn, keyAtOps, keyIndexAt, keysOf, removeKeyOps, removeModifierOps, setAtOps, snap, freshId, cutEndOps, fmtSeconds } from '../model.ts';
import { addressDef, componentOf, detachPlan, modsOf, modifierParams, paramDef, reactSignal, sceneParamDef, sceneParams, type ReactShape } from '@tramme/core';
import { SceneSchema } from '@tramme/project';
import { readProjectText } from '../plugins/read-project-text.ts';
import { sceneSyncOps } from '../scene-tools.ts';
import { followTrackOps, tracksOf } from '../masks.ts';
import { pickColor } from '../dropper.ts';
import { SceneCode, sceneFolder } from './SceneCode.tsx';
import { TimeVolumeView, type VolumeRows } from './TimeVolume.tsx';
import { CodeEditor } from './CodeEditor.tsx';
import { RichTextField } from './RichTextField.tsx';
import { FontField } from './FontField.tsx';
import { effectAdvice } from '../effect-advice.ts';
import { GLSL_EXAMPLES } from '../glsl.ts';
import { distributionVolume, modifierVolume } from '../field-volume.ts';
import { ColorField, fmtNum, NumberField, openMenu, Popover, resolveColor, scrub, Select, Seg, TextInput, Toggle, type MenuItem } from './controls.tsx';
import { worldBox } from './geometry.ts';
import { colourUnder } from '../colours.ts';
import { applyEdit, common, parseEdit, sharedSchema } from '../multi-edit.ts';
import { JsonEditor } from './JsonEditor.tsx';
import { AnimationRows } from './AnimationSection.tsx';
import { LookRows, lookRows } from './LookSection.tsx';
import { EqPanel } from './EqPanel.tsx';
import { DynamicsPanel } from './DynamicsPanel.tsx';
import { VoiceStudio } from './VoiceStudio.tsx';
import { VoiceTakes } from './RecordSetup.tsx';
import { VariablesRows } from './VariablesSection.tsx';
import { VersionsRows } from './VersionsSection.tsx';
import { CaptionStyleRows } from './CaptionStyleSection.tsx';
import { layoutGridOps } from '../guides.ts';
import { Icon, kindColor, kindIcon } from './icons.tsx';
import { mediaOf, transcribe, TranscribeButton } from './Transcribe.tsx';
import { transcribing, transcriptIdOf } from '../speech.ts';
import { m, t, tr } from '../i18n/index.ts';
import { projectAssetUrl } from '../project-asset-url.ts';
import { addedProps, copiedEffect, measureMotion } from '../effect-add.ts';

/** a setting's step: its own, else a whole unit for pixels and degrees, else a hundredth (plan K15) */
const stepOf = (def: PropDef) => def.step ?? (def.unit === 'px' || def.unit === 'deg' ? 1 : 0.01);
const UNIT: Record<string, string> = { px: 'px', deg: '°', '%': '%', em: 'em', s: 's', x: '×', dB: 'dB' };

interface Ctx {
  doc: TrammeDoc;
  compId: string;
  t: number;
  fps: number;
  ev: Evaluator;
  tokens: Record<string, Token>;
  isolated: boolean;
}

function evalSafe(ev: Evaluator, address: string, t: number, compId: string): { v?: unknown; error?: string } {
  try { return { v: ev.value(address, t, compId) }; } catch (e) { return { error: (e as Error).message }; }
}

// ── one property row ─────────────────────────────────────────
function PropRow({ ctx, label, def, path, address }: { ctx: Ctx; label: string; def: PropDef; path: string; address: string }) {
  const raw = getAt(ctx.doc, path) as Prop | undefined;
  const kind = raw === undefined ? 'static' : propKind(raw);
  const keys = keysOf(raw);
  const local = evalSafe(ctx.ev, address, ctx.t, ctx.compId);
  const needsRemote = ctx.isolated && !!local.error, ready = previewReady.value;
  const projectId = S.project.value?.id, docUrl = S.docUrl.value;
  const [remote, setRemote] = useState<{ doc: TrammeDoc; projectId: string; docUrl: string; compId: string; t: number; address: string; result: { v?: unknown; error?: string } } | null>(null);
  useEffect(() => {
    // the preview still loading: the value waits for it (ready changes), shown pending meanwhile
    if (!needsRemote || !ready) return;
    let live = true;
    const doc = ctx.doc, compId = ctx.compId, time = ctx.t;
    const project = fileProject();
    const timer = setTimeout(() => { void (async () => {
      try {
        const renderer = readyRenderer();
        const base = new URL(project.docUrl, location.href).href;
        const host = pluginHost(base);
        await ensureDeclared(host, moduleItemsOf(doc, base));
        if (!live || !sameFileProject(project)) return;
        ensureSandboxDoc(host, { doc, docUrl: base, loaded: (id) => { try { return renderer.assets.get(id); } catch { return null; } } });
        const v = await host.evaluateValue(address, time, compId);
        if (live && sameFileProject(project)) setRemote({ doc, projectId: project.id, docUrl: project.docUrl, compId, t: time, address, result: { v } });
      } catch (e) {
        if (live && sameFileProject(project)) setRemote({ doc, projectId: project.id, docUrl: project.docUrl, compId, t: time, address, result: { error: (e as Error).message } });
      }
    })(); }, 40);
    return () => { live = false; clearTimeout(timer); };
  }, [ctx.doc, ctx.compId, ctx.t, address, needsRemote, ready, projectId, docUrl]);
  const current = remote?.doc === ctx.doc && remote.projectId === projectId && remote.docUrl === docUrl && remote.compId === ctx.compId && remote.t === ctx.t && remote.address === address;
  const pendingValue = needsRemote && !current;
  const { v, error } = current ? remote.result : needsRemote ? { v: undefined } : local;
  const value = v === undefined ? def.default : v;
  const here = keyIndexAt(keys, ctx.t, ctx.fps);
  const tKey = snap(ctx.t, ctx.fps);
  const animatable = def.animatable !== false;

  const live = (x: unknown) => { if (!pendingValue) draft(editAtOps(ctx.doc, path, x, ctx.t, ctx.fps)); };
  const set = (x: unknown) => { if (!pendingValue) commit(`${label}`, editAtOps(ctx.doc, path, x, ctx.t, ctx.fps)); };
  const setRaw = (p: Prop | undefined, what: string) =>
    commit(what, p === undefined ? (raw === undefined ? [] : [{ op: 'remove', path }]) : setAtOps(ctx.doc, path, p));

  const toggleKey = () => {
    if (pendingValue) return;
    // axes moving on their own (plan L13): a key on each axis here, or both taken away
    if (kind === 'split') {
      const at = [0, 1].map((i) => { const ap = `${path}/$xy/${i}`, ak = keysOf(getAt(ctx.doc, ap) as Prop | undefined); return { ap, ak, i: keyIndexAt(ak, ctx.t, ctx.fps) }; });
      const both = at.every((x) => x.i >= 0);
      commit(both ? t('inspector.deleteTheKeyframeOf', { name: label }) : t('inspector.keyframeOfName', { name: label }), at.flatMap(({ ap, ak, i }, n) =>
        both ? removeKeyOps(ctx.doc, ap, i) : ak ? (i >= 0 ? [] : keyAtOps(ctx.doc, ap, tKey, (value as number[])[n], ctx.fps)) : setAtOps(ctx.doc, ap, { $k: [{ t: tKey, v: (value as number[])[n] }] })));
      return;
    }
    if (!keys) commit(t('inspector.animateName', { name: label }), setAtOps(ctx.doc, path, { $k: [{ t: tKey, v: value }] }));
    else if (here >= 0) commit(t('inspector.deleteTheKeyframeOf', { name: label }), removeKeyOps(ctx.doc, path, here));
    else commit(t('inspector.keyframeOfName', { name: label }), keyAtOps(ctx.doc, path, tKey, value, ctx.fps));
  };

  // the layer and the name of the property, when it is one of a layer's (an expression can be turned into keys there)
  const own = (() => { const i = address.indexOf('.'); if (i <= 0 || address.startsWith('$')) return null; const o: [string, string] = [address.slice(0, i), address.slice(i + 1)]; return propPath(ctx.compId, o[0], o[1]) === path ? o : null; })();
  const hasExprHere = kind === 'expression' || (kind === 'keyframes' && (raw as { $expr?: string }).$expr !== undefined);
  const menu = (e: MouseEvent) => {
    if (pendingValue) return;
    const items: MenuItem[] = [];
    if (animatable) {
      if (keys) {
        const prev = [...keys].reverse().find((k) => k.t < ctx.t - 0.5 / ctx.fps);
        const next = keys.find((k) => k.t > ctx.t + 0.5 / ctx.fps);
        items.push({ label: t('inspector.previousKeyframe'), icon: 'prev', disabled: !prev, onClick: () => { S.time.value = prev!.t; } });
        items.push({ label: t('inspector.nextKeyframe'), icon: 'next', disabled: !next, onClick: () => { S.time.value = next!.t; } });
        items.push('sep');
      }
      items.push({ section: t('inspector.value') });
      items.push({ label: t('inspector.static'), icon: kind === 'static' ? 'check' : undefined, onClick: () => commit(t('inspector.nameStaticValue', { name: label }), fixedOps(ctx.doc, path, value)) });
      items.push({ label: t('inspector.animatedKeyframeHere'), icon: kind === 'keyframes' ? 'check' : 'diamond', onClick: () => kind !== 'keyframes' && setRaw({ $k: [{ t: tKey, v: value }] }, t('inspector.animateName', { name: label })) });
      items.push({ label: kind === 'keyframes' && (raw as any).$expr ? t('inspector.removeExpression') : t('inspector.expression'), icon: kind === 'expression' ? 'check' : 'fx', onClick: () => {
        if (kind === 'keyframes') { const { $expr, ...rest } = raw as any; setRaw($expr === undefined ? { ...rest, $expr: 'value' } : rest, t('inspector.expressionOnName', { name: label })); }
        else if (kind !== 'expression') setRaw({ $expr: JSON.stringify(value) }, t('inspector.expressionOnName', { name: label }));
      } });
      items.push({ label: t('inspector.linkToAnotherProperty'), icon: kind === 'link' ? 'check' : 'link', onClick: () => kind !== 'link' && setRaw({ $link: '' } as Prop, t('inspector.linkName', { name: label })) });
      // a wire drawn to another property, in the inspector or the timeline (plan L16)
      items.push({ label: t('expr.wire'), icon: 'link', onClick: () => {
        const r = rowRef.current?.getBoundingClientRect();
        startWire({ path, type: def.type, self: address, from: r ? { x: r.right - 8, y: r.top + r.height / 2 } : { x: e.clientX, y: e.clientY }, onLink: (to) => setRaw({ $link: to } as Prop, t('inspector.linkOfName', { name: label })) });
      } });
      if (own && (kind === 'link' || hasExprHere)) items.push({ label: t('expr.bake'), icon: 'diamond', disabled: !!error, onClick: () => { const ops = bakeOps(ctx.doc, S.registry.peek(), ctx.compId, own[0], own[1]); if (ops.length) commit(t('expr.bakeOfName', { name: label }), ops); } });
      if (def.type === 'number' || def.type === 'vec2') {
        items.push('sep', { section: t('inspector.addAModifier') });
        for (const mod of S.registry.value.listModifiers().filter((m) => !m.writtenBy)) {
          items.push({ label: tr(mod.title), icon: 'wand', hint: mod.type, onClick: () => commit(t('inspector.modifierOnName', { modifier: tr(mod.title), name: label }), addModifierOps(ctx.doc, path, { type: mod.type }, value)) });
        }
      }
      items.push('sep');
    }
    // a point: its two axes on their own curves, or one curve again (plan L13)
    if (def.type === 'vec2' && animatable) {
      if (kind === 'split') items.push({ label: t('axes.join'), icon: 'link', disabled: !joinOps(ctx.doc, path, ctx.fps).length, onClick: () => commit(t('axes.join'), joinOps(ctx.doc, path, ctx.fps)) });
      else items.push({ label: t('axes.separate'), icon: 'distributeH', disabled: kind !== 'static' && kind !== 'keyframes', onClick: () => commit(t('axes.separate'), separateOps(ctx.doc, path, ctx.fps)) });
      items.push('sep');
    }
    items.push({ label: t('inspector.defaultValue'), icon: 'undo', disabled: raw === undefined, onClick: () => setRaw(undefined, t('inspector.nameDefault', { name: label })) });
    // any property of a composition can become one of its parameters: the composition is then a component
    if (!address.startsWith('$') && !address.includes('.params.')) {
      const c = ctx.doc.compositions[ctx.compId], exposed = Object.entries(c.params ?? {}).find(([, p]) => p.targets.includes(address));
      items.push('sep', exposed
        ? { label: t('inspector.removeParameter'), icon: 'x', hint: exposed[0], onClick: () => commit(t('inspector.removeParameter'), unexposeOps(ctx, exposed[0])) }
        : { label: t('inspector.exposeAsParameter'), icon: 'sliders', onClick: () => commit(t('inspector.exposeName', { name: label }), exposeOps(ctx, address, def)) });
    }
    openMenu(e, items);
  };

  const hasExpr = kind === 'expression' || (kind === 'keyframes' && (raw as { $expr?: string }).$expr !== undefined);
  const splitKeyed = kind === 'split' && (raw as { $xy: Prop[] }).$xy.some((a) => keysOf(a));
  const cls = hasExpr ? ' expr' : kind === 'keyframes' || splitKeyed ? ' keyed' : kind === 'link' ? ' linked' : '';
  const editable = kind === 'static' || kind === 'keyframes' || kind === 'split';
  const scrubLabel = def.type === 'number' && editable;
  // the viewport's « Choose » button leads here: the row brought into view, its control focused (plan C6)
  const rowRef = useRef<HTMLDivElement>(null), wanted = S.focusProp.value === address;
  useEffect(() => {
    if (!wanted || !rowRef.current) return;
    rowRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    rowRef.current.querySelector<HTMLElement>('.pvalue button, .pvalue select, .pvalue input')?.focus({ preventScroll: true });
    rowRef.current.classList.add('flash');
    S.focusProp.value = null;
  }, [wanted]);

  return (
    <div class={`prop${cls}`} ref={rowRef} data-link-address={address.startsWith('$') ? undefined : address} data-link-type={def.type}>
      {animatable ? (
        <button class={`kbtn${keys ? ' has' : ''}${here >= 0 ? ' here' : ''}`} disabled={pendingValue} title={keys ? (here >= 0 ? t('common.deleteKeyframe') : t('inspector.addAKeyframeHere')) : t('inspector.animate')} onClick={toggleKey}>
          <svg viewBox="0 0 10 10"><path d="M5 .8 9.2 5 5 9.2.8 5z" fill={keys ? 'none' : 'none'} stroke="currentColor" stroke-width="1.3" /></svg>
        </button>
      ) : <span />}
      <span class={`plabel${scrubLabel ? '' : ' static'}`} {...propHelpOnHover(ctx.doc, path, path.split('/').pop() ?? '', def, label)}
        // its name dragged changes a number (Shift ×10, Alt ×0.1); a double click puts its default back (plan K15)
        onPointerDown={scrubLabel ? (e) => { if (e.button !== 0 || pendingValue) return; e.preventDefault(); scrub(e, Number(value), stepOf(def), live, (v) => { if (v === null) cancelDraft(); else set(v); }, (v) => Math.min(def.max ?? Infinity, Math.max(def.min ?? -Infinity, v))); } : undefined}
        onDblClick={editable && (typeof def.default === 'number' || Array.isArray(def.default)) ? () => set(structuredClone(def.default)) : undefined}>{label}</span>
      <div class="pvalue">
        {editable
          // a colour linked to a token shows the link (plan J14.2): the picker says so and unlinks it
          ? <Field def={def} value={typeof raw === 'string' && raw.startsWith('@') && (def.type === 'color' || def.type === 'paint') ? raw : value} ctx={ctx} label={label} address={address} onDraft={live} onCommit={set} onPick={def.type === 'color' ? async () => {
            // an effect's colour is picked with the effect off: a key picks the screen as filmed
            const fx = /^(.*\/effects\/\d+)\/props\/[^/]+$/.exec(path)?.[1];
            const hex = await pickColor(fx ? [{ op: 'add', path: `${fx}/enabled`, value: false }] : []);
            if (hex) set(hex);
          } : undefined} />
          : kind === 'expression'
            ? <span class="prop-note">{pendingValue ? '…' : short(value)}</span>
            : <span class="prop-note">{pendingValue ? '…' : short(value)}</span>}
      </div>
      <button class={`icon-btn xs more${kind !== 'static' ? ' on' : ''}`} disabled={pendingValue} title={t('inspector.options')} onClick={menu}><Icon name="more" /></button>
      {(kind === 'expression' || (kind === 'keyframes' && (raw as any).$expr !== undefined)) && (
        <div class="prop-extra">
          <ExprEditor value={(raw as any).$expr} doc={ctx.doc} compId={ctx.compId} layerId={own ? own[0] : null} type={def.type} error={error ?? null} now={pendingValue ? '…' : short(value)}
            onCommit={(src) => setRaw({ ...(raw as object), $expr: src } as Prop, t('inspector.expressionOfName', { name: label }))}
            onBake={own ? () => { const ops = bakeOps(ctx.doc, S.registry.peek(), ctx.compId, own[0], own[1]); if (ops.length) commit(t('expr.bakeOfName', { name: label }), ops); } : undefined} />
        </div>
      )}
      {kind === 'link' && (
        <div class="prop-extra">
          <LinkField ctx={ctx} def={def} value={(raw as any).$link} onCommit={(a) => setRaw({ $link: a } as Prop, t('inspector.linkOfName', { name: label }))} />
          {error ? <div class="prop-note err">{error}</div> : <div class="prop-note">= {pendingValue ? '…' : short(value)}</div>}
        </div>
      )}
      {modsOf(raw) && <ModStack ctx={ctx} path={path} raw={raw} label={label} address={address} />}
      {error && editable && <div class="prop-extra"><div class="prop-note err">{error}</div></div>}
      {!error && !pendingValue && <PropCheck ctx={ctx} path={path} value={value} />}
    </div>
  );
}

/** the operations exposing a property of the composition as a parameter (named after the property, made unique) */
function exposeOps(ctx: Ctx, address: string, def: PropDef): Op[] {
  const c = ctx.doc.compositions[ctx.compId], cp = pointer('compositions', ctx.compId, 'params');
  const base = address.split('.').pop()!.replace(/[^A-Za-z0-9_-]/g, '') || 'param';
  const name = freshId(c.params ?? {}, base);
  const p = { type: def.type, targets: [address] };
  return c.params ? [{ op: 'add', path: `${cp}/${name}`, value: p }] : [{ op: 'add', path: cp, value: { [name]: p } }];
}

/** a parameter removed from the composition, and the values its instances gave it */
function unexposeOps(ctx: Ctx, name: string): Op[] {
  const c = ctx.doc.compositions[ctx.compId];
  const ops: Op[] = Object.keys(c.params ?? {}).length > 1
    ? [{ op: 'remove', path: pointer('compositions', ctx.compId, 'params', name) }]
    : [{ op: 'remove', path: pointer('compositions', ctx.compId, 'params') }];
  for (const [cid, k] of Object.entries(ctx.doc.compositions)) {
    for (const [lid, l] of Object.entries(k.layers)) {
      if (l.type !== 'comp' || l.props?.comp !== ctx.compId) continue;
      if (l.params?.[name] !== undefined) ops.push({ op: 'remove', path: pointer('compositions', cid, 'layers', lid, 'params', name) });
      if (l.distribute?.params?.[name] !== undefined) ops.push({ op: 'remove', path: pointer('compositions', cid, 'layers', lid, 'distribute', 'params', name) });
    }
  }
  return ops;
}

/**
 * A comp layer holding a component: its parameters as properties (from the
 * component's list, like a node's schema), its overrides marked (each can be
 * removed), its distribution in a line; open the component, or detach the
 * instance into plain layers.
 */
function InstanceSection({ ctx, id }: { ctx: Ctx; id: string }) {
  const layer = ctx.doc.compositions[ctx.compId].layers[id], inner = componentOf(ctx.doc, layer);
  if (!inner) return null;
  const innerId = String(staticValue(layer.props?.comp)), lp = pointer('compositions', ctx.compId, 'layers', id);
  const params = Object.entries(inner.params ?? {}), overrides = Object.entries(layer.overrides ?? {});
  const detach = () => {
    const plan = detachPlan(ctx.doc, S.registry.peek(), ctx.compId, id);
    if ('error' in plan) toast(t('inspector.cannotDetach'));
    else commit(t('inspector.detach'), plan.ops);
  };
  const d = layer.distribute;
  return (
    <Section id="instance" title={t('inspector.instanceOf', { name: inner.name })} right={<>
      <button class="icon-btn sm" title={t('inspector.openTheComponent')} onClick={() => { S.compId.value = innerId; select([]); }}><Icon name="comp" /></button>
      {!d && <button class="icon-btn sm" title={t('inspector.detach')} onClick={detach}><Icon name="split" /></button>}
    </>}>
      {d && <div class="prop-note">{t('inspector.distribution', { n: typeof d.count === 'number' ? d.count : '…', layout: d.layout.type })}{d.time ? ` · ${t('inspector.withTimeField')}` : ''}</div>}
      {d && <RepeaterRows ctx={ctx} id={id} />}
      {d?.time && (
        <Volume read={() => distributionVolume(ctx.ev, ctx.doc, ctx.compId, id)} deps={[ctx.ev, id]} now={ctx.t}
          angle={d.time.mode === 'angle' ? d.time.angle ?? 0 : undefined}
          onAngle={(v, live) => { const ops = [{ op: 'add' as const, path: `${lp}/distribute/time/angle`, value: v }]; if (live) draft(ops); else commit(t('inspector.fieldDirection'), ops); }} />
      )}
      {params.map(([name, p]) => (
        <PropRow key={name} ctx={ctx} label={p.label || name} def={paramDef(p)} path={`${lp}/params/${name}`} address={`${id}.params.${name}`} />
      ))}
      {!params.length && <div class="prop-note">{t('inspector.noParameter')}</div>}
      {overrides.length > 0 && <div class="section-label">{t('inspector.overrides')}</div>}
      {overrides.map(([address, v]) => {
        const def = addressDef(ctx.doc, S.registry.peek(), inner, address);
        return (
          <div key={address} class="prop keyed">
            <span /><span class="plabel static mono" title={tr(def?.description)}>{address}</span>
            <div class="pvalue"><span class="prop-note">{short(staticValue(v))}</span></div>
            <button class="icon-btn xs" title={t('inspector.removeOverride')} onClick={() => commit(t('inspector.removeOverride'), [{ op: 'remove', path: Object.keys(layer.overrides!).length > 1 ? `${lp}${pointer('overrides', address)}` : `${lp}/overrides` }])}><Icon name="x" /></button>
          </div>
        );
      })}
    </Section>
  );
}

/** a setting that holds one value (no keyframes): a field of its type, written at `path` (plan J5) */
function StaticRow({ ctx, label, def, value, path, name, wrap, opsOf }: { ctx: Ctx; label: string; def: PropDef; value: unknown; path: string; name: string; wrap?: (v: unknown) => unknown; opsOf?: (v: unknown) => Op[] }) {
  const ops = (v: unknown): Op[] => (opsOf ? opsOf(v) : [{ op: 'add', path, value: wrap ? wrap(v) : v }]);
  return (
    <div class="prop" data-repeat={name} data-row={name}>
      <span /><span class="plabel static" {...propHelpOnHover(ctx.doc, path, name, def, label)}>{label}</span>
      <div class="pvalue"><Field def={def} value={value ?? def.default} ctx={ctx} label={label} onDraft={(v) => draft(ops(v))} onCommit={(v) => commit(label, ops(v))} /></div>
    </div>
  );
}

/** the chosen vertex of a path in the picture (plan J7.2): where it is, in the layer's own space, and whether it is a corner */
function VertexRows({ ctx, id }: { ctx: Ctx; id: string }) {
  const p = pickedVertices.value;
  if (!p || p.layer !== id) return null;
  let L: EvaluatedLayer;
  try { L = ctx.ev.layerAt(id, ctx.t, ctx.compId); } catch { return null; }
  const mk = /^masks\.([^.]+)\.path$/.exec(p.prop), i = p.list[p.list.length - 1];
  const pv = (mk ? L.masks?.find((x) => x.id === mk[1])?.props.path : L.props[p.prop]) as PathValue | undefined;
  if (!pv?.v?.[i]) return null;
  const path = layerPropPointer(ctx.doc, ctx.compId, id, p.prop), at = (next: PathValue) => editAtOps(ctx.doc, path, next, ctx.t, ctx.fps);
  const axis = (k: 0 | 1) => (v: unknown): Op[] => { const q = [...pv.v[i]] as Vec2; q[k] = Number(v); return at(placeVertex(pv, i, q)); };
  const def: PropDef = { type: 'number', default: 0, step: 1, unit: 'px' };
  return (
    <Section id="vertex" title={p.list.length > 1 ? t('inspector.vertexOfMany', { n: i + 1, count: p.list.length }) : t('inspector.vertexN', { n: i + 1 })}>
      <StaticRow ctx={ctx} label="X" def={def} value={pv.v[i][0]} path={path} name="vertex-x" opsOf={axis(0)} />
      <StaticRow ctx={ctx} label="Y" def={def} value={pv.v[i][1]} path={path} name="vertex-y" opsOf={axis(1)} />
      <div class="prop"><span /><span /><div class="pvalue"><button class="btn sm" data-vertex-kind onClick={() => commit(t('inspector.vertexKind'), at(toggleSmooth(pv, i)))}>{isCorner(pv, i) ? t('viewport.vertexSmooth') : t('viewport.vertexCorner')}</button></div></div>
    </Section>
  );
}

/** the repeater's settings (plan J5): its layout and how it is set, how many, what each copy changes, how late each comes */
function RepeaterRows({ ctx, id }: { ctx: Ctx; id: string }) {
  const layer = ctx.doc.compositions[ctx.compId].layers[id], d = layer.distribute!, lp = pointer('compositions', ctx.compId, 'layers', id);
  const c = ctx.doc.compositions[ctx.compId], lay = d.layout as Record<string, unknown> & { type: string }, st = d.step ?? {};
  const num = (o: Partial<PropDef> = {}): PropDef => ({ type: 'number', default: 0, ...o });
  const at = (k: string) => `${lp}/distribute/layout/${k}`;
  const row = (k: string, label: string, def: PropDef): [string, string, PropDef] => [k, label, def];
  const rows: [string, string, PropDef][] = {
    list: [row('spacing', m('inspector.repeatSpacing'), num({ unit: 'px' })), row('direction', m('inspector.repeatDirection'), { type: 'enum', default: 'horizontal', options: ['horizontal', 'vertical'] })],
    grid: [row('columns', m('inspector.repeatColumns'), num({ min: 1, step: 1, default: 3 })), row('spacing', m('inspector.repeatSpacing'), { type: 'vec2', default: [150, 150], unit: 'px' })],
    circle: [row('radius', m('inspector.repeatRadius'), num({ unit: 'px', default: 300 })), row('sweep', m('inspector.repeatSweep'), num({ unit: 'deg', default: 360 })), row('rotate', m('inspector.repeatTurn'), { type: 'bool', default: false })],
    spiral: [row('radius', m('inspector.repeatRadius'), num({ unit: 'px', default: 300 })), row('turns', m('inspector.repeatTurns'), num({ step: 0.25, default: 2 })), row('rotate', m('inspector.repeatTurn'), { type: 'bool', default: false })],
    scatter: [row('size', m('inspector.repeatArea'), { type: 'vec2', default: [600, 400], unit: 'px' }), row('shape', m('inspector.repeatAreaShape'), { type: 'enum', default: 'box', options: ['box', 'ellipse'] }), row('seed', m('inspector.repeatSeed'), num({ step: 1, default: 1 })), row('rotate', m('inspector.repeatTurn'), { type: 'bool', default: false })],
  }[lay.type as RepeatLayout] ?? [];
  const decompose = () => {
    const made = decomposeOps(ctx.doc, S.registry.peek(), ctx.compId, id, ctx.t);
    if (!made) { toast(t('inspector.cannotDecompose')); return; }
    if (commit(t('inspector.decompose'), made.ops)) select(made.groups);
  };
  return (
    <div class="repeater">
      <div class="prop" data-repeat="layout">
        <span /><span class="plabel static">{t('inspector.repeatLayout')}</span>
        <div class="pvalue"><Select value={lay.type} options={[...REPEAT_LAYOUTS.map((k) => [k, t(REPEAT_LAYOUT_NAMES[k])] as [string, string]), ...(REPEAT_LAYOUTS.includes(lay.type as RepeatLayout) ? [] : [[lay.type, lay.type] as [string, string]])]}
          onChange={(v) => commit(t('inspector.repeatLayout'), [{ op: 'replace', path: `${lp}/distribute/layout`, value: defaultLayout(v as RepeatLayout, [c.width, c.height]) }])} /></div>
      </div>
      <PropRow ctx={ctx} label={t('inspector.repeatCount')} def={{ type: 'number', default: 5, min: 0, max: 500, step: 1 }} path={`${lp}/distribute/count`} address={`${id}.distribute.count`} />
      {rows.map(([k, label, def]) => <StaticRow key={k} ctx={ctx} name={k} label={t(label)} def={def} value={lay[k]} path={at(k)} />)}
      <div class="section-label">{t('inspector.repeatEach')}</div>
      <StaticRow ctx={ctx} name="offset" label={t('inspector.repeatOffset')} def={{ type: 'vec2', default: [0, 0], unit: 'px' }} value={st.offset} path={d.step ? `${lp}/distribute/step/offset` : `${lp}/distribute/step`} wrap={d.step ? undefined : (v) => ({ offset: v })} />
      {(['scale', 'rotation', 'opacity'] as const).map((k) => d.step
        ? <PropRow key={k} ctx={ctx} label={t(REPEAT_STEP_NAMES[k])} def={{ type: 'number', default: 0, step: k === 'rotation' ? 1 : 0.01, unit: k === 'rotation' ? 'deg' : undefined }} path={`${lp}/distribute/step/${k}`} address={`${id}.distribute.step.${k}`} />
        : <StaticRow key={k} ctx={ctx} name={k} label={t(REPEAT_STEP_NAMES[k])} def={{ type: 'number', default: 0, step: k === 'rotation' ? 1 : 0.01, unit: k === 'rotation' ? 'deg' : undefined }} value={0} path={`${lp}/distribute/step`} wrap={(v) => ({ [k]: v })} />)}
      {componentOf(ctx.doc, layer)?.params?.color && <StaticRow ctx={ctx} name="color" label={t('inspector.repeatColor')} def={{ type: 'color', default: null, nullable: true }} value={st.color ?? null} path={d.step ? `${lp}/distribute/step/color` : `${lp}/distribute/step`} wrap={d.step ? undefined : (v) => ({ color: v })} />}
      <StaticRow ctx={ctx} name="delay" label={t('inspector.repeatDelay')} def={{ type: 'number', default: 0, step: 0.01, unit: 's' }} value={d.time?.mode === 'rank' ? staticValue(d.time.amount) : 0} path={d.time ? `${lp}/distribute/time/amount` : `${lp}/distribute/time`} wrap={d.time ? undefined : (v) => ({ mode: 'rank', amount: v })} />
      <div class="prop"><span /><span /><div class="pvalue"><button class="btn sm" data-repeat="decompose" onClick={decompose}><Icon name="split" />{t('inspector.decompose')}</button></div></div>
    </div>
  );
}

/** the repeater's layouts and steps, by their names */
const REPEAT_LAYOUT_NAMES: Record<RepeatLayout, string> = { list: m('inspector.repeatLine'), grid: m('inspector.repeatGrid'), circle: m('inspector.repeatCircle'), spiral: m('inspector.repeatSpiral'), scatter: m('inspector.repeatScatter') };
const REPEAT_STEP_NAMES = { scale: m('inspector.repeatScale'), rotation: m('inspector.repeatRotation'), opacity: m('inspector.repeatOpacity') } as const;

/** a web scene's parameters: one row each, animated like any property; the scene.json is read again on demand */
function SceneParams({ ctx, id }: { ctx: Ctx; id: string }) {
  const layer = ctx.doc.compositions[ctx.compId].layers[id], lp = pointer('compositions', ctx.compId, 'layers', id);
  const declared = Object.entries(sceneParams(layer)), folder = sceneFolder(staticValue(layer.props?.folder));
  const read = async () => {
    const project = S.project.value;
    if (!project || !folder) return;
    try {
      const raw = await readProjectText(project.id, `${folder}/scene.json`);
      const parsed = raw === null ? null : SceneSchema.safeParse(JSON.parse(raw));
      if (!parsed?.success) { toast(t('inspector.sceneManifestInvalid'), 'error'); return; }
      const ops = sceneSyncOps(S.doc.peek(), folder, parsed.data);
      if (ops.length) commit(t('inspector.sceneParamsRead'), ops); else toast(t('inspector.sceneParamsCurrent'));
    } catch { toast(t('inspector.sceneManifestInvalid'), 'error'); }
  };
  return (
    <Section id="scene-params" title={t('inspector.parameters')} right={folder ? <button class="icon-btn sm" title={t('inspector.sceneReadParams')} onClick={read}><Icon name="download" /></button> : null}>
      {declared.map(([name, p]) => (
        <PropRow key={name} ctx={ctx} label={name} def={sceneParamDef(p, name)} path={`${lp}/params/${name}`} address={`${id}.params.${name}`} />
      ))}
      {!declared.length && <div class="prop-note">{t('inspector.sceneNoParameters')}</div>}
    </Section>
  );
}

/** a composition's parameters, when it exposes some: each with where it lands, removable */
function ParamsSection({ ctx }: { ctx: Ctx }) {
  const c = ctx.doc.compositions[ctx.compId], params = Object.entries(c.params ?? {});
  if (!params.length) return null;
  const users = Object.values(ctx.doc.compositions).reduce((n, k) => n + Object.values(k.layers).filter((l) => l.type === 'comp' && l.props?.comp === ctx.compId).length, 0);
  return (
    <Section id="params" title={t('inspector.parameters')}>
      <div class="prop-note">{t('inspector.componentUsedN', { n: users })}</div>
      {params.map(([name, p]) => (
        <div key={name} class="prop">
          <span /><span class="plabel static" title={p.description}>{p.label || name}</span>
          <div class="pvalue"><span class="prop-note mono">{p.type} → {p.targets.join(', ')}</span></div>
          <button class="icon-btn xs" title={t('inspector.removeParameter')} onClick={() => commit(t('inspector.removeParameter'), unexposeOps(ctx, name))}><Icon name="x" /></button>
        </div>
      ))}
    </Section>
  );
}

/** a reading of a value the schema alone cannot judge (an exposure sheet) */
function PropCheck({ ctx, path, value }: { ctx: Ctx; path: string; value: unknown }) {
  if (!path.endsWith('/props/sheet') || typeof value !== 'string' || !value.trim()) return null;
  const frames = getAt(ctx.doc, path.replace(/sheet$/, 'frames'));
  const issues = sheetIssues(value, Array.isArray(frames) ? frames.length : 0);
  return issues.length ? <div class="prop-extra"><div class="prop-note err">{issues.slice(0, 3).join(' ; ')}</div></div> : null;
}

/** the drawings of a sequence: picked one by one or a whole folder at once */
function AssetsField({ def, value, ctx, onCommit }: { def: PropDef; value: unknown; ctx: Ctx; onCommit: (v: unknown) => void }) {
  const ids = Array.isArray(value) ? (value as string[]) : [];
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const url = (id: string) => {
    const a = ctx.doc.assets[id];
    if (!a) return '';
    try { return projectAssetUrl(a.src, S.docUrl.peek()); } catch { return ''; }
  };
  const kind = def.assetType ?? 'image';
  const folders = new Map<string, string[]>();
  for (const [id, a] of Object.entries(ctx.doc.assets)) if (a.type === kind && !a.reference) { const f = folderOf(a.src); folders.set(f, [...(folders.get(f) ?? []), id]); }
  const toggle = (id: string) => onCommit(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return (
    <div class="assets-field">
      <button class="btn sm" onClick={(e) => setAnchor(anchor ? null : (e.currentTarget as HTMLElement))}>
        <Icon name="image" />{ids.length ? (ids.length > 1 ? t('inspector.nDrawings', { n: ids.length }) : t('inspector.n1Drawing')) : t('inspector.choose')}
      </button>
      {ids.length > 0 && (
        <div class="assets-strip">
          {ids.slice(0, 10).map((id, i) => <img key={`${id}${i}`} src={url(id)} alt="" title={`${i + 1} · ${ctx.doc.assets[id]?.name ?? id}`} />)}
          {ids.length > 10 && <span class="faint mono">+{ids.length - 10}</span>}
        </div>
      )}
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} class="assets-pick" align="right">
          <div style={{ fontWeight: 600 }}>{t('inspector.drawings')}</div>
          {!folders.size && <div class="faint">{t('inspector.noImagesInThe')}</div>}
          {[...folders].map(([folder, list]) => (
            <div key={folder} class="assets-folder">
              <div class="assets-folder-head">
                <Icon name="folder" /><span>{folder.replace(/^assets\/?/, '') || 'assets'}</span><span class="faint">{list.length}</span>
                <span class="grow" />
                <button class="btn sm ghost" onClick={() => onCommit(imagesIn(ctx.doc, folder))}>{t('inspector.wholeFolder')}</button>
              </div>
              <div class="assets-grid">
                {imagesIn(ctx.doc, folder).map((id) => {
                  const n = ids.indexOf(id);
                  return (
                    <button key={id} class={n >= 0 ? 'on' : ''} title={ctx.doc.assets[id].name ?? id} onClick={() => toggle(id)}>
                      <img src={url(id)} alt="" loading="lazy" />{n >= 0 && <span class="num">{n + 1}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {ids.length > 0 && <button class="btn sm ghost" onClick={() => onCommit([])}><Icon name="x" />{t('inspector.removeAllDrawings')}</button>}
        </Popover>
      )}
    </div>
  );
}

const MOD_LABEL: Record<string, string> = {
  cycle: m('inspector.cycle'), pingpong: m('inspector.pingPong'), offset: m('inspector.accumulate'), first: m('inspector.first'), last: m('inspector.last'),
  rank: m('inspector.fieldRank'), angle: m('inspector.fieldAngle'), distance: m('inspector.fieldDistance'), noise: m('inspector.fieldNoise'),
  beat: m('inspector.signalBeat'), bar: m('inspector.signalBar'), hit: m('inspector.signalHit'), rms: m('inspector.signalRms'), low: m('inspector.signalLow'), mid: m('inspector.signalMid'), high: m('inspector.signalHigh'), band: m('inspector.signalBand'),
};

/** what the react modifier gives two seconds either side of now, the curve its threshold, attack and release shape (plan H14) */
function ReactCurve({ ev, compId, params, now }: { ev: Evaluator; compId: string; params: Record<string, unknown>; now: number }) {
  const W = 240, H = 44, span = 2, n = 120;
  const points = useMemo(() => {
    const source = String(params.source ?? '');
    const at = (t: number) => ev.soundAt(compId, source, t);
    return Array.from({ length: n + 1 }, (_, i) => { const t = now - span + (2 * span * i) / n; return [(i / n) * W, H - 2 - Math.min(1, Math.max(0, reactSignal(at, params as unknown as ReactShape, t))) * (H - 4)]; });
  }, [ev, compId, JSON.stringify(params), Math.round(now * 30)]);
  return (
    <svg class="react-curve" viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={t('inspector.reactCurve')}>
      <title>{t('inspector.reactCurve')}</title>
      <line x1={W / 2} x2={W / 2} y1={0} y2={H} stroke="currentColor" stroke-opacity="0.3" />
      <polyline points={points.map((q) => q.join(',')).join(' ')} fill="none" stroke="var(--accent, currentColor)" stroke-width="1.5" />
    </svg>
  );
}

/** a time field's volume, opened on demand: it reads the property of every element at many instants */
function Volume({ read, deps, now, angle, onAngle }: { read: () => VolumeRows | null; deps: unknown[]; now: number; angle?: number; onAngle: (deg: number, live: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const data = useMemo(() => (open ? read() : null), [open, ...deps]);
  return (
    <div class="mod-volume">
      <button class="btn xs ghost" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={open ? 'chevronDown' : 'chevron'} size={12} />{t('inspector.volume')}</button>
      {open && (data ? <TimeVolumeView data={data} now={now} angle={angle} onAngle={angle !== undefined ? onAngle : undefined} /> : <div class="prop-note">{t('inspector.volumeNone')}</div>)}
    </div>
  );
}

/** the modifier stack of a property: one block per modifier with its parameters */
function ModStack({ ctx, path, raw, label, address }: { ctx: Ctx; path: string; raw: Prop | undefined; label: string; address: string }) {
  const reg = S.registry.value;
  const mods = modsOf(raw)!;
  const setParam = (i: number, k: string, v: unknown, what: string, live = false) => {
    const ops = [{ op: 'add' as const, path: `${path}/$mod/${i}/${k}`, value: v }];
    if (live) draft(ops); else commit(what, ops);
  };
  return (
    <div class="prop-extra">
      {mods.map((m, i) => {
        const mt = reg.hasModifier(m.type) ? reg.modifier(m.type) : null;
        const params = mt ? modifierParams(mt, m) : {};
        const title = mt ? tr(mt.title) : m.type;
        return (
          <div key={i} class="mod">
            <div class="mod-head">
              <Icon name="wand" size={12} /><span>{title}</span><span class="grow" />
              <button class="icon-btn xs" title={t('common.remove')} onClick={() => commit(t('inspector.removeModifierName', { modifier: title, name: label }), removeModifierOps(ctx.doc, path, i))}><Icon name="x" /></button>
            </div>
            {mt && Object.entries(mt.params).map(([k, d]) => (
              <div key={k} class="mod-param">
                <span class="faint">{tr(d.label) || k}</span>
                {propKind(m[k]) === 'keyframes'
                  // an animated parameter (a time field's amount, its seed): its keys live in the document
                  ? <span class="faint">{t('inspector.animated')}</span>
                  : d.type === 'bool'
                  ? <div style={{ display: 'flex' }}><Toggle on={params[k] === true} onChange={(v) => setParam(i, k, v, `${title} : ${tr(d.label) || k}`)} /></div>
                  : d.type === 'vec2'
                  ? <div class="row" style={{ gap: '4px' }}>{[0, 1].map((c) => {
                      // null: the composition's centre, as the modifier reads it
                      const at = (Array.isArray(params[k]) ? params[k] : [ctx.doc.compositions[ctx.compId].width / 2, ctx.doc.compositions[ctx.compId].height / 2]) as [number, number];
                      const put = (v: number) => (c ? [at[0], v] : [v, at[1]]);
                      return <NumberField key={c} value={at[c]} step={d.step ?? 1} onDraft={(v) => setParam(i, k, put(v), '', true)} onCommit={(v) => setParam(i, k, put(v), `${title} : ${tr(d.label) || k}`)} onCancel={cancelDraft} />;
                    })}</div>
                  : d.type === 'enum'
                  ? <Seg value={String(params[k])} options={d.options!.map((o) => [o, t(MOD_LABEL[o] ?? ENUM_LABEL[o] ?? o)])} onChange={(v) => setParam(i, k, v, `${title} : ${tr(d.label) || k}`)} />
                  : d.type === 'layer'
                    ? <LayerParam ctx={ctx} path={`${path}/$mod/${i}/${k}`} value={params[k] == null ? '' : String(params[k])} onCommit={(v) => setParam(i, k, v, `${title} : ${tr(d.label) || k}`)} />
                    : <NumberField value={Number(params[k])} step={d.step ?? 0.1} min={d.min} max={d.max}
                      onDraft={(v) => setParam(i, k, v, '', true)} onCommit={(v) => setParam(i, k, v, `${title} : ${tr(d.label) || k}`)} onCancel={cancelDraft} />}
              </div>
            ))}
            {m.type === 'react' && <ReactCurve ev={ctx.ev} compId={ctx.compId} params={params as Record<string, unknown>} now={ctx.t} />}
            {m.type === 'timeField' && (
              <Volume read={() => modifierVolume(ctx.ev, ctx.doc, ctx.compId, address, params as never)} deps={[ctx.ev, address, JSON.stringify(params)]} now={ctx.t}
                angle={params.mode === 'angle' ? Number(params.angle) || 0 : undefined}
                onAngle={(v, live) => setParam(i, 'angle', v, `${title} : ${t('inspector.fieldDirection')}`, live)} />
            )}
          </div>
        );
      })}
    </div>
  );
}

const short = (v: unknown) => {
  if (typeof v === 'number') return String(+v.toFixed(3));
  if (Array.isArray(v) && v.every((x) => typeof x === 'number')) return `[${v.map((x) => +x.toFixed(2)).join(', ')}]`;
  const s = JSON.stringify(v);
  return s && s.length > 60 ? s.slice(0, 58) + '…' : s;
};

/** a modifier parameter that names a layer of the composition (a pointer, a target) */
function LayerParam({ ctx, path, value, onCommit }: { ctx: Ctx; path: string; value: string; onCommit: (v: string | null) => void }) {
  const id = `mod-layers-${path.replace(/\W/g, '-')}`;
  return (
    <div class="field">
      <input list={id} class="mono" spellcheck={false} value={value} placeholder={t('inspector.layerId')}
        onChange={(e) => onCommit((e.target as HTMLInputElement).value.trim() || null)} />
      <datalist id={id}>
        {Object.entries(ctx.doc.compositions[ctx.compId].layers).map(([lid, l]) => <option key={lid} value={lid} label={l.name || lid} />)}
      </datalist>
    </div>
  );
}

/** addresses a link may point to: tokens of the type, and properties of the same type */
function LinkField({ ctx, def, value, onCommit }: { ctx: Ctx; def: PropDef; value: string; onCommit: (a: string) => void }) {
  const options = useMemo(() => linkAddresses(ctx.doc, ctx.compId, S.registry.value, def.type), [ctx.doc, ctx.compId, def.type]);
  const id = `links-${def.type}`;
  return (
    <div class="field">
      <input list={id} value={value} class="mono" spellcheck={false} placeholder={t('inspector.layerPropertyOrToken')}
        onChange={(e) => onCommit((e.target as HTMLInputElement).value.trim())} />
      <datalist id={id}>{options.map((o) => <option key={o} value={o} />)}</datalist>
    </div>
  );
}

/**
 * What is typed, then set as the project's language writes it (plan I10), as a step of its own: one Ctrl+Z gives
 * back what was typed as it was typed.
 */
const typed = (ctx: Ctx, onCommit: (v: unknown) => void) => (v: unknown) => {
  onCommit(v);
  if (!docTypography(ctx.doc)) return;
  const out = typesetValue(v, docLanguage(ctx.doc));
  if (JSON.stringify(out) !== JSON.stringify(v)) queueMicrotask(() => onCommit(out));
};

// ── fields by type ───────────────────────────────────────────
function Field({ def, value, ctx, label, onDraft, onCommit, onPick, address }: { def: PropDef; value: unknown; ctx: Ctx; label: string; onDraft: (v: unknown) => void; onCommit: (v: unknown) => void; onPick?: () => void; address?: string }) {
  const unit = def.unit ? UNIT[def.unit] : undefined;
  switch (def.type) {
    case 'number':
      return <NumberField value={def.nullable && (value === null || value === undefined) ? NaN : Number(value)} step={stepOf(def)} min={def.min} max={def.max} unit={unit} unitName={def.unit} onDraft={onDraft} onCommit={onCommit} onCancel={cancelDraft}
        empty={def.nullable ? { hint: t('inspector.inherited'), onClear: () => onCommit(null) } : undefined} />;
    case 'vec2': {
      if (def.format === 'wheel') return <WheelField value={(value as [number, number]) ?? [0, 0]} onDraft={onDraft} onCommit={onCommit} />;
      const [x, y] = (value as number[]) ?? [0, 0], d = Array.isArray(def.default) ? def.default as number[] : null;
      const step = stepOf(def);
      return <>
        <NumberField axis="X" value={x} step={step} unitName={def.unit} fallback={d ? d[0] : undefined} onDraft={(v) => onDraft([v, y])} onCommit={(v) => onCommit([v, y])} onCancel={cancelDraft} />
        <NumberField axis="Y" value={y} step={step} unitName={def.unit} fallback={d ? d[1] : undefined} onDraft={(v) => onDraft([x, v])} onCommit={(v) => onCommit([x, v])} onCancel={cancelDraft} />
      </>;
    }
    case 'bool':
      return <div style={{ display: 'flex' }}><Toggle on={!!value} onChange={onCommit} /></div>;
    case 'enum':
      return (def.options!.length <= 3
        ? <Seg value={String(value)} options={def.options!.map((o) => [o, t(ENUM_LABEL[o] ?? o)])} onChange={onCommit} />
        : <Select value={String(value)} options={def.options!.map((o) => [o, t(ENUM_LABEL[o] ?? o)])} onChange={onCommit} />);
    case 'string':
      // a column of the layer's table (plan P3): chosen among the columns it has
      if (def.format === 'column' && def.columnsOf && address) return <ColumnField def={def} value={String(value ?? '')} ctx={ctx} address={address} onCommit={onCommit} />;
      return <TextInput value={String(value ?? '')} onCommit={onCommit} onDraft={onDraft} onCancel={cancelDraft} label={tr(def.label)} />;
    case 'text':
      return def.format === 'code'
        // GLSL: in colour, its compile error at its line, examples for an effect or a shader layer (plan H15.2)
        ? <CodeEditor value={String(value ?? '')} onCommit={onCommit} error={address ? S.layerErrors.value.get(address.split('.')[0]) : null} examples={GLSL_EXAMPLES[address?.includes('.effects.') ? 'effect' : 'shader']} kind={address?.includes('.effects.') ? 'effect' : 'shader'} />
        // the text layer's text, in several styles (plan I3)
        : def.rich ? <RichTextField value={value} onCommit={typed(ctx, onCommit)} onDraft={onDraft} onCancel={cancelDraft} />
        : <TextInput area value={String(value ?? '')} onCommit={typed(ctx, onCommit)} onDraft={onDraft} onCancel={cancelDraft} label={tr(def.label)} />;
    case 'comp': {
      const opts = Object.entries(ctx.doc.compositions).filter(([id]) => id !== ctx.compId).map(([id, c]) => [id, c.name] as [string, string]);
      return <Select value={String(value ?? '')} options={[['', t('inspector.none')], ...opts]} onChange={(v) => onCommit(v || null)} />;
    }
    case 'layer': {
      // a layer of the same composition (mattes, displacement maps)
      const layers = ctx.doc.compositions[ctx.compId]?.layers ?? {};
      const opts = Object.entries(layers).map(([id, l]) => [id, l.name ?? id] as [string, string]);
      // a picture it reads may be one of the person's own, brought in from here (plan G10)
      const own = def.format === 'picture' ? [['+import', t('inspector.importPicture')] as [string, string]] : [];
      return <Select value={String(value ?? '')} options={[['', t('inspector.none')], ...opts, ...own]} onChange={(v) => { if (v === '+import') void import('./LeftPanel.tsx').then((x) => x.importPictureLayer()).then((id) => { if (id) onCommit(id); }); else onCommit(v || null); }} />;
    }
    case 'path':
      if (def.format === 'curve' || def.format === 'hue-curve') return <CurveField value={value as PathValue | null} rest={def.default as PathValue | undefined} hue={def.format === 'hue-curve'} onDraft={onDraft} onCommit={onCommit} />;
      return <JsonEditor def={def} value={value} tokens={ctx.tokens} onCommit={onCommit} />;
    case 'color':
      return value === null ? <NullPaint onSet={() => onCommit('#FFFFFF')} /> : <ColorField value={rawColor(value)} tokens={ctx.tokens} onDraft={onDraft} onCommit={onCommit} onPick={onPick} under={() => underOf(ctx, address)} />;
    case 'paint':
      return <PaintField value={value as Paint} ctx={ctx} onCommit={onCommit} onDraft={onDraft} meshBox={address ? layerBox(ctx, address.split('.')[0]) : undefined} address={address} />;
    case 'assets':
      return <AssetsField def={def} value={value} ctx={ctx} onCommit={onCommit} />;
    case 'asset': {
      // a font: chosen in its own face, from the project or the catalogue (plan I4)
      if (def.assetType === 'font') return <FontField value={(value as string | null) ?? null} doc={ctx.doc} nullable={def.nullable} onCommit={onCommit} />;
      const opts = Object.entries(ctx.doc.assets).filter(([, a]) => !a.reference && (!def.assetType || a.type === def.assetType)).map(([id, a]) => [id, a.name || id] as [string, string]);
      return <Select value={String(value ?? '')} options={[...(def.nullable ? [['', t('inspector.none')] as [string, string]] : []), ...opts]} onChange={(v) => onCommit(v || null)} />;
    }
    case 'ease': {
      const eases = Object.entries(ctx.tokens).filter(([, t]) => t.type === 'ease').map(([n]) => [`@${n}`, n] as [string, string]);
      const v = typeof value === 'string' ? value : JSON.stringify(value);
      return <Select value={v} options={[['linear', t('common.linear')], ['hold', t('common.hold')], ...eases]} onChange={onCommit} />;
    }
    default:
      return <JsonEditor def={def} value={value} tokens={ctx.tokens} onCommit={onCommit} />;
  }
}

const ENUM_LABEL: Record<string, string> = {
  // the text animations by their names (a caption's words coming in, plan I8)
  ...Object.fromEntries(Object.entries(TEXT_ANIMATION_NAMES).map(([k, v]) => [k, v.title])),
  subtract: m('inspector.maskSubtract'), intersect: m('inspector.maskIntersect'),
  pitch: m('inspector.voicePitch'), robot: m('inspector.voiceRobot'), telephone: m('inspector.voiceTelephone'), radio: m('inspector.voiceRadio'), megaphone: m('inspector.voiceMegaphone'), echo: m('inspector.voiceEcho'),
  left: m('inspector.left'), center: m('inspector.center'), right: m('inspector.right'), cover: m('inspector.cover'), contain: m('inspector.contain'), fill: m('inspector.stretch'), none: m('inspector.none'),
  butt: m('inspector.butt'), round: m('inspector.round'), square: m('common.square'), miter: m('inspector.miter'), bevel: m('inspector.bevel'), alphabetic: m('inspector.alphabetic'), top: m('inspector.top'), middle: m('inspector.middle'), bottom: m('inspector.bottom'),
  normal: m('inspector.normal'), multiply: m('inspector.multiply'), screen: m('inspector.screen'), overlay: m('inspector.overlay'), darken: m('inspector.darken'), lighten: m('inspector.lighten'), add: m('inspector.additive'),
  // the blend modes of plan J11 (subtract, divide and dissolve share the labels of a mask, a shape operation and a wipe)
  'color-dodge': m('inspector.blendColorDodge'), 'color-burn': m('inspector.blendColorBurn'), 'hard-light': m('inspector.blendHardLight'), 'soft-light': m('inspector.blendSoftLight'),
  difference: m('inspector.blendDifference'), exclusion: m('inspector.blendExclusion'), hue: m('inspector.blendHue'), saturation: m('inspector.blendSaturation'),
  color: m('inspector.blendColor'), luminosity: m('inspector.blendLuminosity'), 'linear-light': m('inspector.blendLinearLight'),
  'vivid-light': m('inspector.blendVividLight'), 'pin-light': m('inspector.blendPinLight'),
  both: m('inspector.both'), lift: m('inspector.lift'), push: m('inspector.push'),
  // the footage a grade reads, and the views of a selection
  rec709: m('inspector.sourceRec709'), slog3: m('inspector.sourceSlog3'), vlog: m('inspector.sourceVlog'), logc3: m('inspector.sourceLogc3'), applelog: m('inspector.sourceApplelog'), clog3: m('inspector.sourceClog3'), hlg: m('inspector.sourceHlg'),
  result: m('inspector.viewResult'), matte: m('inspector.viewMatte'), isolated: m('inspector.viewIsolated'),
  // the settings every transition has (plan G5.1)
  linear: m('motion.ease.linear'), easeIn: m('motion.ease.in'), easeOut: m('motion.ease.out'), easeInOut: m('motion.ease.inOut'), horizontal: m('inspector.horizontal'), vertical: m('inspector.vertical'),
  // an arrow's line and its heads (plan J1)
  straight: m('inspector.arrowStraight'), curved: m('inspector.arrowCurved'), elbow: m('inspector.arrowElbow'), open: m('inspector.headOpen'), bar: m('inspector.headBar'), curly: m('inspector.bracketCurly'), smooth: m('inspector.cornerSmooth'), inverted: m('inspector.cornerInverted'), notch: m('inspector.cornerNotch'), even: m('inspector.widthEven'), union: m('panel.opUnion'), box: m('inspector.areaBox'), ellipse: m('inspector.areaEllipse'), exclude: m('panel.opExclude'), divide: m('panel.opDivide'), sine: m('inspector.waveSine'), zigzag: m('inspector.waveZigzag'),
  // where an outline runs (plan H3)
  outside: m('inspector.outside'), inside: m('inspector.inside'),
  radial: m('inspector.radial'),
  underline: m('inspector.underlineWord'), bold: m('inspector.boldWord'), 'one-word': m('inspector.oneWord'),
  circle: m('inspector.onCircle'), arc: m('inspector.onArc'), path: m('inspector.onPathLayer'), along: m('inspector.alongPath'), upright: m('inspector.upright'),
  // a text in a column (plan I1)
  words: m('inspector.wrapWords'), letters: m('inspector.wrapLetters'), balance: m('inspector.wrapBalance'), pretty: m('inspector.wrapPretty'), shrink: m('inspector.fitShrink'), grow: m('inspector.fitGrow'), block: m('inspector.boxBlock'), line: m('inspector.boxLine'), word: m('inspector.boxWord'),
  keepBright: m('inspector.keepBright'), keepDark: m('inspector.keepDark'),
  rgb: m('inspector.chanRgb'), luminance: m('inspector.chanLuminance'), red: m('inspector.chanRed'), green: m('inspector.chanGreen'), blue: m('inspector.chanBlue'),
  behind: m('inspector.behind'), front: m('inspector.front'), holdAfter: m('inspector.holdAfter'), holdBefore: m('inspector.holdBefore'), centre: m('inspector.centre'), edges: m('inspector.edges'),
  conic: m('inspector.conic'), mesh: m('inspector.mesh'), perlin: m('inspector.perlin'), simplex: m('inspector.simplex'), cells: m('inspector.cells'), fractal: m('inspector.fractal'),
  lines: m('inspector.lookLines'), grey: m('inspector.lookGrey'),
  cmyk: m('inspector.cmyk'), classic: m('inspector.charsClassic'), blocks: m('inspector.charsBlocks'), binary: m('inspector.charsBinary'), layerColours: m('inspector.layerColours'),
  distort: m('inspector.lensDistort'), correct: m('inspector.lensCorrect'), toPolar: m('inspector.toPolar'), toRect: m('inspector.toRect'),
  hexagon: m('inspector.hexagon'), triangle: m('inspector.triangle'), bayer: m('inspector.bayer'), blueNoise: m('inspector.blueNoise'), mono: m('inspector.mono'), twoColours: m('inspector.twoColours'),
  // the patterns of a luma wipe (plan G10)
  ink: m('inspector.wipeInk'), pour: m('inspector.wipePour'), smoke: m('inspector.wipeSmoke'), brush: m('inspector.wipeBrush'), tear: m('inspector.wipeTear'), fabric: m('inspector.wipeFabric'), shards: m('inspector.wipeShards'), iris: m('inspector.wipeIris'), clock: m('inspector.wipeClock'), diamond: m('inspector.wipeDiamond'), blinds: m('inspector.wipeBlinds'), checker: m('inspector.wipeChecker'), dissolve: m('inspector.wipeDissolve'), clouds: m('inspector.wipeClouds'), ripples: m('inspector.wipeRipples'), spiral: m('inspector.wipeSpiral'), dots: m('inspector.wipeDots'), diagonal: m('inspector.wipeDiagonal'), doors: m('inspector.wipeDoors'), cross: m('inspector.wipeCross'), waves: m('inspector.wipeWaves'), honeycomb: m('inspector.wipeHoneycomb'), cracks: m('inspector.wipeCracks'), bubbles: m('inspector.wipeBubbles'),
  equalPower: m('inspector.equalPower'), sCurve: m('inspector.sCurve'), cut: m('inspector.plainCut'), log: m('inspector.fadeLog'),
  // a sound's channels and the rooms of its reverb (plan M9)
  stereo: m('inspector.stereo'), swap: m('inspector.swapChannels'), default: m('inspector.spaceDefault'), room: m('inspector.spaceRoom'), hall: m('inspector.spaceHall'), plate: m('inspector.spacePlate'), spring: m('inspector.spaceSpring'), outdoor: m('inspector.spaceOutdoor'),
  auto: m('inspector.dirAuto'), ltr: m('inspector.ltr'), rtl: m('inspector.rtl'),
  count: m('inspector.numCount'), roll: m('inspector.numRoll'), timer: m('inspector.numTimer'), progress: m('inspector.numProgress'), number: m('inspector.numNumber'), currency: m('inspector.numCurrency'), percent: m('inspector.numPercent'), compact: m('inspector.numCompact'), duration: m('inspector.numDuration'), date: m('inspector.numDate'), mechanical: m('inspector.numMechanical'), flap: m('inspector.numFlap'), bullet: m('inspector.listBullet'), numbered: m('inspector.listNumbered'),
  start: m('inspector.atStart'), end: m('inspector.atEnd'), shot: m('inspector.withShot'), over: m('inspector.withOver'), colour: m('inspector.withColour'), empty: m('inspector.withEmpty'),
};

const rawColor = (v: unknown) => (typeof v === 'string' ? v : '#000000');
const NullPaint = ({ onSet }: { onSet: () => void }) => <button class="btn sm ghost" onClick={onSet}><Icon name="plus" />{t('inspector.add')}</button>;

/**
 * A colour wheel: the hues around a disc, the point's angle the hue it leans
 * toward, its distance from the centre the amount. Drag the point;
 * double-click puts it back in the centre.
 */
function WheelField({ value, onDraft, onCommit }: { value: [number, number]; onDraft: (v: unknown) => void; onCommit: (v: unknown) => void }) {
  const R = 36, [x, y] = value;
  const round = (v: number) => +v.toFixed(3);
  const drag = (e: PointerEvent) => {
    e.preventDefault();
    const svg = e.currentTarget as SVGSVGElement;
    let last: unknown = null;
    const at = (ev: PointerEvent) => {
      const r = svg.getBoundingClientRect();
      let dx = ((ev.clientX - r.left) / r.width) * 2 - 1, dy = -(((ev.clientY - r.top) / r.height) * 2 - 1);
      const k = Math.hypot(dx, dy);
      if (k > 1) { dx /= k; dy /= k; }
      last = [round(dx), round(dy)];
      onDraft(last);
    };
    at(e);
    const up = () => { removeEventListener('pointermove', at); removeEventListener('pointerup', up); if (last) onCommit(last); };
    addEventListener('pointermove', at);
    addEventListener('pointerup', up);
  };
  return (
    <svg class="wheel-field" viewBox={`${-R - 2} ${-R - 2} ${2 * R + 4} ${2 * R + 4}`} width={2 * R + 4} height={2 * R + 4} onPointerDown={drag as never} onDblClick={() => onCommit([0, 0])}>
      <line class="cross" x1={-R} y1={0} x2={R} y2={0} /><line class="cross" x1={0} y1={-R} x2={0} y2={R} />
      <circle class="pt" cx={x * R} cy={-y * R} r={4} />
    </svg>
  );
}

/** the hues along a hue curve's x axis, as OKLCh turns them (0 a pinkish red, then red, orange, yellow, green, cyan, blue, purple, magenta) */
const HUE_STRIP: [number, string][] = [[0, '#FF3D8B'], [0.08, '#FF2A1F'], [0.16, '#FF8A00'], [0.3, '#FFE000'], [0.39, '#30D030'], [0.54, '#00D5E0'], [0.73, '#2050FF'], [0.82, '#8A40FF'], [0.91, '#FF40D0'], [1, '#FF3D8B']];

/**
 * A curve: its points over a square, the curve drawn through them as the
 * effect reads it. A tone curve goes from black (0) to white (1), its guide
 * the diagonal; a curve at rest flat (hue and saturation curves) has its
 * guide across, and a hue curve the hues along its foot, its two ends one
 * point (the hues go round). Drag a point; click the square to add one;
 * double-click a point (not an end) to take it out, the square to put the
 * curve back at rest.
 */
function CurveField({ value, rest, hue, onDraft, onCommit }: { value: PathValue | null; rest?: PathValue; hue?: boolean; onDraft: (v: unknown) => void; onCommit: (v: unknown) => void }) {
  const S_ = 120, base = (rest?.v ?? [[0, 0], [1, 1]]) as number[][];
  const flat = base.length >= 2 && base[0][1] === base[base.length - 1][1];
  const pts = ((value?.v ?? base) as number[][]).map((p) => [p[0], p[1]]).sort((a, b) => a[0] - b[0]);
  const table = curveTable(pts, 64);
  const line = Array.from(table, (y, i) => `${(i / 63) * S_},${(1 - y) * S_}`).join(' ');
  const write = (next: number[][]) => ({ v: next.map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]).sort((a, b) => a[0] - b[0]), closed: false });
  const at = (e: PointerEvent, svg: SVGSVGElement): [number, number] => {
    const r = svg.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))];
  };
  const drag = (e: PointerEvent, i: number, list: number[][]) => {
    e.preventDefault();
    e.stopPropagation();
    const svg = (e.currentTarget as SVGElement).ownerSVGElement ?? (e.currentTarget as SVGSVGElement);
    let last: unknown = null;
    const move = (ev: PointerEvent) => {
      const [x, y] = at(ev, svg), next = list.map((p) => [...p]);
      // the ends keep their place on the x axis; the others stay between their neighbours
      const lo = i === 0 ? 0 : list[i - 1][0] + 0.01, hi = i === list.length - 1 ? 1 : list[i + 1][0] - 0.01;
      next[i] = [i === 0 || i === list.length - 1 ? list[i][0] : Math.min(hi, Math.max(lo, x)), y];
      // a hue curve goes round: its two ends move together
      if (hue && (i === 0 || i === list.length - 1)) next[i === 0 ? list.length - 1 : 0][1] = y;
      last = write(next);
      onDraft(last);
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (last) onCommit(last); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const add = (e: PointerEvent) => {
    const [x] = at(e, e.currentTarget as SVGSVGElement);
    if (pts.some((p) => Math.abs(p[0] - x) < 0.02)) return;
    const next = [...pts, [x, table[Math.round(x * 63)]]].sort((a, b) => a[0] - b[0]);
    onCommit(write(next));
  };
  return (
    <svg class="curve-field" viewBox={`0 0 ${S_} ${S_}`} width={S_} height={S_} onPointerDown={add as never} onDblClick={() => onCommit(write(base))}>
      {hue && <>
        <defs><linearGradient id="curve-hues">{HUE_STRIP.map(([o, c]) => <stop key={o} offset={o} stop-color={c} />)}</linearGradient></defs>
        <rect class="hues" x={0} y={S_ - 6} width={S_} height={6} fill="url(#curve-hues)" />
      </>}
      {[0.25, 0.5, 0.75].map((g) => <g key={g}><line class="grid" x1={g * S_} y1={0} x2={g * S_} y2={S_} /><line class="grid" x1={0} y1={g * S_} x2={S_} y2={g * S_} /></g>)}
      {flat ? <line class="diag" x1={0} y1={(1 - base[0][1]) * S_} x2={S_} y2={(1 - base[0][1]) * S_} /> : <line class="diag" x1={0} y1={S_} x2={S_} y2={0} />}
      <polyline class="curve" points={line} />
      {pts.map((p, i) => (
        <circle key={i} class="pt" cx={p[0] * S_} cy={(1 - p[1]) * S_} r={4.5}
          onPointerDown={(e) => drag(e as unknown as PointerEvent, i, pts)}
          onDblClick={(e) => { e.stopPropagation(); if (i > 0 && i < pts.length - 1) onCommit(write(pts.filter((_, j) => j !== i))); }} />
      ))}
    </svg>
  );
}

function PaintField({ value, ctx, onCommit, onDraft, meshBox, address }: { value: Paint; ctx: Ctx; onCommit: (v: unknown) => void; onDraft: (v: unknown) => void; meshBox?: [number, number, number, number]; address?: string }) {
  const pe = paintEdit.value, editing = !!address && !!pe && `${pe.layer}.${pe.prop}` === address;
  const kind = value === null || value === undefined ? 'none' : typeof value === 'string' ? 'color' : value.type;
  const switchTo = (k: string) => {
    if (k === kind) return;
    const base = typeof value === 'string' ? value : value && typeof value === 'object' ? paintColors(value)[0] ?? '#FFFFFF' : '#FFFFFF';
    if (k === 'none') onCommit(null);
    else if (k === 'color') onCommit(base);
    // a new gradient mixes in OKLab: no grey in the middle (plan B23); one already there keeps how it mixed
    else if (k === 'linear') onCommit({ type: 'linear', from: [-100, 0], to: [100, 0], stops: [[0, base], [1, '#000000']], space: 'oklab' });
    // a conic one comes round to its first colour (plan J9.1)
    else if (k === 'conic') onCommit({ type: 'conic', center: [0, 0], angle: 0, stops: [[0, base], [0.5, '#000000'], [1, base]], space: 'oklab' });
    // a mesh: three by three over the layer's box (plan J9.2), its colour in a corner and the middle
    // a pattern: the project's first image, repeated at its own size (plan J9.3); an image: framed in the layer (plan J10)
    else if (k === 'pattern' || k === 'image') {
      const img = Object.entries(ctx.doc.assets).find(([, a]) => a.type === 'image' && !a.reference)?.[0];
      if (!img) { toast(t('inspector.patternNeedsImage')); return; }
      onCommit(k === 'image' ? { type: 'image', asset: img, fit: 'cover', focus: [0.5, 0.5] } : { type: 'pattern', asset: img, scale: 1, offset: [0, 0], repeat: 'both' });
    }
    else if (k === 'mesh') onCommit({ type: 'mesh', box: meshBox ?? [-100, -100, 200, 200], columns: 3, rows: 3, colors: [base, '#FFC857', base, '#2EC4B6', base, '#FF4F79', base, '#7B61FF', base], space: 'oklab' });
    else onCommit({ type: 'radial', center: [0, 0], radius: 100, stops: [[0, base], [1, '#000000']], space: 'oklab' });
  };
  const menu = (e: MouseEvent) => openMenu(e, [
    { label: t('inspector.none'), onClick: () => switchTo('none') }, { label: t('inspector.color'), onClick: () => switchTo('color') },
    { label: t('inspector.linearGradient'), onClick: () => switchTo('linear') }, { label: t('inspector.radialGradient'), onClick: () => switchTo('radial') },
    { label: t('inspector.conicGradient'), onClick: () => switchTo('conic') }, { label: t('inspector.meshGradient'), onClick: () => switchTo('mesh') },
    { label: t('inspector.imageFill'), onClick: () => switchTo('image') }, { label: t('inspector.pattern'), onClick: () => switchTo('pattern') },
    // forty ready, laid over the layer's box (plan J9.4)
    { label: t('inspector.readyGradients'), icon: 'palette', onClick: () => openMenu(e, GRADIENT_PRESETS.map((g) => ({ label: t(g.name), onClick: () => { const b = meshBox ?? [-100, -100, 200, 200]; onCommit(presetPaint(g, { x: b[0], y: b[1], w: b[2], h: b[3] })); } }))) },
  ]);
  if (kind === 'none') return <button class="btn sm ghost" style={{ justifyContent: 'flex-start' }} onClick={menu}>{t('inspector.none')}<Icon name="chevronDown" /></button>;
  if (kind === 'color') return <><ColorField value={value as string} tokens={ctx.tokens} onDraft={onDraft} onCommit={onCommit} under={() => underOf(ctx, address)} /><button class="icon-btn sm" style={{ flex: 'none' }} title={t('inspector.fillType')} onClick={menu}><Icon name="chevronDown" /></button></>;
  if (kind === 'image') return <ImageFillRows g={value as Extract<Paint, { type: 'image' }>} ctx={ctx} onCommit={onCommit} menu={menu} />;
  if (kind === 'pattern') return <PatternRows g={value as Extract<Paint, { type: 'pattern' }>} ctx={ctx} onCommit={onCommit} menu={menu} />;
  const g = value as Exclude<Paint, string | null | Extract<Paint, { type: 'pattern' | 'image' }>>;
  const shown = (c: string) => (c.startsWith('@') ? (ctx.tokens[c.slice(1)]?.value as string) : c);
  const css = g.type === 'mesh'
    ? `linear-gradient(90deg, ${g.colors.slice(0, g.columns).map(shown).join(', ')})`
    : `${g.type === 'conic' ? 'conic' : 'linear'}-gradient(${g.space && g.space !== 'srgb' ? `in ${g.space} ` : ''}${g.type === 'conic' ? `from ${g.angle}deg` : '90deg'}, ${g.stops.map(([o, c]) => `${shown(c)} ${o * 100}%`).join(', ')})`;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <div style={{ flex: 1, height: 18, borderRadius: 4, background: css, boxShadow: 'inset 0 0 0 1px var(--line-strong)' }} />
        {address && !address.startsWith('$') && <button class={`icon-btn sm${editing ? ' on' : ''}`} data-paint-edit aria-pressed={editing} title={t('inspector.editGradientInPicture')} onClick={() => { paintEdit.value = editing ? null : { layer: address.split('.')[0], prop: address.split('.').slice(1).join('.') }; }}><Icon name="target" /></button>}
        <button class="icon-btn sm" title={t('inspector.fillType')} onClick={menu}><Icon name="chevronDown" /></button>
      </div>
      <label class="field" style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <span class="faint">{t('inspector.colorMix')}</span>
        <select value={g.space ?? 'srgb'} aria-label={t('inspector.colorMix')} onChange={(e) => onCommit({ ...g, space: (e.currentTarget as HTMLSelectElement).value as ColorSpace })}>
          <option value="oklab">{t('inspector.mixOklab')}</option>
          <option value="oklch">{t('inspector.mixOklch')}</option>
          <option value="srgb">{t('inspector.mixSrgb')}</option>
        </select>
      </label>
      {g.type === 'mesh' && <MeshRows g={g} ctx={ctx} onCommit={onCommit} />}
      {g.type !== 'mesh' && g.stops.map(([o, c], i) => (
        <div key={i} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <div style={{ width: 64, flex: 'none' }}><NumberField value={o} step={0.01} min={0} max={1} onCommit={(v) => onCommit({ ...g, stops: g.stops.map((s, j) => (j === i ? [v, s[1]] : s)) })} /></div>
          <ColorField value={c} tokens={ctx.tokens} onCommit={(v) => onCommit({ ...g, stops: g.stops.map((s, j) => (j === i ? [s[0], v] : s)) })} />
        </div>
      ))}
      {g.type === 'linear'
        ? <>
          <div style={{ display: 'flex', gap: 4 }}><span class="faint" style={{ width: 28 }}>{t('inspector.from')}</span><NumberField axis="X" value={g.from[0]} onCommit={(v) => onCommit({ ...g, from: [v, g.from[1]] })} /><NumberField axis="Y" value={g.from[1]} onCommit={(v) => onCommit({ ...g, from: [g.from[0], v] })} /></div>
          <div style={{ display: 'flex', gap: 4 }}><span class="faint" style={{ width: 28 }}>{t('inspector.to')}</span><NumberField axis="X" value={g.to[0]} onCommit={(v) => onCommit({ ...g, to: [v, g.to[1]] })} /><NumberField axis="Y" value={g.to[1]} onCommit={(v) => onCommit({ ...g, to: [g.to[0], v] })} /></div>
        </>
        : g.type === 'mesh' ? null
        : g.type === 'conic'
        ? <div style={{ display: 'flex', gap: 4 }}><NumberField axis="X" value={g.center[0]} onCommit={(v) => onCommit({ ...g, center: [v, g.center[1]] })} /><NumberField axis="Y" value={g.center[1]} onCommit={(v) => onCommit({ ...g, center: [g.center[0], v] })} /><span data-conic-angle title={t('inspector.gradientAngle')} style={{ display: 'contents' }}><NumberField value={g.angle} step={1} unit="°" onCommit={(v) => onCommit({ ...g, angle: v })} /></span></div>
        : <div style={{ display: 'flex', gap: 4 }}><NumberField axis="X" value={g.center[0]} onCommit={(v) => onCommit({ ...g, center: [v, g.center[1]] })} /><NumberField axis="Y" value={g.center[1]} onCommit={(v) => onCommit({ ...g, center: [g.center[0], v] })} /><NumberField axis="R" value={g.radius} min={0} onCommit={(v) => onCommit({ ...g, radius: v })} /></div>}
    </div>
  );
}

/** an image fill's settings (plan J10): its image, how it is framed in the layer, the point kept at the middle */
function ImageFillRows({ g, ctx, onCommit, menu }: { g: Extract<Paint, { type: 'image' }>; ctx: Ctx; onCommit: (v: unknown) => void; menu: (e: MouseEvent) => void }) {
  const FIT = { cover: m('inspector.fitCover'), contain: m('inspector.fitContain'), fill: m('inspector.fitFill'), none: m('inspector.fitNone') };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 0 }}><Field def={{ type: 'asset', default: null, assetType: 'image' }} value={g.asset} ctx={ctx} label={t('inspector.imageFill')} onDraft={() => {}} onCommit={(v) => { if (typeof v === 'string') onCommit({ ...g, asset: v }); }} /></div>
        <button class="icon-btn sm" title={t('inspector.fillType')} onClick={menu}><Icon name="chevronDown" /></button>
      </div>
      <select data-image-fill="fit" value={g.fit} aria-label={t('inspector.imageFit')} onChange={(e) => onCommit({ ...g, fit: (e.currentTarget as HTMLSelectElement).value })}>
        {IMAGE_FITS.map((f) => <option key={f} value={f}>{t(FIT[f])}</option>)}
      </select>
      <div style={{ display: 'flex', gap: 4 }} title={t('inspector.imageFocus')}>
        <NumberField axis="X" value={g.focus[0]} step={0.01} min={0} max={1} onCommit={(v) => onCommit({ ...g, focus: [v, g.focus[1]] })} /><NumberField axis="Y" value={g.focus[1]} step={0.01} min={0} max={1} onCommit={(v) => onCommit({ ...g, focus: [g.focus[0], v] })} />
      </div>
    </div>
  );
}

/** a pattern's settings (plan J9.3): its image, how it repeats, its scale and offset */
function PatternRows({ g, ctx, onCommit, menu }: { g: Extract<Paint, { type: 'pattern' }>; ctx: Ctx; onCommit: (v: unknown) => void; menu: (e: MouseEvent) => void }) {
  const REPEAT = { both: m('inspector.patternBoth'), across: m('inspector.patternAcross'), down: m('inspector.patternDown'), none: m('inspector.patternNone') };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 0 }}><Field def={{ type: 'asset', default: null, assetType: 'image' }} value={g.asset} ctx={ctx} label={t('inspector.pattern')} onDraft={() => {}} onCommit={(v) => { if (typeof v === 'string') onCommit({ ...g, asset: v }); }} /></div>
        <button class="icon-btn sm" title={t('inspector.fillType')} onClick={menu}><Icon name="chevronDown" /></button>
      </div>
      <select data-pattern="repeat" value={g.repeat ?? 'both'} aria-label={t('inspector.patternRepeat')} onChange={(e) => onCommit({ ...g, repeat: (e.currentTarget as HTMLSelectElement).value })}>
        {PATTERN_REPEATS.map((r) => <option key={r} value={r}>{t(REPEAT[r])}</option>)}
      </select>
      <div style={{ display: 'flex', gap: 4 }}>
        <span data-pattern="scale" title={t('inspector.patternScale')} style={{ display: 'contents' }}><NumberField value={g.scale} step={0.05} min={0.01} unit="×" onCommit={(v) => onCommit({ ...g, scale: Math.max(0.01, v) })} /></span>
        <NumberField axis="X" value={g.offset[0]} onCommit={(v) => onCommit({ ...g, offset: [v, g.offset[1]] })} /><NumberField axis="Y" value={g.offset[1]} onCommit={(v) => onCommit({ ...g, offset: [g.offset[0], v] })} />
      </div>
    </div>
  );
}

/** a layer's own box now, where a new mesh gradient spreads (plan J9.2) */
/** the colour under the layer an address belongs to (plan J14.1): what its colour's contrast is read against */
function underOf(ctx: Ctx, address?: string): string | undefined {
  const id = address?.split('.')[0], c = ctx.doc.compositions[ctx.compId];
  if (!id || id.startsWith('$') || !c?.layers[id]) return undefined;
  const at = (x: string) => { try { return ctx.ev.layerAt(x, ctx.t, ctx.compId); } catch { return null; } };
  return colourUnder(ctx.doc, ctx.compId, id, (x) => worldBox(at, c, x, ctx.t), (v) => resolveColor(v, ctx.tokens));
}

function layerBox(ctx: Ctx, id: string): [number, number, number, number] | undefined {
  if (!id || id.startsWith('$')) return undefined;
  try {
    const L = ctx.ev.layerAt(id, ctx.t, ctx.compId), b = L.node.bounds?.(L.props, {} as never);
    return b && b.w > 0 && b.h > 0 ? [Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h)] : undefined;
  } catch { return undefined; }
}

/** a mesh gradient's grid (plan J9.2): how many columns and rows, a colour for each crossing, the box it spreads over */
function MeshRows({ g, ctx, onCommit }: { g: Extract<Paint, { type: 'mesh' }>; ctx: Ctx; onCommit: (v: unknown) => void }) {
  // a new grid keeps its corners, each other crossing the colour of the nearest of the old grid's
  const near = (k: number, n: number, was: number) => Math.round((k * (was - 1)) / (n - 1));
  const regrid = (columns: number, rows: number) => onCommit({ ...g, columns, rows, colors: Array.from({ length: columns * rows }, (_, k) => g.colors[near(Math.floor(k / columns), rows, g.rows) * g.columns + near(k % columns, columns, g.columns)]) });
  const sizes = [2, 3, 4];
  return <>
    <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
      <span class="faint">{t('inspector.meshGrid')}</span>
      <select data-mesh="columns" value={g.columns} aria-label={t('inspector.meshColumns')} onChange={(e) => regrid(Number((e.currentTarget as HTMLSelectElement).value), g.rows)}>{sizes.map((n) => <option key={n} value={n}>{n}</option>)}</select>
      <span class="faint">×</span>
      <select data-mesh="rows" value={g.rows} aria-label={t('inspector.meshRows')} onChange={(e) => regrid(g.columns, Number((e.currentTarget as HTMLSelectElement).value))}>{sizes.map((n) => <option key={n} value={n}>{n}</option>)}</select>
    </div>
    <div data-mesh="colors" style={{ display: 'grid', gridTemplateColumns: `repeat(${g.columns}, minmax(0, 1fr))`, gap: 4 }}>
      {g.colors.map((c, i) => <div key={i} style={{ display: 'flex', gap: 2, minWidth: 0 }}><ColorField value={c} tokens={ctx.tokens} onCommit={(v) => onCommit({ ...g, colors: g.colors.map((x, j) => (j === i ? v : x)) })} /></div>)}
    </div>
    <div style={{ display: 'flex', gap: 4 }}><NumberField axis="X" value={g.box[0]} onCommit={(v) => onCommit({ ...g, box: [v, g.box[1], g.box[2], g.box[3]] })} /><NumberField axis="Y" value={g.box[1]} onCommit={(v) => onCommit({ ...g, box: [g.box[0], v, g.box[2], g.box[3]] })} /></div>
    <div style={{ display: 'flex', gap: 4 }}><NumberField axis="W" value={g.box[2]} min={1} onCommit={(v) => onCommit({ ...g, box: [g.box[0], g.box[1], v, g.box[3]] })} /><NumberField axis="H" value={g.box[3]} min={1} onCommit={(v) => onCommit({ ...g, box: [g.box[0], g.box[1], g.box[2], v] })} /></div>
  </>;
}

// ── sections ─────────────────────────────────────────────────
function Section({ title, children, right, id, holds }: { title: string; children: preact.ComponentChildren; right?: preact.ComponentChildren; id: string; holds?: string }) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('tramme.sec.' + id) !== '0'; } catch { return true; } });
  // folded, it opens when a row it holds is asked for (the transition band's settings: plan G3)
  const asked = !!holds && !!S.focusProp.value?.startsWith(`${holds}.`);
  useEffect(() => { if (asked && !open) setOpen(true); }, [asked]);
  const toggle = () => { setOpen(!open); try { localStorage.setItem('tramme.sec.' + id, open ? '0' : '1'); } catch { /* private */ } };
  return (
    <div class="section">
      <div class={`section-head${open ? ' open' : ''}`} onClick={toggle}>
        <Icon name="chevron" class="chev" /><span>{title}</span><span class="grow" />
        <span onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 2 }}>{right}</span>
      </div>
      {open && <div class="section-body">{children}</div>}
    </div>
  );
}

/** a part of a large effect (a grade's light, its colour wheels…), folded or open, remembered per effect type */
function FxGroup({ id, title, children }: { id: string; title: string; children: preact.ComponentChildren }) {
  const key = 'tramme.fxg.' + id;
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(key) !== '0'; } catch { return true; } });
  const toggle = () => { setOpen(!open); try { localStorage.setItem(key, open ? '0' : '1'); } catch { /* private */ } };
  if (!title) return <>{children}</>;
  return (
    <div class={`fx-group${open ? ' open' : ''}`}>
      <button class="fx-group-head" aria-expanded={open} onClick={toggle}><Icon name="chevron" class="chev" /><span>{title}</span></button>
      {open && children}
    </div>
  );
}

function SchemaRows({ ctx, schema, basePath, baseAddress, only }: { ctx: Ctx; schema: PropSchema; basePath: string; baseAddress: string; only?: (n: string, d: PropDef) => boolean }) {
  return <>{Object.entries(schema).filter(([n, d]) => !only || only(n, d)).map(([name, def]) => (
    <PropRow key={name} ctx={ctx} label={tr(def.label) || name} def={def} path={`${basePath}/${name}`} address={`${baseAddress}.${name}`} />
  ))}</>;
}

/** node props grouped by their schema `group` */
function grouped(schema: PropSchema, fallback: string): [string, PropSchema][] {
  const out = new Map<string, PropSchema>();
  for (const [n, d] of Object.entries(schema)) {
    if (d.hidden) continue;
    const g = d.group || fallback;
    if (!out.has(g)) out.set(g, {});
    out.get(g)![n] = d;
  }
  return [...out];
}

/** a shader layer's own names for its settings p1 to p4 (a surface's), a null hiding one */
function named(schema: PropSchema, props: Record<string, unknown> | undefined): PropSchema {
  const names = props?.names;
  if (!Array.isArray(names)) return schema;
  const out = { ...schema };
  ['p1', 'p2', 'p3', 'p4'].forEach((k, i) => {
    if (!out[k]) return;
    if (names[i] === null) delete out[k];
    else if (typeof names[i] === 'string') out[k] = { ...out[k], label: names[i] };
  });
  return out;
}

// ── layer inspector ──────────────────────────────────────────
function LayerInspector({ ctx, id }: { ctx: Ctx; id: string }) {
  const c = ctx.doc.compositions[ctx.compId];
  const layer = c.layers[id];
  if (!layer) return null;
  const reg = S.registry.value;
  const node = reg.hasNode(layer.type) ? reg.node(layer.type) : null;
  const lp = pointer('compositions', ctx.compId, 'layers', id);
  const setField = (k: string, v: unknown, label: string) => commit(label, v === undefined ? (k in layer ? [{ op: 'remove', path: `${lp}/${k}` }] : []) : [{ op: 'add', path: `${lp}/${k}`, value: v }]);
  const clipCandidates = Object.entries(c.layers).filter(([lid, l]) => lid !== id && reg.hasNode(l.type) && reg.node(l.type).path);
  const media = mediaOf(layer);
  return (
    <>
      <div class="insp-head">
        <div class="kind" style={{ color: kindColor(layer.type) }}><Icon name={kindIcon(layer.type)} /></div>
        <div class="names">
          <input class="lname" value={layer.name ?? id} spellcheck={false}
            onChange={(e) => setField('name', (e.target as HTMLInputElement).value || undefined, t('common.rename'))}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
          <div class="type">{node ? tr(node.title) : layer.type} · <span class="mono">{id}</span></div>
        </div>
      </div>
      <Section id="layer" title={t('inspector.layer')}>
        <div class="prop"><span /><span class="plabel static" title={t('common.in')}>{t('common.in')}</span><div class="pvalue">
          <NumberField value={layer.in ?? 0} step={1 / ctx.fps} min={0} unit="s" onCommit={(v) => setField('in', +snap(v, ctx.fps).toFixed(4), t('common.inPoint'))} />
        </div><span /></div>
        <div class="prop"><span /><span class="plabel static" title={t('common.out')}>{t('common.out')}</span><div class="pvalue">
          <NumberField value={layer.out ?? c.duration} step={1 / ctx.fps} min={0} unit="s" onCommit={(v) => setField('out', +snap(v, ctx.fps).toFixed(4), t('common.outPoint'))} />
        </div><span /></div>
        <div class="prop"><span /><span class="plabel static" title={t('inspector.visible')}>{t('inspector.visible')}</span><div class="pvalue"><div style={{ display: 'flex' }}><Toggle on={layer.visible !== false} onChange={(v) => setField('visible', v ? undefined : false, v ? t('common.show') : t('common.hide'))} /></div></div><span /></div>
        <div class="prop"><span /><span class="plabel static" title={t('inspector.blend')}>{t('inspector.blend')}</span><div class="pvalue">
          <Select value={layer.blend ?? 'normal'} options={BLEND_MODES.map((b) => [b, t(ENUM_LABEL[b])])} onChange={(v) => setField('blend', v === 'normal' ? undefined : v, t('inspector.blendMode'))} />
        </div><span /></div>
        <div class="prop"><span /><span class="plabel static" title={t('inspector.clip')}>{t('inspector.clip')}</span><div class="pvalue">
          <Select value={layer.clip ?? ''} options={[['', t('inspector.none')], ...clipCandidates.map(([lid, l]) => [lid, l.name || lid] as [string, string])]} onChange={(v) => setField('clip', v || undefined, t('inspector.clip'))} />
        </div><span /></div>
      </Section>
      {layer.type === 'video' && <VideoTrim ctx={ctx} id={id} />}
      {media && <SpeechSection asset={media} />}
      {node?.render.canvas2d || node?.container || !node ? (
        <Section id="transform" title={t('inspector.transform')}>
          <SchemaRows ctx={ctx} schema={TRANSFORM_SCHEMA} basePath={`${lp}/transform`} baseAddress={`${id}.transform`} />
        </Section>
      ) : null}
      {(node?.render.canvas2d || node?.container) && layer.type !== 'audio' ? (
        <Section id="animation" title={t('motion.section')}><AnimationRows id={id} /></Section>
      ) : null}
      {(layer.type === 'audio' || layer.type === 'video') && <Section id="studio" title={t('voiceStudio.section')}><VoiceStudio key={id} id={id} /></Section>}
      {layer.type === 'audio' && Array.isArray(staticValue(layer.props?.takes)) && <Section id="takes" title={t('recordSetup.takes')}><VoiceTakes key={id} id={id} /></Section>}
      {(layer.type === 'audio' || layer.type === 'video') && <Section id="eq" title={t('eq.section')}><EqPanel key={id} id={id} /></Section>}
      {(layer.type === 'audio' || layer.type === 'video') && <Section id="dynamics" title={t('dynamics.section')}><DynamicsPanel key={id} id={id} /></Section>}
      {lookRows(id).length > 0 && <Section id="look" title={t('look.section')}><LookRows id={id} /></Section>}
      {layer.type === 'captions' && <Section id="caption-style" title={t('captionStyle.section')}><CaptionStyleRows id={id} /></Section>}
      {layer.type === 'comp' && <InstanceSection ctx={ctx} id={id} />}
      <VertexRows ctx={ctx} id={id} />
      {layer.type === 'webscene' && <SceneParams ctx={ctx} id={id} />}
      {layer.type === 'webscene' && S.project.value && sceneFolder(staticValue(layer.props?.folder)) && (
        <Section id="scene-code" title={t('inspector.sceneFiles')}>
          <SceneCode projectId={S.project.value.id} folder={sceneFolder(staticValue(layer.props?.folder))!} />
        </Section>
      )}
      {node && grouped(named(node.props, layer.props), node.title).map(([g, schema]) => (
        <Section key={g} id={`${layer.type}.${g}`} title={tr(g)}>
          <SchemaRows ctx={ctx} schema={schema} basePath={`${lp}/props`} baseAddress={id} />
        </Section>
      ))}
      {!node && <div class="empty"><Icon name="alert" />{t('inspector.unknownTypeTypeAdd', { type: layer.type })}</div>}
      {node && layer.type !== 'audio' && <MasksSection ctx={ctx} base={lp} id={id} masks={layer.masks || []} />}
      {node && layer.type !== 'audio' && <EffectsSection ctx={ctx} base={lp} address={`${id}.effects`} effects={layer.effects || []} stage="layer" title={t('inspector.effects')} />}
    </>
  );
}

/** the columns of a table of the project's data, once the preview has read it: the ones it declares, else every key of its rows */
export function dataColumns(data: unknown): string[] {
  if (data && typeof data === 'object' && !Array.isArray(data) && Array.isArray((data as { columns?: unknown }).columns)) return ((data as { columns: { key: string }[] }).columns).map((c) => c.key);
  const rows = Array.isArray(data) ? data : data && typeof data === 'object' && Array.isArray((data as { series?: unknown }).series) ? (data as { series: unknown[] }).series : [];
  return [...new Set(rows.flatMap((r) => (r && typeof r === 'object' && !Array.isArray(r) ? Object.keys(r) : [])))];
}

/** a column of the table the layer reads (plan P3): its columns offered, « automatic » first; a column it no longer has still shown */
function ColumnField({ def, value, ctx, address, onCommit }: { def: PropDef; value: string; ctx: Ctx; address: string; onCommit: (v: unknown) => void }) {
  const layer = ctx.doc.compositions[ctx.compId]?.layers[address.split('.')[0]];
  const asset = staticValue(layer?.props?.[def.columnsOf!]);
  const [, bump] = useState(0);
  useEffect(() => {
    if (typeof asset !== 'string' || assetData(asset)) return;
    let tries = 0;
    const iv = setInterval(() => { if (assetData(asset) || ++tries > 25) { clearInterval(iv); bump((n) => n + 1); } }, 400);
    return () => clearInterval(iv);
  }, [asset]);
  const columns = typeof asset === 'string' ? dataColumns(assetData(asset)) : dataColumns(layer?.props?.values);
  const options: [string, string][] = [['', t('inspector.columnAuto')], ...columns.map((c) => [c, c] as [string, string])];
  if (value && !columns.includes(value)) options.push([value, t('inspector.columnMissing', { name: value })]);
  return <Select value={value} title={tr(def.label)} options={options} onChange={onCommit} />;
}

/**
 * The passage of the video file the layer plays: two handles on the file's whole
 * length. The left one slides the passage (the start in the file: the same piece
 * of the film, taken further), the right one lengthens or shortens it (the
 * layer's out point: the tail kept). Cut off a part of the video, or take a
 * piece of it only, without touching the layer's timing.
 */
function VideoTrim({ ctx, id }: { ctx: Ctx; id: string }) {
  const layer = ctx.doc.compositions[ctx.compId].layers[id];
  const asset = staticValue(layer.props?.video);
  const bar = useRef<HTMLDivElement>(null);
  // the file's length is known once the preview has loaded it: until then the
  // section waits (a few checks, then it gives up — the fields above remain)
  const [, bump] = useState(0);
  useEffect(() => {
    if (typeof asset !== 'string' || assetData(asset)) return;
    let tries = 0;
    const iv = setInterval(() => {
      if (assetData(asset) || ++tries > 25) { clearInterval(iv); bump((n) => n + 1); }
    }, 400);
    return () => clearInterval(iv);
  }, [asset]);
  if (typeof asset !== 'string') return null;
  const dur = Number((assetData(asset) as { duration?: number } | undefined)?.duration) || 0;
  if (!dur) return null;

  const c = ctx.doc.compositions[ctx.compId];
  const lp = pointer('compositions', ctx.compId, 'layers', id);
  const li = layer.in ?? 0, lo = layer.out ?? c.duration;
  const start = Math.max(0, Number(staticValue(layer.props?.start) ?? 0) || 0);
  const end = Math.min(dur, start + Math.max(1 / ctx.fps, lo - li));

  const drag = (which: 'start' | 'end') => (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const r = bar.current!.getBoundingClientRect();
    const at = (ev: PointerEvent) => snap(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)) * dur, ctx.fps);
    let ops: Op[] = [];
    const move = (ev: PointerEvent) => {
      const v = at(ev);
      if (which === 'start') {
        const s = Math.max(0, Math.min(end - 1 / ctx.fps, v));
        ops = s === start ? [] : [{ op: 'add', path: `${lp}/props/start`, value: +s.toFixed(4) }];
      } else ops = cutEndOps(ctx.doc, ctx.compId, id, v, dur, ctx.fps);
      if (ops.length) draft(ops); else cancelDraft();
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      if (ops.length) commit(t('inspector.trimVideo'), ops); else cancelDraft();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };

  return (
    <Section id="cut" title={t('inspector.trimInTheFile')}>
      <div class="trim-bar" ref={bar} title={t('inspector.trimInTheFileHint')} onPointerDown={(e) => e.stopPropagation()}>
        <span class="used" style={{ left: `${(start / dur) * 100}%`, width: `${((end - start) / dur) * 100}%` }} />
        <span class="handle" style={{ left: `${(start / dur) * 100}%` }} title={t('common.in')} onPointerDown={drag('start')} />
        <span class="handle" style={{ left: `${(end / dur) * 100}%` }} title={t('common.out')} onPointerDown={drag('end')} />
      </div>
      <div class="trim-read faint mono">
        <span>{fmtSeconds(start)} → {fmtSeconds(end)}</span>
        <span class="grow" />
        <span>{fmtSeconds(dur)}</span>
      </div>
    </Section>
  );
}

/** what the media of the layer says: transcribed when the user asks, then read by the captions and the assistant */
function SpeechSection({ asset }: { asset: string }) {
  const done = !!S.doc.value.assets[transcriptIdOf(asset)], again = done && !transcribing(asset);
  return (
    <Section id="speech" title={t('transcribe.section')} right={again && <button class="icon-btn sm" title={t('panel.transcribeAgain')} onClick={() => transcribe(asset)}><Icon name="loop" /></button>}>
      <div class="speech-row" data-tour="speech">
        <span class="faint">{done ? t('transcribe.readyHint') : t('transcribe.notYet')}</span>
        <TranscribeButton asset={asset} />
      </div>
    </Section>
  );
}

/** the drawn masks of a layer: add (a rectangle over the layer, to edit in the viewport), toggle, remove, reorder, their props */
function MasksSection({ ctx, base, id, masks }: { ctx: Ctx; base: string; id: string; masks: import('@tramme/core').Mask[] }) {
  const add = async () => {
    const mid = freshId(Object.fromEntries(masks.map((x) => [x.id, 1])), 'mask');
    // a rectangle over what the layer draws, when it knows its bounds
    let b: { x: number; y: number; w: number; h: number } | null = null;
    if (ctx.isolated) {
      const project = fileProject();
      try {
        const renderer = readyRenderer();
        const docUrl = new URL(project.docUrl, location.href).href, host = pluginHost(docUrl);
        await ensureDeclared(host, moduleItemsOf(ctx.doc, docUrl));
        if (!sameFileProject(project) || viewDoc.peek() !== ctx.doc) return;
        ensureSandboxDoc(host, { doc: ctx.doc, docUrl, loaded: (asset) => { try { return renderer.assets.get(asset); } catch { return null; } } });
        const [sample] = await host.evaluateLayers([id], ctx.t, ctx.compId);
        if (!sameFileProject(project) || viewDoc.peek() !== ctx.doc || S.compId.peek() !== ctx.compId || uiTime.peek() !== ctx.t) return;
        if (!sample || 'err' in sample) throw new Error(sample?.err ?? 'missing layer');
        const node = S.registry.peek().node(ctx.doc.compositions[ctx.compId].layers[id].type);
        b = node.bounds?.(sample.props, {} as never) ?? null;
      } catch (e) {
        if (sameFileProject(project)) toast(t('inspector.maskBoundsUnavailable', { error: (e as Error).message }));
        return;
      }
    } else {
      try { const L = ctx.ev.layerAt(id, ctx.t, ctx.compId); b = L.node.bounds?.(L.props, {} as never) ?? null; } catch { /* the default rectangle */ }
    }
    const path = b ? { v: [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]], closed: true } : MASK_SCHEMA.path.default;
    const value = { id: mid, props: { path } };
    commit(t('inspector.addAMask'), masks.length ? [{ op: 'add', path: `${base}/masks/-`, value }] : [{ op: 'add', path: `${base}/masks`, value: [value] }]);
  };
  return (
    <Section id="masks" title={t('inspector.masks')} right={<button class="icon-btn sm" title={t('inspector.addAMask')} onClick={add}><Icon name="plus" /></button>}>
      {masks.length === 0 && <div class="faint" style={{ padding: '2px 0 4px' }}>{t('inspector.noMasks')}</div>}
      {masks.map((mk, i) => (
        <div key={mk.id} class="fx">
          <div class="fx-head">
            <Toggle on={mk.enabled !== false} onChange={(v) => commit(v ? t('inspector.enableMask') : t('inspector.disableMask'), setAtOps(ctx.doc, `${base}/masks/${i}/enabled`, v))} />
            <span class="fx-title">{mk.id}</span>
            <button class="icon-btn xs" title={t('inspector.followATrack')} onClick={(e) => {
              const tracks = tracksOf(ctx.doc, ctx.compId);
              if (!tracks.length) { toast(t('inspector.noTrackYet')); return; }
              openMenu(e, tracks.map(([video, track, name]) => ({ label: `${name} · ${ctx.doc.compositions[ctx.compId].layers[video]?.name ?? video}`, icon: 'target' as const, onClick: () => commit(t('inspector.followATrack'), followTrackOps(ctx.doc, ctx.compId, id, mk.id, video, track, ctx.t)) })));
            }}><Icon name="target" /></button>
            <button class="icon-btn xs" title={t('inspector.moveUp')} disabled={i === 0} onClick={() => commit(t('inspector.maskOrder'), [{ op: 'move', from: `${base}/masks/${i}`, path: `${base}/masks/${i - 1}` }])}><Icon name="chevronDown" class="flip" /></button>
            <button class="icon-btn xs" title={t('common.remove')} onClick={() => commit(t('common.removeName', { name: mk.id }), [{ op: 'remove', path: `${base}/masks/${i}` }])}><Icon name="x" /></button>
          </div>
          {mk.enabled !== false && <SchemaRows ctx={ctx} schema={MASK_SCHEMA} basePath={`${base}/masks/${i}/props`} baseAddress={`${id}.masks.${mk.id}`} />}
        </div>
      ))}
    </Section>
  );
}

/** a list of effects (layer or composition) with their props, add / toggle / remove / reorder */
function EffectsSection({ ctx, base, address, effects, stage, title }: { ctx: Ctx; base: string; address: string; effects: import('@tramme/core').Effect[]; stage: 'layer' | 'finish'; title: string }) {
  const reg = S.registry.value;
  // the layer they are on, for what depends on its place (plan H1)
  const layerId = stage === 'layer' ? decodeURIComponent(base.split('/').pop()!).replace(/~1/g, '/').replace(/~0/g, '~') : null;
  const at = () => (layerId ? { doc: S.doc.peek(), compId: ctx.compId, id: layerId, t: ctx.t, reg } : undefined);
  const layer = layerId ? ctx.doc.compositions[ctx.compId]?.layers[layerId] : undefined;
  // a copied effect laid here: of this kind of stack, a new id (plan H1)
  const copied = copiedEffect.value, pastable = copied && reg.hasEffect(copied.type) && reg.effect(copied.type).stage === stage ? copied : null;
  const paste = () => {
    if (!pastable) return;
    const value = { ...structuredClone(pastable), id: freshId(Object.fromEntries(effects.map((x) => [x.id, 1])), pastable.id) };
    commit(t('inspector.pasteEffect'), effects.length ? [{ op: 'add', path: `${base}/effects/-`, value }] : [{ op: 'add', path: `${base}/effects`, value: [value] }]);
  };
  // held: the picture without its effects, to compare (a draft, nothing written)
  // (the inspector then draws the draft, its effects off: the release is heard wherever it happens)
  const before = () => { draft(effects.map((_, i) => ({ op: 'add' as const, path: `${base}/effects/${i}/enabled`, value: false }))); addEventListener('pointerup', cancelDraft, { once: true }); addEventListener('pointercancel', cancelDraft, { once: true }); };
  // an effect dragged by its head to another place in the stack
  const [dragging, setDragging] = useState<number | null>(null), from = useRef<number | null>(null);
  const drag = (i: number | null) => { from.current = i; setDragging(i); };
  const drop = (to: number) => { const i = from.current; if (i !== null && i !== to) commit(t('inspector.effectOrder'), [{ op: 'move', from: `${base}/effects/${i}`, path: `${base}/effects/${to}` }]); drag(null); };
  // the effects by their category (Colour, Effects, Distort…), each a section of the menu, so a grade is found among thirty effects
  const add = (e: MouseEvent) => {
    const byCategory = new Map<string, MenuItem[]>();
    // a path modifier only on a shape (plan J6)
    for (const fx of reg.listEffects().filter((x) => x.stage === stage && (!x.outline || (!!layer && takesPathMods(reg, layer.type))))) {
      const cat = tr(fx.category);
      if (!byCategory.has(cat)) byCategory.set(cat, []);
      byCategory.get(cat)!.push({
        label: tr(fx.title), icon: 'effects' as const,
        onClick: () => {
          const id = freshId(Object.fromEntries(effects.map((x) => [x.id, 1])), fx.type.split('.').pop()!);
          // with what makes it show at once, its corners on the layer's own (plan H1)
          const value = { id, type: fx.type, props: addedProps(fx, at()) };
          if (!commit(t('inspector.addName', { name: tr(fx.title) }), effects.length ? [{ op: 'add', path: `${base}/effects/-`, value }] : [{ op: 'add', path: `${base}/effects`, value: [value] }])) return;
          if (fx.needs) S.focusProp.value = `${address}.${id}.${fx.needs}`;
          // the shot's movement, read from its pictures (plan H7.3)
          if (fx.measures === 'motion' && layerId) void measureMotion(ctx.compId, layerId, id);
        },
      });
    }
    openMenu(e, byCategory.size > 1 ? [...byCategory].flatMap(([section, items]): MenuItem[] => [{ section }, ...items]) : [...byCategory.values()].flat());
  };
  return (
    <Section id={`fx.${stage}`} holds={address} title={title} right={<>
      {effects.length > 0 && <button class="icon-btn sm fx-compare" title={t('inspector.compareEffects')} onPointerDown={before}><Icon name="compare" /></button>}
      {pastable && <button class="icon-btn sm" title={t('inspector.pasteEffectName', { name: reg.hasEffect(pastable.type) ? tr(reg.effect(pastable.type).title) : pastable.type })} onClick={paste}><Icon name="paste" /></button>}
      <button class="icon-btn sm" title={t('inspector.addAnEffect')} onClick={add}><Icon name="plus" /></button>
    </>}>
      {effects.length === 0 && <div class="faint" style={{ padding: '2px 0 4px' }}>{t('inspector.noEffects')}</div>}
      {layerId && effects.length > 0 && (
        <div class="prop"><span /><span class="plabel static" title={t('inspector.effectsMixHint')}>{t('inspector.effectsMix')}</span><div class="pvalue">
          <NumberField value={Math.round((layer?.effectsMix ?? 1) * 100)} step={1} min={0} max={100} unit="%" onCommit={(v) => { const k = Math.min(100, Math.max(0, v)) / 100; commit(t('inspector.effectsMix'), k >= 1 ? (layer?.effectsMix === undefined ? [] : [{ op: 'remove', path: `${base}/effectsMix` }]) : [{ op: 'add', path: `${base}/effectsMix`, value: k }]); }} />
        </div><span /></div>
      )}
      {effects.map((fx, i) => {
        const def = reg.hasEffect(fx.type) ? reg.effect(fx.type) : null;
        const wanted = def?.needs && fx.enabled !== false && staticValue(fx.props?.[def.needs] as Prop) == null ? def.props[def.needs] : null;
        // what it costs on this layer: a mark when heavy, a word when heavy for nothing (plan H16)
        const cost = layer && def ? effectAdvice(reg, ctx.doc.compositions[ctx.compId], layer, fx) : null;
        return (
          <div key={fx.id} class={`fx${dragging === i ? ' dragging' : ''}`} onDragOver={(e) => { if (from.current !== null) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); drop(i); }}>
            <div class="fx-head" draggable onDragStart={(e) => { drag(i); e.dataTransfer?.setData('text/plain', fx.id); }} onDragEnd={() => drag(null)}>
              <Toggle on={fx.enabled !== false} onChange={(v) => commit(v ? t('inspector.enableEffect') : t('inspector.disableEffect'), setAtOps(ctx.doc, `${base}/effects/${i}/enabled`, v))} />
              <span class="fx-title" {...(def ? effectHelpOnHover(fx.type, def) : {})}>{def ? tr(def.title) : fx.type}</span>
              {cost?.heavy && <span class="fx-heavy" title={t('inspector.heavyEffectHint')}>{t('inspector.heavyEffect')}</span>}
              {def?.measures === 'motion' && layerId && <button class="icon-btn xs" title={t('inspector.measureMotion')} onClick={() => void measureMotion(ctx.compId, layerId, fx.id)}><Icon name="target" /></button>}
              {def && Object.keys(fx.props ?? {}).length > 0 && <button class="icon-btn xs" title={t('inspector.resetEffect')} onClick={() => commit(t('inspector.resetEffect'), [{ op: 'replace', path: `${base}/effects/${i}/props`, value: addedProps(def, at()) }])}><Icon name="undo" /></button>}
              <button class="icon-btn xs" title={t('inspector.copyEffect')} onClick={() => { copiedEffect.value = structuredClone(fx); toast(t('inspector.effectCopied', { name: def ? tr(def.title) : fx.type }), 'info'); }}><Icon name="copy" /></button>
              <button class="icon-btn xs" title={t('inspector.moveUp')} disabled={i === 0} onClick={() => commit(t('inspector.effectOrder'), [{ op: 'move', from: `${base}/effects/${i}`, path: `${base}/effects/${i - 1}` }])}><Icon name="chevronDown" class="flip" /></button>
              <button class="icon-btn xs" title={t('common.remove')} onClick={() => commit(t('common.removeName', { name: def ? tr(def.title) : fx.type }), [{ op: 'remove', path: `${base}/effects/${i}` }])}><Icon name="x" /></button>
            </div>
            {wanted && <div class="fx-needs"><Icon name="info" />{t('inspector.effectNeeds', { name: tr(wanted.label ?? def!.needs!) })}</div>}
            {cost?.advice && fx.enabled !== false && <div class="fx-needs fx-advice"><Icon name="info" />{t(cost.advice)}</div>}
            {def && fx.enabled !== false && (Object.values(def.props).some((d) => d.group)
              ? grouped(def.schemaOf?.(fx.props as never) ?? def.props, '').map(([g, schema]) => (
                <FxGroup key={g} id={`${fx.type}.${g}`} title={tr(g)}>
                  <SchemaRows ctx={ctx} schema={schema} basePath={`${base}/effects/${i}/props`} baseAddress={`${address}.${fx.id}`} />
                </FxGroup>
              ))
              : <SchemaRows ctx={ctx} schema={def.props} basePath={`${base}/effects/${i}/props`} baseAddress={`${address}.${fx.id}`} />)}
          </div>
        );
      })}
    </Section>
  );
}

// ── composition inspector ────────────────────────────────────
/** the languages a project can be written in, by their own names */
const PROJECT_LANGUAGES: [string, string][] = [['', ''], ['fr', 'Français'], ['en', 'English'], ['de', 'Deutsch'], ['es', 'Español'], ['it', 'Italiano'], ['pt', 'Português'], ['nl', 'Nederlands'], ['ar', 'العربية'], ['he', 'עברית'], ['tr', 'Türkçe'], ['ja', '日本語'], ['zh', '中文'], ['ko', '한국어'], ['hi', 'हिन्दी'], ['sw', 'Kiswahili'], ['yo', 'Yorùbá'], ['fon', 'Fɔngbè']];

function CompInspector({ ctx }: { ctx: Ctx }) {
  const c = ctx.doc.compositions[ctx.compId];
  const cp = pointer('compositions', ctx.compId);
  const reg = S.registry.value;
  const setComp = (k: string, v: unknown, label: string) => commit(label, [{ op: 'replace', path: `${cp}/${k}`, value: v }]);
  // a new size: the content carried along or left where it was, the person's choice (plan D1)
  const [resize, setResize] = useState<{ width: number; height: number; compId: string } | null>(null);
  const pending = resize?.compId === ctx.compId ? resize : null;
  const askSize = (width: number, height: number) => {
    if (width === c.width && height === c.height) { setResize(null); return; }
    if (!c.order.length) { commit(t('inspector.size'), [{ op: 'replace', path: `${cp}/width`, value: width }, { op: 'replace', path: `${cp}/height`, value: height }]); return; }
    setResize({ width, height, compId: ctx.compId });
  };
  const fitContent = () => {
    if (!pending) return;
    const r = fitContentOps(S.doc.peek(), ctx.compId, pending.width, pending.height);
    if (r.ops.length) commit(t('inspector.fitContent'), r.ops);
    if (r.left.length) toast(t('inspector.fitContentLeft', { n: r.left.length }), 'info', 5000);
    setResize(null);
  };
  const frameOnly = () => { if (pending) commit(t('inspector.frameOnly'), [{ op: 'replace', path: `${cp}/width`, value: pending.width }, { op: 'replace', path: `${cp}/height`, value: pending.height }]); setResize(null); };
  return (
    <>
      <div class="insp-head">
        <div class="kind"><Icon name="film" /></div>
        <div class="names">
          <input class="lname" value={c.name} spellcheck={false} onChange={(e) => setComp('name', (e.target as HTMLInputElement).value, t('inspector.renameComposition'))} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
          <div class="type">{t('common.composition')} · {c.width}×{c.height} · {t('common.nFps', { n: rateLabel(c.fps) })} · {fmtSeconds(c.duration)}</div>
        </div>
      </div>
      <Section id="language" title={t('inspector.languageSection')}>
        <div class="prop"><span /><span class="plabel static" title={t('inspector.projectLanguage')}>{t('inspector.projectLanguage')}</span><div class="pvalue">
          <Select value={docLanguage(ctx.doc) ?? ''} options={PROJECT_LANGUAGES.map(([v, l]) => [v, v ? l : t('inspector.noLanguage')])} onChange={(v) => commit(t('inspector.projectLanguage'), [{ op: ctx.doc.meta.lang === undefined ? 'add' : 'replace', path: '/meta/lang', value: v }])} />
        </div><span /></div>
        <div class="prop"><span /><span class="plabel static" title={t('inspector.typographyHint')}>{t('inspector.typography')}</span><div class="pvalue" style={{ display: 'flex' }}>
          <Toggle title={t('inspector.typography')} on={docTypography(ctx.doc)} onChange={(on) => commit(t('inspector.typography'), [{ op: ctx.doc.meta.typography === undefined ? 'add' : 'replace', path: '/meta/typography', value: on }])} />
        </div><span /></div>
      </Section>
      <Section id="variables" title={t('variables.title')}>
        <VariablesRows doc={ctx.doc} commit={commit} />
      </Section>
      <Section id="versions" title={t('versions.title')}>
        <VersionsRows doc={ctx.doc} commit={commit} />
      </Section>
      <Section id="comp" title={t('common.composition')}>
        <div class="prop"><span /><span class="plabel static" title={t('inspector.size')}>{t('inspector.size')}</span><div class="pvalue">
          <NumberField axis={t('inspector.w')} value={pending?.width ?? c.width} step={8} min={8} onCommit={(v) => askSize(Math.max(8, Math.round(v / 8) * 8), pending?.height ?? c.height)} />
          <NumberField axis={t('inspector.h')} value={pending?.height ?? c.height} step={2} min={2} onCommit={(v) => askSize(pending?.width ?? c.width, Math.max(2, Math.round(v / 2) * 2))} />
        </div><span /></div>
        {pending && (
          <div class="prop resize-ask"><span /><span class="faint">{t('inspector.resizeAsk', { size: `${pending.width}×${pending.height}` })}</span><div class="pvalue resize-choices">
            <button class="btn sm primary" title={t('inspector.fitContentHint')} onClick={fitContent}>{t('inspector.fitContent')}</button>
            <button class="btn sm" title={t('inspector.frameOnlyHint')} onClick={frameOnly}>{t('inspector.frameOnly')}</button>
            <button class="btn ghost sm" onClick={() => setResize(null)}>{t('common.cancel')}</button>
          </div><span /></div>
        )}
        <div class="prop"><span /><span class="plabel static" title={t('common.frameRate')}>{t('common.frameRate')}</span><div class="pvalue"><Select value={String(c.fps)} options={rateOptions(c.fps)} onChange={(v) => setComp('fps', Number(v), t('common.frameRate'))} /></div><span /></div>
        <div class="prop"><span /><span class="plabel static" title={t('common.duration')}>{t('common.duration')}</span><div class="pvalue"><NumberField value={c.duration} step={1 / c.fps} min={1 / c.fps} unit="s" onCommit={(v) => setComp('duration', +v.toFixed(4), t('common.duration'))} /></div><span /></div>
        <PropRow ctx={ctx} label={t('inspector.background')} def={{ type: 'color', default: null, nullable: true }} path={`${cp}/background`} address="$comp.background" />
      </Section>
      <Section id="layout-grid" title={t('inspector.layoutGrid')}>
        {([['columns', t('inspector.gridColumns'), 1, undefined], ['gutter', t('inspector.gridGutter'), 1, 'px'], ['margin', t('inspector.gridMargin'), 1, 'px'], ['step', t('inspector.gridStep'), 1, 'px']] as const).map(([k, label, step, unit]) => (
          <div key={k} class="prop" data-grid={k}><span /><span class="plabel static" title={label}>{label}</span><div class="pvalue">
            <NumberField value={c.layoutGrid?.[k] ?? 0} step={step} min={0} unit={unit} onCommit={(v) => { const ops = layoutGridOps(S.doc.peek(), ctx.compId, { ...(c.layoutGrid ?? {}), [k]: v }); if (ops.length) commit(t('inspector.layoutGridSet'), ops); }} />
          </div><span /></div>
        ))}
        <div class="prop"><span /><span class="faint">{t('inspector.layoutGridHint')}</span><span /></div>
      </Section>
      <ParamsSection ctx={ctx} />
      <Section id="blur" title={t('common.motionBlur')}>
        {c.motionBlur
          ? <SchemaRows ctx={ctx} schema={MOTION_BLUR_SCHEMA} basePath={`${cp}/motionBlur`} baseAddress="$comp.motionBlur" />
          : <button class="btn sm" onClick={() => commit(t('common.motionBlur'), [{ op: 'add', path: `${cp}/motionBlur`, value: { samples: 8, shutter: 0.5 } }])}><Icon name="plus" />{t('common.enable')}</button>}
      </Section>
      <Section id="camera" title={t('inspector.camera')}>
        {c.camera
          ? <SchemaRows ctx={ctx} schema={CAMERA_SCHEMA} basePath={`${cp}/camera`} baseAddress="$comp.camera" />
          : <button class="btn sm" onClick={() => commit(t('inspector.camera'), [{ op: 'add', path: `${cp}/camera`, value: {} }])}><Icon name="plus" />{t('common.enable')}</button>}
      </Section>
      <Section id="sound" title={t('settings.sound')}>
        <SchemaRows ctx={ctx} schema={SOUND_MIX_SCHEMA} basePath={`${cp}/sound`} baseAddress="$comp.sound" />
      </Section>
      <EffectsSection ctx={ctx} base={cp} address="$comp.effects" effects={c.effects || []} stage="finish" title={t('inspector.finishingEffects')} />
    </>
  );
}

// ── several layers at once (plan K14) ───────────────────────────

/** a number shared by several layers: their one value, or « mixed »; typed, a value for all or a change to each (+10, -=5, *1.2) */
function MultiNumber({ values, step, unit, axis, label, onChange }: { values: number[]; step: number; unit?: string; axis?: string; label: string; onChange: (f: (cur: number) => number, live: boolean) => void }) {
  const [text, setText] = useState<string | null>(null);
  const one = common(values.map((v) => +v.toFixed(6)));
  const startScrub = (e: PointerEvent) => {
    if (e.button !== 0 || document.activeElement === e.currentTarget) return;
    e.preventDefault();
    scrub(e, 0, step, (d) => onChange((cur) => cur + d, true), (d) => { if (d === null) cancelDraft(); else onChange((cur) => cur + d, false); });
  };
  // Enter then the blur it causes: one change, not two (a relative one would be made twice)
  const handled = useRef(false);
  const commitText = () => {
    if (text === null || handled.current) return;
    handled.current = true;
    const edit = parseEdit(text);
    setText(null);
    if (edit) onChange((cur) => applyEdit(edit, cur), false);
  };
  return (
    <div class={`field num${one.mixed ? ' mixed' : ''}`}>
      {axis && <span class="axis" onPointerDown={startScrub}>{axis}</span>}
      <input aria-label={axis ? `${label} ${axis}` : label} value={text ?? (one.mixed ? '' : fmtNum(one.value, step))} placeholder={one.mixed ? t('inspector.mixed') : undefined}
        onInput={(e) => { handled.current = false; setText((e.target as HTMLInputElement).value); }} onBlur={commitText}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { commitText(); (e.target as HTMLInputElement).blur(); }
          else if (e.key === 'Escape') { handled.current = true; setText(null); (e.target as HTMLInputElement).blur(); }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const k = (e.shiftKey ? 10 : e.altKey ? 0.1 : 1) * step * (e.key === 'ArrowUp' ? 1 : -1); setText(null); onChange((cur) => cur + k, false); }
        }} />
      {unit && <span class="unit">{unit}</span>}
    </div>
  );
}

/** the settings several layers share: each shows their one value, or « mixed »; a change writes every one of them, in one change */
function MultiInspector({ ctx, ids }: { ctx: Ctx; ids: string[] }) {
  const c = ctx.doc.compositions[ctx.compId], reg = S.registry.value;
  const valueOf = (id: string, name: string, def: PropDef) => { const r = evalSafe(ctx.ev, `${id}.${name}`, ctx.t, ctx.compId); return r.v === undefined ? def.default : r.v; };
  /** each layer's value changed by f, as one change (a key where it moves) */
  const write = (name: string, def: PropDef, label: string, f: (cur: unknown, id: string) => unknown, live: boolean) => {
    let doc = S.doc.peek();
    const ops: Op[] = [];
    for (const id of ids) {
      const o = editAtOps(doc, propPath(ctx.compId, id, name), f(valueOf(id, name, def), id), ctx.t, ctx.fps);
      ops.push(...o);
      doc = applyOps(doc, o).doc;
    }
    if (live) draft(ops); else commit(t('inspector.setOnN', { name: label, n: ids.length }), ops);
  };
  const row = (name: string, def: PropDef) => {
    const label = tr(def.label) || name, values = ids.map((id) => valueOf(id, name, def)), unit = def.unit ? UNIT[def.unit] : undefined, one = common(values);
    const step = stepOf(def);
    let field: preact.ComponentChildren;
    if (def.type === 'number') field = <MultiNumber values={values.map(Number)} step={step} unit={unit} label={label} onChange={(f, live) => write(name, def, label, (cur) => clampTo(def, f(Number(cur))), live)} />;
    else if (def.type === 'vec2') field = [0, 1].map((k) => <MultiNumber key={k} axis={k ? 'Y' : 'X'} values={values.map((v) => Number((v as number[])?.[k] ?? 0))} step={step} label={label}
      onChange={(f, live) => write(name, def, label, (cur) => { const v = [...((cur as number[]) ?? [0, 0])]; v[k] = f(Number(v[k] ?? 0)); return v; }, live)} />);
    else if (def.type === 'bool') field = <div style={{ display: 'flex' }} class={one.mixed ? 'mixed' : ''}><Toggle on={!one.mixed && !!one.value} onChange={(on) => write(name, def, label, () => on, false)} /></div>;
    else if (def.type === 'enum') field = <Select value={one.mixed ? '' : String(one.value)} options={[...(one.mixed ? [['', t('inspector.mixed')] as [string, string]] : []), ...def.options!.map((o) => [o, t(ENUM_LABEL[o] ?? o)] as [string, string])]} onChange={(v) => { if (v) write(name, def, label, () => v, false); }} />;
    // a colour, or a paint that is one plain colour in every layer (a gradient is set on one layer at a time)
    else if (def.type === 'color' || (def.type === 'paint' && values.every((v) => typeof v === 'string' || v === null))) field = one.mixed
      ? <button type="button" class="btn sm mixed-colour" title={t('inspector.mixed')} onClick={() => write(name, def, label, () => rawColor(values[0]), false)}>{t('inspector.mixed')}</button>
      : one.value === null ? <NullPaint onSet={() => write(name, def, label, () => '#FFFFFF', false)} />
      : <ColorField value={rawColor(one.value)} tokens={ctx.tokens} onDraft={(v) => write(name, def, label, () => v, true)} onCommit={(v) => write(name, def, label, () => v, false)} />;
    else if (def.type === 'paint') field = <span class="prop-note">{t('inspector.mixed')}</span>;
    else field = <TextInput value={one.mixed ? '' : String(one.value ?? '')} placeholder={one.mixed ? t('inspector.mixed') : undefined} label={label} onCommit={(v) => write(name, def, label, () => v, false)} />;
    return (
      <div class="prop" key={name} data-multi={name}>
        <span />
        <span class="plabel static" title={tr(def.description) || label}>{label}</span>
        <div class="pvalue">{field}</div>
        <span />
      </div>
    );
  };
  const transform = Object.entries(TRANSFORM_SCHEMA).filter(([, d]) => d.type === 'number' || d.type === 'vec2' || d.type === 'bool');
  const shared = Object.entries(sharedSchema(reg, ids.map((id) => c.layers[id].type)));
  return (
    <>
      <div class="multi-head"><Icon name="layers" /><span>{t('inspector.nLayersSelected', { n: ids.length })}</span><button class="btn sm" onClick={() => select([ids[0]])}>{t('inspector.inspectTheFirst')}</button></div>
      <Section id="multi-transform" title={t('inspector.transform')}>{transform.map(([n, d]) => row(`transform.${n}`, d))}</Section>
      {shared.length > 0 && <Section id="multi-shared" title={t('inspector.sharedSettings')}>{shared.map(([n, d]) => row(n, d))}</Section>}
      <p class="hint multi-hint">{t('inspector.relativeHint')}</p>
    </>
  );
}

const clampTo = (def: PropDef, v: number) => Math.min(def.max ?? Infinity, Math.max(def.min ?? -Infinity, v));

export function Inspector() {
  const doc = viewDoc.value, c = comp.value, now = uiTime.value, reg = S.registry.value;
  const compId = S.compId.value;
  const isolated = prefs.value.sandboxPreview || sandboxedDoc(doc);
  const ev = useMemo(() => new Evaluator(doc, reg, { data: assetData, allowExpressions: !isolated }), [doc, reg, isolated]);
  const ctx: Ctx = { doc, compId, t: now, fps: c.fps, ev, tokens: doc.tokens, isolated };
  setWireType((address) => addressType(doc, reg, compId, address));
  const sel = S.selection.value.filter((id) => c.layers[id]);
  if (sel.length > 1) return <div class="inspector"><MultiInspector ctx={ctx} ids={sel} /></div>;
  // a locked layer (by itself or its group) shows its settings without letting them change, and says why (plan K9)
  const lockedBy = sel.length ? layerLocked(c, sel[0]) : null;
  if (lockedBy) return (
    <div class="inspector">
      <div class="locked-note" role="status"><Icon name="lock" />{t('inspector.lockedName', { name: layerName(lockedBy, c.layers[lockedBy]) })}<button class="btn sm" onClick={() => commit(t('panel.unlock'), lockOps(doc, compId, [lockedBy]))}>{t('panel.unlock')}</button></div>
      <fieldset class="locked-fields" disabled inert><LayerInspector ctx={ctx} id={sel[0]} /></fieldset>
    </div>
  );
  return <div class="inspector">{sel.length ? <LayerInspector ctx={ctx} id={sel[0]} /> : <CompInspector ctx={ctx} />}</div>;
}

