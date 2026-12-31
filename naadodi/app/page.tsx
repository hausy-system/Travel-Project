"use client";
import { useState, useEffect, useRef, FormEvent } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUpRight,
  Bookmark,
  Compass,
  Plus,
  Search,
  MapPin,
  X,
  Menu,
  Star,
  Map,
  ArrowRight,
  Check,
  Feather,
} from "lucide-react";
import {
  categories,
  districts,
  placeArt,
  placeSlug,
  places,
  Place,
} from "./places";
import { SITE_NAME, SITE_URL } from "./site";
import { relevance } from "./trips";
import Trek from "./trek";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

type Review = { place: string; author: string; note: string; stars: number };
type Journal = {
  saved: string[];
  pending: Place[];
  approved: Place[];
  reviews: Review[];
};
const key = (p: Place) => p.name + " · " + p.district;
const art = placeArt;
const blank: Journal = { saved: [], pending: [], approved: [], reviews: [] };
const siteJsonLd = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: SITE_URL,
  },
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/ride.webp`,
  },
];
export default function Home() {
  const [trip, setTrip] = useState({ group: "", mood: "" });
  const [data, set] = useState(blank),
    [error, warn] = useState(false);
  const [query, Q] = useState(""),
    [district, D] = useState(""),
    [category, C] = useState(""),
    [saved, S] = useState(false),
    [limit, L] = useState(6);
  const [modal, M] = useState(""),
    [place, P] = useState(places[0]),
    [menu, B] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    try {
      set(JSON.parse(localStorage.getItem("journal1") || "null") || blank);
    } catch {
      warn(true);
    }
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        ".route",
        { strokeDashoffset: 1 },
        {
          strokeDashoffset: 0,
          scrollTrigger: {
            trigger: "#explore",
            start: "top 98%",
            end: "top 44%",
            scrub: true,
          },
        },
      );
    });
    return () => media.revert();
  }, []);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
    if (dialog.current) dialog.current.scrollTop = 0;
  }, [modal]);
  function update(change: Partial<Journal>) {
    const next = { ...data, ...change };
    set(next);
    try {
      localStorage.setItem("journal1", JSON.stringify(next));
    } catch {
      warn(true);
    }
  }
  function reset() {
    setTrip({ group: "", mood: "" });
    Q("");
    D("");
    C("");
    L(6);
    S(false);
  }
  function explore(only = false) {
    reset();
    S(only);
    B(false);
    M("");
    document.getElementById("explore")?.scrollIntoView({ behavior: "instant" });
  }
  function open(name: string) {
    B(false);
    M(name);
  }
  const all = [...data.approved, ...places];
  const filtered = all.filter(
    (p) =>
      (!saved || data.saved.includes(key(p))) &&
      (!district || district === p.district) &&
      (!category || category === p.category) &&
      key(p).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const tailored = !!(trip.group || trip.mood);
  if (tailored)
    filtered.sort(
      (a, b) =>
        relevance(b, trip.group, trip.mood) -
        relevance(a, trip.group, trip.mood),
    );
  function toggle(p: Place) {
    const id = key(p);
    update({
      saved: data.saved.includes(id)
        ? data.saved.filter((v) => v !== id)
        : [...data.saved, id],
    });
  }
  function mark(p: Place) {
    return (
      <button
        className="mark"
        aria-label={"Save " + p.name}
        aria-pressed={data.saved.includes(key(p))}
        onClick={() => toggle(p)}
      >
        <Bookmark
          size={19}
          fill={data.saved.includes(key(p)) ? "currentColor" : "none"}
        />
      </button>
    );
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      get = (n: string) => String(f.get(n) || "").trim();
    const item = {
      name: get("name"),
      district: get("district"),
      category: get("category"),
      author: get("author"),
      note: get("note"),
    };
    if (!item.note || !item.author || (modal === "add" && !item.name)) {
      alert("Please fill in all fields.");
      return;
    }
    if (modal === "add") {
      if (
        [...data.pending, ...all].some(
          (p) => key(p).toLowerCase() === key(item).toLowerCase(),
        )
      ) {
        alert("This place is already listed or awaiting review.");
        return;
      }
      update({ pending: [item, ...data.pending] });
      M("thanks");
    } else {
      update({
        reviews: [
          {
            place: key(place),
            author: item.author,
            note: item.note,
            stars: +get("stars"),
          },
          ...data.reviews,
        ],
      });
      e.currentTarget.reset();
    }
  }
  const ranking = Array.from(new Set(data.approved.map((p) => p.author)))
    .map((name) => ({
      name,
      count: data.approved.filter((p) => p.author === name).length,
    }))
    .sort((a, b) => b.count - a.count);
  const fields = (
    <>
      <input
        name="author"
        placeholder="Your name"
        aria-label="Your name"
        required
        maxLength={50}
      />
      <textarea
        name="note"
        aria-label="Your notes"
        placeholder={
          modal === "add"
            ? "What makes this place special?"
            : "What was your visit like?"
        }
        required
        maxLength={600}
      />
    </>
  );
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd) }}
      />
      <Trek
        contribute={() => open("add")}
        enter={(name, group = "", mood = "") => {
          explore();
          if (mood === "Waterfall guide") {
            C("Waterfalls");
          } else setTrip({ group, mood });
          D(name);
        }}
      />
      <header>
        <div className="wrap flex items-center justify-between">
          <a className="brand" href="#home">
            <Compass size={36} strokeWidth={1.5} />
            Naadodi
          </a>
          <nav className={menu ? "shown" : ""}>
            <a href="#home" onClick={() => B(false)}>
              Home
            </a>
            <Link href="/districts" onClick={() => B(false)}>
              Districts
            </Link>
            <button onClick={() => explore()}>Explore</button>
            <a href="#community" onClick={() => B(false)}>
              Community
            </a>
          </nav>
          <div className="flex items-center gap-6">
            <button
              className="saved"
              onClick={() => explore(true)}
              aria-label="Saved places"
            >
              <Bookmark size={19} />
              <span>Saved</span>
              {data.saved.length || ""}
            </button>
            <button className="pill small" onClick={() => open("add")}>
              <Plus size={17} />
              Add a place
            </button>
            <button
              className="mobile"
              aria-label="Menu"
              onClick={() => B(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>
        <section className="wrap chapter" id="explore">
          <svg className="trail" viewBox="0 0 300 85" fill="none" aria-hidden>
            <path
              d="M2 70Q85 80 132 36T176 39Q165 72 135 58T290 18"
              stroke="#b58751"
              strokeDasharray="6 6"
            />
            <path
              className="route"
              pathLength="1"
              d="M2 70Q85 80 132 36T176 39Q165 72 135 58T290 18"
              stroke="#a74022"
              strokeWidth="2"
            />
          </svg>
          <div className="eyebrow">
            <Map size={19} /> {saved ? "Your journal" : "The field guide"}
          </div>
          <h2>{saved ? "Saved places" : "Where to next?"}</h2>
          {tailored && (
            <div className="selection">
              Showing matches first ·{" "}
              {[trip.group, trip.mood].filter(Boolean).join(" · ")}
              <button
                onClick={() => setTrip({ group: "", mood: "" })}
                aria-label="Clear trip preferences"
              >
                <X size={16} />
              </button>
            </div>
          )}
          <div className="filters">
            <label>
              <Search size={20} />
              <input
                aria-label="Search places"
                value={query}
                onChange={(e) => Q(e.target.value)}
                placeholder="Search places or districts"
              />
            </label>
            <select
              aria-label="District"
              value={district}
              onChange={(e) => D(e.target.value)}
            >
              <option value="">All 14 districts</option>
              {districts.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
            <select
              aria-label="Category"
              value={category}
              onChange={(e) => C(e.target.value)}
            >
              <option value="">All categories</option>
              {categories.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </div>
          {(saved || query || district || category) && (
            <button className="link my-4" onClick={reset}>
              Show all places <X size={16} />
            </button>
          )}
          <div className="grid gap-7 md:grid-cols-2 lg:grid-cols-3 mt-8">
            {filtered.slice(0, limit).map((p) => {
              const isSeeded = !!p.slug;
              const inner = (
                <>
                  <img
                    src={art(p)}
                    alt={`${p.name} in ${p.district} — ${p.category} landscape`}
                    loading="lazy"
                  />
                  <div className="p-5">
                    <small>
                      {p.district} · {p.category}
                    </small>
                    <h3>
                      {p.name}
                      <ArrowUpRight size={21} />
                    </h3>
                  </div>
                </>
              );
              return (
                <article key={key(p)}>
                  {isSeeded ? (
                    <Link className="card" href={`/places/${placeSlug(p)}`}>
                      {inner}
                    </Link>
                  ) : (
                    <button
                      className="card"
                      onClick={() => {
                        P(p);
                        M("place");
                      }}
                    >
                      {inner}
                    </button>
                  )}
                  {mark(p)}
                </article>
              );
            })}
          </div>
          {!filtered.length && (
            <p>
              {saved && !data.saved.length
                ? "Tap a bookmark to save your first place."
                : "No places match these filters."}
            </p>
          )}
          {filtered.length > limit && (
            <button className="pill mx-auto mt-10" onClick={() => L(limit + 6)}>
              More places <ArrowDown size={18} />
            </button>
          )}
        </section>
        <section id="community">
          <div className="wrap chapter grid gap-12 md:grid-cols-2">
            <div>
              <div className="eyebrow">
                <Feather size={18} />
                Community
              </div>
              <h2>Know a hidden spot?</h2>
              <p>Tell us about a place close to your heart.</p>
              <button className="pill mt-6" onClick={() => open("add")}>
                Add a place <Plus size={18} />
              </button>
            </div>
            <div>
              <h3>Top contributors</h3>
              {ranking.length ? (
                ranking.map((v, i) => (
                  <p className="row" key={v.name}>
                    {i + 1}. {v.name}
                    <b>{v.count} approved</b>
                  </p>
                ))
              ) : (
                <p>
                  Be the first to share a discovery. Approved places count
                  toward the leaderboard.
                </p>
              )}
            </div>
          </div>
        </section>
      </main>
      <footer className="wrap flex gap-4 flex-wrap justify-between">
        <span>Naadodi · Private demo · Changes stay in this browser</span>
        <button onClick={() => open("queue")}>
          Review submissions ({data.pending.length}) <ArrowRight size={16} />
        </button>
      </footer>
      {error && (
        <p role="alert">
          Storage unavailable. Changes last only until refresh.
        </p>
      )}
      <dialog
        ref={dialog}
        onCancel={() => M("")}
        onClick={(e) => {
          if (e.target === dialog.current) M("");
        }}
      >
        <div className="panel">
          <button aria-label="Close" className="close" onClick={() => M("")}>
            <X />
          </button>
          {modal === "add" && (
            <>
              <h3>Add a place</h3>
              <p>
                Share a public destination. This preview saves submissions in
                your browser.
              </p>
              <form onSubmit={submit}>
                <input
                  required
                  maxLength={80}
                  name="name"
                  placeholder="Place name"
                  aria-label="Place name"
                />
                <select
                  name="district"
                  required
                  aria-label="District"
                  defaultValue=""
                >
                  <option value="" disabled>
                    Choose district
                  </option>
                  {districts.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
                <select
                  name="category"
                  required
                  aria-label="Category"
                  defaultValue=""
                >
                  <option value="" disabled>
                    Choose category
                  </option>
                  {categories.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
                {fields}
                <button className="pill">
                  Submit for review <ArrowRight size={18} />
                </button>
              </form>
            </>
          )}
          {modal === "thanks" && (
            <>
              <Check />
              <h3>Added to the review queue</h3>
              <p>Try the approval process in this local demo.</p>
              <button className="pill mt-5" onClick={() => M("queue")}>
                Review submissions
              </button>
            </>
          )}
          {modal === "queue" && (
            <>
              <h3>Demo review queue</h3>
              {!data.pending.length && <p>No pending submissions.</p>}
              {data.pending.map((p) => (
                <div className="border-t py-5" key={key(p)}>
                  <b>{key(p)}</b>
                  <p>
                    {p.category} · {p.author}
                  </p>
                  <p>{p.note}</p>
                  <div className="flex gap-5 mt-4">
                    <button
                      className="pill small"
                      onClick={() =>
                        update({
                          pending: data.pending.filter((x) => x !== p),
                          approved: [p, ...data.approved],
                        })
                      }
                    >
                      Approve
                    </button>
                    <button
                      onClick={() =>
                        update({ pending: data.pending.filter((x) => x !== p) })
                      }
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
          {modal === "place" && (
            <>
              <img src={art(place)} alt="Landscape illustration" />
              <small>
                {place.district} · {place.category} · Illustration
              </small>
              <h3>
                {place.name}
                {mark(place)}
              </h3>
              <p>{place.note}</p>
              <p>Shared by {place.author}</p>
              <a
                className="link my-5"
                target="_blank"
                rel="noreferrer"
                href={
                  "https://www.google.com/maps/search/?api=1&query=" +
                  encodeURIComponent(key(place) + ", Kerala, India")
                }
              >
                <MapPin size={17} />
                Find on Google Maps <ArrowUpRight size={16} />
              </a>
              <h3>Visitor notes</h3>
              {data.reviews
                .filter((r) => r.place === key(place))
                .map((r, i) => (
                  <p key={i}>
                    <b>
                      {r.author} · {r.stars}/5
                    </b>
                    <br />
                    {r.note}
                  </p>
                ))}
              <form onSubmit={submit}>
                <select name="stars" aria-label="Rating">
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5
                    </option>
                  ))}
                </select>
                {fields}
                <button className="pill">
                  Add guest review <Star size={17} />
                </button>
              </form>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
