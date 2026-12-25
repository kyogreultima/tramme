// Lottie's keyframes from values sampled frame by frame: the fewest straight keys that stay on every sample.

type Json = Record<string, any>;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** values sampled at frames f0, f0 + 1…: the fewest linear keys that stay within 0.01 of every sample (a static value when nothing moves) */
export function straightKeys(vals: number[][], f0: number, spatial = false): Json {
  const same = (x: number[], y: number[]) => x.every((n, i) => Math.abs(n - y[i]) < 1e-4);
  if (vals.every((v) => same(v, vals[0]))) return { a: 0, k: vals[0].length === 1 ? vals[0][0] : vals[0] };
  const kept = [0];
  const fits = (a: number, b: number) => {
    for (let j = a + 1; j < b; j++) {
      const u = (j - a) / (b - a);
      if (vals[j].some((v, k) => Math.abs(v - (vals[a][k] + (vals[b][k] - vals[a][k]) * u)) > 0.01)) return false;
    }
    return true;
  };
  for (let i = 1; i < vals.length; i++) {
    // extend the current straight run as long as it fits, keep the frame before it breaks
    if (i < vals.length - 1 && fits(kept[kept.length - 1], i + 1)) continue;
    kept.push(i);
  }
  const keys = kept.map((i, n) => {
    const key: Json = { t: f0 + i, s: vals[i].map(r3) };
    if (n < kept.length - 1) { key.o = { x: [0], y: [0] }; key.i = { x: [1], y: [1] }; if (spatial) { key.to = [0, 0, 0]; key.ti = [0, 0, 0]; } }
    return key;
  });
  return { a: 1, k: keys };
}
