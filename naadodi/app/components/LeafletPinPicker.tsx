"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

/**
 * Interactive tap-to-drop-pin Leaflet map for place submissions.
 * Zero Google API key or billing account required.
 */
export default function LeafletPinPicker({
  lat,
  lng,
  onChange,
}: {
  lat: number | null;
  lng: number | null;
  onChange: (coords: { lat: number; lng: number }) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const markerRef = useRef<import("leaflet").Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current) return;
    let cancelled = false;

    import("leaflet").then((L) => {
      if (cancelled || !containerRef.current || mapRef.current) return;
      const map = L.map(containerRef.current, { minZoom: 6 });
      mapRef.current = map;
      if (lat !== null && lng !== null) {
        map.setView([lat, lng], 13);
      } else {
        map.fitBounds(
          [
            [8.15, 74.85],
            [12.85, 77.45],
          ],
          { padding: [12, 12] },
        );
      }
      requestAnimationFrame(() => map.invalidateSize());

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);

      const icon = L.divIcon({
        className: "naadodi-pin",
        html: '<span style="display:block;width:16px;height:16px;background:#183D32;border:3px solid #fff;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,.35)"></span>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      const placeMarker = (nextLat: number, nextLng: number) => {
        if (markerRef.current) {
          markerRef.current.setLatLng([nextLat, nextLng]);
        } else {
          markerRef.current = L.marker([nextLat, nextLng], { icon }).addTo(map);
        }
      };

      if (lat !== null && lng !== null) {
        placeMarker(lat, lng);
      }

      map.on("click", (ev) => {
        const nextLat = Number(ev.latlng.lat.toFixed(6));
        const nextLng = Number(ev.latlng.lng.toFixed(6));
        placeMarker(nextLat, nextLng);
        onChangeRef.current({ lat: nextLat, lng: nextLng });
      });
    });

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || lat === null || lng === null) return;
    import("leaflet").then((L) => {
      const icon = L.divIcon({
        className: "naadodi-pin",
        html: '<span style="display:block;width:16px;height:16px;background:#183D32;border:3px solid #fff;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,.35)"></span>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        markerRef.current = L.marker([lat, lng], { icon }).addTo(map);
      }
      map.setView([lat, lng], Math.max(map.getZoom(), 13));
    });
  }, [lat, lng]);

  return (
    <div
      ref={containerRef}
      className="map-frame"
      aria-label="Tap to drop a pin in Kerala"
    />
  );
}
