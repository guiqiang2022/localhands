import { ApiError } from "./http";
import { createFixtureGeocoder } from "./geocoder-fixture";

export type GeocodePrecision =
  | "ROOFTOP"
  | "RANGE_INTERPOLATED"
  | "GEOMETRIC_CENTER"
  | "APPROXIMATE";

export interface GeocodeResult {
  lat: number;
  lng: number;
  formattedAddress: string;
  precision: GeocodePrecision;
}

export interface Geocoder {
  geocode(query: string): Promise<GeocodeResult | null>;
}

interface GoogleAddressComponent {
  short_name: string;
  types: string[];
}

interface GoogleResult {
  formatted_address: string;
  address_components: GoogleAddressComponent[];
  geometry: {
    location: { lat: number; lng: number };
    location_type?: string;
  };
}

interface GoogleGeocodeResponse {
  status: string;
  results?: GoogleResult[];
}

const PRECISIONS: GeocodePrecision[] = [
  "ROOFTOP",
  "RANGE_INTERPOLATED",
  "GEOMETRIC_CENTER",
  "APPROXIMATE",
];

export function createGoogleGeocoder(
  apiKey: string,
  country: string,
): Geocoder {
  return {
    async geocode(query: string): Promise<GeocodeResult | null> {
      const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
      url.searchParams.set("address", query);
      url.searchParams.set("key", apiKey);
      if (country) {
        url.searchParams.set("components", `country:${country}`);
      }

      let response: Response;
      try {
        response = await fetch(url, {
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new ApiError("GEOCODER_UNAVAILABLE", 502);
      }
      if (!response.ok) throw new ApiError("GEOCODER_UNAVAILABLE", 502);

      const body = (await response.json()) as GoogleGeocodeResponse;
      if (body.status === "ZERO_RESULTS") return null;
      if (body.status !== "OK") throw new ApiError("GEOCODER_UNAVAILABLE", 502);

      const match = (body.results ?? []).find(
        (result) =>
          !country ||
          result.address_components.some(
            (component) =>
              component.types.includes("country") &&
              component.short_name.toUpperCase() === country.toUpperCase(),
          ),
      );
      if (!match) return null;

      const candidate = match.geometry.location_type ?? "APPROXIMATE";
      return {
        lat: match.geometry.location.lat,
        lng: match.geometry.location.lng,
        formattedAddress: match.formatted_address,
        precision: PRECISIONS.includes(candidate as GeocodePrecision)
          ? (candidate as GeocodePrecision)
          : "APPROXIMATE",
      };
    },
  };
}

export function getDefaultGeocoder(): Geocoder {
  const mode = process.env.GEOCODER_MODE?.toLowerCase();
  if (mode === "fixture") return createFixtureGeocoder();

  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (mode === "google" || (!mode && apiKey)) {
    if (!apiKey) throw new ApiError("GEOCODER_UNAVAILABLE", 502);
    return createGoogleGeocoder(apiKey, process.env.APP_COUNTRY ?? "CA");
  }

  if (!mode) return createFixtureGeocoder();
  throw new ApiError("GEOCODER_UNAVAILABLE", 502);
}
