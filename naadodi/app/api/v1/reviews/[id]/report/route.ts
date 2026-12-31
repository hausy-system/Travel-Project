import { NextRequest } from "next/server";
import { getRequestId, isUuid, jsonError, jsonOk, logApiEvent } from "@/lib/http";
import { revalidatePlacePaths } from "@/lib/revalidate";
import {
  checkRateLimit,
  clientFingerprint,
  getClientIp,
  verifyTurnstile,
} from "@/lib/security";
import { getAuthUser, getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

const AUTO_HIDE_THRESHOLD = 3;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured()) {
    return jsonError(503, "DB_UNAVAILABLE", "Supabase not configured.", requestId);
  }
  const { id } = await params;
  if (!isUuid(id)) {
    return jsonError(400, "INVALID_ID", "Invalid review ID.", requestId);
  }

  const body = (await req.json().catch(() => ({}))) as {
    reason?: string;
    turnstile_token?: string | null;
  };
  const reason = String(body.reason || "").trim().slice(0, 500);
  if (!reason) {
    return jsonError(400, "VALIDATION_ERROR", "Please provide a reason.", requestId);
  }

  const fpBase = clientFingerprint(req);
  if (!(await checkRateLimit("reports", fpBase, 10, 300))) {
    return jsonError(429, "RATE_LIMITED", "Too many reports. Wait a moment.", requestId);
  }

  const auth = await getAuthUser(req);
  if (!auth && !(await verifyTurnstile(body.turnstile_token, getClientIp(req)))) {
    return jsonError(403, "TURNSTILE_FAILED", "Verification failed.", requestId);
  }

  const db = getSupabaseAdmin();
  const { data: review } = await db
    .from("reviews")
    .select("id, place_id, status, places(slug, districts(slug), categories(slug))")
    .eq("id", id)
    .maybeSingle();
  if (!review) {
    return jsonError(404, "NOT_FOUND", "Review not found.", requestId);
  }

  const fp = clientFingerprint(req, auth?.user.id || "");
  const { error } = await db.from("reports").insert({
    review_id: id,
    reporter_user_id: auth?.user.id || null,
    reporter_fingerprint: fp,
    reason,
  });
  if (error && error.code !== "23505") {
    logApiEvent("error", "report_insert_failed", {
      request_id: requestId,
      code: error.code,
    });
    return jsonError(500, "DB_ERROR", "Could not submit report.", requestId);
  }
  const reported = !error;

  const { count } = await db
    .from("reports")
    .select("*", { count: "exact", head: true })
    .eq("review_id", id)
    .eq("status", "open");

  let autoHidden = false;
  if ((count || 0) >= AUTO_HIDE_THRESHOLD && review.status === "published") {
    await db.from("reviews").update({ status: "hidden_auto" }).eq("id", id);
    await db.rpc("recompute_place_rating", { p_place_id: review.place_id });
    autoHidden = true;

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
  }

  return jsonOk({ reported, auto_hidden: autoHidden }, { requestId });
}
