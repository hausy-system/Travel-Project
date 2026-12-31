import { NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { places } from "@/app/places";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      featured: places.slice(0, 6).map((p) => ({
        name: p.name,
        slug: p.slug,
        district: p.district,
        locality: p.locality,
        category: p.category,
        avg_rating: 0,
        review_count: 0,
      })),
      top_contributors: [],
    });
  }

  const db = getSupabaseAdmin();
  const { data: featured } = await db
    .from("places")
    .select(
      "name, slug, locality, avg_rating, review_count, districts(name), categories(name)",
    )
    .eq("status", "approved")
    .eq("is_featured", true)
    .is("deleted_at", null)
    .limit(12);

  const { data: approvedPlaces } = await db
    .from("places")
    .select("contributor_id, profiles(public_name, districts(name))")
    .eq("status", "approved")
    .is("deleted_at", null);

  const tally = new Map<
    string,
    { id: string; public_name: string; home_district: string | null; approved_count: number }
  >();
  for (const row of approvedPlaces || []) {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    if (!profile) continue;
    const dist = Array.isArray(profile.districts)
      ? profile.districts[0]
      : profile.districts;
    const prev = tally.get(row.contributor_id) || {
      id: row.contributor_id,
      public_name: profile.public_name,
      home_district: dist?.name || null,
      approved_count: 0,
    };
    prev.approved_count += 1;
    tally.set(row.contributor_id, prev);
  }

  const topContributors = Array.from(tally.values())
    .sort((a, b) => b.approved_count - a.approved_count)
    .slice(0, 10);

  return NextResponse.json(
    {
      featured: (featured || []).map((p) => {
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
      top_contributors: topContributors,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    },
  );
}
