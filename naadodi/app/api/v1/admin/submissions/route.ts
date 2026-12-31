import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, getSupabaseAdmin } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const auth = await getAuthUser(req);
  if (!auth || auth.role !== "admin") {
    return NextResponse.json({ detail: "Admin role required." }, { status: 403 });
  }

  const db = getSupabaseAdmin();
  const { data: places, error } = await db
    .from("places")
    .select(
      "id, name, slug, locality, description, status, created_at, districts(name), categories(name), profiles(public_name)",
    )
    .eq("status", "pending")
    .is("deleted_at", null)
    .order("created_at", { ascending: true })
    .limit(50);

  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }

  return NextResponse.json(
    (places || []).map((p) => {
      const d = Array.isArray(p.districts) ? p.districts[0] : p.districts;
      const c = Array.isArray(p.categories) ? p.categories[0] : p.categories;
      const contrib = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        district: d?.name || "",
        category: c?.name || "",
        locality: p.locality,
        description: p.description,
        contributor: contrib?.public_name || "Member",
        created_at: p.created_at,
      };
    }),
  );
}
