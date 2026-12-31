import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { getRequestId, jsonError, jsonOk, logApiEvent } from "@/lib/http";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_DIRECT_UPLOAD_BYTES,
  createPresignedUploadUrl,
  isR2Configured,
} from "@/lib/r2";
import {
  checkRateLimit,
  clientFingerprint,
  getClientIp,
  verifyTurnstile,
} from "@/lib/security";
import { getAuthUser, getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured() || !isR2Configured()) {
    return jsonError(
      503,
      "STORAGE_UNAVAILABLE",
      "Supabase or Cloudflare R2 is not configured yet.",
      requestId,
    );
  }

  const body = (await req.json().catch(() => null)) as {
    purpose?: string;
    content_type?: string;
    byte_size?: number;
    turnstile_token?: string | null;
  } | null;

  if (!body || !["place", "review"].includes(String(body.purpose))) {
    return jsonError(400, "INVALID_PURPOSE", "Invalid upload purpose.", requestId);
  }
  const contentType = String(body.content_type || "");
  const ext = ALLOWED_IMAGE_TYPES[contentType];
  if (!ext) {
    return jsonError(
      400,
      "UNSUPPORTED_FORMAT",
      "Upload a compressed WebP, JPEG, or PNG image.",
      requestId,
    );
  }
  const byteSize = Number(body.byte_size || 0);
  if (!Number.isFinite(byteSize) || byteSize <= 0 || byteSize > MAX_DIRECT_UPLOAD_BYTES) {
    return jsonError(
      400,
      "FILE_TOO_LARGE",
      "Compressed photo must be under 2 MB.",
      requestId,
    );
  }

  const fp = clientFingerprint(req);
  if (!(await checkRateLimit("uploads", fp, 10, 300))) {
    return jsonError(429, "RATE_LIMITED", "Too many uploads. Wait a moment.", requestId);
  }
  const auth = await getAuthUser(req);
  if (!auth && !(await verifyTurnstile(body.turnstile_token, getClientIp(req)))) {
    return jsonError(403, "TURNSTILE_FAILED", "Verification failed.", requestId);
  }

  const objectKey = `uploads/${body.purpose}/${crypto.randomUUID()}.${ext}`;
  const { uploadUrl, publicUrl } = await createPresignedUploadUrl(
    objectKey,
    contentType,
    byteSize,
  );

  const db = getSupabaseAdmin();
  const { data: upload, error } = await db
    .from("pending_uploads")
    .insert({
      object_key: objectKey,
      public_url: publicUrl,
      purpose: body.purpose,
      uploader_id: auth?.user.id || null,
      anon_hash: auth ? "" : fp,
      status: "quarantined",
      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    })
    .select("id")
    .single();

  if (error || !upload) {
    logApiEvent("error", "upload_insert_failed", {
      request_id: requestId,
      code: error?.code,
    });
    return jsonError(500, "DB_ERROR", "Could not record upload.", requestId);
  }

  return jsonOk(
    {
      upload_id: upload.id,
      upload_url: uploadUrl,
      public_url: publicUrl,
      method: "PUT",
    },
    { status: 201, requestId },
  );
}
