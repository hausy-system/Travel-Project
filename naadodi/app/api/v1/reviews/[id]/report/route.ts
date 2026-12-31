import { NextRequest, NextResponse } from "next/server";
import { revalidatePlacePaths } from "@/lib/revalidate";
import {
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
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ detail: "Supabase not configured." }, { status: 503 });
  }
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as {
    reason?: string;
    turnstile_token?: string | null;
  };
  const reason = String(body.reason || "").trim().slice(0, 500);
  if (!reason) {
    return NextResponse.json({ detail: "Please provide a reason." }, { status: 400 });
  }

  const auth = await getAuthUser(req);
  if (!auth && !(await verifyTurnstile(body.turnstile_token, getClientIp(req)))) {
    return NextResponse.json({ detail: "Verification failed." }, { status: 403 });
  }

  const db = getSupabaseAdmin();
  const { data: review } = await db
    .from("reviews")
    .select("id, place_id, status, places(slug, districts(slug), categories(slug))")
    .eq("id", id)
    .maybeSingle();
  if (!review) {
    return NextResponse.json({ detail: "Review not found." }, { status: 404 });
  }

  const fp = clientFingerprint(req, auth?.user.id || "");
  const { error } = await db.from("reports").insert({
    review_id: id,
    reporter_user_id: auth?.user.id || null,
    reporter_fingerprint: fp,
    reason,
  });
  const reported = !error;

  const { count } = await db
    .from("reports")
    .select("*", { count: "exact", head: true })
    .eq("review_id", id)
    .eq("status", "open");

  let autoHidden = false;
  if ((count || 0) >= AUTO_HIDE_THRESHOLD && review.status === "published") {
    await db
      .from("reviews")
      .update({ status: "hidden_auto" })
      .eq("id", id);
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

  return NextResponse.json({ reported, auto_hidden: autoHidden });
}
