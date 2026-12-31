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
};
export const places: Place[] = [
  [
    "Kakkadampoyil",
    "Kozhikode",
    0,
    "Follow the winding road into the hills where the forest opens onto layers of misty ridges.",
  ],
  [
    "Kappil Beach",
    "Thiruvananthapuram",
    1,
    "Walk the narrow strip of land between the still backwaters and the restless Arabian Sea.",
  ],
  [
    "Thommankuthu Falls",
    "Idukki",
    2,
    "A forest stream tumbles over shelves of dark rock into a series of pools.",
  ],
  [
    "Fort Kochi",
    "Ernakulam",
    3,
    "Wander the shaded lanes between tiled houses and the old waterfront.",
  ],
  [
    "Kavvayi",
    "Kannur",
    4,
    "Look across a patchwork of tiny islands and coconut groves from the banks of the backwaters.",
  ],
  [
    "Ranipuram",
    "Kasaragod",
    0,
    "Forested slopes give way to rolling grassland and wide views over the Western Ghats.",
  ],
  [
    "Meenmutty Falls, Banasura",
    "Wayanad",
    2,
    "A curtain of water threads through boulders near the Banasura hills.",
  ],
  [
    "Kodikuthimala",
    "Malappuram",
    0,
    "Trace the ridgeline above Perinthalmanna and look down on a mosaic of green valleys.",
  ],
  [
    "Nelliyampathy",
    "Palakkad",
    0,
    "Climbing roads pass through plantations and open onto views across the Palakkad plains.",
  ],
  [
    "Vazhachal Falls",
    "Thrissur",
    2,
    "Here the Chalakudy River fans out across a long, sloping stretch of rock.",
  ],
  [
    "Kumarakom",
    "Kottayam",
    4,
    "Narrow canals lead to the open expanse of Vembanad Lake. Watch for birds along the banks.",
  ],
  [
    "Marari Beach",
    "Alappuzha",
    1,
    "Find fishing boats pulled up on the sand and long shadows beneath the coconut palms.",
  ],
  [
    "Aranmula",
    "Pathanamthitta",
    3,
    "Explore a riverside village known for its handmade metal mirrors and long snake boats.",
  ],
  [
    "Munroe Island",
    "Kollam",
    4,
    "Small canoes slip beneath low bridges between coconut groves and quiet village homes.",
  ],
  [
    "Bekal Fort",
    "Kasaragod",
    3,
    "Walk the old ramparts above the surf for a sweeping view along the coast.",
  ],
  [
    "Vagamon",
    "Idukki",
    0,
    "Rounded hills and grassy meadows rise above the winding roads of the high ranges.",
  ],
].map(([name, district, index, note]) => ({
  name: String(name),
  district: String(district),
  category: categories[+index],
  note: String(note),
  author: "Naadodi Editors",
}));
export const districts = Array.from(
  new Set(places.map((p) => p.district)),
).sort();
