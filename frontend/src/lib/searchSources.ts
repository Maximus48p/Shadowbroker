import type { ActiveLayers, DashboardData } from '@/types/dashboard';

/**
 * What the Find/Locate box can search.
 *
 * The rule: **if a layer is rendered on the map, its items are findable.** Previously the search
 * indexed six hard-coded datasets, so anything else — a Global Fishing Watch boat, a satellite,
 * a train — returned "NO MATCHING ASSETS" even while visibly on screen.
 *
 * Adding a layer to the search is now one entry in SEARCH_SOURCES rather than another loop in the
 * component.
 *
 * Visibility is deliberately part of the contract: a hidden layer is not searched, because
 * selecting a result flies the camera to a pin that would not be there.
 */

export interface SearchResult {
  id: string;
  label: string;
  sublabel: string;
  category: string;
  categoryColor: string;
  lat: number;
  lng: number;
  entityType: string;
  extra?: string;
}

type Row = Record<string, unknown>;

export interface SearchSource {
  /** Key in the dashboard data store. Typed so a typo fails the build, not the search box. */
  dataKey: keyof DashboardData;
  /** Layer toggles that reveal this data — ANY of them being on makes it searchable. */
  layers: string[];
  category: string;
  categoryColor: string;
  entityType: string;
  /**
   * Raw fields matched against the query. Matching on the raw row rather than a built result
   * keeps the common case cheap: `fishing_activity` alone can hold 30k+ rows, and only the
   * handful that match are ever turned into SearchResults.
   */
  searchFields: string[];
  toResult: (row: Row, index: number) => SearchResult | null;
}

const str = (v: unknown): string => (v == null ? '' : String(v));
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : parseFloat(str(v));
  return Number.isFinite(n) ? n : null;
};

/** Common shape: a named point. Returns null when there is nowhere to fly to. */
function point(
  src: SearchSource,
  row: Row,
  idField: string,
  index: number,
  label: string,
  sublabel: string,
  latField = 'lat',
  lngField = 'lng',
): SearchResult | null {
  const lat = num(row[latField]);
  const lng = num(row[lngField]);
  if (lat === null || lng === null) return null;
  return {
    id: `${src.entityType}-${str(row[idField]) || index}`,
    label: label || 'UNKNOWN',
    sublabel,
    category: src.category,
    categoryColor: src.categoryColor,
    lat,
    lng,
    entityType: src.entityType,
  };
}

export const SEARCH_SOURCES: SearchSource[] = [
  {
    dataKey: 'ships',
    layers: [
      'ships_military',
      'ships_cargo',
      'ships_civilian',
      'ships_passenger',
      'ships_tracked_yachts',
    ],
    category: 'MARITIME',
    categoryColor: 'text-blue-400',
    entityType: 'ship',
    searchFields: ['name', 'mmsi', 'callsign', 'imo', 'destination'],
    toResult(row, i) {
      return point(
        this,
        row,
        'mmsi',
        i,
        str(row.name),
        `${str(row.type) || 'Vessel'} · ${str(row.destination) || 'Unknown dest'}`,
      );
    },
  },
  {
    dataKey: 'fishing_activity',
    layers: ['fishing_activity'],
    category: 'MARITIME',
    categoryColor: 'text-teal-400',
    entityType: 'fishing_event',
    searchFields: ['vessel_name', 'vessel_flag', 'vessel_ssvid', 'vessel_id'],
    toResult(row, i) {
      return point(
        this,
        row,
        'id',
        i,
        str(row.vessel_name),
        `Fishing · ${str(row.vessel_flag) || 'Unknown flag'}`,
      );
    },
  },
  {
    dataKey: 'satellites',
    layers: ['satellites'],
    category: 'SPACE',
    categoryColor: 'text-purple-300',
    entityType: 'satellite',
    searchFields: ['name', 'id', 'mission', 'country', 'sat_type'],
    toResult(row, i) {
      return point(
        this,
        row,
        'id',
        i,
        str(row.name),
        `${str(row.mission) || 'satellite'} · ${str(row.country) || '?'}`,
      );
    },
  },
  {
    dataKey: 'trains',
    layers: ['trains'],
    category: 'RAIL',
    categoryColor: 'text-amber-400',
    entityType: 'train',
    searchFields: ['name', 'number', 'operator', 'route', 'id'],
    toResult(row, i) {
      return point(
        this,
        row,
        'id',
        i,
        str(row.name) || str(row.number),
        `${str(row.operator) || 'Rail'} · ${str(row.route) || str(row.country)}`,
      );
    },
  },
  {
    dataKey: 'military_bases',
    layers: ['military_bases'],
    category: 'INFRA',
    categoryColor: 'text-green-400',
    entityType: 'military_base',
    searchFields: ['name', 'branch', 'country', 'operator'],
    toResult(row, i) {
      return point(
        this,
        row,
        'name',
        i,
        str(row.name),
        `${str(row.branch) || 'Base'} · ${str(row.country) || '?'}`,
      );
    },
  },
  {
    dataKey: 'kiwisdr',
    layers: ['kiwisdr'],
    category: 'SIGINT',
    categoryColor: 'text-emerald-400',
    entityType: 'kiwisdr',
    searchFields: ['name', 'location', 'antenna', 'bands'],
    // KiwiSDR publishes longitude as `lon`, not `lng`.
    toResult(row, i) {
      return point(this, row, 'url', i, str(row.name), `KiwiSDR · ${str(row.location)}`, 'lat', 'lon');
    },
  },
  {
    dataKey: 'airports',
    layers: [],
    category: 'INFRA',
    categoryColor: 'text-sky-400',
    entityType: 'airport',
    searchFields: ['name', 'iata', 'id'],
    toResult(row, i) {
      return point(this, row, 'id', i, str(row.name), `Airport · ${str(row.iata) || str(row.id)}`);
    },
  },
];

/** A source with no declared layers is always searchable (static reference data). */
export function isSourceVisible(
  source: SearchSource,
  activeLayers: ActiveLayers | undefined,
): boolean {
  if (!source.layers.length) return true;
  const layers = (activeLayers || {}) as Record<string, boolean | undefined>;
  return source.layers.some((key) => layers[key] === true);
}

function rowMatches(source: SearchSource, row: Row, query: string): boolean {
  for (const field of source.searchFields) {
    const value = row[field];
    if (value == null) continue;
    if (String(value).toLowerCase().includes(query)) return true;
  }
  return false;
}

/**
 * Search every visible layer. `limit` caps the returned list, and each source is capped at the
 * same number so one huge dataset cannot crowd out the rest.
 */
export function searchEntities(
  data: Record<string, unknown> | undefined,
  activeLayers: ActiveLayers | undefined,
  query: string,
  limit = 12,
): SearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const out: SearchResult[] = [];
  for (const source of SEARCH_SOURCES) {
    if (!isSourceVisible(source, activeLayers)) continue;
    const rows = data?.[source.dataKey];
    if (!Array.isArray(rows)) continue;

    let taken = 0;
    for (let i = 0; i < rows.length && taken < limit; i++) {
      const row = rows[i] as Row;
      if (!row || typeof row !== 'object') continue;
      if (!rowMatches(source, row, q)) continue;
      const result = source.toResult(row, i);
      if (result) {
        out.push(result);
        taken++;
      }
    }
  }
  return out.slice(0, limit);
}

/** Data keys the search needs from the store. */
export const SEARCH_DATA_KEYS: (keyof DashboardData)[] = SEARCH_SOURCES.map((s) => s.dataKey);
