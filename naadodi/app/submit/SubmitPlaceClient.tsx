"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { LocateFixed, Link2 } from "lucide-react";
import { categories, categorySlug, districtSlug, districts } from "../places";
import {
  buildDirectionsUrl,
  isInKeralaBounds,
  isShortGoogleMapsLink,
  parseGoogleMapsCoords,
} from "@/lib/maps";
import { compressAndStripImage } from "@/lib/compressImage";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import LeafletPinPicker from "../components/LeafletPinPicker";
import { API_MODE, apiFetch, createIdempotencyKey } from "../api";

export default function SubmitPlaceClient() {
  const [token, setToken] = useState<string | null>(null);
  const [mapsInput, setMapsInput] = useState("");
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [mapNote, setMapNote] = useState("");
  const [locating, setLocating] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [busy, setBusy] = useState(false);

  function fetchCurrentLocation(auto = false) {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      if (!auto) setErrorMsg("Location access is not supported in this browser.");
      return;
    }
    setLocating(true);
    if (!auto) {
      setErrorMsg("");
      setMapNote("Fetching your current GPS location...");
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Math.round(pos.coords.accuracy || 0);
        setLocating(false);
        setLat(nextLat);
        setLng(nextLng);
        setMapsInput(`${nextLat}, ${nextLng}`);
        const inKerala = isInKeralaBounds(nextLat, nextLng);
        const accuracyNote = accuracy ? ` (±${accuracy} m)` : "";
        if (!inKerala) {
          setMapNote(
            `${auto ? "Location auto-fetched" : "Location fetched"}: ${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}${accuracyNote} — looks outside Kerala, so adjust the pin if submitting another spot.`,
          );
        } else if (accuracy > 200) {
          setMapNote(
            `${auto ? "Location auto-fetched" : "Location fetched"}: ${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}${accuracyNote}. Low accuracy — tap the map to fine-tune the exact spot.`,
          );
        } else {
          setMapNote(
            `${auto ? "Location auto-fetched" : "Location fetched"}: ${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}${accuracyNote}.`,
          );
        }
      },
      (err) => {
        setLocating(false);
        if (auto) return;
        if (err.code === err.PERMISSION_DENIED) {
          setErrorMsg(
            "Location permission denied. Allow location access in your browser, paste a Google Maps link, or tap the map.",
          );
        } else if (err.code === err.TIMEOUT) {
          setErrorMsg(
            "GPS timed out. Step outdoors or tap the map to drop the pin.",
          );
        } else {
          setErrorMsg(
            "Could not detect your location. Paste a Google Maps link or tap the map.",
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }

  useEffect(() => {
    const sb = getSupabaseBrowser();
    if (sb) {
      sb.auth.getSession().then(({ data }) => {
        setToken(data.session?.access_token || null);
      });
    }
    // Auto-fetch silently when the user has already granted location permission
    if (typeof navigator !== "undefined" && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "geolocation" as PermissionName })
        .then((perm) => {
          if (perm.state === "granted") {
            fetchCurrentLocation(true);
          }
        })
        .catch(() => {
          // Permissions API unsupported — user can tap "Use my location"
        });
    }
  }, []);

  async function extractFromMapsLink() {
    setErrorMsg("");
    setMapNote("");
    const direct = parseGoogleMapsCoords(mapsInput);
    if (direct) {
      setLat(direct.lat);
      setLng(direct.lng);
      setMapNote(
        isInKeralaBounds(direct.lat, direct.lng)
          ? `Pin extracted: ${direct.lat.toFixed(5)}, ${direct.lng.toFixed(5)}`
          : "Pin extracted, though it looks outside Kerala bounds — please double-check.",
      );
      return;
    }

    if (isShortGoogleMapsLink(mapsInput)) {
      try {
        const res = await fetch("/api/v1/maps/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: mapsInput }),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.detail || "Could not expand short link.");
          return;
        }
        setLat(data.lat);
        setLng(data.lng);
        setMapNote(
          data.in_kerala
            ? `Short link resolved: ${data.lat.toFixed(5)}, ${data.lng.toFixed(5)}`
            : "Resolved pin appears outside Kerala — please verify.",
        );
      } catch {
        setErrorMsg("Network error resolving link. Tap the map to drop a pin.");
      }
      return;
    }

    setErrorMsg(
      "Paste a Google Maps share link or coordinates like 11.6712, 75.9325 — or tap the map below.",
    );
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatusMsg("");
    setErrorMsg("");

    if (lat === null || lng === null) {
      setErrorMsg("Drop a pin on the map or paste a Google Maps link first.");
      return;
    }

    const form = e.currentTarget;
    const f = new FormData(form);
    const get = (name: string) => String(f.get(name) || "").trim();

    if (API_MODE !== "live" || !token) {
      setStatusMsg(
        `Coordinates ready (${lat.toFixed(5)}, ${lng.toFixed(5)}). Switch NEXT_PUBLIC_API_MODE=live and sign in on /me to submit to Supabase.`,
      );
      return;
    }

    setBusy(true);
    try {
      const uploadIds: string[] = [];
      if (photo) {
        const compressed = await compressAndStripImage(photo);
        const presigned = await apiFetch<{
          upload_id: string;
          upload_url: string;
        }>("/uploads", {
          method: "POST",
          accessToken: token,
          body: JSON.stringify({
            purpose: "place",
            content_type: "image/webp",
            byte_size: compressed.size,
          }),
        });
        const putRes = await fetch(presigned.upload_url, {
          method: "PUT",
          headers: { "Content-Type": "image/webp" },
          body: compressed,
        });
        if (!putRes.ok) throw new Error("Direct photo upload to R2 failed.");
        uploadIds.push(presigned.upload_id);
      }

      const created = await apiFetch<{ id: string; slug: string; status: string }>(
        "/me/submissions",
        {
          method: "POST",
          accessToken: token,
          headers: { "Idempotency-Key": createIdempotencyKey() },
          body: JSON.stringify({
            name: get("name"),
            district_slug: districtSlug(get("district")),
            category_slug: categorySlug(get("category")),
            locality: get("locality"),
            lat,
            lng,
            description: get("description"),
            directions: get("directions"),
            hours: get("hours"),
            fees: get("fees"),
            best_time: get("bestTime"),
            access_notes: get("accessNotes"),
            upload_ids: uploadIds,
          }),
        },
      );
      setStatusMsg(
        `Submitted "${get("name")}" (status: ${created.status}). Track it anytime on /me.`,
      );
      form.reset();
      setPhoto(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not submit place.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="review-form mt-8" onSubmit={handleSubmit}>
      <div className="form-row">
        <input
          name="name"
          required
          maxLength={120}
          placeholder="Place name"
          aria-label="Place name"
        />
        <input
          name="locality"
          required
          maxLength={120}
          placeholder="Locality / nearest town"
          aria-label="Locality"
        />
      </div>

      <div className="form-row">
        <select name="district" required defaultValue="" aria-label="District">
          <option value="" disabled>
            Choose district
          </option>
          {districts.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <select name="category" required defaultValue="" aria-label="Category">
          <option value="" disabled>
            Choose category
          </option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="facts-card">
        <h2>Location pin</h2>
        <p className="muted mb-3">
          Copy a pin link from Google Maps (even short <code>maps.app.goo.gl</code> links), fetch your current GPS location (auto-fills if permission is already allowed), or tap directly on the map.
        </p>
        <div className="pin-toolbar">
          <input
            value={mapsInput}
            onChange={(e) => setMapsInput(e.target.value)}
            placeholder="Paste Google Maps link or 11.6712, 75.9325"
            aria-label="Google Maps link or coordinates"
          />
          <button
            type="button"
            className="action-btn"
            onClick={extractFromMapsLink}
          >
            <Link2 size={16} /> Extract pin
          </button>
          <button
            type="button"
            className="action-btn"
            disabled={locating}
            onClick={() => fetchCurrentLocation(false)}
          >
            <LocateFixed size={16} />{" "}
            {locating ? "Locating..." : "Use my location"}
          </button>
        </div>
        {mapNote && <p className="muted mt-2">{mapNote}</p>}
        <div className="mt-4">
          <LeafletPinPicker
            lat={lat}
            lng={lng}
            onChange={({ lat: nextLat, lng: nextLng }) => {
              setLat(nextLat);
              setLng(nextLng);
              setMapNote(`Pin dropped: ${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}`);
            }}
          />
        </div>
        {lat !== null && lng !== null && (
          <p className="muted mt-2">
            Selected: <strong>{lat.toFixed(5)}, {lng.toFixed(5)}</strong> ·{" "}
            <a
              target="_blank"
              rel="noreferrer"
              href={buildDirectionsUrl({ name: "Pin", district: "Kerala", lat, lng })}
            >
              Preview in Google Maps
            </a>
          </p>
        )}
      </div>

      <textarea
        name="description"
        required
        maxLength={2000}
        placeholder="Describe what makes this spot worth visiting"
        aria-label="Description"
      />

      <div className="form-row">
        <input name="hours" maxLength={160} placeholder="Opening hours (optional)" aria-label="Opening hours" />
        <input name="fees" maxLength={160} placeholder="Entry fee (optional)" aria-label="Entry fee" />
        <input name="bestTime" maxLength={160} placeholder="Best time (optional)" aria-label="Best time" />
      </div>

      <input
        name="directions"
        maxLength={300}
        placeholder="Parking / last-mile directions (optional)"
        aria-label="Directions"
      />
      <input
        name="accessNotes"
        maxLength={300}
        placeholder="Access rules, monsoon safety, footwear tips (optional)"
        aria-label="Access notes"
      />

      <div>
        <label className="muted block mb-1" htmlFor="place-photo">
          Optional photo (compressed to WebP in browser; GPS metadata stripped automatically)
        </label>
        <input
          id="place-photo"
          type="file"
          accept="image/*"
          onChange={(e) => setPhoto(e.target.files?.[0] || null)}
        />
      </div>

      {statusMsg && <p role="status" className="muted">{statusMsg}</p>}
      {errorMsg && <p role="alert" className="tips">{errorMsg}</p>}

      <div className="action-bar">
        <button className="pill small" type="submit" disabled={busy}>
          {busy ? "Submitting..." : "Submit for admin review"}
        </button>
        {API_MODE === "live" && !token && (
          <Link className="action-btn" href="/me">
            Sign in first on /me
          </Link>
        )}
      </div>
    </form>
  );
}
