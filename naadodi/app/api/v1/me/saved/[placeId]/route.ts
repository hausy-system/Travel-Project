import { NextRequest } from "next/server";
import { getRequestId, isUuid, jsonError, jsonOk } from "@/lib/http";
import { getAuthUser, getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ placeId: string }> },
) {
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured()) {
    return jsonError(503, "DB_UNAVAILABLE", "Supabase not configured.", requestId);
  }
  const auth = await getAuthUser(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Sign in required.", requestId);
  }
  const { placeId } = await params;
  if (!isUuid(placeId)) {
    return jsonError(400, "INVALID_ID", "Invalid place ID.", requestId);
  }
  const db = getSupabaseAdmin();
  const { error } = await db
    .from("saved_places")
    .upsert({ user_id: auth.user.id, place_id: placeId });
  if (error) {
    return jsonError(400, "SAVE_FAILED", "Could not save place.", requestId);
  }
  return jsonOk({ saved: true }, { requestId });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ placeId: string }> },
) {
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured()) {
    return jsonError(503, "DB_UNAVAILABLE", "Supabase not configured.", requestId);
  }
  const auth = await getAuthUser(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Sign in required.", requestId);
  }
  const { placeId } = await params;
  if (!isUuid(placeId)) {
    return jsonError(400, "INVALID_ID", "Invalid place ID.", requestId);
  }
  const db = getSupabaseAdmin();
  await db
    .from("saved_places")
    .delete()
    .eq("user_id", auth.user.id)
    .eq("place_id", placeId);
  return jsonOk({ saved: false }, { requestId });
}
