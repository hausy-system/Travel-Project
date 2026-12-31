import type { Metadata } from "next";
import SubHeader from "../components/SubHeader";
import AdminClient from "./AdminClient";
import "../subpages.css";

export const metadata: Metadata = {
  title: "Moderation Queue",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <>
      <SubHeader backHref="/" backLabel="Home" />
      <main className="wrap sub-main">
        <section className="sub-hero">
          <div className="eyebrow">Admin only</div>
          <h1>Moderation queue</h1>
          <p className="lead">
            Oldest pending submissions appear first. Change requests and rejections require a reason.
          </p>
        </section>
        <AdminClient />
      </main>
    </>
  );
}
