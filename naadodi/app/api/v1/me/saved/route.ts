import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, getSupabaseAdmin } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const auth = await getAuthUser(req);
  if (!auth) {
    return NextResponse.json({ detail: "Sign in required." }, { status: 401 });
  }
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("saved_places")
    .select("places(id, name, slug, districts(name), categories(name))")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }

  return NextResponse.json(
    (data || [])
      .map((row) => (Array.isArray(row.places) ? row.places[0] : row.places))
      .filter(Boolean)
      .map((p) => {
        const d = Array.isArray(p.districts) ? p.districts[0] : p.districts;
        const c = Array.isArray(p.categories) ? p.categories[0] : p.categories;
        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          district: d?.name || "",
          category: c?.name || "",
        };
      }),
  );
}
