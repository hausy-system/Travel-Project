import { NextRequest, NextResponse } from "next/server";
import { revalidatePlacePaths } from "@/lib/revalidate";
import { getAuthUser, getSupabaseAdmin } from "@/lib/supabase";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthUser(req);
  if (!auth || auth.role !== "admin") {
    return NextResponse.json({ detail: "Admin role required." }, { status: 403 });
  }
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as {
    action?: string;
    reason?: string;
  } | null;

  const action = String(body?.action || "");
  const reason = String(body?.reason || "").trim();
  if (!["approve", "request_changes", "reject"].includes(action)) {
    return NextResponse.json({ detail: "Invalid action." }, { status: 400 });
  }
  if (action !== "approve" && !reason) {
    return NextResponse.json(
      { detail: "A reason is required for change requests or rejections." },
      { status: 400 },
    );
  }

  const db = getSupabaseAdmin();
  const { data: place } = await db
    .from("places")
    .select("id, name, slug, locality, description, hours, fees, approved_at, districts(slug), categories(slug)")
    .eq("id", id)
    .maybeSingle();
  if (!place) {
    return NextResponse.json({ detail: "Submission not found." }, { status: 404 });
  }

  const nextStatus =
    action === "approve"
      ? "approved"
      : action === "request_changes"
        ? "changes_requested"
        : "rejected";

  await db
    .from("places")
    .update({
      status: nextStatus,
      ...(action === "approve"
        ? { approved_at: place.approved_at || new Date().toISOString() }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (action === "approve") {
    await db
      .from("place_photos")
      .update({ is_published: true })
      .eq("place_id", id);
  }

  await db.from("moderation_logs").insert({
    target_type: "place",
    target_id: id,
    admin_id: auth.user.id,
    action,
    reason,
    snapshot_json: {
      name: place.name,
      locality: place.locality,
      description: place.description,
      hours: place.hours,
      fees: place.fees,
    },
  });

  const d = Array.isArray(place.districts) ? place.districts[0] : place.districts;
  const c = Array.isArray(place.categories) ? place.categories[0] : place.categories;
  revalidatePlacePaths({
    placeSlug: place.slug,
    districtSlug: d?.slug,
    categorySlug: c?.slug,
  });

  return NextResponse.json({ id, status: nextStatus });
}
