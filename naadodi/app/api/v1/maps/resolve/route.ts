import { NextRequest, NextResponse } from "next/server";
import {
  isInKeralaBounds,
  isShortGoogleMapsLink,
  parseGoogleMapsCoords,
} from "@/lib/maps";

const ALLOWED_REDIRECT_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "www.google.com",
  "google.com",
  "maps.google.com",
]);

/**
 * SSRF-safe resolver for short Google Maps share links (maps.app.goo.gl / goo.gl/maps).
 * Follows up to 3 redirects manually across allowlisted Google hosts only,
 * reading only the Location header without downloading page bodies.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { url?: string } | null;
  const input = String(body?.url || "").trim();
  if (!input) {
    return NextResponse.json({ detail: "Paste a Google Maps link first." }, { status: 400 });
  }

  const direct = parseGoogleMapsCoords(input);
  if (direct) {
    return NextResponse.json({
      ...direct,
      in_kerala: isInKeralaBounds(direct.lat, direct.lng),
      resolved_url: input,
    });
  }

  if (!isShortGoogleMapsLink(input)) {
    return NextResponse.json(
      { detail: "Could not find coordinates in that link. Try pasting the full Google Maps URL or raw lat, lng." },
      { status: 400 },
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
      return NextResponse.json({ detail: "Blocked non-Google redirect." }, { status: 400 });
    }

    let res: Response;
    try {
      res = await fetch(current, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      return NextResponse.json(
        { detail: "Timed out resolving short link. Drop the pin manually on the map below." },
        { status: 502 },
      );
    }

    const location = res.headers.get("location");
    if (!location) break;
    current = new URL(location, current).toString();

    const coords = parseGoogleMapsCoords(current);
    if (coords) {
      return NextResponse.json({
        ...coords,
        in_kerala: isInKeralaBounds(coords.lat, coords.lng),
        resolved_url: current,
      });
    }
  }

  return NextResponse.json(
    { detail: "Short link did not expose coordinates. Open it once and copy the full URL or tap the map." },
    { status: 422 },
  );
}
