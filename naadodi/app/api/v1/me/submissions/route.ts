import { NextRequest, NextResponse } from "next/server";
import { normalizeKeralaName, slugify } from "@/app/places";
import { getAuthUser, getSupabaseAdmin } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const auth = await getAuthUser(req);
  if (!auth) {
    return NextResponse.json({ detail: "Sign in required." }, { status: 401 });
  }
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("places")
    .select("id, name, slug, status, updated_at, districts(name), categories(name)")
    .eq("contributor_id", auth.user.id)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }

  return NextResponse.json(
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
  );
}

export async function POST(req: NextRequest) {
  const auth = await getAuthUser(req);
  if (!auth) {
    return NextResponse.json({ detail: "Sign in required." }, { status: 401 });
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

  if (!body?.name || !body.district_slug || !body.category_slug || !body.locality || !body.description) {
    return NextResponse.json({ detail: "Missing required place fields." }, { status: 400 });
  }
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ detail: "Valid map coordinates are required." }, { status: 400 });
  }

  const db = getSupabaseAdmin();
  const { data: district } = await db
    .from("districts")
    .select("id, name, slug")
    .eq("slug", body.district_slug)
    .maybeSingle();
  const { data: category } = await db
    .from("categories")
    .select("id, slug")
    .eq("slug", body.category_slug)
    .eq("is_active", true)
    .maybeSingle();

  if (!district || !category) {
    return NextResponse.json({ detail: "Invalid district or category." }, { status: 400 });
  }

  const { data: inside } = await db.rpc("is_point_in_district", {
    p_lng: lng,
    p_lat: lat,
    p_district_id: district.id,
    p_buffer_meters: 300,
  });
  if (inside === false) {
    return NextResponse.json(
      { detail: `Map pin is outside ${district.name} district boundary.` },
      { status: 400 },
    );
  }

  const idemKey = req.headers.get("idempotency-key") || "";
  if (idemKey) {
    const { data: existing } = await db
      .from("places")
      .select("id, slug, status")
      .eq("contributor_id", auth.user.id)
      .eq("idempotency_key", idemKey)
      .maybeSingle();
    if (existing) return NextResponse.json(existing);
  }

  let slug = slugify(body.name) || "place";
  const { data: conflict } = await db.from("places").select("id").eq("slug", slug).maybeSingle();
  if (conflict) slug = `${slug}-${district.slug}-${Date.now().toString(36).slice(-4)}`;

  const { data: place, error } = await db
    .from("places")
    .insert({
      name: body.name.trim(),
      name_normalized: normalizeKeralaName(body.name),
      slug,
      district_id: district.id,
      category_id: category.id,
      contributor_id: auth.user.id,
      locality: body.locality.trim(),
      location: `SRID=4326;POINT(${lng} ${lat})`,
      description: body.description.trim(),
      directions: String(body.directions || "").trim(),
      hours: String(body.hours || "").trim(),
      fees: String(body.fees || "").trim(),
      best_time: String(body.best_time || "").trim(),
      access_notes: String(body.access_notes || "").trim(),
      status: "pending",
      idempotency_key: idemKey,
    })
    .select("id, slug, status")
    .single();

  if (error || !place) {
    return NextResponse.json(
      { detail: error?.message || "Could not submit place." },
      { status: 500 },
    );
  }

  if (Array.isArray(body.upload_ids) && body.upload_ids.length > 0) {
    const { data: uploads } = await db
      .from("pending_uploads")
      .select("id, public_url")
      .in("id", body.upload_ids)
      .eq("purpose", "place");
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

  return NextResponse.json(place, { status: 201 });
}
