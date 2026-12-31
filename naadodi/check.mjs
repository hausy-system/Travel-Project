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
console.log("Trip relevance checks passed.");
