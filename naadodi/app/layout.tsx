import type { Metadata } from "next";
import "@fontsource/anton/latin-400.css";
import "@fontsource/noto-sans-malayalam/malayalam-600.css";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/fraunces/latin-600.css";
import "@fontsource/fraunces/latin-500-italic.css";
import "@fontsource/caveat/latin-600.css";
import "./style.css";
import { SITE_NAME, SITE_TAGLINE, SITE_URL } from "./site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — ${SITE_TAGLINE}`,
    template: `%s | ${SITE_NAME}`,
  },
  description:
    "Explore Kerala through local discoveries across all 14 districts — hills, beaches, waterfalls, heritage and backwaters.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: SITE_NAME,
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description:
      "Community travel journal featuring local discoveries across all 14 districts of Kerala.",
    images: [{ url: "/ride.webp", alt: "Sunday ride through Kerala tea hills" }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description:
      "Community travel journal featuring local discoveries across all 14 districts of Kerala.",
    images: ["/ride.webp"],
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
