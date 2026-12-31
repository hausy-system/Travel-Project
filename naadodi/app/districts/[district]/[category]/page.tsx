import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import SubHeader from "../../../components/SubHeader";
import {
  districtSlug,
  districts,
  getCategoriesForDistrict,
  getCategoryBySlug,
  getDistrictBySlug,
  getPlacesByDistrict,
  placeArt,
  placeSlug,
} from "../../../places";
import { MIN_INDEXABLE_CATEGORY_PLACES, SITE_URL } from "../../../site";
import "../../../subpages.css";

export function generateStaticParams() {
  const params: { district: string; category: string }[] = [];
  for (const d of districts) {
    for (const c of getCategoriesForDistrict(d)) {
      params.push({ district: districtSlug(d), category: c.slug });
    }
  }
  return params;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ district: string; category: string }>;
}): Promise<Metadata> {
  const { district: dSlug, category: cSlug } = await params;
  const district = getDistrictBySlug(dSlug);
  const category = getCategoryBySlug(cSlug);
  if (!district || !category) return {};

  const items = getPlacesByDistrict(district).filter(
    (p) => p.category === category,
  );
  if (!items.length) return {};

  return {
    title: `${category} in ${district}`,
    description: `Compare ${items.length} ${category.toLowerCase()} in ${district}, Kerala with local notes, directions, and visitor reviews.`,
    alternates: { canonical: `/districts/${dSlug}/${cSlug}` },
    // Prevent thin/doorway category pages from consuming crawl budget
    robots: {
      index: items.length >= MIN_INDEXABLE_CATEGORY_PLACES,
      follow: true,
    },
  };
}

export default async function DistrictCategoryPage({
  params,
}: {
  params: Promise<{ district: string; category: string }>;
}) {
  const { district: dSlug, category: cSlug } = await params;
  const district = getDistrictBySlug(dSlug);
  const category = getCategoryBySlug(cSlug);
  if (!district || !category) notFound();

  const items = getPlacesByDistrict(district).filter(
    (p) => p.category === category,
  );
  if (!items.length) notFound();

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      {
        "@type": "ListItem",
        position: 2,
        name: "Districts",
        item: `${SITE_URL}/districts`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: district,
        item: `${SITE_URL}/districts/${dSlug}`,
      },
      {
        "@type": "ListItem",
        position: 4,
        name: category,
        item: `${SITE_URL}/districts/${dSlug}/${cSlug}`,
      },
    ],
  };

  return (
    <>
      <SubHeader backHref={`/districts/${dSlug}`} backLabel={district} />
      <main className="wrap sub-main">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
        />
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true">/</span>
          <Link href="/districts">Districts</Link>
          <span aria-hidden="true">/</span>
          <Link href={`/districts/${dSlug}`}>{district}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{category}</span>
        </nav>

        <section className="sub-hero">
          <div className="eyebrow">{district} · Category</div>
          <h1>
            {category} in {district}
          </h1>
          <p className="lead">
            {items.length} published {items.length === 1 ? "spot" : "spots"} in{" "}
            {district}. Compare locations and open any place for practical visit notes.
          </p>
        </section>

        <div className="grid gap-7 md:grid-cols-2 lg:grid-cols-3 mt-8">
          {items.map((p) => (
            <article key={placeSlug(p)}>
              <Link className="card" href={`/places/${placeSlug(p)}`}>
                <img
                  src={placeArt(p)}
                  alt={`${p.name} in ${p.district} — ${p.category} landscape`}
                  loading="lazy"
                />
                <div className="p-5">
                  <small>
                    {p.locality || p.district} · {p.category}
                  </small>
                  <h3>
                    {p.name}
                    <ArrowUpRight size={21} />
                  </h3>
                </div>
              </Link>
            </article>
          ))}
        </div>
      </main>
    </>
  );
}
