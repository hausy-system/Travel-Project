import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

/**
 * Called by Django moderation API after approving/hiding a place or review
 * so ISR pages refresh immediately instead of waiting for TTL expiry.
 */
export async function POST(req: NextRequest) {
  const expected = process.env.REVALIDATE_SECRET;
  const provided = req.headers.get("x-revalidate-secret");
  if (!expected || provided !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    placeSlug?: string;
    districtSlug?: string;
    categorySlug?: string;
  };

  revalidatePath("/");
  revalidatePath("/districts");
  if (body.districtSlug) {
    revalidatePath(`/districts/${body.districtSlug}`);
  }
  if (body.districtSlug && body.categorySlug) {
    revalidatePath(`/districts/${body.districtSlug}/${body.categorySlug}`);
  }
  if (body.placeSlug) {
    revalidatePath(`/places/${body.placeSlug}`);
  }

  return NextResponse.json({ revalidated: true });
}
