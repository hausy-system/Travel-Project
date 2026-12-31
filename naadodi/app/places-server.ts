import { API_MODE, ApiPlaceDetail, apiFetch } from "./api";
import { Place, getPlaceBySlug } from "./places";

/**
 * Fetches place details from Django Ninja when NEXT_PUBLIC_API_MODE=live,
 * otherwise uses the starter catalog so local demo builds work standalone.
 */
export async function loadPlaceBySlug(
  slug: string,
): Promise<
  | (Place & {
      id?: string;
      lat?: number;
      lng?: number;
      avgRating?: number;
      reviewCount?: number;
    })
  | undefined
> {
  if (API_MODE !== "live") {
    return getPlaceBySlug(slug);
  }
  try {
    const data = await apiFetch<ApiPlaceDetail>(
      `/places/${encodeURIComponent(slug)}`,
      { serverSide: true, revalidate: 300 },
    );
    return {
      id: data.id,
      name: data.name,
      slug: data.slug,
      district: data.district,
      locality: data.locality,
      category: data.category,
      note: data.description,
      author: data.contributor.public_name,
      hours: data.hours || undefined,
      fees: data.fees || undefined,
      bestTime: data.best_time || undefined,
      accessNotes: data.access_notes || undefined,
      updatedAt: data.updated_at.slice(0, 10),
      lat: data.lat || undefined,
      lng: data.lng || undefined,
      avgRating: data.avg_rating,
      reviewCount: data.review_count,
    };
  } catch {
    return getPlaceBySlug(slug);
  }
}
