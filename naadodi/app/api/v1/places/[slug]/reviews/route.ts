import { NextRequest, NextResponse } from "next/server";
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
  const { slug } = await params;
  if (!isSupabaseConfigured()) {
    return NextResponse.json([]);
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
    .maybeSingle();
  if (!place) {
    return NextResponse.json({ detail: "Place not found." }, { status: 404 });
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
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }

  return NextResponse.json(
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
  );
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { detail: "Supabase is not configured on this environment." },
      { status: 503 },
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
    return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
  }

  const displayName = String(body.display_name || "").trim().slice(0, 60);
  const hometown = String(body.hometown || "").trim().slice(0, 80);
  const text = String(body.body || "").trim().slice(0, 1500);
  const tips = String(body.tips || "").trim().slice(0, 400);
  const rating = Number(body.rating);
  const uploadIds = Array.isArray(body.upload_ids) ? body.upload_ids : [];

  if (!displayName || !hometown || !text) {
    return NextResponse.json(
      { detail: "Name, hometown, and review text are required." },
      { status: 400 },
    );
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json(
      { detail: "Rating must be between 1 and 5." },
      { status: 400 },
    );
  }

  const fp = clientFingerprint(req);
  if (!(await checkRateLimit("reviews", fp, 5, 300))) {
    return NextResponse.json(
      { detail: "Too many reviews submitted. Please wait." },
      { status: 429 },
    );
  }

  const auth = await getAuthUser(req);
  if (!auth && !(await verifyTurnstile(body.turnstile_token, getClientIp(req)))) {
    return NextResponse.json(
      { detail: "Verification failed. Please retry." },
      { status: 403 },
    );
  }

  const db = getSupabaseAdmin();
  const { data: place } = await db
    .from("places")
    .select("id, slug, districts(slug), categories(slug)")
    .eq("slug", slug)
    .eq("status", "approved")
    .maybeSingle();
  if (!place) {
    return NextResponse.json({ detail: "Place not found." }, { status: 404 });
  }

  const idemKey = req.headers.get("idempotency-key") || "";
  if (idemKey) {
    const { data: existing } = await db
      .from("reviews")
      .select("id, status")
      .eq("place_id", place.id)
      .eq("idempotency_key", idemKey)
      .maybeSingle();
    if (existing) return NextResponse.json(existing);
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
    return NextResponse.json(
      { detail: error?.message || "Could not save review." },
      { status: 500 },
    );
  }

  if (uploadIds.length > 0) {
    const { data: uploads } = await db
      .from("pending_uploads")
      .select("id, public_url")
      .in("id", uploadIds)
      .eq("purpose", "review");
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

  return NextResponse.json(inserted, { status: 201 });
}
