import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SubHeader from "../../components/SubHeader";
import {
  categorySlug,
  districtSlug,
  getPlaceBySlug,
  placeArt,
  placeSlug,
  places,
} from "../../places";
import { loadPlaceBySlug } from "../../places-server";
import { buildDirectionsUrl } from "@/lib/maps";
import { SITE_URL } from "../../site";
import PlaceMap from "../../components/PlaceMap";
import PlaceActions from "./PlaceActions";
import "../../subpages.css";

export function generateStaticParams() {
  return places.map((p) => ({ slug: placeSlug(p) }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const place = getPlaceBySlug(slug);
  if (!place) return {};

  return {
    title: `${place.name}, ${place.district} — Guide & Visitor Tips`,
    description: `${place.note} Practical guide, directions, and local notes for ${place.name} (${place.category}) in ${place.district}, Kerala.`,
    alternates: { canonical: `/places/${slug}` },
    openGraph: {
      title: `${place.name}, ${place.district}`,
      description: place.note,
      images: [{ url: placeArt(place), alt: `${place.name}, ${place.district}` }],
    },
  };
}

export default async function PlacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const place = await loadPlaceBySlug(slug);
  if (!place) notFound();

  const dSlug = districtSlug(place.district);
  const cSlug = categorySlug(place.category);
  const imageUrl = `${SITE_URL}${placeArt(place)}`;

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
        name: place.district,
        item: `${SITE_URL}/districts/${dSlug}`,
      },
      {
        "@type": "ListItem",
        position: 4,
        name: place.name,
        item: `${SITE_URL}/places/${slug}`,
      },
    ],
  };

  // Emit only verified fields — never fabricate ratings, hours, or coordinates
  const hasCoords =
    typeof place.lat === "number" &&
    typeof place.lng === "number" &&
    !(place.lat === 0 && place.lng === 0);

  const attractionLd = {
    "@context": "https://schema.org",
    "@type": "TouristAttraction",
    name: place.name,
    description: place.note,
    url: `${SITE_URL}/places/${slug}`,
    image: [imageUrl],
    touristType: place.category,
    publicAccess: true,
    ...(hasCoords
      ? {
          geo: {
            "@type": "GeoCoordinates",
            latitude: place.lat,
            longitude: place.lng,
          },
        }
      : {}),
    address: {
      "@type": "PostalAddress",
      addressLocality: place.locality || place.district,
      addressRegion: "Kerala",
      addressCountry: "IN",
    },
  };

  return (
    <>
      <SubHeader backHref={`/districts/${dSlug}`} backLabel={place.district} />
      <main className="wrap sub-main">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(attractionLd) }}
        />

        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true">/</span>
          <Link href="/districts">Districts</Link>
          <span aria-hidden="true">/</span>
          <Link href={`/districts/${dSlug}`}>{place.district}</Link>
          <span aria-hidden="true">/</span>
          <Link href={`/districts/${dSlug}/${cSlug}`}>{place.category}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{place.name}</span>
        </nav>

        <section className="sub-hero">
          <div className="eyebrow">
            {place.district} · {place.category}
          </div>
          <h1>{place.name}</h1>
          <p className="lead">{place.note}</p>
        </section>

        <div className="place-layout">
          <div>
            <img
              className="place-hero-img"
              src={placeArt(place)}
              alt={`${place.name} in ${place.district}, Kerala — ${place.category} illustration`}
              fetchPriority="high"
            />
            <p className="verify-note">
              Starter illustration — verified community photos will replace category artwork after production launch.
            </p>
            {hasCoords && (
              <PlaceMap
                name={place.name}
                district={place.district}
                lat={place.lat!}
                lng={place.lng!}
              />
            )}
            <PlaceActions place={place} />
          </div>

          <aside className="facts-card" aria-labelledby="quick-facts-heading">
            <h2 id="quick-facts-heading">Quick facts</h2>
            <dl className="facts-list">
              <div>
                <dt>District</dt>
                <dd>
                  <Link href={`/districts/${dSlug}`}>{place.district}</Link>
                </dd>
              </div>
              <div>
                <dt>Locality</dt>
                <dd>{place.locality || place.district}</dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>
                  <Link href={`/districts/${dSlug}/${cSlug}`}>
                    {place.category}
                  </Link>
                </dd>
              </div>
              <div>
                <dt>Opening hours</dt>
                <dd>{place.hours || "Confirm locally before visiting"}</dd>
              </div>
              <div>
                <dt>Entry fee</dt>
                <dd>{place.fees || "Not yet verified"}</dd>
              </div>
              <div>
                <dt>Best time</dt>
                <dd>{place.bestTime || "Early morning or late afternoon"}</dd>
              </div>
              <div>
                <dt>Access notes</dt>
                <dd>
                  {place.accessNotes || "Verify weather and monsoon advisories"}
                </dd>
              </div>
              <div>
                <dt>Shared by</dt>
                <dd>{place.author}</dd>
              </div>
              <div>
                <dt>Last updated</dt>
                <dd>{place.updatedAt || "2026-12-31"}</dd>
              </div>
              {hasCoords && (
                <div>
                  <dt>Coordinates</dt>
                  <dd>
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={buildDirectionsUrl(place)}
                    >
                      {place.lat!.toFixed(5)}, {place.lng!.toFixed(5)}
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </aside>
        </div>
      </main>
    </>
  );
}
