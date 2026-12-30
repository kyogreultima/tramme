// plan N17.3: twelve starters of a web scene, four ways of drawing, each a valid scene whose settings are declared
// and whose page passes the seek lint (a function of time, nothing left to chance).
import { describe, expect, it } from 'vitest';
import { SceneSchema } from '@tramme/project';
import { lintSceneFiles } from '@tramme/project/src/scene-lint.ts';
import { STARTERS, starterFiles } from '../src/scene-starters.ts';

describe('the starters of a web scene', () => {
  it('are twelve, in CSS, SVG, canvas and WebGL', () => {
    expect(STARTERS).toHaveLength(12);
    expect(new Set(STARTERS.map((s) => s.kind))).toEqual(new Set(['css', 'svg', 'canvas', 'webgl']));
    expect(new Set(STARTERS.map((s) => s.id)).size).toBe(12);
  });

  it('each make a valid scene at the size asked, its settings declared, its page seekable and clean', () => {
    for (const s of STARTERS) {
      const files = starterFiles(s, 1280, 720, 3);
      const manifest = SceneSchema.parse(JSON.parse(files[0].content));
      expect(manifest.size, s.id).toEqual([1280, 720]);
      expect(manifest.duration).toBe(3);
      expect(Object.keys(manifest.parameters).length, s.id).toBeGreaterThan(0);
      const html = files[1].content;
      expect(html, s.id).toContain("import { sceneController } from '/vendor/scene-runtime.js'");
      expect(html, s.id).toContain('scene.install(window)');
      const issues = lintSceneFiles(new Map(files.map((f) => [f.path, new TextEncoder().encode(f.content)])));
      expect(issues, `${s.id}: ${JSON.stringify(issues)}`).toEqual([]);
    }
  });
});
