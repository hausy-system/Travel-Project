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
import { triageReviewText } from "@/lib/triage";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const requestId = getRequestId(req);
  const { slug } = await params;
  if (!isSupabaseConfigured()) {
    return jsonOk([], { requestId });
  }

  const page = Math.max(1, Number(new URL(req.url).searchParams.get("page") || 1));
  const size = 20;
  const from = (page - 1) * size;
  const db = getSupabaseAdmin();

  const { data: place } = await db
    .from("places")
    .select("id")
    .eq("slug", slug)
    .eq("status", "approved")
    .is("deleted_at", null)
    .maybeSingle();
  if (!place) {
    return jsonError(404, "NOT_FOUND", "Place not found.", requestId);
  }

  const { data: rows, error } = await db
    .from("reviews")
    .select(
      "id, user_id, display_name, hometown, rating, body, tips, visit_date, created_at, review_photos(public_url, is_published), helpful_votes(count)",
    )
    .eq("place_id", place.id)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .range(from, from + size - 1);

  if (error) {
    logApiEvent("error", "reviews_list_failed", {
      request_id: requestId,
      code: error.code,
    });
    return jsonError(500, "DB_ERROR", "Could not load reviews.", requestId);
  }

  return jsonOk(
    (rows || []).map((r) => ({
      id: r.id,
      display_name: r.display_name,
      hometown: r.hometown,
      label: r.user_id ? "Member" : "Guest",
      rating: r.rating,
      body: r.body,
      tips: r.tips || "",
      visit_date: r.visit_date,
      helpful_count: Array.isArray(r.helpful_votes)
        ? Number((r.helpful_votes[0] as { count?: number } | undefined)?.count ?? 0)
        : 0,
      photos: (r.review_photos || [])
        .filter((ph: { is_published: boolean }) => ph.is_published)
        .map((ph: { public_url: string }) => ({ url: ph.public_url })),
      created_at: r.created_at,
    })),
    { requestId },
  );
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured()) {
    return jsonError(
      503,
      "DB_UNAVAILABLE",
      "Supabase is not configured on this environment.",
      requestId,
    );
  }

  const { slug } = await params;
  const body = (await req.json().catch(() => null)) as {
    display_name?: string;
    hometown?: string;
    rating?: number;
    body?: string;
    tips?: string;
    visit_date?: string | null;
    upload_ids?: string[];
    turnstile_token?: string | null;
  } | null;

  if (!body) {
    return jsonError(400, "INVALID_JSON", "Invalid JSON body.", requestId);
  }

  const displayName = String(body.display_name || "").trim().slice(0, 60);
  const hometown = String(body.hometown || "").trim().slice(0, 80);
  const text = String(body.body || "").trim().slice(0, 1500);
  const tips = String(body.tips || "").trim().slice(0, 400);
  const rating = Number(body.rating);
  const uploadIds = Array.isArray(body.upload_ids)
    ? body.upload_ids.filter((id) => typeof id === "string" && isUuid(id)).slice(0, 5)
    : [];

  if (!displayName || !hometown || !text) {
    return jsonError(
      400,
      "VALIDATION_ERROR",
      "Name, hometown, and review text are required.",
      requestId,
    );
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return jsonError(
      400,
      "INVALID_RATING",
      "Rating must be between 1 and 5.",
      requestId,
    );
  }

  const fp = clientFingerprint(req);
  if (!(await checkRateLimit("reviews", fp, 5, 300))) {
    return jsonError(
      429,
      "RATE_LIMITED",
      "Too many reviews submitted. Please wait.",
      requestId,
    );
  }

  const auth = await getAuthUser(req);
  if (!auth && !(await verifyTurnstile(body.turnstile_token, getClientIp(req)))) {
    return jsonError(
      403,
      "TURNSTILE_FAILED",
      "Verification failed. Please retry.",
      requestId,
    );
  }

  const db = getSupabaseAdmin();
  const { data: place } = await db
    .from("places")
    .select("id, slug, districts(slug), categories(slug)")
    .eq("slug", slug)
    .eq("status", "approved")
    .is("deleted_at", null)
    .maybeSingle();
  if (!place) {
    return jsonError(404, "NOT_FOUND", "Place not found.", requestId);
  }

  const idemKey = (req.headers.get("idempotency-key") || "").slice(0, 80);
  if (idemKey) {
    const { data: existing } = await db
      .from("reviews")
      .select("id, status")
      .eq("place_id", place.id)
      .eq("idempotency_key", idemKey)
      .maybeSingle();
    if (existing) return jsonOk(existing, { requestId });
  }

  const triage = triageReviewText(text, tips, uploadIds.length > 0);
  const status = triage.holdForReview ? "pending_moderation" : "published";

  const { data: inserted, error } = await db
    .from("reviews")
    .insert({
      place_id: place.id,
      user_id: auth?.user.id || null,
      display_name: displayName,
      hometown,
      rating,
      body: text,
      tips,
      visit_date: body.visit_date || null,
      status,
      risk_score: triage.riskScore,
      risk_flags: triage.flags,
      idempotency_key: idemKey,
    })
    .select("id, status")
    .single();

  if (error || !inserted) {
    logApiEvent("error", "review_insert_failed", {
      request_id: requestId,
      code: error?.code,
    });
    return jsonError(500, "DB_ERROR", "Could not save review.", requestId);
  }

  if (uploadIds.length > 0) {
    // Ownership check prevents attaching another visitor's quarantined upload ID
    let uploadQuery = db
      .from("pending_uploads")
      .select("id, public_url")
      .in("id", uploadIds)
      .eq("purpose", "review")
      .eq("status", "quarantined");
    uploadQuery = auth
      ? uploadQuery.eq("uploader_id", auth.user.id)
      : uploadQuery.eq("anon_hash", fp);

    const { data: uploads } = await uploadQuery;
    if (uploads?.length) {
      await db.from("review_photos").insert(
        uploads.map((u) => ({
          review_id: inserted.id,
          public_url: u.public_url,
          is_published: false,
        })),
      );
      await db
        .from("pending_uploads")
        .update({ status: "ready" })
        .in("id", uploads.map((u) => u.id));
    }
  }

  if (status === "published") {
    await db.rpc("recompute_place_rating", { p_place_id: place.id });
    const d = Array.isArray(place.districts) ? place.districts[0] : place.districts;
    const c = Array.isArray(place.categories) ? place.categories[0] : place.categories;
    revalidatePlacePaths({
      placeSlug: place.slug,
      districtSlug: d?.slug,
      categorySlug: c?.slug,
    });
  }

  return jsonOk(inserted, { status: 201, requestId });
}
