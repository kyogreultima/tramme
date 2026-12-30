// Editor entry. Two pages: / lists the projects (home), /p/<id> edits one.
// Opening a project loads its manifest, document and conversation from
// storage, starts the preview and mounts the editor. In personal mode the
// storage is this browser's, served by the service worker (mode.ts): it is
// started first.

import { spendProject } from './confirm.ts';
import { installShortcutRemap } from './ui/command-actions.ts';
import { exportQueue } from './export-queue.ts';
import { startMeasuring, trackPage } from './analytics.ts';
import { render } from 'preact';
// first: the browser's offer to install the app comes early
import './install.ts';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import { DOCUMENT } from '@tramme/project';
import { fromLaterVersion, upgradeDoc, type Op, type TrammeDoc } from '@tramme/core';
import { addVersion, bigChange, workTime } from './versions.ts';
import { api } from './api.ts';
import { preview } from './preview.ts';
import { bringBackUnsaved, comp, commit, elsewhere, hooks, load, S, screenDoc, select, setTime, undo } from './state.ts';
import { browserRoom, ROOM_LOW, roomAsk, roomLeft, setRoomSource } from './space.ts';
import { holdProject } from './tabs.ts';
import { measureRhythm } from './critic/rhythm.ts';
import { transcribeAsset } from './speech.ts';
import { aiRoute, callTool, chat, chatId, decided, loadChats, runTool, watchCompanion } from './ai/index.ts';
import { prefs, setPrefs } from './settings.ts';
import { setDropFrame } from './model.ts';
import { running, send, stop } from './ai/conversation.ts';
import { App } from './ui/App.tsx';
import { Home } from './ui/Home.tsx';
import { normalize, route, SPA_PATHS, startRouter } from './router.ts';
import { useEffect } from 'preact/hooks';
import { effect } from '@preact/signals';
import { AuthPage, type AuthMode } from './ui/AuthPage.tsx';
import { SpacePage } from './ui/Space.tsx';
import { AdminPage } from './ui/Admin.tsx';
import { Quick } from './ui/Quick.tsx';
import { messageFor, refreshAccount, verifyEmail } from './accounts.ts';
import { toast } from './state.ts';
import { fileProject, sameFileProject } from './files.ts';
import './theme/tokens.css';
import './theme/base.css';
import './theme/components.css';
import './screens/home.css';
import './screens/settings.css';
import './screens/account.css';
import './screens/conversation.css';
import './screens/studio.css';
import './screens/atelier.css';
import './screens/quick.css';
import './theme/frost.css';
import './theme/liquid-glass.css';
import { offerTours } from './tours/index.ts';
import { resumeRenders } from './ui/CloudRender.tsx';
import { resumeMoves } from './ui/BringDialog.tsx';
import { startPrefsSync } from './prefs-sync.ts';
import { startProject } from './start.ts';
import { t } from './i18n/index.ts';
import { boot, personal } from './mode.ts';
import { initDesktop } from './desktop.ts';
import { carryBodies, followBars, startBackButton } from './device.ts';
import { watchUpdates } from './version.ts';
import { copiesFor, startInstalled } from './installed.ts';
import { lift } from './nav.ts';

const root = document.getElementById('app')!;

function fail(title: string, message: string) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  root.innerHTML = `<div class="empty" style="height:100vh"><b>${esc(title)}</b><div class="mono">${esc(message)}</div><a class="btn" href="/">${esc(t('app.backToProjects'))}</a></div>`;
  lift();
}

/** the home screen's picture of the project, refreshed at most every 20 s after a save */
let lastThumb = -Infinity;
let lastThumbProject = '';
async function thumbnail(force = false) {
  const project = fileProject();
  const key = `${project.id}\0${project.docUrl}`;
  if (lastThumbProject !== key) { lastThumb = -Infinity; lastThumbProject = key; }
  if (!force && performance.now() - lastThumb < 20_000) return;
  lastThumb = performance.now();
  try {
    // where the user stands, or the middle of the main composition (the first frames are often empty)
    const c = S.doc.peek().compositions[S.doc.peek().root];
    const blob = await preview.thumbnail(S.time.peek() > 0 && S.compId.peek() === S.doc.peek().root ? S.time.peek() : c.duration / 2);
    if (!blob || !sameFileProject(project)) return;
    await api.write(project.id, 'thumbnail.webp', blob, { type: 'image/webp' });
    if (!sameFileProject(project)) return;
    if (S.project.peek().thumbnail !== 'thumbnail.webp') {
      const updated = await api.update(project.id, { thumbnail: 'thumbnail.webp' });
      if (sameFileProject(project)) S.project.value = updated;
    }
  } catch (e) { console.warn('[tramme] thumbnail:', (e as Error).message); }
}

