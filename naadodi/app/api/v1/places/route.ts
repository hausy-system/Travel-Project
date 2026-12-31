import { NextRequest, NextResponse } from "next/server";
import {
  categorySlug,
  districtSlug,
  placeSlug,
  places,
} from "@/app/places";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

const PAGE_SIZE = 20;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const district = searchParams.get("district") || "";
  const category = searchParams.get("category") || "";
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const page = Math.max(1, Number(searchParams.get("page") || 1));

  if (!isSupabaseConfigured()) {
    const filtered = places.filter(
      (p) =>
        (!district || districtSlug(p.district) === district) &&
        (!category || categorySlug(p.category) === category) &&
        (!q ||
          p.name.toLowerCase().includes(q) ||
          (p.locality || "").toLowerCase().includes(q)),
    );
    const offset = (page - 1) * PAGE_SIZE;
    return NextResponse.json({
      page,
      page_size: PAGE_SIZE,
      results: filtered.slice(offset, offset + PAGE_SIZE).map((p) => ({
        name: p.name,
        slug: placeSlug(p),
        district: p.district,
        locality: p.locality || p.district,
        category: p.category,
        avg_rating: 0,
        review_count: 0,
      })),
    });
  }

  const db = getSupabaseAdmin();
  let query = db
    .from("places")
    .select(
      "name, slug, locality, avg_rating, review_count, districts!inner(name, slug), categories!inner(name, slug)",
    )
    .eq("status", "approved")
    .is("deleted_at", null);

  if (district) query = query.eq("districts.slug", district);
  if (category) query = query.eq("categories.slug", category);
  if (q) query = query.or(`name.ilike.%${q}%,locality.ilike.%${q}%`);

  const from = (page - 1) * PAGE_SIZE;
  const { data, error } = await query
    .order("avg_rating", { ascending: false })
    .order("review_count", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + PAGE_SIZE - 1);

  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }

  return NextResponse.json(
    {
      page,
      page_size: PAGE_SIZE,
      results: (data || []).map((p) => {
        const d = Array.isArray(p.districts) ? p.districts[0] : p.districts;
        const c = Array.isArray(p.categories) ? p.categories[0] : p.categories;
        return {
          name: p.name,
          slug: p.slug,
          district: d?.name || "",
          locality: p.locality,
          category: c?.name || "",
          avg_rating: Number(p.avg_rating || 0),
          review_count: Number(p.review_count || 0),
        };
      }),
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    },
  );
}
