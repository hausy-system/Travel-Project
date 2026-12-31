import { NextRequest, NextResponse } from "next/server";
import {
  categorySlug,
  districtSlug,
  getPlaceBySlug,
  placeSlug,
} from "@/app/places";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;

  if (!isSupabaseConfigured()) {
    const place = getPlaceBySlug(slug);
    if (!place) {
      return NextResponse.json({ detail: "Place not found." }, { status: 404 });
    }
    return NextResponse.json({
      id: placeSlug(place),
      name: place.name,
      slug: placeSlug(place),
      district: place.district,
      district_slug: districtSlug(place.district),
      locality: place.locality || place.district,
      category: place.category,
      category_slug: categorySlug(place.category),
      lat: 0,
      lng: 0,
      description: place.note,
      directions: "",
      hours: place.hours || "",
      fees: place.fees || "",
      best_time: place.bestTime || "",
      access_notes: place.accessNotes || "",
      avg_rating: 0,
      review_count: 0,
      contributor: { id: "editors", public_name: place.author },
      photos: [],
      updated_at: place.updatedAt || "2026-12-31",
    });
  }

  const db = getSupabaseAdmin();
  const { data: place } = await db
    .from("places")
    .select(
      "id, name, slug, locality, description, directions, hours, fees, best_time, access_notes, avg_rating, review_count, updated_at, districts(name, slug), categories(name, slug), profiles(id, public_name), place_photos(public_url, is_published, sort_order)",
    )
    .eq("slug", slug)
    .eq("status", "approved")
    .is("deleted_at", null)
    .maybeSingle();

  if (!place) {
    return NextResponse.json({ detail: "Place not found." }, { status: 404 });
  }
  const d = Array.isArray(place.districts) ? place.districts[0] : place.districts;
  const c = Array.isArray(place.categories) ? place.categories[0] : place.categories;
  const contrib = Array.isArray(place.profiles) ? place.profiles[0] : place.profiles;
  const photos = (place.place_photos || [])
    .filter((ph: { is_published: boolean }) => ph.is_published)
    .sort((a: { sort_order: number }, b: { sort_order: number }) => a.sort_order - b.sort_order)
    .map((ph: { public_url: string }) => ({ url: ph.public_url }));

  const { data: coordsRows } = await db.rpc("get_place_coords", { p_slug: slug });
  const coords = Array.isArray(coordsRows) ? coordsRows[0] : coordsRows;
  const lat = typeof coords?.lat === "number" ? coords.lat : 0;
  const lng = typeof coords?.lng === "number" ? coords.lng : 0;

  return NextResponse.json(
    {
      id: place.id,
      name: place.name,
      slug: place.slug,
      district: d?.name || "",
      district_slug: d?.slug || "",
      locality: place.locality,
      category: c?.name || "",
      category_slug: c?.slug || "",
      lat,
      lng,
      description: place.description,
      directions: place.directions,
      hours: place.hours,
      fees: place.fees,
      best_time: place.best_time,
      access_notes: place.access_notes,
      avg_rating: Number(place.avg_rating || 0),
      review_count: Number(place.review_count || 0),
      contributor: {
        id: contrib?.id || "",
        public_name: contrib?.public_name || "Naadodi Contributor",
      },
      photos,
      updated_at: place.updated_at,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    },
  );
}
