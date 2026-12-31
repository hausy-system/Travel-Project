import type { Metadata } from "next";
import SubHeader from "../components/SubHeader";
import MeClient from "./MeClient";
import "../subpages.css";

export const metadata: Metadata = {
  title: "My Journal",
  robots: { index: false, follow: false },
};

export default function MePage() {
  return (
    <>
      <SubHeader backHref="/" backLabel="Home" />
      <main className="wrap sub-main">
        <section className="sub-hero">
          <div className="eyebrow">Member area</div>
          <h1>My Journal</h1>
          <p className="lead">
            Track your saved places and submitted discoveries across Kerala.
          </p>
        </section>
        <MeClient />
      </main>
    </>
  );
}
