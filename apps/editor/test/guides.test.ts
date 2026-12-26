// Rulers, guides and the layout grid (plan K3).
import { describe, expect, it } from 'vitest';
import { applyOps, validate } from '@tramme/core';
import { newProject } from '@tramme/project';
import { addGuideOps, clearGuidesOps, gridColumns, gridLines, layoutGridOps, lockGuidesOps, moveGuideOps, rulerMarks } from '../src/guides.ts';
import { editorRegistry } from '../src/vocabulary.ts';

const reg = editorRegistry();
const film = () => newProject({ name: 'Guides', width: 1280, height: 720, fps: 30, duration: 2 }).doc;

describe('guides', () => {
  it('adds, moves, takes off and locks guides, kept in the composition, each a change undone in one', () => {
    let doc = film();
    const a = applyOps(doc, addGuideOps(doc, 'main', 'x', 400.04));
    doc = a.doc;
    expect(doc.compositions.main.guides).toEqual({ x: [400] });
    expect(validate(doc, reg)).toEqual([]);
    expect(addGuideOps(doc, 'main', 'x', 400)).toEqual([]);
    doc = applyOps(doc, addGuideOps(doc, 'main', 'x', 120)).doc;
    doc = applyOps(doc, addGuideOps(doc, 'main', 'y', 900)).doc;
    // kept within the frame, in order
    expect(doc.compositions.main.guides).toEqual({ x: [120, 400], y: [720] });
    doc = applyOps(doc, moveGuideOps(doc, 'main', 'x', 1, 640)).doc;
    expect(doc.compositions.main.guides!.x).toEqual([120, 640]);
    // dragged back onto its ruler: gone
    doc = applyOps(doc, moveGuideOps(doc, 'main', 'y', 0, -5)).doc;
    expect(doc.compositions.main.guides).toEqual({ x: [120, 640] });
    const locked = applyOps(doc, lockGuidesOps(doc, 'main', true));
    expect(locked.doc.compositions.main.guides!.locked).toBe(true);
    expect(applyOps(locked.doc, locked.inverse).doc).toEqual(doc);
    const cleared = applyOps(doc, clearGuidesOps(doc, 'main')).doc;
    expect(cleared.compositions.main.guides).toBeUndefined();
  });
  it('lays out columns inside margins with gutters, and gives the lines the picture snaps to', () => {
    let doc = film();
    doc = applyOps(doc, layoutGridOps(doc, 'main', { columns: 12, gutter: 20, margin: 80, step: 0 })).doc;
    expect(doc.compositions.main.layoutGrid).toEqual({ columns: 12, gutter: 20, margin: 80 });
    expect(validate(doc, reg)).toEqual([]);
    const cols = gridColumns(doc.compositions.main);
    expect(cols).toHaveLength(12);
    expect(cols[0][0]).toBe(80);
    expect(cols[11][1]).toBeCloseTo(1200, 6);
    expect(cols[1][0] - cols[0][1]).toBeCloseTo(20, 6);
    const lines = gridLines({ ...doc.compositions.main, guides: { x: [333] } });
    expect(lines.xs).toEqual(expect.arrayContaining([80, 1200, 333]));
    expect(lines.ys).toEqual([80, 640]);
    // a step of 40: its lines too; nothing set: the grid taken off
    expect(gridLines({ width: 400, height: 200, layoutGrid: { step: 40 } }).xs).toEqual([40, 80, 120, 160, 200, 240, 280, 320, 360]);
    expect(applyOps(doc, layoutGridOps(doc, 'main', {})).doc.compositions.main.layoutGrid).toBeUndefined();
  });
  it('marks the rulers more finely as the picture is zoomed in', () => {
    const at100 = rulerMarks(1280, 1), at25 = rulerMarks(1280, 0.25);
    expect(at100.filter((m) => m.label).map((m) => m.at).slice(0, 3)).toEqual([0, 100, 200]);
    expect(at25.filter((m) => m.label).map((m) => m.at).slice(0, 3)).toEqual([0, 250, 500]);
    expect(rulerMarks(1280, 8).filter((m) => m.label)[1].at).toBe(10);
  });
});
