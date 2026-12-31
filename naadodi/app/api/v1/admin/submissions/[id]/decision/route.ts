import { NextRequest } from "next/server";
import { getRequestId, isUuid, jsonError, jsonOk, logApiEvent } from "@/lib/http";
import { revalidatePlacePaths } from "@/lib/revalidate";
import { getAuthUser, getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function POST(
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
    return jsonError(400, "INVALID_ID", "Invalid submission ID.", requestId);
  }
  const body = (await req.json().catch(() => null)) as {
    action?: string;
    reason?: string;
  } | null;

  const action = String(body?.action || "");
  const reason = String(body?.reason || "").trim().slice(0, 500);
  if (!["approve", "request_changes", "reject"].includes(action)) {
    return jsonError(400, "INVALID_ACTION", "Invalid action.", requestId);
  }
  if (action !== "approve" && !reason) {
    return jsonError(
      400,
      "REASON_REQUIRED",
      "A reason is required for change requests or rejections.",
      requestId,
    );
  }

  const db = getSupabaseAdmin();
  const { data: place } = await db
    .from("places")
    .select("id, name, slug, locality, description, hours, fees, approved_at, districts(slug), categories(slug)")
    .eq("id", id)
    .maybeSingle();
  if (!place) {
    return jsonError(404, "NOT_FOUND", "Submission not found.", requestId);
  }

  const nextStatus =
    action === "approve"
      ? "approved"
      : action === "request_changes"
        ? "changes_requested"
        : "rejected";

  const { error: updateErr } = await db
    .from("places")
    .update({
      status: nextStatus,
      ...(action === "approve"
        ? { approved_at: place.approved_at || new Date().toISOString() }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (updateErr) {
    logApiEvent("error", "admin_decision_failed", {
      request_id: requestId,
      code: updateErr.code,
    });
    return jsonError(500, "DB_ERROR", "Could not update submission.", requestId);
  }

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

  return jsonOk({ id, status: nextStatus }, { requestId });
}
