/**
 * Fixed service areas for eHub discovery (Round 3, flag `providerProjections`): Trinidad and Tobago's fourteen
 * regional and municipal corporations plus Tobago. Sellers pick the areas they cover; discovery matches an area key
 * exactly, and a nationwide provider matches every area. There are no coordinates and no geocoding: a true
 * distance radius needs a geocoding provider and stays gated. Keys are stable; never rename one.
 * The app keeps an identical copy in Ourlime-Mobile/lib/utils/ehubServiceAreas.ts.
 */
export type EHubServiceArea = {
  /** Stable key stored on storefront projections and sent as ?area=. */
  key: string;
  label: string;
  island: 'Trinidad' | 'Tobago';
  /** Other ways sellers write this area (compared after normalising case, punctuation and "&"). */
  synonyms: readonly string[];
};

export const EHUB_SERVICE_AREAS: readonly EHubServiceArea[] = [
  { key: 'port-of-spain', label: 'Port of Spain', island: 'Trinidad', synonyms: ['city of port of spain', 'pos', 'port-of-spain'] },
  { key: 'san-fernando', label: 'San Fernando', island: 'Trinidad', synonyms: ['city of san fernando', 'sando'] },
  { key: 'arima', label: 'Arima', island: 'Trinidad', synonyms: ['borough of arima'] },
  { key: 'chaguanas', label: 'Chaguanas', island: 'Trinidad', synonyms: ['borough of chaguanas'] },
  { key: 'point-fortin', label: 'Point Fortin', island: 'Trinidad', synonyms: ['borough of point fortin'] },
  { key: 'couva-tabaquite-talparo', label: 'Couva–Tabaquite–Talparo', island: 'Trinidad', synonyms: ['couva', 'tabaquite', 'talparo', 'couva tabaquite talparo'] },
  { key: 'diego-martin', label: 'Diego Martin', island: 'Trinidad', synonyms: [] },
  { key: 'mayaro-rio-claro', label: 'Mayaro–Rio Claro', island: 'Trinidad', synonyms: ['mayaro', 'rio claro', 'mayaro rio claro'] },
  { key: 'penal-debe', label: 'Penal–Debe', island: 'Trinidad', synonyms: ['penal', 'debe', 'penal debe'] },
  { key: 'princes-town', label: 'Princes Town', island: 'Trinidad', synonyms: ['princestown'] },
  { key: 'san-juan-laventille', label: 'San Juan–Laventille', island: 'Trinidad', synonyms: ['san juan', 'laventille', 'san juan laventille'] },
  { key: 'sangre-grande', label: 'Sangre Grande', island: 'Trinidad', synonyms: [] },
  { key: 'siparia', label: 'Siparia', island: 'Trinidad', synonyms: [] },
  { key: 'tunapuna-piarco', label: 'Tunapuna–Piarco', island: 'Trinidad', synonyms: ['tunapuna', 'piarco', 'tunapuna piarco'] },
  { key: 'tobago', label: 'Tobago', island: 'Tobago', synonyms: ['scarborough', 'tobago house of assembly'] },
];

/** Written as a service area, these mean the seller covers all of Trinidad and Tobago. */
const NATIONWIDE_NAMES = ['nationwide', 'island wide', 'islandwide', 'all areas', 'trinidad and tobago', 'all of trinidad and tobago'];

/** Lower case, "&" as "and", dashes and punctuation as single spaces. */
export function normalizeEHubAreaName(value: string): string {
  return value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

const AREA_BY_NAME = new Map<string, string>(EHUB_SERVICE_AREAS.flatMap((area) => [area.key, area.label, ...area.synonyms]
  .map((name) => [normalizeEHubAreaName(name), area.key] as const)));

export function isEHubServiceAreaKey(value: unknown): value is string {
  return typeof value === 'string' && EHUB_SERVICE_AREAS.some((area) => area.key === value);
}

export function getEHubServiceAreaLabel(key: string): string | null {
  return EHUB_SERVICE_AREAS.find((area) => area.key === key)?.label ?? null;
}

/** True when one of these free-text areas means nationwide. */
export function isEHubNationwideAreaName(value: string): boolean {
  return NATIONWIDE_NAMES.includes(normalizeEHubAreaName(value));
}

/**
 * The area keys these free-text names mean. Conservative: a name matches only when it is exactly an area's label,
 * key or listed synonym after normalising; anything else (a street, a village, a typo) is left out, so it still
 * works as free text but does not count for the area filter.
 */
export function matchEHubServiceAreaKeys(names: readonly string[]): string[] {
  const keys = new Set<string>();
  for (const name of names) {
    const key = AREA_BY_NAME.get(normalizeEHubAreaName(name));
    if (key) keys.add(key);
  }
  return EHUB_SERVICE_AREAS.map((area) => area.key).filter((key) => keys.has(key));
}
