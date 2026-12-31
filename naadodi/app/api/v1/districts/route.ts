import { NextResponse } from "next/server";
import { districtSlug, districts } from "@/app/places";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      districts.map((name) => ({ name, slug: districtSlug(name) })),
    );
  }
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("districts")
    .select("name, slug")
    .order("name");
  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }
  return NextResponse.json(data || [], {
    headers: {
      "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200",
    },
  });
}
