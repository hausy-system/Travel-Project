"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { buildDirectionsUrl } from "@/lib/maps";
import "leaflet/dist/leaflet.css";

/**
 * Lazy-loaded Leaflet + OpenStreetMap viewer.
 * Zero tile requests or Leaflet initialization happen until the user taps
 * "Show interactive map" — protecting mobile 4G LCP and data usage.
 */
export default function PlaceMap({
  name,
  district,
  lat,
  lng,
}: {
  name: string;
  district: string;
  lat: number;
  lng: number;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !containerRef.current) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;

    import("leaflet").then((L) => {
      if (cancelled || !containerRef.current) return;
      const map = L.map(containerRef.current, { scrollWheelZoom: false }).setView(
        [lat, lng],
        13,
      );
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);

      const icon = L.divIcon({
        className: "naadodi-pin",
        html: '<span style="display:block;width:16px;height:16px;background:#B85D38;border:3px solid #fff;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,.35)"></span>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      const dirUrl = buildDirectionsUrl({ name, district, lat, lng });
      const popup = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = name;
      const link = document.createElement("a");
      link.href = dirUrl;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = "Open in Google Maps";
      popup.append(title, document.createElement("br"), link);
      L.marker([lat, lng], { icon }).addTo(map).bindPopup(popup);

      cleanup = () => map.remove();
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [open, lat, lng, name, district]);

  return (
    <div className="map-card">
      {!open ? (
        <div className="map-placeholder">
          <div>
            <strong>Exact pin verified</strong>
            <p className="muted">
              {lat.toFixed(5)}, {lng.toFixed(5)} · OpenStreetMap (loads only when tapped)
            </p>
          </div>
          <button
            type="button"
            className="action-btn"
            onClick={() => setOpen(true)}
          >
            <MapPin size={16} /> Show map
          </button>
        </div>
      ) : (
        <div ref={containerRef} className="map-frame" aria-label={`Map showing ${name}`} />
      )}
    </div>
  );
}
