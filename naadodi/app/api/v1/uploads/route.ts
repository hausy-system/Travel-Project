import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_DIRECT_UPLOAD_BYTES,
  createPresignedUploadUrl,
} from "@/lib/r2";
import {
  checkRateLimit,
  clientFingerprint,
  getClientIp,
  verifyTurnstile,
} from "@/lib/security";
import { getAuthUser, getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { detail: "Supabase/R2 are not configured yet." },
      { status: 503 },
    );
  }

  const body = (await req.json().catch(() => null)) as {
    purpose?: string;
    content_type?: string;
    byte_size?: number;
    turnstile_token?: string | null;
  } | null;

  if (!body || !["place", "review"].includes(String(body.purpose))) {
    return NextResponse.json({ detail: "Invalid upload purpose." }, { status: 400 });
  }
  const contentType = String(body.content_type || "");
  const ext = ALLOWED_IMAGE_TYPES[contentType];
  if (!ext) {
    return NextResponse.json(
      { detail: "Upload a compressed WebP, JPEG, or PNG image." },
      { status: 400 },
    );
  }
  const byteSize = Number(body.byte_size || 0);
  if (byteSize <= 0 || byteSize > MAX_DIRECT_UPLOAD_BYTES) {
    return NextResponse.json(
      { detail: "Compressed photo must be under 2 MB." },
      { status: 400 },
    );
  }

  const fp = clientFingerprint(req);
  if (!(await checkRateLimit("uploads", fp, 10, 300))) {
    return NextResponse.json({ detail: "Too many uploads. Wait a moment." }, { status: 429 });
  }
  const auth = await getAuthUser(req);
  if (!auth && !(await verifyTurnstile(body.turnstile_token, getClientIp(req)))) {
    return NextResponse.json({ detail: "Verification failed." }, { status: 403 });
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
    return NextResponse.json(
      { detail: error?.message || "Could not record upload." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    upload_id: upload.id,
    upload_url: uploadUrl,
    public_url: publicUrl,
    method: "PUT",
  });
}
