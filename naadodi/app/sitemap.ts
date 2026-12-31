import type { MetadataRoute } from "next";
import {
  districtSlug,
  districts,
  getCategoriesForDistrict,
  placeSlug,
  places,
} from "./places";
import { MIN_INDEXABLE_CATEGORY_PLACES, SITE_URL } from "./site";

export default function sitemap(): MetadataRoute.Sitemap {
  const updated = new Date("2026-12-31");
  const urls: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: updated,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/districts`,
      lastModified: updated,
      changeFrequency: "weekly",
      priority: 0.9,
    },
  ];

  for (const district of districts) {
    const dSlug = districtSlug(district);
    urls.push({
      url: `${SITE_URL}/districts/${dSlug}`,
      lastModified: updated,
      changeFrequency: "weekly",
      priority: 0.85,
    });
    for (const cat of getCategoriesForDistrict(district)) {
      if (cat.count >= MIN_INDEXABLE_CATEGORY_PLACES) {
        urls.push({
          url: `${SITE_URL}/districts/${dSlug}/${cat.slug}`,
          lastModified: updated,
          changeFrequency: "weekly",
          priority: 0.7,
        });
      }
    }
  }

  for (const place of places) {
    urls.push({
      url: `${SITE_URL}/places/${placeSlug(place)}`,
      lastModified: place.updatedAt ? new Date(place.updatedAt) : updated,
      changeFrequency: "monthly",
      priority: 0.8,
    });
  }

  return urls;
}
