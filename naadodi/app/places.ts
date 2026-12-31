export const categories = [
  "Hills",
  "Beaches",
  "Waterfalls",
  "Heritage",
  "Backwaters",
];

export type Place = {
  name: string;
  district: string;
  category: string;
  note: string;
  author: string;
  slug?: string;
  locality?: string;
  bestTime?: string;
  fees?: string;
  hours?: string;
  accessNotes?: string;
  updatedAt?: string;
};

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Lightweight phonetic/transliteration normalizer for Kerala place names
 * (e.g. Vazhachal/Vazhachaal, Meenmutty/Meenmutti, Munroe/Munro).
 */
export function normalizeKeralaName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/aa/g, "a")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/oe\b/g, "o")
    .replace(/y\b/g, "i")
    .replace(/th/g, "t")
    .replace(/zh/g, "l")
    .replace(/ph/g, "f")
    .replace(/([a-z])\1+/g, "$1")
    .replace(/\s+/g, "");
}

export const districtSlug = (district: string) => slugify(district);
export const categorySlug = (category: string) => slugify(category);
export const placeSlug = (place: Pick<Place, "name" | "district" | "slug">) =>
  place.slug || slugify(place.name);

export const placeArt = (place: Pick<Place, "category">) =>
  "/" +
  ["ride", "spot3", "spot0", "spot2", "spot1"][
    Math.max(0, categories.indexOf(place.category))
  ] +
  ".webp";

export const places: Place[] = [
  [
    "Kakkadampoyil",
    "Kozhikode",
    0,
    "Follow the winding road into the hills where the forest opens onto layers of misty ridges.",
    "Kakkadampoyil, Kozhikode",
  ],
  [
    "Kappil Beach",
    "Thiruvananthapuram",
    1,
    "Walk the narrow strip of land between the still backwaters and the restless Arabian Sea.",
    "Varkala coast",
  ],
  [
    "Thommankuthu Falls",
    "Idukki",
    2,
    "A forest stream tumbles over shelves of dark rock into a series of pools.",
    "Thodupuzha",
  ],
  [
    "Fort Kochi",
    "Ernakulam",
    3,
    "Wander the shaded lanes between tiled houses and the old waterfront.",
    "Fort Kochi",
  ],
  [
    "Kavvayi",
    "Kannur",
    4,
    "Look across a patchwork of tiny islands and coconut groves from the banks of the backwaters.",
    "Payyanur",
  ],
  [
    "Ranipuram",
    "Kasaragod",
    0,
    "Forested slopes give way to rolling grassland and wide views over the Western Ghats.",
    "Panathady",
  ],
  [
    "Meenmutty Falls, Banasura",
    "Wayanad",
    2,
    "A curtain of water threads through boulders near the Banasura hills.",
    "Padinjarathara",
  ],
  [
    "Kodikuthimala",
    "Malappuram",
    0,
    "Trace the ridgeline above Perinthalmanna and look down on a mosaic of green valleys.",
    "Perinthalmanna",
  ],
  [
    "Nelliyampathy",
    "Palakkad",
    0,
    "Climbing roads pass through plantations and open onto views across the Palakkad plains.",
    "Nemmara",
  ],
  [
    "Vazhachal Falls",
    "Thrissur",
    2,
    "Here the Chalakudy River fans out across a long, sloping stretch of rock.",
    "Athirappilly forest belt",
  ],
  [
    "Kumarakom",
    "Kottayam",
    4,
    "Narrow canals lead to the open expanse of Vembanad Lake. Watch for birds along the banks.",
    "Vembanad Lake",
  ],
  [
    "Marari Beach",
    "Alappuzha",
    1,
    "Find fishing boats pulled up on the sand and long shadows beneath the coconut palms.",
    "Mararikulam",
  ],
  [
    "Aranmula",
    "Pathanamthitta",
    3,
    "Explore a riverside village known for its handmade metal mirrors and long snake boats.",
    "Pamba riverside",
  ],
  [
    "Munroe Island",
    "Kollam",
    4,
    "Small canoes slip beneath low bridges between coconut groves and quiet village homes.",
    "Ashtamudi Lake",
  ],
  [
    "Bekal Fort",
    "Kasaragod",
    3,
    "Walk the old ramparts above the surf for a sweeping view along the coast.",
    "Pallikkara",
  ],
  [
    "Vagamon",
    "Idukki",
    0,
    "Rounded hills and grassy meadows rise above the winding roads of the high ranges.",
    "Peerumade",
  ],
].map(([name, district, index, note, locality]) => ({
  name: String(name),
  district: String(district),
  category: categories[+index],
  note: String(note),
  locality: String(locality),
  slug: slugify(String(name)),
  author: "Naadodi Editors",
  updatedAt: "2026-12-31",
}));

export const districts = Array.from(
  new Set(places.map((p) => p.district)),
).sort();

export function getDistrictBySlug(slug: string): string | undefined {
  return districts.find((d) => districtSlug(d) === slug);
}

export function getCategoryBySlug(slug: string): string | undefined {
  return categories.find((c) => categorySlug(c) === slug);
}

export function getPlaceBySlug(slug: string): Place | undefined {
  return places.find((p) => placeSlug(p) === slug);
}

export function getPlacesByDistrict(district: string): Place[] {
  return places.filter((p) => p.district === district);
}

/**
 * PRD D3: District pages only expose categories that have published places.
 */
export function getCategoriesForDistrict(
  district: string,
): { name: string; slug: string; count: number }[] {
  const list = getPlacesByDistrict(district);
  return categories
    .map((name) => ({
      name,
      slug: categorySlug(name),
      count: list.filter((p) => p.category === name).length,
    }))
    .filter((entry) => entry.count > 0);
}
