import * as Location from 'expo-location';
import type { PostLocation } from './PostService';

export type LocationSearchResult = {
  displayName: string;
  lat: number;
  lng: number;
};

const isSearchResult = (value: unknown): value is LocationSearchResult => {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.displayName === 'string'
    && typeof record.lat === 'number'
    && Number.isFinite(record.lat)
    && typeof record.lng === 'number'
    && Number.isFinite(record.lng);
};

// Trinidad & Tobago bounds (same search box as the website's geocode route).
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const RECENT_POSITION_MS = 2 * 60 * 1000;
const TT_VIEWBOX = '-61.5633000,10.8670000,-59.9455000,9.9526000';

export class LocationService {
  private static instance: LocationService;

  private constructor() {}

  public static getInstance(): LocationService {
    if (!LocationService.instance) LocationService.instance = new LocationService();
    return LocationService.instance;
  }

  public async search(query: string): Promise<LocationSearchResult[]> {
    const normalized = query.trim();
    if (normalized.length < 3) return [];
    const parameters = new URLSearchParams({
      q: normalized, format: 'jsonv2', addressdetails: '0', limit: '6', 'accept-language': 'en',
      countrycodes: 'tt', viewbox: TT_VIEWBOX, bounded: '1',
    });
    const response = await fetch(`${NOMINATIM_SEARCH_URL}?${parameters.toString()}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'Ourlime-Mobile/1.0 (ourlimeadmin@gmail.com)' },
    });
    if (!response.ok) throw new Error(`Location search failed (${response.status}).`);
    const places: unknown = await response.json();
    if (!Array.isArray(places)) return [];
    return places
      .map((place: { lat?: unknown; lon?: unknown; display_name?: unknown }) => ({ lat: Number(place.lat), lng: Number(place.lon), displayName: place.display_name }))
      .filter(isSearchResult);
  }

  public async getCurrentLocation(): Promise<PostLocation> {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== Location.PermissionStatus.GRANTED) {
      throw new Error('Location permission was not granted.');
    }
    const { latitude, longitude } = (await this.readPosition()).coords;
    // The street name needs a connection. Without it the coordinates are still worth sharing.
    return this.reverseGeocode(latitude, longitude).catch(() => this.describe(latitude, longitude));
  }

  /** Android first offers to turn on Google's location accuracy. GPS still works for people who say no. */
  private async readPosition(): Promise<Location.LocationObject> {
    try {
      return await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    } catch (error: unknown) {
      if (!await Location.hasServicesEnabledAsync()) throw error;
      const recent = await Location.getLastKnownPositionAsync({ maxAge: RECENT_POSITION_MS });
      return recent ?? Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false });
    }
  }

  public async reverseGeocode(lat: number, lng: number): Promise<PostLocation> {
    const matches = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    return this.describe(lat, lng, matches[0]);
  }

  private describe(lat: number, lng: number, match?: Location.LocationGeocodedAddress): PostLocation {
    const parts = match
      ? [match.name, match.street, match.city, match.region, match.country].filter((value): value is string => Boolean(value))
      : [];
    const address = Array.from(new Set(parts)).join(', ') || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    return {
      name: match?.name || match?.city || address.split(',')[0] || 'Pinned location',
      address,
      lat,
      lng,
    };
  }

  public fromSearchResult(result: LocationSearchResult): PostLocation {
    return {
      name: result.displayName.split(',')[0]?.trim() || 'Pinned location',
      address: result.displayName,
      lat: result.lat,
      lng: result.lng,
    };
  }
}
