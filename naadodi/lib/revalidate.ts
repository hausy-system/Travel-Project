import { revalidatePath } from "next/cache";

export function revalidatePlacePaths(opts: {
  placeSlug?: string;
  districtSlug?: string;
  categorySlug?: string;
}) {
  revalidatePath("/");
  revalidatePath("/districts");
  if (opts.districtSlug) revalidatePath(`/districts/${opts.districtSlug}`);
  if (opts.districtSlug && opts.categorySlug) {
    revalidatePath(`/districts/${opts.districtSlug}/${opts.categorySlug}`);
  }
  if (opts.placeSlug) revalidatePath(`/places/${opts.placeSlug}`);
}
