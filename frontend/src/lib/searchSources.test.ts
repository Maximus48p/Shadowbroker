import { describe, it, expect } from 'vitest';
import { searchEntities, SEARCH_SOURCES, isSourceVisible } from '@/lib/searchSources';
import type { ActiveLayers } from '@/types/dashboard';

/**
 * The rule: if a layer is rendered on the map, its items must be findable in the search box.
 *
 * Before this existed the search indexed six hard-coded datasets, so a vessel you could see and
 * click a popup on — a Global Fishing Watch boat, a satellite, a train — returned
 * "NO MATCHING ASSETS".
 */

const layers = (on: Partial<Record<string, boolean>>) => on as unknown as ActiveLayers;

const DATA = {
  ships: [{ mmsi: 244660000, name: 'MV ROTTERDAM', type: 'cargo', lat: 51.9, lng: 4.4 }],
  fishing_activity: [
    {
      id: 'fa-1',
      vessel_name: 'RAUDA',
      vessel_flag: 'LVA',
      vessel_ssvid: '275123456',
      lat: 57.1,
      lng: 21.5,
      type: 'Fishing',
      duration_hrs: 0,
    },
  ],
  satellites: [{ id: 25544, name: 'ISS (ZARYA)', mission: 'space_station', country: 'ISS', lat: 0, lng: 0 }],
  trains: [{ id: 't1', name: 'Amtrak 91', number: '91', operator: 'Amtrak', country: 'US', lat: 40, lng: -75 }],
};

const ALL_ON = layers({
  ships_cargo: true,
  fishing_activity: true,
  satellites: true,
  trains: true,
});

describe('searchEntities', () => {
  it('finds a Global Fishing Watch vessel by name — the reported bug', () => {
    const hits = searchEntities(DATA, ALL_ON, 'RAUDA');
    expect(hits).toHaveLength(1);
    expect(hits[0].label).toBe('RAUDA');
    expect(hits[0].lat).toBeCloseTo(57.1);
  });

  it('still finds AIS ships (existing behaviour must not regress)', () => {
    expect(searchEntities(DATA, ALL_ON, 'ROTTERDAM')).toHaveLength(1);
  });

  it('finds satellites and trains', () => {
    expect(searchEntities(DATA, ALL_ON, 'ZARYA')).toHaveLength(1);
    expect(searchEntities(DATA, ALL_ON, 'Amtrak')).toHaveLength(1);
  });

  it('does NOT search a layer that is switched off', () => {
    // The whole contract: searchable iff visible. A hidden layer must not surface hits, or
    // clicking a result would fly to a pin that is not on the map.
    const off = layers({ ...ALL_ON, fishing_activity: false });
    expect(searchEntities(DATA, off, 'RAUDA')).toHaveLength(0);
  });

  it('treats an unknown layer key as off rather than crashing', () => {
    expect(searchEntities(DATA, layers({}), 'RAUDA')).toHaveLength(0);
  });

  it('is case-insensitive', () => {
    expect(searchEntities(DATA, ALL_ON, 'rauda')).toHaveLength(1);
  });

  it('returns nothing for a blank query', () => {
    expect(searchEntities(DATA, ALL_ON, '   ')).toHaveLength(0);
  });

  it('skips records with no usable position', () => {
    const bad = { ...DATA, fishing_activity: [{ ...DATA.fishing_activity[0], lat: null, lng: null }] };
    expect(searchEntities(bad as never, ALL_ON, 'RAUDA')).toHaveLength(0);
  });

  it('respects the result limit', () => {
    const many = {
      fishing_activity: Array.from({ length: 50 }, (_, i) => ({
        id: `f${i}`, vessel_name: `BOAT ${i}`, lat: 1, lng: 2,
      })),
    };
    expect(searchEntities(many as never, ALL_ON, 'BOAT', 12)).toHaveLength(12);
  });

  it('tolerates missing datasets', () => {
    expect(() => searchEntities({}, ALL_ON, 'anything')).not.toThrow();
    expect(searchEntities({}, ALL_ON, 'anything')).toHaveLength(0);
  });

  it('does not mix results from different sources into one id space', () => {
    const hits = searchEntities(DATA, ALL_ON, 'MV');
    const ids = hits.map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('SEARCH_SOURCES registry', () => {
  it('covers every layer we render as searchable points', () => {
    const keys = SEARCH_SOURCES.map((s) => s.dataKey);
    for (const k of ['ships', 'fishing_activity', 'satellites', 'trains']) {
      expect(keys, `missing source: ${k}`).toContain(k);
    }
  });

  it('every source declares the layer toggles that reveal it', () => {
    for (const s of SEARCH_SOURCES) {
      expect(Array.isArray(s.layers), `${s.dataKey} must declare layers`).toBe(true);
    }
  });

  it('isSourceVisible needs only one of several layer toggles', () => {
    const ships = SEARCH_SOURCES.find((s) => s.dataKey === 'ships')!;
    expect(isSourceVisible(ships, layers({ ships_cargo: true }))).toBe(true);
    expect(isSourceVisible(ships, layers({ ships_cargo: false }))).toBe(false);
  });
});
