// The simple view (plan S6.1): the film, its play, and what to change in it beside it (its texts, its pictures, its
// length: the fill panel, on a template's fields or on those the film shows), the export in the top bar. Where a
// newcomer starts; the studio and the atelier are one click away in the top bar. An empty film says what to add.

import { S } from '../state.ts';
import { FillPanel } from './FillPanel.tsx';
import { EmptyFilm } from './LeftPanel.tsx';
import { Overlays, useShortcuts } from './shell.tsx';
import { Transport } from './Timeline.tsx';
import { TopBar } from './TopBar.tsx';
import { Viewport } from './Viewport.tsx';

export function Simple() {
  useShortcuts();
  const c = S.doc.value.compositions[S.compId.value];
  const empty = !c || Object.keys(c.layers).length === 0;
  return (
    <div class="simple" data-simple>
      <TopBar />
      <div class="simple-body">
        <main class="simple-film">
          <section class="simple-stage"><Viewport bare inset={[16, 16, 16, 16]} /></section>
          <section class="simple-transport panel"><Transport simple /></section>
        </main>
        <aside class="simple-side panel panel-body">{empty ? <EmptyFilm /> : <FillPanel />}</aside>
      </div>
      <Overlays />
    </div>
  );
}
