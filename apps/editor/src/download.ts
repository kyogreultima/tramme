// Saving a file on the user's computer: the system's save dialog when the
// browser has one, a download otherwise. On a phone's app: the sheet that saves
// to the gallery or the downloads, or shares (device.ts).

import { saveOnDevice } from './device.ts';
import { t } from './i18n/index.ts';
import { platform } from './tauri.ts';

/** what the button that calls saveBlob says: a phone has no computer to save to, its sheet saves or shares */
export const saveLabel = (): string => (platform === 'android' ? t('topbar.saveOnDevice') : t('topbar.saveToComputer'));

type Picker = (o: unknown) => Promise<FileSystemFileHandle>;
const picker = (): Picker | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker);

/** whether this browser asks where to save a file (Chrome, Edge), outside the phone's app */
export const canPickSaveFile = (): boolean => platform !== 'android' && !!picker();

/**
 * Where the person wants the file, asked with the system's dialog (to call at a click: the browser asks
 * only then); null without the dialog or for a type it refuses, an AbortError when they close it.
 */
export async function pickSaveFile(name: string, mime: string): Promise<FileSystemFileHandle | null> {
  const ask = picker();
  if (!ask || platform === 'android') return null;
  const ext = name.includes('.') ? name.slice(name.indexOf('.')) : '';
  try {
    return await ask({ suggestedName: name, types: ext ? [{ description: name, accept: { [mime || 'application/octet-stream']: [ext.slice(ext.lastIndexOf('.'))] } }] : undefined });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    // a type the dialog refuses
    return null;
  }
}

export async function saveBlob(blob: Blob, name: string): Promise<boolean> {
  if (platform === 'android') return saveOnDevice(blob, name);
  try {
    const handle = await pickSaveFile(name, blob.type);
    if (handle) {
      const w = await handle.createWritable();
      await w.write(blob);
      await w.close();
      return true;
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return false;
    // a file the dialog could not write: a download then
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return true;
}

/** a picture put on the clipboard, as PNG (what every system takes): an error said by the caller */
export async function copyImage(blob: Blob): Promise<void> {
  let png = blob;
  if (blob.type !== 'image/png') {
    const bmp = await createImageBitmap(blob), c = new OffscreenCanvas(bmp.width, bmp.height);
    c.getContext('2d')!.drawImage(bmp, 0, 0);
    bmp.close();
    png = await c.convertToBlob({ type: 'image/png' });
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}
