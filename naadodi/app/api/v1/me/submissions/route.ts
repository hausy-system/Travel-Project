import { NextRequest } from "next/server";
import { normalizeKeralaName, slugify } from "@/app/places";
import { getRequestId, isUuid, jsonError, jsonOk, logApiEvent } from "@/lib/http";
import { checkRateLimit } from "@/lib/security";
import { getAuthUser, getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured()) {
    return jsonError(503, "DB_UNAVAILABLE", "Supabase not configured.", requestId);
  }
  const auth = await getAuthUser(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Sign in required.", requestId);
  }
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("places")
    .select("id, name, slug, status, updated_at, districts(name), categories(name)")
    .eq("contributor_id", auth.user.id)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (error) {
    logApiEvent("error", "my_submissions_list_failed", {
      request_id: requestId,
      code: error.code,
    });
    return jsonError(500, "DB_ERROR", "Could not load submissions.", requestId);
  }

  return jsonOk(
    (data || []).map((p) => {
      const d = Array.isArray(p.districts) ? p.districts[0] : p.districts;
      const c = Array.isArray(p.categories) ? p.categories[0] : p.categories;
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        district: d?.name || "",
        category: c?.name || "",
        status: p.status,
        updated_at: p.updated_at,
      };
    }),
    { requestId },
  );
}

export async function POST(req: NextRequest) {
  const requestId = getRequestId(req);
  if (!isSupabaseConfigured()) {
    return jsonError(503, "DB_UNAVAILABLE", "Supabase not configured.", requestId);
  }
  const auth = await getAuthUser(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Sign in required.", requestId);
  }

  if (!(await checkRateLimit("submissions", auth.user.id, 10, 3600))) {
    return jsonError(
      429,
      "RATE_LIMITED",
      "Too many submissions this hour. Please try again later.",
      requestId,
    );
  }

  const body = (await req.json().catch(() => null)) as {
    name?: string;
    district_slug?: string;
    category_slug?: string;
    locality?: string;
    lat?: number;
    lng?: number;
    description?: string;
    directions?: string;
    hours?: string;
    fees?: string;
    best_time?: string;
    access_notes?: string;
    upload_ids?: string[];
  } | null;

  const name = String(body?.name || "").trim().slice(0, 120);
  const locality = String(body?.locality || "").trim().slice(0, 120);
  const description = String(body?.description || "").trim().slice(0, 2000);
  if (!name || !body?.district_slug || !body?.category_slug || !locality || !description) {
    return jsonError(400, "VALIDATION_ERROR", "Missing required place fields.", requestId);
  }
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return jsonError(400, "INVALID_COORDS", "Valid map coordinates are required.", requestId);
  }

  const db = getSupabaseAdmin();
  const [districtRes, categoryRes] = await Promise.all([
    db.from("districts").select("id, name, slug").eq("slug", body.district_slug).maybeSingle(),
    db
      .from("categories")
      .select("id, slug")
      .eq("slug", body.category_slug)
      .eq("is_active", true)
      .maybeSingle(),
  ]);
  const district = districtRes.data;
  const category = categoryRes.data;

  if (!district || !category) {
    return jsonError(400, "INVALID_TAXONOMY", "Invalid district or category.", requestId);
  }

  const { data: inside } = await db.rpc("is_point_in_district", {
    p_lng: lng,
    p_lat: lat,
    p_district_id: district.id,
    p_buffer_meters: 300,
  });
  if (inside === false) {
    return jsonError(
      400,
      "OUTSIDE_DISTRICT",
      `Map pin is outside ${district.name} district boundary.`,
      requestId,
    );
  }

  const idemKey = (req.headers.get("idempotency-key") || "").slice(0, 80);
  if (idemKey) {
    const { data: existing } = await db
      .from("places")
      .select("id, slug, status")
      .eq("contributor_id", auth.user.id)
      .eq("idempotency_key", idemKey)
      .maybeSingle();
    if (existing) return jsonOk(existing, { requestId });
  }

  let slug = slugify(name) || "place";
  const { data: conflict } = await db.from("places").select("id").eq("slug", slug).maybeSingle();
  if (conflict) slug = `${slug}-${district.slug}-${Date.now().toString(36).slice(-4)}`;

  const { data: place, error } = await db
    .from("places")
    .insert({
      name,
      name_normalized: normalizeKeralaName(name),
      slug,
      district_id: district.id,
      category_id: category.id,
      contributor_id: auth.user.id,
      locality,
      location: `SRID=4326;POINT(${lng} ${lat})`,
      description,
      directions: String(body.directions || "").trim().slice(0, 500),
      hours: String(body.hours || "").trim().slice(0, 160),
      fees: String(body.fees || "").trim().slice(0, 160),
      best_time: String(body.best_time || "").trim().slice(0, 160),
      access_notes: String(body.access_notes || "").trim().slice(0, 500),
      status: "pending",
      idempotency_key: idemKey,
    })
    .select("id, slug, status")
    .single();

  if (error || !place) {
    logApiEvent("error", "submission_insert_failed", {
      request_id: requestId,
      code: error?.code,
    });
    return jsonError(500, "DB_ERROR", "Could not submit place.", requestId);
  }

  const uploadIds = Array.isArray(body.upload_ids)
    ? body.upload_ids.filter((id) => typeof id === "string" && isUuid(id)).slice(0, 5)
    : [];
  if (uploadIds.length > 0) {
    // Ownership check prevents attaching another member's upload ID
    const { data: uploads } = await db
      .from("pending_uploads")
      .select("id, public_url")
      .in("id", uploadIds)
      .eq("purpose", "place")
      .eq("uploader_id", auth.user.id)
      .eq("status", "quarantined");
    if (uploads?.length) {
      await db.from("place_photos").insert(
        uploads.map((u, idx) => ({
          place_id: place.id,
          public_url: u.public_url,
          sort_order: idx,
          is_published: false,
        })),
      );
      await db
        .from("pending_uploads")
        .update({ status: "ready" })
        .in("id", uploads.map((u) => u.id));
    }
  }

  return jsonOk(place, { status: 201, requestId });
}
