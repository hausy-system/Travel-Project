"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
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
  const [photo, setPhoto] = useState<File | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const sb = getSupabaseBrowser();
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => {
      setToken(data.session?.access_token || null);
    });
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
          Copy a pin link from Google Maps (even short <code>maps.app.goo.gl</code> links) or tap directly on the map.
        </p>
        <div className="form-row">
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
            Extract pin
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
