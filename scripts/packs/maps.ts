// The maps pack's data, converted once from Natural Earth (public domain):
// the countries at 1:110m and 1:50m, the first-level regions (states,
// provinces, départements) at 1:10m, one file per country, and the populated
// places, simplified and quantised into plugins/maps/.
//
//   node scripts/packs/maps.ts            # write plugins/maps/
//   node scripts/packs/maps.ts regions    # only plugins/maps/regions/
//   node scripts/packs/maps.ts places     # only plugins/maps/places.json
//
// Sources (written here so the provenance is the script's):
//   martynafford/natural-earth-geojson (a conversion of Natural Earth 5.1.1):
//     110m/cultural/ne_110m_admin_0_countries.json
//     50m/cultural/ne_50m_admin_0_countries.json
//     10m/cultural/ne_10m_admin_1_states_provinces.json (plan P7.1)
//     10m/cultural/ne_10m_populated_places.json (with the French names, plan P7.2)

import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(import.meta.dirname, '../../plugins/maps');
const RAW = 'https://raw.githubusercontent.com/martynafford/natural-earth-geojson/master/';
const Q = 1e4; // quantised to 1e-4°: about 11 m at the equator

interface Ring { pts: [number, number][]; }

/** the points of a ring, decimated to the step and quantised to 1e-4° */
function simplify(ring: number[][], step: number): [number, number][] {
  const out: [number, number][] = [];
  let last: [number, number] | null = null;
  for (const c of ring) {
    const p: [number, number] = [Math.round(c[0] * Q) / Q, Math.round(c[1] * Q) / Q];
    if (!last || Math.abs(p[0] - last[0]) >= step || Math.abs(p[1] - last[1]) >= step) { out.push(p); last = p; }
  }
  // a ring keeps its closure: the first point again at the end
  if (out.length > 2) {
    const a = out[0], b = out[out.length - 1];
    if (a[0] !== b[0] || a[1] !== b[1]) out.push([a[0], a[1]]);
  }
  return out.length >= 4 ? out : [];
}

function ringsOf(geom: { type: string; coordinates: unknown }): Ring[] {
  const push = (poly: number[][][], out: Ring[]) => { for (const ring of poly ?? []) { const pts = simplify(ring, 0.01); if (pts.length) out.push({ pts }); } };
  const out: Ring[] = [];
  if (geom.type === 'Polygon') push(geom.coordinates as number[][][], out);
  else if (geom.type === 'MultiPolygon') for (const poly of geom.coordinates as number[][][][]) push(poly, out);
  return out;
}

const fetchJson = async (url: string) => (await fetch(url)).json();

mkdirSync(OUT, { recursive: true });

const countries = async (file: string, step: number) => {
  const data = await fetchJson(RAW + file);
  return {
    source: 'Natural Earth (public domain), 1e-4°',
    countries: data.features.map((f: { properties: Record<string, unknown>; geometry: unknown }) => ({
      name: String(f.properties.NAME ?? f.properties.name ?? ''),
      iso: String(f.properties.ISO_A2_EH ?? f.properties.ISO_A2 ?? ''),
      continent: String(f.properties.CONTINENT ?? ''),
      rings: ringsOf(f.geometry),
    })).filter((c: { name: string; rings: Ring[] }) => c.name && c.rings.length),
  };
};

const places = async () => {
  // the full populated places: the simple file has no French names (plan P7.2)
  const data = await fetchJson(RAW + '10m/cultural/ne_10m_populated_places.json');
  return {
    source: 'Natural Earth (public domain), populated places',
    places: data.features.map((f: { properties: Record<string, unknown>; geometry: { coordinates: number[] } }) => {
      const p = Object.fromEntries(Object.entries(f.properties).map(([k, v]) => [k.toLowerCase(), v]));
      const alt = String(p.namealt ?? '').split(/[|,]/).map((s: string) => s.trim()).filter(Boolean);
      const name = String(p.name ?? ''), fr = String(p.name_fr ?? '').trim();
      return {
        name,
        alt,
        ...(fr && fr !== name ? { fr } : {}),
        country: String(p.adm0name ?? ''),
        lon: Math.round(f.geometry.coordinates[0] * Q) / Q,
        lat: Math.round(f.geometry.coordinates[1] * Q) / Q,
        pop: Number(p.pop_max ?? 0),
        capital: p.featurecla === 'Admin-0 capital',
      };
    }).filter((x: { name: string }) => x.name),
  };
};

