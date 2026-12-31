import type { Metadata } from "next";
import SubHeader from "../components/SubHeader";
import SubmitPlaceClient from "./SubmitPlaceClient";
import "../subpages.css";

export const metadata: Metadata = {
  title: "Add a Place",
  robots: { index: false, follow: false },
};

export default function SubmitPage() {
  return (
    <>
      <SubHeader backHref="/me" backLabel="My Journal" />
      <main className="wrap sub-main">
        <section className="sub-hero">
          <div className="eyebrow">Share a discovery</div>
          <h1>Add a place in Kerala</h1>
          <p className="lead">
            Paste a Google Maps link or tap the map to drop a pin. Photos are resized to clean WebP in your browser (stripping GPS metadata) before upload.
          </p>
        </section>
        <SubmitPlaceClient />
      </main>
    </>
  );
}
