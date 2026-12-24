// A layer added from the menu fits its composition (plan C7): an ink that would not show on the
// background comes from the project's text colour, an interface piece takes the theme of the
// background, and the lengths a node declares grow and shrink with the frame.

import { describe, expect, it } from 'vitest';
import { backdropOf, colourOf, contrastRatio, type TrammeDoc } from '@tramme/core';
import { builtinRegistry } from '@tramme/nodes';
import { newProject } from '@tramme/project';
import { fitOnAdd, newLayer } from '../src/model.ts';
import * as iface from '../../../plugins/interface.js';
import * as walkthrough from '../../../plugins/walkthrough.js';
import * as styk from '../../../plugins/styk.js';

const reg = builtinRegistry().clone().use(iface as never, 'interface.js').use(walkthrough as never, 'walkthrough.js').use(styk as never, 'styk.js');
const project = (w: number, h: number, background?: string) => {
  const doc = newProject({ name: 'F', width: w, height: h, fps: 30, duration: 4 }).doc as TrammeDoc;
  if (background) doc.compositions[doc.root].background = background;
  return doc;
};
const shows = (doc: TrammeDoc, v: unknown) => contrastRatio(colourOf(doc, v)!, backdropOf(doc, doc.root));

describe('a layer added from the menu', () => {
  it('draws its ink in a colour that shows on a dark project', () => {
    const doc = project(1920, 1080);
    const flock = newLayer(doc, doc.root, reg.node('flock'));
    expect(shows(doc, flock.props!.color)).toBeGreaterThanOrEqual(3);
    // the plain stick figure asks for the text colour; a project without one gets white or near-black
    delete (doc.tokens as Record<string, unknown>).text;
    const figure = fitOnAdd(doc, doc.root, reg.node('styk.figure'), { figure: styk.SIMPLE, color: '@text' });
    expect(shows(doc, figure.color)).toBeGreaterThanOrEqual(3);
  });

  it('keeps an ink that already shows', () => {
    const doc = project(1920, 1080, '#F7F5F0');
    expect(fitOnAdd(doc, doc.root, reg.node('flock'), {}).color).toBeUndefined();
  });

  it('gives an interface piece the theme of the background', () => {
    const dark = project(1920, 1080), light = project(1920, 1080, '#FAFAFA');
    expect(newLayer(dark, dark.root, reg.node('ui.ring')).props!.theme).toBe('dark');
    expect(newLayer(light, light.root, reg.node('ui.ring')).props!.theme).toBe('light');
  });

  it('scales the lengths a node declares with the frame', () => {
    const hd = project(1920, 1080), uhd = project(3840, 2160), small = project(1280, 720);
    expect(newLayer(hd, hd.root, reg.node('ui.badge')).props!.width).toBe(510);
    expect(newLayer(uhd, uhd.root, reg.node('ui.badge')).props!.width).toBe(1020);
    expect(newLayer(small, small.root, reg.node('ui.badge')).props!.width).toBe(340);
    expect(newLayer(hd, hd.root, reg.node('ui.cursor')).props!.scale).toBe(2);
    expect(newLayer(uhd, uhd.root, reg.node('ui.device')).props!.size).toEqual([1120, 2240]);
    expect(newLayer(uhd, uhd.root, reg.node('flock')).props!.size).toBe(20);
  });
});
