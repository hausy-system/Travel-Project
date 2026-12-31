import Link from "next/link";
import { Compass, ArrowLeft } from "lucide-react";

export default function SubHeader({
  backHref = "/",
  backLabel = "Home",
}: {
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <header className="sub-header">
      <div className="wrap flex items-center justify-between">
        <Link className="brand" href="/">
          <Compass size={32} strokeWidth={1.5} />
          Naadodi
        </Link>
        <nav aria-label="Primary">
          <Link href="/districts">All 14 districts</Link>
          <Link href="/#explore">Field guide</Link>
          <Link href="/submit">Add a place</Link>
        </nav>
        <Link className="pill small" href={backHref}>
          <ArrowLeft size={16} />
          {backLabel}
        </Link>
      </div>
    </header>
  );
}
