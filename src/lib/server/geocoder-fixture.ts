import type { GeocodeResult, Geocoder } from "./geocoder";

const FIXTURE_LOCATIONS: Record<string, GeocodeResult> = {
  "m5v 2t6": {
    lat: 43.6448,
    lng: -79.3962,
    formattedAddress: "M5V 2T6, Toronto, ON, Canada",
    precision: "APPROXIMATE",
  },
  m5v2t6: {
    lat: 43.6448,
    lng: -79.3962,
    formattedAddress: "M5V 2T6, Toronto, ON, Canada",
    precision: "APPROXIMATE",
  },
  "m5b 2h1": {
    lat: 43.6544,
    lng: -79.3822,
    formattedAddress: "M5B 2H1, Toronto, ON, Canada",
    precision: "APPROXIMATE",
  },
  m5b2h1: {
    lat: 43.6544,
    lng: -79.3822,
    formattedAddress: "M5B 2H1, Toronto, ON, Canada",
    precision: "APPROXIMATE",
  },
  "123 king st w, toronto, on": {
    lat: 43.6487,
    lng: -79.3832,
    formattedAddress: "123 King St W, Toronto, ON M5H 1A1, Canada",
    precision: "ROOFTOP",
  },
  "456 queen st w, toronto, on": {
    lat: 43.6486,
    lng: -79.396,
    formattedAddress: "456 Queen St W, Toronto, ON M5V 2A8, Canada",
    precision: "ROOFTOP",
  },
};

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ");
}

export function createFixtureGeocoder(): Geocoder {
  return {
    async geocode(query: string): Promise<GeocodeResult | null> {
      const match = FIXTURE_LOCATIONS[normalize(query)];
      return match ? { ...match } : null;
    },
  };
}
