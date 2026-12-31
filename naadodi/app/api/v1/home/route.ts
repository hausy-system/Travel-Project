import { NextRequest } from "next/server";
import { getRequestId, jsonError, jsonOk, logApiEvent } from "@/lib/http";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { places } from "@/app/places";

export async function GET(req: NextRequest) {
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured()) {
    return jsonOk(
      {
        featured: places.slice(0, 6).map((p) => ({
          name: p.name,
          slug: p.slug,
          district: p.district,
          locality: p.locality,
          category: p.category,
          avg_rating: 0,
          review_count: 0,
        })),
        top_contributors: [],
      },
      { requestId },
    );
  }

  try {
    const db = getSupabaseAdmin();
    const [featuredRes, topRes] = await Promise.all([
      db
        .from("places")
        .select(
          "name, slug, locality, avg_rating, review_count, districts(name), categories(name)",
        )
        .eq("status", "approved")
        .eq("is_featured", true)
        .is("deleted_at", null)
        .order("avg_rating", { ascending: false })
        .limit(12),
      db.rpc("get_top_contributors", { p_limit: 10 }),
    ]);

    if (featuredRes.error) {
      logApiEvent("error", "home_featured_error", {
        request_id: requestId,
        code: featuredRes.error.code,
      });
      return jsonError(500, "DB_ERROR", "Could not load homepage data.", requestId);
    }

    const featured = (featuredRes.data || []).map((p) => {
      const d = Array.isArray(p.districts) ? p.districts[0] : p.districts;
      const c = Array.isArray(p.categories) ? p.categories[0] : p.categories;
      return {
        name: p.name,
        slug: p.slug,
        district: d?.name || "",
        locality: p.locality,
        category: c?.name || "",
        avg_rating: Number(p.avg_rating || 0),
        review_count: Number(p.review_count || 0),
      };
    });

    const topContributors = Array.isArray(topRes.data) ? topRes.data : [];

    return jsonOk(
      { featured, top_contributors: topContributors },
      {
        requestId,
        cacheControl: "public, s-maxage=300, stale-while-revalidate=600",
      },
    );
  } catch {
    logApiEvent("error", "home_unhandled", { request_id: requestId });
    return jsonError(500, "INTERNAL_ERROR", "Unexpected server error.", requestId);
  }
}
