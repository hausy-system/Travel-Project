export type Coords = {
  lat: number;
  lng: number;
};

const isValidPair = (lat: number, lng: number): boolean =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  Math.abs(lat) <= 90 &&
  Math.abs(lng) <= 180;

/**
 * Rough bounding box for Kerala (used as a friendly UX hint only;
 * PostGIS ST_Covers + 300 m coastal buffer is the authoritative check).
 */
export function isInKeralaBounds(lat: number, lng: number): boolean {
  return lat >= 8.0 && lat <= 12.95 && lng >= 74.75 && lng <= 77.6;
}

/**
 * Extracts latitude/longitude from common Google Maps links or raw "lat, lng" text:
 * - "11.6712, 75.9325"
 * - "https://www.google.com/maps/place/.../@11.6712,75.9325,15z/..."
 * - "https://www.google.com/maps?q=11.6712,75.9325"
 * - "https://www.google.com/maps/dir/?api=1&destination=11.6712,75.9325"
 * - "...!3d11.6712!4d75.9325..."
 */
export function parseGoogleMapsCoords(input: string): Coords | null {
  const raw = input.trim();
  if (!raw) return null;

  // 1. Plain "lat, lng" coordinates
  const plain = raw.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (plain) {
    const lat = Number(plain[1]);
    const lng = Number(plain[2]);
    return isValidPair(lat, lng) ? { lat, lng } : null;
  }

  // 2. Desktop/place embedded coordinates (!3dlat!4dlng) — usually more exact than @viewport
  const bang = raw.match(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
  if (bang) {
    const lat = Number(bang[1]);
    const lng = Number(bang[2]);
    if (isValidPair(lat, lng)) return { lat, lng };
  }

  // 3. Query params (?q=, ?query=, ?ll=, ?destination=)
  try {
    const parsed = new URL(raw);
    for (const param of ["q", "query", "ll", "destination"]) {
      const val = parsed.searchParams.get(param);
      if (!val) continue;
      const m = val.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
      if (m) {
        const lat = Number(m[1]);
        const lng = Number(m[2]);
        if (isValidPair(lat, lng)) return { lat, lng };
      }
    }
  } catch {
    // Not a full URL — continue to regex check
  }

  // 4. Viewport @lat,lng in URL path
  const at = raw.match(/@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/);
  if (at) {
    const lat = Number(at[1]);
    const lng = Number(at[2]);
    if (isValidPair(lat, lng)) return { lat, lng };
  }

  return null;
}

export function isShortGoogleMapsLink(input: string): boolean {
  try {
    const u = new URL(input.trim());
    return (
      u.hostname === "maps.app.goo.gl" ||
      (u.hostname === "goo.gl" && u.pathname.startsWith("/maps"))
    );
  } catch {
    return false;
  }
}

/**
 * Free, unlimited Google Maps native app deep link (no API key or billing card).
 * Uses exact lat/lng turn-by-turn directions when verified coordinates exist.
 */
export function buildDirectionsUrl(place: {
  name: string;
  district: string;
  lat?: number | null;
  lng?: number | null;
}): string {
  if (
    typeof place.lat === "number" &&
    typeof place.lng === "number" &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng) &&
    !(place.lat === 0 && place.lng === 0)
  ) {
    return `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}`;
  }
  return (
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent(`${place.name}, ${place.district}, Kerala, India`)
  );
}
