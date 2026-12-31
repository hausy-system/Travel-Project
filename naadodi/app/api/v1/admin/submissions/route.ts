import { NextRequest } from "next/server";
import { getRequestId, jsonError, jsonOk, logApiEvent } from "@/lib/http";
import { getAuthUser, getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

type PendingRow = {
  id: string;
  name: string;
  name_normalized: string;
  slug: string;
  locality: string;
  description: string;
  district_name: string;
  category_name: string;
  contributor_name: string;
  lat: number;
  lng: number;
  created_at: string;
};

export async function GET(req: NextRequest) {
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured()) {
    return jsonError(503, "DB_UNAVAILABLE", "Supabase not configured.", requestId);
  }
  const auth = await getAuthUser(req);
  if (!auth || auth.role !== "admin") {
    return jsonError(403, "FORBIDDEN", "Admin role required.", requestId);
  }

  const db = getSupabaseAdmin();
  const { data: rows, error } = await db.rpc(
    "get_pending_submissions_with_coords",
    { p_limit: 50 },
  );

  if (error) {
    logApiEvent("error", "admin_queue_failed", {
      request_id: requestId,
      code: error.code,
    });
    return jsonError(500, "DB_ERROR", "Could not load moderation queue.", requestId);
  }

  const pending = (Array.isArray(rows) ? rows : []) as PendingRow[];

  // Enrich each pending item in parallel with 200 m + trigram/normalized duplicates
  const enriched = await Promise.all(
    pending.map(async (p) => {
      const { data: dupes } = await db.rpc("find_possible_duplicates", {
        p_name: p.name,
        p_name_norm: p.name_normalized,
        p_lng: p.lng,
        p_lat: p.lat,
        p_exclude_id: p.id,
        p_radius_meters: 200,
      });
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        district: p.district_name,
        category: p.category_name,
        locality: p.locality,
        description: p.description,
        contributor: p.contributor_name,
        lat: p.lat,
        lng: p.lng,
        created_at: p.created_at,
        possible_duplicates: Array.isArray(dupes) ? dupes : [],
      };
    }),
  );

  return jsonOk(enriched, { requestId });
}
