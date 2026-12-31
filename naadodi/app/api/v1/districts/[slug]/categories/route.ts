import { NextRequest, NextResponse } from "next/server";
import { getCategoriesForDistrict, getDistrictBySlug } from "@/app/places";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;

  if (!isSupabaseConfigured()) {
    const district = getDistrictBySlug(slug);
    if (!district) {
      return NextResponse.json({ detail: "District not found." }, { status: 404 });
    }
    return NextResponse.json(
      getCategoriesForDistrict(district).map((c) => ({
        name: c.name,
        slug: c.slug,
        place_count: c.count,
      })),
    );
  }

  const db = getSupabaseAdmin();
  const { data: district } = await db
    .from("districts")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (!district) {
    return NextResponse.json({ detail: "District not found." }, { status: 404 });
  }

  // PRD D3: return only categories that have published (approved) places
  const { data: rows } = await db
    .from("places")
    .select("categories(name, slug, icon)")
    .eq("district_id", district.id)
    .eq("status", "approved")
    .is("deleted_at", null);

  const counts = new Map<string, { name: string; slug: string; icon: string; place_count: number }>();
  for (const row of rows || []) {
    const cat = Array.isArray(row.categories) ? row.categories[0] : row.categories;
    if (!cat) continue;
    const prev = counts.get(cat.slug) || {
      name: cat.name,
      slug: cat.slug,
      icon: cat.icon || "",
      place_count: 0,
    };
    prev.place_count += 1;
    counts.set(cat.slug, prev);
  }

  return NextResponse.json(
    Array.from(counts.values()).sort((a, b) => a.name.localeCompare(b.name)),
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    },
  );
}
