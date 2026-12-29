// Where a pattern paint's image comes from while a layer is drawn (plan J9.3): the renderer runs each node's
// drawing inside withPaintAssets, giving the layer's own host, and a fill or a stroke that is a pattern finds its
// image through paintAssetOf. Drawing is synchronous, so one place at a time is enough.

let current: ((id: string) => unknown) | null = null;
let box: { x: number; y: number; w: number; h: number } | null = null;

/** f run with the images a pattern paint names found through `get`, and the layer's own box (where an image fill is framed: plan J10) */
export function withPaintAssets<T>(get: (id: string) => unknown, f: () => T, layerBox: { x: number; y: number; w: number; h: number } | null = null): T {
  const was = current, wasBox = box;
  current = get; box = layerBox;
  try { return f(); } finally { current = was; box = wasBox; }
}

/** the box of the layer being drawn, while it is drawn */
export const paintBox = () => box;

/** a pattern's image while a layer is drawn, or null (none set, or not loaded) */
export function paintAssetOf<T = unknown>(id: string): T | null {
  try { return (current?.(id) as T) ?? null; } catch { return null; }
}
