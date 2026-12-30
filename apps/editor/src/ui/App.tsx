// A project open: the simple view (a newcomer's, plan S6.1), the studio (the film
// directed in notes) or the atelier. The atelier's layout: top bar; layers | viewport over transport
// and timeline | inspector over assistant. Under 760 px its panels become
// tabs below the viewport, Effects among them (what can be added, as tiles).

import { useEffect } from 'preact/hooks';
import { S } from '../state.ts';
import { prefs } from '../settings.ts';
import { Assistant } from './Assistant.tsx';
import { useSize } from './controls.tsx';
import { Icon } from './icons.tsx';
import { Inspector } from './Inspector.tsx';
import { LeftPanel, tab as leftTab } from './LeftPanel.tsx';
import { studio } from '../studio.ts';
import { ShelfPanel } from './Shelf.tsx';
import { Overlays, useShortcuts } from './shell.tsx';
import { Simple } from './Simple.tsx';
import { Studio } from './Studio.tsx';
import { Bottom, Transport } from './Timeline.tsx';
import { TopBar } from './TopBar.tsx';
import { Viewport } from './Viewport.tsx';
import { DropVeil, useFileDrops } from './file-drop.tsx';
import { t } from '../i18n/index.ts';

const TABS: [typeof S.mobileTab.value, string, string][] = [
  ['viewport', t('common.image'), 'image'], ['layers', t('common.layers'), 'layers'], ['timeline', t('common.timeline'), 'timeline'], ['inspector', t('app.properties'), 'sliders'], ['effects', t('inspector.effects'), 'effects'], ['ai', t('common.assistant'), 'chat'],
];

function Atelier() {
  useShortcuts();
  const [leftW, leftHandle] = useSize('left', 248, 180, 440);
  const [rightW, rightHandle] = useSize('right', 320, 260, 520);
  const [bottomH, bottomHandle] = useSize('bottom', 300, 140, 640);
  const [aiH, aiHandle] = useSize('ai', 340, 160, 900);
  return (
    <div class="app" data-tab={S.mobileTab.value}>
      <TopBar />
      {/* the viewport and the timeline keep 480 px when the screen has them: the side panels give way, down to their least */}
      <div class="workspace" style={{ gridTemplateColumns: `minmax(180px, ${leftW}px) var(--gutter) minmax(min(480px, calc(100% - 440px - 6 * var(--gutter))), 1fr) var(--gutter) minmax(260px, ${rightW}px)` }}>
        <aside class="col left panel" data-tour="left-panel"><LeftPanel /></aside>
        <div class="resizer v" title={t('app.dragToResize')} {...leftHandle('x', 1)} />
        <main class="center">
          <Viewport />
          <div class="resizer h" title={t('app.dragToResize')} {...bottomHandle('y', -1)} />
          <section class="bottom panel" style={{ height: bottomH }}>
            <Transport />
            <div class="timeline-wrap" style={{ display: 'flex', flex: 1, minHeight: 0, flexDirection: 'column' }}><Bottom /></div>
          </section>
        </main>
        <div class="resizer v" title={t('app.dragToResize')} {...rightHandle('x', -1)} />
        <aside class="col right">
          <div class="inspector-wrap panel panel-body" data-tour="inspector" style={{ flex: 1, minHeight: 96 }}><Inspector /></div>
          <div class="resizer h" data-tour="ai-resizer" title={t('app.resizeChat')} {...aiHandle('y', -1)} />
          <Assistant style={{ height: aiH, flex: '0 1 auto' }} />
        </aside>
        {/* the phone's tab of what can be added (a computer adds from the layers' menu) */}
        {S.mobileTab.value === 'effects' && <section class="effects-tab panel"><ShelfPanel /></section>}
      </div>
      <nav class="mobile-tabs">
        {TABS.map(([id, label, icon]) => (
          <button key={id} class={S.mobileTab.value === id ? 'on' : ''} onClick={() => { S.mobileTab.value = id; }}><Icon name={icon} /><span>{label}</span></button>
        ))}
      </nav>
      <Overlays />
    </div>
  );
}

export function App() {
  // files from the desktop taken anywhere in the open project, a veil saying where they go (plan C16)
  useFileDrops();
  // a project made from a template opens on what to fill in (plan S2.2)
  const project = S.project.value?.id;
  useEffect(() => {
    if (!project || !S.doc.peek().meta.fields?.length) return;
    studio.panel.value = 'fill';
    leftTab.value = 'fill';
  }, [project]);
  const view = prefs.value.view;
  return <>{view === 'simple' ? <Simple /> : view === 'studio' ? <Studio /> : <Atelier />}<DropVeil /></>;
}
