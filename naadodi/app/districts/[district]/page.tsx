import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import SubHeader from "../../components/SubHeader";
import {
  districtSlug,
  districts,
  getCategoriesForDistrict,
  getDistrictBySlug,
  getPlacesByDistrict,
  placeArt,
  placeSlug,
} from "../../places";
import { SITE_URL } from "../../site";
import "../../subpages.css";

export function generateStaticParams() {
  return districts.map((d) => ({ district: districtSlug(d) }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ district: string }>;
}): Promise<Metadata> {
  const { district: slug } = await params;
  const district = getDistrictBySlug(slug);
  if (!district) return {};
  const cats = getCategoriesForDistrict(district)
    .map((c) => c.name)
    .join(", ");
  return {
    title: `Places to Visit in ${district}`,
    description: `Explore local spots in ${district}, Kerala — ${cats}. Find practical notes, directions, and community reviews.`,
    alternates: { canonical: `/districts/${slug}` },
  };
}

export default async function DistrictPage({
  params,
}: {
  params: Promise<{ district: string }>;
}) {
  const { district: slug } = await params;
  const district = getDistrictBySlug(slug);
  if (!district) notFound();

  const list = getPlacesByDistrict(district);
  const activeCategories = getCategoriesForDistrict(district);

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
        item: `${SITE_URL}/districts/${slug}`,
      },
    ],
  };

  const listLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `Places to Visit in ${district}, Kerala`,
    itemListElement: list.map((place, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: place.name,
      url: `${SITE_URL}/places/${placeSlug(place)}`,
    })),
  };

  return (
    <>
      <SubHeader backHref="/districts" backLabel="All districts" />
      <main className="wrap sub-main">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(listLd) }}
        />
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true">/</span>
          <Link href="/districts">Districts</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{district}</span>
        </nav>

        <section className="sub-hero">
          <div className="eyebrow">Kerala district guide</div>
          <h1>Places to visit in {district}</h1>
          <p className="lead">
            {list.length} published {list.length === 1 ? "spot" : "spots"} across{" "}
            {activeCategories.length}{" "}
            {activeCategories.length === 1 ? "category" : "categories"}.
          </p>
        </section>

        <div className="chip-row" aria-label="Categories with published places">
          {activeCategories.map((cat) => (
            <Link
              key={cat.slug}
              className="chip"
              href={`/districts/${slug}/${cat.slug}`}
            >
              {cat.name} ({cat.count})
            </Link>
          ))}
        </div>

        <div className="grid gap-7 md:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => (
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
