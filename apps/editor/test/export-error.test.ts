// An export that stopped says what to do (plan D12): the three causes told apart (a missing file, a
// file the browser cannot decode, the layer's own error), the layer and the moment, and a report to
// copy that holds nothing of the project.
import { describe, expect, it } from 'vitest';
import { newProject } from '@tramme/project';
import { explainExportError, exportReport } from '../src/export-error.ts';

const layerError = (reason: string, t = 2.5) => Object.assign(new Error(`layer failed: ${reason}`), { layer: { id: 'clip', name: 'Holiday clip', compId: 'main', t, reason } });

describe('an export that stopped', () => {
  it('tells a missing file from one the browser cannot decode, and from the layer’s own error', () => {
    const missing = explainExportError(layerError('asset "v1" (assets/beach.mp4): HTTP 404'));
    expect(missing).toMatchObject({ cause: 'missing', time: 2.5, asset: { id: 'v1', src: 'assets/beach.mp4' }, layer: { id: 'clip', asset: 'v1' } });
    expect(missing.text).toBe('The layer “Holiday clip” stopped the export at 2.50 s: the file beach.mp4 is missing. Put it back in the project, or export without this layer.');
    const decode = explainExportError(layerError('video codec not supported by this browser (hev1)'));
    expect(decode.cause).toBe('decode');
    expect(decode.text).toMatch(/cannot decode the file Holiday clip/);
    const own = explainExportError(layerError('the expression divides by zero', 4));
    expect(own).toMatchObject({ cause: 'layer', time: 4 });
    expect(own.text).toBe('The layer “Holiday clip” stopped the export at 4.00 s: the expression divides by zero');
  });

  it('finds the layer that uses a file refused before the first frame', () => {
    const { doc } = newProject({ name: 'p', width: 640, height: 360, fps: 30, duration: 5 });
    const c = doc.compositions[doc.root];
    c.layers = { logo: { type: 'image', name: 'Logo', in: 1.5, props: { asset: 'img7' } } };
    c.order = ['logo'];
    const p = explainExportError(new Error('asset "img7" (assets/logo.png): The source image cannot be decoded'), doc);
    expect(p).toMatchObject({ cause: 'decode', time: 1.5, layer: { id: 'logo', compId: doc.root, asset: 'img7' } });
    expect(p.text).toBe('This browser cannot decode the file logo.png. The layer “Logo” uses it, from 1.50 s. Convert it (MP4 H.264, PNG, WAV) and import it again.');
    expect(explainExportError(new Error('asset "img8" (assets/gone.png): HTTP 404'), doc)).toMatchObject({ cause: 'missing', text: 'The file gone.png is missing, so the export could not start. Put it back in the project.' });
    expect(explainExportError(new Error('the GPU was lost'))).toMatchObject({ cause: 'other', text: 'the GPU was lost' });
  });

  it('copies a report with the version, the browser, the choices and the message, the project’s names left out', () => {
    const p = explainExportError(layerError('asset "v1" (assets/beach.mp4): HTTP 404'));
    const report = exportReport(p, { format: 'mp4', level: 'high', doc: { secret: true }, picked: {}, scale: 0.5, image: { type: 'png', quality: undefined } }, { version: '1.2.3', userAgent: 'Chrome/140', language: 'fr-FR' });
    expect(report).toMatch(/^Tramme 1\.2\.3\n/);
    expect(report).toContain('Browser: Chrome/140 (fr-FR)');
    expect(report).toContain('Cause: missing at 2.50 s');
    expect(report).toContain('"format":"mp4"');
    expect(report).toContain('"image":{"type":"png"}');
    expect(report).not.toMatch(/beach|Holiday|secret|"v1"/);
    expect(report).toContain('<file>');
  });
});
