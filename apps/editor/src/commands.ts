// The editor's commands in one table (plan K18): each with its name (an interface text's key), its key, its group and
// its icon. The menus, the command search (Ctrl+K), the help and the assistant read it; what each one does, and when it
// can be done, is bound beside the interface (ui/command-actions.ts).

import { m } from './i18n/index.ts';

export type CommandGroup = 'layer' | 'arrange' | 'edit' | 'view' | 'tool' | 'timeline';

export interface CommandDef {
  id: string;
  /** the interface text's key of its name */
  label: string;
  /** its key, as the menus show it (Ctrl is Cmd on a Mac) */
  keys?: string;
  group: CommandGroup;
  icon?: string;
  /** where its key works when it is not everywhere: over the timeline, a key the picture also uses (plan L17) */
  where?: 'timeline';
}

export const COMMANDS: CommandDef[] = [
  // the chosen layers
  { id: 'cut', label: m('panel.cut'), keys: 'Ctrl+X', group: 'layer', icon: 'cut' },
  { id: 'copy', label: m('common.copy'), keys: 'Ctrl+C', group: 'layer', icon: 'copy' },
  { id: 'paste', label: m('panel.paste'), keys: 'Ctrl+V', group: 'layer', icon: 'paste' },
  { id: 'pasteInPlace', label: m('timeline.pasteInPlace'), keys: 'Ctrl+Shift+V', group: 'layer', icon: 'paste' },
  { id: 'pasteAttributes', label: m('panel.pasteAttributes'), keys: 'Ctrl+Alt+V', group: 'layer', icon: 'paste' },
  { id: 'duplicate', label: m('common.duplicate'), keys: 'Ctrl+D', group: 'layer', icon: 'copy' },
  { id: 'delete', label: m('common.delete'), keys: 'Delete', group: 'layer', icon: 'trash' },
  { id: 'selectAll', label: m('commands.selectAll'), keys: 'Ctrl+A', group: 'layer', icon: 'layers' },
  { id: 'group', label: m('panel.group'), keys: 'Ctrl+G', group: 'layer', icon: 'group' },
  { id: 'ungroup', label: m('panel.ungroup'), keys: 'Ctrl+Shift+G', group: 'layer', icon: 'group' },
  { id: 'precompose', label: m('panel.precompose'), group: 'layer', icon: 'comp' },
  { id: 'hide', label: m('commands.hideShow'), keys: 'Ctrl+Shift+H', group: 'layer', icon: 'eyeOff' },
  { id: 'lock', label: m('commands.lockUnlock'), keys: 'Ctrl+Shift+K', group: 'layer', icon: 'lock' },
  { id: 'isolate', label: m('panel.isolate'), keys: 'S', group: 'layer', icon: 'eye' },
  { id: 'unlockAll', label: m('panel.unlockAll'), group: 'layer', icon: 'unlock' },
  { id: 'flipH', label: m('panel.flipH'), group: 'layer', icon: 'distributeH' },
  { id: 'flipV', label: m('panel.flipV'), group: 'layer', icon: 'distributeV' },
  { id: 'cascade', label: m('cascade.menu'), group: 'layer', icon: 'distributeH' },
  { id: 'renameSeries', label: m('tidy.renameSeries'), group: 'layer', icon: 'text' },
  { id: 'sortByStart', label: m('tidy.sortByStart'), group: 'layer', icon: 'layers' },
  { id: 'resetTransform', label: m('panel.resetTransform'), group: 'layer', icon: 'loop' },
  // their place in the stack
  { id: 'front', label: m('panel.bringToFront'), keys: 'Ctrl+Shift+]', group: 'arrange' },
  { id: 'forward', label: m('panel.bringForward'), keys: 'Ctrl+]', group: 'arrange' },
  { id: 'backward', label: m('panel.sendBackward'), keys: 'Ctrl+[', group: 'arrange' },
  { id: 'back', label: m('panel.sendToBack'), keys: 'Ctrl+Shift+[', group: 'arrange' },
  // the project
  { id: 'undo', label: m('commands.undo'), keys: 'Ctrl+Z', group: 'edit', icon: 'undo' },
  { id: 'redo', label: m('commands.redo'), keys: 'Ctrl+Shift+Z', group: 'edit', icon: 'redo' },
  { id: 'save', label: m('commands.save'), keys: 'Ctrl+S', group: 'edit', icon: 'download' },
  { id: 'settings', label: m('commands.settings'), keys: 'Ctrl+,', group: 'edit', icon: 'gear' },
  { id: 'search', label: m('commands.search'), keys: 'Ctrl+K', group: 'edit', icon: 'search' },
  { id: 'cover', label: m('cover.title'), group: 'edit', icon: 'image' },
  { id: 'cover-compare', label: m('coverc.title'), group: 'edit', icon: 'image' },
  // the picture's view
  { id: 'fit', label: m('viewport.fit'), keys: 'Shift+1', group: 'view', icon: 'zoomFit' },
  { id: 'frameSelection', label: m('viewport.frameSelection'), keys: 'Shift+2', group: 'view', icon: 'frame' },
  { id: 'actualSize', label: m('commands.actualSize'), keys: 'Ctrl+0', group: 'view' },
  { id: 'zoomIn', label: m('commands.zoomIn'), keys: 'Ctrl++', group: 'view', icon: 'plus' },
  { id: 'zoomOut', label: m('commands.zoomOut'), keys: 'Ctrl+-', group: 'view', icon: 'minus' },
  { id: 'rulers', label: m('viewport.rulers'), group: 'view', icon: 'ruler' },
  { id: 'grid', label: m('viewport.grid'), group: 'view', icon: 'grid' },
  { id: 'safe', label: m('viewport.safeZones'), group: 'view', icon: 'safe' },
  { id: 'magnet', label: m('commands.magnet'), group: 'view', icon: 'magnet' },
  { id: 'depthView', label: m('depth.title'), group: 'view', icon: 'layers' },
  // the tools of the picture (plan K12)
  { id: 'tool.select', label: m('viewport.tool_select'), keys: 'V', group: 'tool', icon: 'cursor' },
  { id: 'tool.text', label: m('viewport.tool_text'), keys: 'T', group: 'tool', icon: 'text' },
  { id: 'tool.rect', label: m('viewport.tool_rect'), keys: 'R', group: 'tool', icon: 'rect' },
  { id: 'tool.ellipse', label: m('viewport.tool_ellipse'), keys: 'E', group: 'tool', icon: 'ellipse' },
  { id: 'tool.line', label: m('viewport.tool_line'), keys: 'Shift+L', group: 'tool', icon: 'line' },
  { id: 'tool.arrow', label: m('viewport.tool_arrow'), group: 'tool', icon: 'arrow' },
  { id: 'tool.pen', label: m('viewport.tool_pen'), keys: 'P', group: 'tool', icon: 'bezier' },
  { id: 'tool.pencil', label: m('viewport.tool_pencil'), keys: 'N', group: 'tool', icon: 'pencil' },
  { id: 'tool.hand', label: m('viewport.tool_hand'), keys: 'H', group: 'tool', icon: 'hand' },
  { id: 'tool.camera', label: m('viewport.tool_camera'), keys: 'C', group: 'tool', icon: 'film' },
  { id: 'tool.dropper', label: m('viewport.tool_dropper'), keys: 'D', group: 'tool', icon: 'dropper' },
  { id: 'copyPosition', label: m('commands.copyPosition'), group: 'layer', icon: 'copy' },
  { id: 'pastePosition', label: m('commands.pastePosition'), group: 'layer', icon: 'paste' },
  // time
  { id: 'play', label: m('commands.play'), keys: 'Space', group: 'timeline', icon: 'play' },
  { id: 'watch', label: m('watch.open'), keys: 'Shift+F', group: 'view', icon: 'expand' },
  { id: 'split', label: m('timeline.split'), keys: 'Ctrl+B', group: 'timeline', icon: 'cut' },
  { id: 'blade', label: m('timeline.blade'), keys: 'C', group: 'timeline', icon: 'cut', where: 'timeline' },
  { id: 'trimIn', label: m('commands.trimIn'), keys: 'Q', group: 'timeline' },
  { id: 'trimOut', label: m('commands.trimOut'), keys: 'W', group: 'timeline' },
  { id: 'link', label: m('timeline.linkClips'), keys: 'L', group: 'timeline', icon: 'link' },
  { id: 'unlink', label: m('timeline.unlinkClips'), keys: 'Ctrl+Shift+L', group: 'timeline', icon: 'link' },
  { id: 'marker', label: m('timeline.addMarkerHere'), keys: 'M', group: 'timeline', icon: 'marker' },
  { id: 'zoomSelection', label: m('timeline.zoomSelection'), keys: 'Shift+S', group: 'timeline', icon: 'expand' },
  { id: 'loopSelection', label: m('timeline.loopSelection'), group: 'timeline', icon: 'loop' },
  { id: 'goIn', label: m('timeline.goIn'), keys: 'Shift+I', group: 'timeline', icon: 'start' },
  { id: 'goOut', label: m('timeline.goOut'), keys: 'Shift+O', group: 'timeline', icon: 'end' },
  { id: 'record', label: m('record.button'), keys: 'A', group: 'timeline', icon: 'keyframe' },
  { id: 'prevKey', label: m('keys.previous'), keys: 'J', group: 'timeline' },
  { id: 'nextKey', label: m('keys.next'), keys: 'K', group: 'timeline' },
  { id: 'onBeats', label: m('beats.onBeats'), group: 'timeline', icon: 'audio' },
];

export const commandById = (id: string) => COMMANDS.find((c) => c.id === id);

/** each group's name (an interface text's key), in the order the settings and the shortcut sheet show them */
export const COMMAND_GROUPS: Record<CommandGroup, string> = {
  layer: m('shortcuts.groupLayer'), arrange: m('shortcuts.groupArrange'), edit: m('shortcuts.groupEdit'),
  view: m('shortcuts.groupView'), tool: m('shortcuts.groupTool'), timeline: m('shortcuts.groupTimeline'),
};

/** the commands as a plain list for the help and the assistant: name (in the language given) and key */
export function commandList(name: (key: string) => string, keys: Record<string, string | undefined> = {}): { id: string; name: string; keys?: string; group: CommandGroup }[] {
  return COMMANDS.map((c) => { const k = c.id in keys ? keys[c.id] : c.keys; return { id: c.id, name: name(c.label), ...(k ? { keys: k } : {}), group: c.group }; });
}