/** Douglas-Peucker: the points a ring keeps so that none it drops strays more than eps from the outline */
function peucker(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy || 1e-18;
    let far = -1, at = -1;
    for (let i = a + 1; i < b; i++) {
      const t = Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / len));
      const d = (pts[i][0] - ax - t * dx) ** 2 + (pts[i][1] - ay - t * dy) ** 2;
      if (d > far) { far = d; at = i; }
    }
    if (at >= 0 && far > eps * eps) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const ringArea = (r: [number, number][]) => Math.abs(r.reduce((s, p, i) => (i ? s + r[i - 1][0] * p[1] - p[0] * r[i - 1][1] : s), 0)) / 2;

/**
 * A ring packed small (plan P7.1): its points at 1e-3° as whole numbers, the first as it is and each next one as the
 * step from the one before, all in one flat list — about a third of the size of the points written out. The maps pack
 * unpacks it (unpackRing) when its tool writes a map's shapes.
 */
function packRing(pts: [number, number][]): number[] {
  const out: number[] = [];
  let px = 0, py = 0;
  for (const [x, y] of pts) { const qx = Math.round(x * 1000), qy = Math.round(y * 1000); out.push(qx - px, qy - py); px = qx; py = qy; }
  return out;
}

/** the first-level regions of every country at 1:10m, one file per country (its ISO code), and the list of them */
async function regions() {
  const EPS = 0.01; // about a kilometre
  const data = await fetchJson(RAW + '10m/cultural/ne_10m_admin_1_states_provinces.json');
  const byCountry = new Map<string, { country: string; regions: unknown[] }>();
  for (const f of data.features as { properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }[]) {
    const p = f.properties, iso = String(p.iso_a2 ?? '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(iso)) continue;
    const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
    const rings = polys.flatMap((poly) => poly.map((r) => peucker(r.map((c) => [c[0], c[1]] as [number, number]), EPS))).filter((r) => r.length >= 4);
    // a small region keeps its biggest piece, however small: a city state, an island
    const biggest = Math.max(...rings.map(ringArea));
    const kept = rings.filter((r) => ringArea(r) > EPS * EPS * 4 || ringArea(r) === biggest);
    if (!kept.length) continue;
    const entry = byCountry.get(iso) ?? { country: String(p.admin ?? ''), regions: [] };
    entry.regions.push({
      name: String(p.name ?? ''), code: String(p.iso_3166_2 ?? '').replace(/~$/, ''), group: p.region ? String(p.region) : undefined,
      rings: kept.map(packRing),
    });
    byCountry.set(iso, entry);
  }
  mkdirSync(join(OUT, 'regions'), { recursive: true });
  const index: Record<string, { country: string; count: number }> = {};
  for (const [iso, entry] of [...byCountry].sort(([a], [b]) => a.localeCompare(b))) {
    writeFileSync(join(OUT, 'regions', `${iso}.json`), JSON.stringify({ source: 'Natural Earth 1:10m (public domain), 1e-3° packed', country: entry.country, regions: entry.regions }));
    index[iso] = { country: entry.country, count: entry.regions.length };
  }
  writeFileSync(join(OUT, 'regions', 'index.json'), JSON.stringify(index));
  console.log(`natural earth: regions of ${byCountry.size} countries ->`, join(OUT, 'regions'));
}

if (process.argv[2] === 'regions') { await regions(); process.exit(0); }
if (process.argv[2] === 'places') { writeFileSync(join(OUT, 'places.json'), JSON.stringify(await places())); process.exit(0); }

writeFileSync(join(OUT, 'countries-110m.json'), JSON.stringify(await countries('110m/cultural/ne_110m_admin_0_countries.json', 0.02)));
writeFileSync(join(OUT, 'countries-50m.json'), JSON.stringify(await countries('50m/cultural/ne_50m_admin_0_countries.json', 0.005)));
writeFileSync(join(OUT, 'places.json'), JSON.stringify(await places()));
await regions();
console.log('natural earth: countries 110m + 50m, places ->', OUT);
