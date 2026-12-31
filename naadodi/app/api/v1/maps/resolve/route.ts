import { NextRequest } from "next/server";
import { getRequestId, jsonError, jsonOk } from "@/lib/http";
import {
  isInKeralaBounds,
  isShortGoogleMapsLink,
  parseGoogleMapsCoords,
} from "@/lib/maps";
import { checkRateLimit, clientFingerprint } from "@/lib/security";

const ALLOWED_REDIRECT_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "www.google.com",
  "google.com",
  "maps.google.com",
]);

/**
 * SSRF-safe, rate-limited resolver for short Google Maps share links.
 * Follows up to 3 manual redirects across allowlisted Google hosts only,
 * reading only the Location header without downloading response bodies.
 */
export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  const fp = clientFingerprint(req);
  if (!(await checkRateLimit("maps_resolve", fp, 20, 60))) {
    return jsonError(429, "RATE_LIMITED", "Too many link checks. Wait a moment.", requestId);
  }

  const body = (await req.json().catch(() => null)) as { url?: string } | null;
  const input = String(body?.url || "").trim();
  if (!input || input.length > 500) {
    return jsonError(400, "INVALID_URL", "Paste a valid Google Maps link first.", requestId);
  }

  const direct = parseGoogleMapsCoords(input);
  if (direct) {
    return jsonOk(
      { ...direct, in_kerala: isInKeralaBounds(direct.lat, direct.lng), resolved_url: input },
      { requestId },
    );
  }

  if (!isShortGoogleMapsLink(input)) {
    return jsonError(
      400,
      "COORDS_NOT_FOUND",
      "Could not find coordinates in that link. Try pasting the full Google Maps URL or raw lat, lng.",
      requestId,
    );
  }

  let current = input;
  for (let hop = 0; hop < 3; hop += 1) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      break;
    }
    if (parsed.protocol !== "https:" || !ALLOWED_REDIRECT_HOSTS.has(parsed.hostname)) {
      return jsonError(400, "BLOCKED_REDIRECT", "Blocked non-Google redirect.", requestId);
    }

    let res: Response;
    try {
      res = await fetch(current, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      return jsonError(
        502,
        "RESOLVE_TIMEOUT",
        "Timed out resolving short link. Drop the pin manually on the map below.",
        requestId,
      );
    }

    const location = res.headers.get("location");
    if (!location) break;
    current = new URL(location, current).toString();

    const coords = parseGoogleMapsCoords(current);
    if (coords) {
      return jsonOk(
        { ...coords, in_kerala: isInKeralaBounds(coords.lat, coords.lng), resolved_url: current },
        { requestId },
      );
    }
  }

  return jsonError(
    422,
    "COORDS_NOT_EXPOSED",
    "Short link did not expose coordinates. Open it once and copy the full URL or tap the map.",
    requestId,
  );
}
