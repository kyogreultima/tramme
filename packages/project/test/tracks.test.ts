// Routes brought in (plan P7.3): a GPX, a KML and a GeoJSON read into the lines and points the maps pack draws.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTrack, readStreets, streetKind, thinLine, trackKind, TRACK_POINTS_MAX, formatOf, OSM_ATTRIBUTION } from '../src/index.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/tracks/${name}`, import.meta.url), 'utf8');

describe('routes brought in', () => {
  it('knows a route by its extension', () => {
    expect(trackKind('ride.GPX')).toBe('gpx');
    expect(trackKind('a.kml')).toBe('kml');
    expect(trackKind('b.geojson')).toBe('geojson');
    expect(trackKind('c.json')).toBeNull();
    expect(formatOf('ride.gpx')?.kind).toBe('track');
  });

  it('reads a GPX: its segments as lines (attributes in any order), its waypoints, its name', () => {
    const t = readTrack(fixture('ride.gpx'), 'gpx');
    expect(t.name).toBe('Paris & Versailles');
    expect(t.lines).toEqual([[[2.2945, 48.8584], [2.25, 48.84], [2.1204, 48.8049]]]);
    expect(t.points).toEqual([{ name: 'Tour Eiffel', lon: 2.2945, lat: 48.8584 }]);
  });

  it('reads a KML: its line strings and GPS tracks, its points named by their placemark', () => {
    const t = readTrack(fixture('walk.kml'), 'kml');
    expect(t.name).toBe('Cotonou à pied');
    expect(t.lines).toEqual([[[2.4337, 6.3703], [2.42, 6.36], [2.41, 6.355]], [[2.4, 6.35], [2.39, 6.349]]]);
    expect(t.points).toEqual([{ name: 'Dantokpa', lon: 2.4337, lat: 6.3703 }]);
  });

  it('reads a GeoJSON: its lines, its named points, what lies outside the world left out', () => {
    const t = readTrack(fixture('coast.geojson'), 'geojson');
    expect(t.name).toBe('Côte');
    expect(t.lines).toEqual([[[2.085, 6.363], [2.2, 6.36], [2.43, 6.37]], [[2.5, 6.4], [2.6, 6.45]]]);
    expect(t.points).toEqual([{ name: 'Ouidah', lon: 2.085, lat: 6.363 }]);
  });

  it('thins a long line evenly, its ends kept, and refuses a file with nothing to draw', () => {
    const long = Array.from({ length: 10_001 }, (_, i) => [i / 1000, 0] as [number, number]);
    const thin = thinLine(long);
    expect(thin).toHaveLength(TRACK_POINTS_MAX);
    expect(thin[0]).toEqual([0, 0]);
    expect(thin[thin.length - 1]).toEqual([10, 0]);
    expect(() => readTrack('<gpx></gpx>', 'gpx')).toThrow(/no route/);
  });

  it('reads an OpenStreetMap export into a street plan, by kind, with its credit (plan P7.5)', () => {
    expect(trackKind('quartier.osm')).toBe('osm');
    const st = readStreets(fixture('quartier.osm'), 'quartier');
    expect(st).toMatchObject({ format: 'tramme/streets', name: 'quartier', bounds: [2.42, 6.36, 2.44, 6.37], attribution: OSM_ATTRIBUTION });
    expect(st.ways.major).toEqual([[[2.42, 6.365], [2.44, 6.365]]]);
    expect(st.ways.minor).toEqual([[[2.43, 6.36], [2.43, 6.37]]]);
    expect(st.ways.building![0]).toHaveLength(4);
    // a boundary is no street
    expect(Object.keys(st.ways).sort()).toEqual(['building', 'major', 'minor']);
    expect(streetKind({ waterway: 'river' })).toBe('river');
    expect(streetKind({ leisure: 'park' })).toBe('green');
    expect(() => readStreets('<osm></osm>')).toThrow(/no street/);
  });
});
