import { strict as assert } from "node:assert";
import {
  districts,
  places,
  categories,
  districtSlug,
  placeSlug,
  getCategoriesForDistrict,
  normalizeKeralaName,
} from "./app/places.ts";
import { existsSync } from "node:fs";

assert.equal(districts.length, 14);
assert.equal(new Set(places.map((p) => p.name)).size, places.length);
assert.equal(new Set(places.map((p) => placeSlug(p))).size, places.length);
assert.equal(new Set(districts.map((d) => districtSlug(d))).size, 14);

for (const place of places) {
  assert.ok(categories.includes(place.category) && place.note);
  assert.ok(place.locality && place.slug);
}

for (const district of districts) {
  const active = getCategoriesForDistrict(district);
  assert.ok(active.length >= 1);
  assert.ok(active.every((c) => c.count > 0));
}

// Transliteration equivalence checks for Kerala place dedup
assert.equal(
  normalizeKeralaName("Vazhachal"),
  normalizeKeralaName("Vazhachaal"),
);
assert.equal(
  normalizeKeralaName("Kakkadampoyil"),
  normalizeKeralaName("Kakkadam Poyil"),
);
assert.equal(
  normalizeKeralaName("Meenmutty"),
  normalizeKeralaName("Meenmutti"),
);
assert.equal(
  normalizeKeralaName("Munroe"),
  normalizeKeralaName("Munro"),
);

for (const file of ["spot0", "spot1", "spot2", "spot3", "ride"])
  assert.ok(existsSync("public/" + file + ".webp"));
console.log("District, place, slug, transliteration and artwork checks passed.");

for (const name of ["who0", "who1", "who2", "who3", "grain"])
  assert.ok(
    existsSync("public/" + name + (name === "grain" ? ".svg" : ".webp")),
  );

import { relevance, groups, moods } from "./app/trips.ts";
for (const g of groups)
  for (const m of moods) {
    const scores = places.map((p) => relevance(p, g.name, m.name));
    assert.ok(Math.max(...scores) >= 3);
    assert.ok(Math.max(...scores) > Math.min(...scores));
  }
import {
  triageReviewText,
  bayesianRating,
  isSafeNextPath,
  hashFingerprint,
} from "./lib/triage.ts";

// Triage rules (EN / Manglish / Malayalam safe)
assert.equal(
  triageReviewText("Kakkadampoyil morning vibe adipoli aanu, family aayi pokan nalla spot.").holdForReview,
  false,
);
assert.equal(
  triageReviewText("രാവിലെ നേരത്തെ എത്തിയാൽ നല്ല മൂടൽമഞ്ഞും കാണാം.").holdForReview,
  false,
);
assert.equal(
  triageReviewText("Visit https://spam.example for cheap packages").holdForReview,
  true,
);
assert.equal(
  triageReviewText("Whatsapp me +91 98765 43210").holdForReview,
  true,
);
assert.equal(triageReviewText("Lovely waterfall!", "", true).holdForReview, true);
assert.ok(bayesianRating(4.6, 50) > bayesianRating(5.0, 1));
assert.equal(isSafeNextPath("/places/kappil-beach"), true);
assert.equal(isSafeNextPath("//evil.example"), false);
assert.equal(hashFingerprint("1.2.3.4", "salt", "2026-12-31").length, 64);
console.log("Triage, fairness, and security checks passed.");

import {
  parseGoogleMapsCoords,
  isInKeralaBounds,
  isShortGoogleMapsLink,
  buildDirectionsUrl,
} from "./lib/maps.ts";

assert.deepEqual(parseGoogleMapsCoords("11.6712, 75.9325"), {
  lat: 11.6712,
  lng: 75.9325,
});
assert.deepEqual(
  parseGoogleMapsCoords(
    "https://www.google.com/maps/place/Meenmutty/@11.6712,75.9325,15z/data=!3m1!4b1",
  ),
  { lat: 11.6712, lng: 75.9325 },
);
assert.deepEqual(
  parseGoogleMapsCoords(
    "https://www.google.com/maps/place/Spot/@11.5,75.8,12z/data=!4m2!3d11.6712!4d75.9325",
  ),
  { lat: 11.6712, lng: 75.9325 },
);
assert.deepEqual(
  parseGoogleMapsCoords("https://www.google.com/maps?q=9.9312,76.2673"),
  { lat: 9.9312, lng: 76.2673 },
);
assert.equal(isShortGoogleMapsLink("https://maps.app.goo.gl/abc123"), true);
assert.equal(isInKeralaBounds(11.6712, 75.9325), true);
assert.equal(isInKeralaBounds(13.0827, 80.2707), false); // Chennai
assert.equal(
  buildDirectionsUrl({
    name: "Meenmutty",
    district: "Wayanad",
    lat: 11.6712,
    lng: 75.9325,
  }),
  "https://www.google.com/maps/dir/?api=1&destination=11.6712,75.9325",
);
assert.ok(
  buildDirectionsUrl({ name: "Fort Kochi", district: "Ernakulam" }).includes(
    "maps/search/?api=1&query=",
  ),
);
console.log("Google Maps parser, Kerala bounds, and directions checks passed.");

console.log("Trip relevance checks passed.");
