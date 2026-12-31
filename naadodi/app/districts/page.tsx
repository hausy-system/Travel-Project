import type { Metadata } from "next";
import Link from "next/link";
import SubHeader from "../components/SubHeader";
import {
  districtSlug,
  districts,
  getCategoriesForDistrict,
  getPlacesByDistrict,
} from "../places";
import { SITE_URL } from "../site";
import "../subpages.css";

export const metadata: Metadata = {
  title: "14 Districts of Kerala Travel Guide",
  description:
    "Browse community-verified hills, beaches, waterfalls, heritage sites, and backwaters across all 14 districts of Kerala.",
  alternates: { canonical: "/districts" },
};

export default function DistrictsPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "14 Districts of Kerala",
    itemListElement: districts.map((district, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: district,
      url: `${SITE_URL}/districts/${districtSlug(district)}`,
    })),
  };

  return (
    <>
      <SubHeader backHref="/" backLabel="Home" />
      <main className="wrap sub-main">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Districts</span>
        </nav>
        <section className="sub-hero">
          <div className="eyebrow">Kerala directory</div>
          <h1>14 Districts of Kerala</h1>
          <p className="lead">
            Pick a district to explore published local discoveries — only categories with live entries are shown inside each district.
          </p>
        </section>
        <div className="district-grid">
          {districts.map((district) => {
            const count = getPlacesByDistrict(district).length;
            const cats = getCategoriesForDistrict(district).map((c) => c.name);
            return (
              <Link
                key={district}
                className="district-tile"
                href={`/districts/${districtSlug(district)}`}
              >
                <h2>{district}</h2>
                <span>
                  {count} {count === 1 ? "place" : "places"} · {cats.join(", ")}
                </span>
              </Link>
            );
          })}
        </div>
      </main>
    </>
  );
}
