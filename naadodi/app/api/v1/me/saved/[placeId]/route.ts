import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, getSupabaseAdmin } from "@/lib/supabase";

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ placeId: string }> },
) {
  const auth = await getAuthUser(req);
  if (!auth) {
    return NextResponse.json({ detail: "Sign in required." }, { status: 401 });
  }
  const { placeId } = await params;
  const db = getSupabaseAdmin();
  const { error } = await db
    .from("saved_places")
    .upsert({ user_id: auth.user.id, place_id: placeId });
  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 400 });
  }
  return NextResponse.json({ saved: true });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ placeId: string }> },
) {
  const auth = await getAuthUser(req);
  if (!auth) {
    return NextResponse.json({ detail: "Sign in required." }, { status: 401 });
  }
  const { placeId } = await params;
  const db = getSupabaseAdmin();
  await db
    .from("saved_places")
    .delete()
    .eq("user_id", auth.user.id)
    .eq("place_id", placeId);
  return NextResponse.json({ saved: false });
}
