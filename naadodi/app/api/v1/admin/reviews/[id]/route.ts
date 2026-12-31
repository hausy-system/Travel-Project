import { NextRequest } from "next/server";
import { getRequestId, isUuid, jsonError, jsonOk, logApiEvent } from "@/lib/http";
import { revalidatePlacePaths } from "@/lib/revalidate";
import { getAuthUser, getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured()) {
    return jsonError(503, "DB_UNAVAILABLE", "Supabase not configured.", requestId);
  }
  const auth = await getAuthUser(req);
  if (!auth || auth.role !== "admin") {
    return jsonError(403, "FORBIDDEN", "Admin role required.", requestId);
  }
  const { id } = await params;
  if (!isUuid(id)) {
    return jsonError(400, "INVALID_ID", "Invalid review ID.", requestId);
  }
  const body = (await req.json().catch(() => null)) as {
    status?: string;
    reason?: string;
  } | null;

  const status = String(body?.status || "");
  if (!["published", "hidden_admin", "rejected"].includes(status)) {
    return jsonError(400, "INVALID_STATUS", "Invalid review status.", requestId);
  }

  const db = getSupabaseAdmin();
  const { data: review } = await db
    .from("reviews")
    .select("id, place_id, places(slug, districts(slug), categories(slug))")
    .eq("id", id)
    .maybeSingle();
  if (!review) {
    return jsonError(404, "NOT_FOUND", "Review not found.", requestId);
  }

  const { error: updateErr } = await db.from("reviews").update({ status }).eq("id", id);
  if (updateErr) {
    logApiEvent("error", "admin_review_mod_failed", {
      request_id: requestId,
      code: updateErr.code,
    });
    return jsonError(500, "DB_ERROR", "Could not update review.", requestId);
  }

  if (status === "published") {
    await db.from("review_photos").update({ is_published: true }).eq("review_id", id);
  }
  await db.from("moderation_logs").insert({
    target_type: "review",
    target_id: id,
    admin_id: auth.user.id,
    action: status,
    reason: String(body?.reason || "").trim().slice(0, 500),
  });
  await db.rpc("recompute_place_rating", { p_place_id: review.place_id });

  const p = Array.isArray(review.places) ? review.places[0] : review.places;
  const d = p && (Array.isArray(p.districts) ? p.districts[0] : p.districts);
  const c = p && (Array.isArray(p.categories) ? p.categories[0] : p.categories);
  if (p) {
    revalidatePlacePaths({
      placeSlug: p.slug,
      districtSlug: d?.slug,
      categorySlug: c?.slug,
    });
  }

  return jsonOk({ id, status }, { requestId });
}
