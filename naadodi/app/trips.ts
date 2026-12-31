export const groups = [
  {
    name: "Friends",
    image: "who0",
    caption: "Window seats and tea stops.",
    picks: ["Hills", "Waterfalls"],
  },
  {
    name: "Family",
    image: "who1",
    caption: "A picnic packed before sunrise.",
    picks: ["Heritage", "Backwaters"],
  },
  {
    name: "Partner",
    image: "who2",
    caption: "Two cups of tea by the sea.",
    picks: ["Beaches", "Backwaters"],
  },
  {
    name: "Solo",
    image: "who3",
    caption: "A whole morning at your own pace.",
    picks: ["Hills", "Heritage"],
  },
];
export const moods = [
  { name: "Adventure", picks: ["Waterfalls", "Hills"] },
  { name: "Peace & quiet", picks: ["Backwaters", "Beaches"] },
  {
    name: "Hidden gems",
    picks: ["Kavvayi", "Kodikuthimala", "Kakkadampoyil", "Kappil Beach"],
  },
  { name: "Nature", picks: ["Waterfalls", "Backwaters", "Hills"] },
  {
    name: "Scenic drives",
    picks: ["Nelliyampathy", "Vagamon", "Kakkadampoyil", "Ranipuram"],
  },
  { name: "Day trips", picks: ["Heritage", "Beaches", "Backwaters"] },
];
export function relevance(
  place: { name: string; category: string },
  group: string,
  mood: string,
) {
  const match = (tags?: string[]) =>
    Number(!!tags?.some((t) => t === place.category || t === place.name));
  return (
    3 * match(moods.find((x) => x.name === mood)?.picks) +
    match(groups.find((x) => x.name === group)?.picks)
  );
}
