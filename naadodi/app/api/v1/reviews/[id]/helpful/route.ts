import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { getRequestId, isUuid, jsonError, jsonOk, logApiEvent } from "@/lib/http";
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
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured()) {
    return jsonError(503, "DB_UNAVAILABLE", "Supabase not configured.", requestId);
  }
  const { id } = await params;
  if (!isUuid(id)) {
    return jsonError(400, "INVALID_ID", "Invalid review ID.", requestId);
  }

  const existingCookie = verifyVisitorId(req.cookies.get("naadodi_vid")?.value);
  const visitorId = existingCookie || crypto.randomUUID();
  const fp = clientFingerprint(req, visitorId);

  if (!(await checkRateLimit("helpful", fp, 30, 60))) {
    return jsonError(429, "RATE_LIMITED", "Slow down.", requestId);
  }

  const db = getSupabaseAdmin();
  const { data: review } = await db
    .from("reviews")
    .select("id")
    .eq("id", id)
    .eq("status", "published")
    .maybeSingle();
  if (!review) {
    return jsonError(404, "NOT_FOUND", "Review not found.", requestId);
  }

  const { error } = await db
    .from("helpful_votes")
    .insert({ review_id: id, voter_fingerprint: fp });

  if (error && error.code !== "23505") {
    logApiEvent("error", "helpful_vote_failed", {
      request_id: requestId,
      code: error.code,
    });
    return jsonError(500, "DB_ERROR", "Could not record vote.", requestId);
  }
  const created = !error;

  const { count } = await db
    .from("helpful_votes")
    .select("*", { count: "exact", head: true })
    .eq("review_id", id);

  const res = jsonOk({ created, helpful_count: count || 0 }, { requestId });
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
