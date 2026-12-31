import { NextRequest, NextResponse } from "next/server";
import { revalidatePlacePaths } from "@/lib/revalidate";
import { getAuthUser, getSupabaseAdmin } from "@/lib/supabase";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthUser(req);
  if (!auth || auth.role !== "admin") {
    return NextResponse.json({ detail: "Admin role required." }, { status: 403 });
  }
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as {
    status?: string;
    reason?: string;
  } | null;

  const status = String(body?.status || "");
  if (!["published", "hidden_admin", "rejected"].includes(status)) {
    return NextResponse.json({ detail: "Invalid review status." }, { status: 400 });
  }

  const db = getSupabaseAdmin();
  const { data: review } = await db
    .from("reviews")
    .select("id, place_id, places(slug, districts(slug), categories(slug))")
    .eq("id", id)
    .maybeSingle();
  if (!review) {
    return NextResponse.json({ detail: "Review not found." }, { status: 404 });
  }

  await db.from("reviews").update({ status }).eq("id", id);
  if (status === "published") {
    await db.from("review_photos").update({ is_published: true }).eq("review_id", id);
  }
  await db.from("moderation_logs").insert({
    target_type: "review",
    target_id: id,
    admin_id: auth.user.id,
    action: status,
    reason: String(body?.reason || "").trim(),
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

  return NextResponse.json({ id, status });
}
