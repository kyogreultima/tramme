// Video and sound inside a web scene. A scene names its media with <video> and <audio> elements;
// the export reads them with the ffmpeg the CLI already carries. A video is extracted to pictures
// at the scene's frame rate before the capture and served to the page, which shows the picture of
// the time asked (controller.video in the runtime); the sound is added to the film as ordinary
// audio layers, so the mixer treats it like any other sound. No ffprobe is needed: ffmpeg's own
// description of a file says what it holds.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { FFMPEG } from './media.ts';

export { scanSceneMedia, type SceneMedia } from '@tramme/project';
import { TAG } from '@tramme/project';

/** each <video> of the page marked with where its extracted pictures are served from */
export function annotateVideos(html: string, extracted: { index: number; count: number; fps: number }[]): string {
  let index = -1;
  return html.replace(TAG, (tag, name: string) => {
    index++;
    const done = extracted.find((e) => e.index === index);
    return done && name.toLowerCase() === 'video' ? tag.replace(/^<video/i, `<video data-frames="/__media/${index}/" data-fps="${done.fps}" data-frame-count="${done.count}"`) : tag;
  });
}

const run = (args: string[]): Promise<{ code: number; stderr: string }> => new Promise((resolve, reject) => {
  const child = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { if (stderr.length < 64 * 1024) stderr += chunk; });
  child.once('error', reject);
  child.once('close', (code) => resolve({ code: code ?? 1, stderr }));
});

export interface MediaInfo { video: boolean; audio: boolean; duration: number }

/** what a file holds, read from ffmpeg's own description of it */
export async function probeMedia(file: string): Promise<MediaInfo> {
  const { stderr } = await run(['-hide_banner', '-i', file]);
  const time = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  return {
    video: /Stream #[^\n]*Video:/.test(stderr),
    audio: /Stream #[^\n]*Audio:/.test(stderr),
    duration: time ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]) : 0,
  };
}

/** a video as numbered pictures (000000.jpg ...) at `fps`; the number of pictures */
export async function extractFrames(file: string, fps: number, out: string): Promise<number> {
  fs.mkdirSync(out, { recursive: true });
  const { code, stderr } = await run(['-v', 'error', '-y', '-i', file, '-an', '-vf', `fps=${fps}`, '-q:v', '2', '-start_number', '0', path.join(out, '%06d.jpg')]);
  if (code !== 0) throw new Error(`ffmpeg could not read ${path.basename(file)}: ${stderr.trim().split('\n').pop() ?? ''}`);
  return fs.readdirSync(out).filter((name) => /^\d{6}\.jpg$/.test(name)).length;
}
