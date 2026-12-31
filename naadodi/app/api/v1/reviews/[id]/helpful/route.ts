import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  clientFingerprint,
  signVisitorId,
  verifyVisitorId,
} from "@/lib/security";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ detail: "Supabase not configured." }, { status: 503 });
  }
  const { id } = await params;
  const existingCookie = verifyVisitorId(req.cookies.get("naadodi_vid")?.value);
  const visitorId = existingCookie || crypto.randomUUID();
  const fp = clientFingerprint(req, visitorId);

  if (!(await checkRateLimit("helpful", fp, 30, 60))) {
    return NextResponse.json({ detail: "Slow down." }, { status: 429 });
  }

  const db = getSupabaseAdmin();
  const { data: review } = await db
    .from("reviews")
    .select("id")
    .eq("id", id)
    .eq("status", "published")
    .maybeSingle();
  if (!review) {
    return NextResponse.json({ detail: "Review not found." }, { status: 404 });
  }

  const { error } = await db
    .from("helpful_votes")
    .insert({ review_id: id, voter_fingerprint: fp });
  const created = !error;

  const { count } = await db
    .from("helpful_votes")
    .select("*", { count: "exact", head: true })
    .eq("review_id", id);

  const res = NextResponse.json({ created, helpful_count: count || 0 });
  if (!existingCookie) {
    res.cookies.set("naadodi_vid", signVisitorId(visitorId), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 180,
      path: "/",
    });
  }
  return res;
}