/**
 * The versions the editor keeps on its own (plan S8.1): the film as it was before a big change (the assistant's, several
 * layers or a composition taken out) and after each hour of work, with the picture of the last save. Never two within
 * half a minute; their number is bounded apart from the named versions (versions.ts).
 */
function autoVersions() {
  let clock: { seconds: number; last: number | null } = { seconds: 0, last: null }, lastMade = -Infinity;
  return (before: TrammeDoc, ops: Op[], source: string) => {
    const now = performance.now() / 1000, why = bigChange(ops, source), work = workTime(clock, now);
    clock = work.clock;
    if ((!why && !work.due) || now - lastMade < 30) return;
    lastMade = now;
    const label = why === 'assistant' ? t('topbar.autoBeforeAssistant') : why === 'removed' ? t('topbar.autoBeforeRemoving') : t('topbar.autoHourOfWork');
    try {
      addVersion(fileProject(), before, label, { auto: true, thumb: 'project' }).catch((e) => console.warn('[tramme] version:', (e as Error).message));
    } catch { /* not a project of files: no versions */ }
  };
}

async function openProject(id: string) {
  const info = await api.info(id);
  const doc = await api.readText(id, DOCUMENT);
  if (!doc) throw new Error(t('app.projectIdHasNo', { id }));
  const raw = upgradeDoc(JSON.parse(doc.text));
  load(raw as TrammeDoc, info.manifest, api.fileUrl(id, DOCUMENT), doc.etag, fromLaterVersion(raw));
  document.title = `${info.manifest.name} · Tramme`;
  // the keys the user moved come before every other key handler of the page (plan L18)
  installShortcutRemap();
  render(<App />, root);
  lift();
  // the opening, measured (plan S13.1): the shell drawn, then the first picture (preview.ts), then the media
  performance.mark('tramme:shell');
  // little room left where the projects live in this browser: said now, with what can go (plan S13.4)
  if (personal) setRoomSource(browserRoom);
  void roomLeft().then((left) => {
    if (left === null || left >= ROOM_LOW) return;
    toast(t('room.lowToast', { left: t('topbar.nMb', { n: Math.round(left / 1e6) }) }), 'error', 12000, { label: t('room.see'), run: () => { roomAsk.value = { need: 0, left, answer: () => { roomAsk.value = null; } }; } });
  });
  // the project held by this tab, or shown as worked on in another one (plan S13.3); held, a change this browser kept and
  // the server never received (a tab closed before its save) is brought back (plan S13.2)
  void holdProject(id).then(() => { if (!elsewhere.peek()) return bringBackUnsaved(); }).catch((e) => console.warn('[tramme] recovery:', (e as Error).message));
  loadChats(info.files).catch((e) => console.warn('[tramme] conversations :', (e as Error).message)).finally(startProject);
  await preview.start();
  // a video too heavy for this machine's preview: a proxy offered, once (proxy-offer.ts)
  const opened = fileProject();
  setTimeout(() => {
    const base = new URL(S.docUrl.peek(), location.href);
    void import('./proxy-auto.ts').then(({ proxiesIfSlow }) => proxiesIfSlow(opened, (asset) => new URL(S.doc.peek().assets[asset].src, base).href)).catch(() => {});
  }, 2500);
  // the editor's tour, the first time a project opens
  setTimeout(() => offerTours('editor'), 700);
  hooks.afterSave = () => { thumbnail(); };
  hooks.beforeChange = autoVersions();
  hooks.copies = copiesFor;
  if (!info.manifest.thumbnail) setTimeout(() => thumbnail(true), 1500);
  // a handle for measurements and automated checks (tramme bench, bench/run.ts); runTool runs a tool of the / menu, its events returned;
  // send, running, chat and stop drive a turn of the assistant as the message box does; rhythm measures the composition on screen as the critic does
  const rhythm = () => measureRhythm(comp.peek().duration, (t) => preview.thumbnail(t, 480));
  // transcribe starts a media's transcription as its Transcribe button does (the proofs, scripts/proofs.ts); callTool runs one of the assistant's own tools as a model calls it
  // mixAudio: the composition's sound as the export mixes it (plan M1's checks read its samples)
  const mixAudio = async (o: Record<string, unknown> = {}) => {
    const { mixComposition } = await import('@tramme/render');
    return mixComposition(S.doc.peek(), S.compId.peek(), (id) => new URL(S.doc.peek().assets[id].src, new URL(S.docUrl.peek(), location.href)).href, o);
  };
  (window as any).__tramme = { api, setRoomSource, S, screenDoc, preview, select, setTime, undo, commit, setPrefs, runTool, callTool, decided, transcribe: transcribeAsset, exportQueue, send, running, chat, chatId, stop, aiRoute, rhythm, mixAudio };
}

