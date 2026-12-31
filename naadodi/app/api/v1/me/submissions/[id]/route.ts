import { NextRequest } from "next/server";
import { normalizeKeralaName } from "@/app/places";
import { getRequestId, isUuid, jsonError, jsonOk, logApiEvent } from "@/lib/http";
import { getAuthUser, getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

/**
 * PRD C5: Member edits and resubmits their own place after "changes_requested".
 * Returning it to "pending" puts it back in the admin review queue.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured()) {
    return jsonError(503, "DB_UNAVAILABLE", "Supabase not configured.", requestId);
  }
  const auth = await getAuthUser(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Sign in required.", requestId);
  }
  const { id } = await params;
  if (!isUuid(id)) {
    return jsonError(400, "INVALID_ID", "Invalid submission ID.", requestId);
  }

  const db = getSupabaseAdmin();
  const { data: existing } = await db
    .from("places")
    .select("id, contributor_id, status, district_id")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!existing) {
    return jsonError(404, "NOT_FOUND", "Submission not found.", requestId);
  }
  if (existing.contributor_id !== auth.user.id) {
    return jsonError(403, "FORBIDDEN", "You can only edit your own submission.", requestId);
  }
  if (existing.status !== "changes_requested") {
    return jsonError(
      409,
      "INVALID_STATE",
      "Only submissions marked 'changes requested' can be edited and resubmitted.",
      requestId,
    );
  }

  const body = (await req.json().catch(() => null)) as {
    name?: string;
    locality?: string;
    description?: string;
    directions?: string;
    hours?: string;
    fees?: string;
    best_time?: string;
    access_notes?: string;
    lat?: number;
    lng?: number;
  } | null;

  if (!body) {
    return jsonError(400, "INVALID_JSON", "Invalid JSON body.", requestId);
  }

  const updates: Record<string, unknown> = {
    status: "pending",
    updated_at: new Date().toISOString(),
  };

  if (body.name?.trim()) {
    const cleanName = body.name.trim().slice(0, 120);
    updates.name = cleanName;
    updates.name_normalized = normalizeKeralaName(cleanName);
  }
  if (body.locality?.trim()) updates.locality = body.locality.trim().slice(0, 120);
  if (body.description?.trim()) updates.description = body.description.trim().slice(0, 2000);
  if (body.directions !== undefined) updates.directions = String(body.directions).trim().slice(0, 500);
  if (body.hours !== undefined) updates.hours = String(body.hours).trim().slice(0, 160);
  if (body.fees !== undefined) updates.fees = String(body.fees).trim().slice(0, 160);
  if (body.best_time !== undefined) updates.best_time = String(body.best_time).trim().slice(0, 160);
  if (body.access_notes !== undefined) updates.access_notes = String(body.access_notes).trim().slice(0, 500);

  if (body.lat !== undefined && body.lng !== undefined) {
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return jsonError(400, "INVALID_COORDS", "Valid map coordinates are required.", requestId);
    }
    const { data: inside } = await db.rpc("is_point_in_district", {
      p_lng: lng,
      p_lat: lat,
      p_district_id: existing.district_id,
      p_buffer_meters: 300,
    });
    if (inside === false) {
      return jsonError(400, "OUTSIDE_DISTRICT", "Updated pin is outside the district boundary.", requestId);
    }
    updates.location = `SRID=4326;POINT(${lng} ${lat})`;
  }

  const { error } = await db.from("places").update(updates).eq("id", id);
  if (error) {
    logApiEvent("error", "submission_resubmit_failed", {
      request_id: requestId,
      code: error.code,
    });
    return jsonError(500, "DB_ERROR", "Could not resubmit place.", requestId);
  }

  await db.from("moderation_logs").insert({
    target_type: "place",
    target_id: id,
    admin_id: null,
    action: "resubmitted",
    reason: "Contributor updated submission after change request",
    snapshot_json: updates,
  });

  return jsonOk({ id, status: "pending" }, { requestId });
}