const query = new URLSearchParams(location.search);
const AUTH_PAGES = new Set(['/login', '/signup', '/forgot']);

/** the page being shown: the home page or a page of the account, changed by the router without a load */
function Pages() {
  const { path, search } = route.value;
  const q = new URLSearchParams(search);
  const isHome = !AUTH_PAGES.has(path) && path !== '/space' && path !== '/admin' && !(path === '/' && q.get('reset'));
  // a page of the home page's has taken what the address carried (the words of the site): it goes back to being just "/"
  useEffect(() => { if (isHome && search) history.replaceState(null, '', '/'); }, [isHome, search]);
  if (AUTH_PAGES.has(path)) return <AuthPage key={path} mode={path.slice(1) as AuthMode} prompt={q.get('prompt') ?? undefined} />;
  if (path === '/space') return <SpacePage />;
  if (path === '/admin') return <AdminPage />;
  // the link of the mail of a forgotten password
  if (path === '/' && q.get('reset')) return <AuthPage key="reset" mode="reset" token={q.get('reset') ?? ''} />;
  return <Home />;
}

/** what the links of the mails and the sign-in with a provider leave in the address of the home page */
async function answerNotices(q: URLSearchParams) {
  const verify = q.get('verify'), failed = q.get('auth_error');
  if (failed) toast(messageFor(failed), 'error');
  if (verify) {
    const r = await verifyEmail(verify);
    toast(r.ok ? t('account.verify.done') : t('account.verify.failed'), r.ok ? 'info' : 'error');
    if (r.ok) void refreshAccount();
  }
}

const m = location.pathname.match(/^\/p\/([a-z0-9][a-z0-9-]{2,63})\/?$/);
// on the phone, a request's body goes to the app through the IPC: set before the first request
carryBodies();
boot().then(() => {
  // the quick bubble's own window: the bubble alone, none of the app around it
  if (location.pathname === '/quick') {
    document.documentElement.dataset.quick = '';
    render(<Quick />, root);
    lift();
    return;
  }
  // audience measurement: an option of the settings, off until turned on (analytics.ts)
  void startMeasuring();
  // the native app: a .tramme handed by the system imports like a dropped one
  initDesktop();
  startBackButton();
  followBars();
  // the plugins installed on this device, read once from where they are kept; a version the marketplace revoked is turned off
  void startInstalled().then(() => import('./market.ts')).then((m) => m.checkRevoked()).catch(() => {});
  // the local companion, found whenever it starts, on the home page and in the editor
  watchCompanion();
  // a newer version of the app, looked for on its own every twelve hours
  watchUpdates();
  // the exports on the server asked from this browser, followed until they are told over (CloudRender.tsx)
  resumeRenders();
  // the files earlier exports left in the browser's private storage (export-sink.ts)
  void import('./export-sink.ts').then((m) => m.clearExportLeftovers()).catch(() => {});
  // the projects the last page of this window was moving
  void resumeMoves();
  // signed in, the preferences are the account's, the same on every device (prefs-sync.ts)
  startPrefsSync();
  // the problems of the film read again once the editing rests (plan R2): the counter by the picture, the layer list's filter
  void import('./problems.ts').then((x) => x.startProblems()).catch(() => {});
  // the paid generations noted in the journal of the project open (plan R5)
  spendProject(() => S.project.peek()?.id ?? '');
  // the timecode drops frame numbers at 29.97 and 59.94 as the settings say (plan N3)
  effect(() => setDropFrame(prefs.value.dropFrame));
  // a medium saved over by another program read again: its files' versions noted as a project opens, compared when
  // the window comes back (plan N14)
  const catchChanges = () => { if (S.project.peek()?.id) void import('./media-use-run.ts').then((x) => x.catchMediaChanges()).catch(() => {}); };
  effect(() => { if (S.project.value?.id) catchChanges(); });
  window.addEventListener('focus', catchChanges);
  if (m) {
    trackPage(location.pathname);
    openProject(m[1]).catch((e) => {
      S.loadError.value = (e as Error).message;
      fail(t('app.couldNotOpenThe'), (e as Error).message);
    });
  } else {
    // anything else is the home page; its pages and the account's change without a load from here on
    if (!SPA_PATHS.has(normalize(location.pathname))) history.replaceState(null, '', '/');
    startRouter();
    // each page of the home and the account, as the router changes them
    effect(() => trackPage(route.value.path));
    render(<Pages />, root);
    lift();
    void answerNotices(query);
  }
}, (e) => fail(t('personal.cannotStart'), (e as Error).message));
