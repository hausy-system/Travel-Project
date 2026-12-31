import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  MountainSnow,
  ChevronDown,
  X,
  Footprints,
  Bookmark,
  Users,
  Compass,
  Feather,
  Check,
  Waves,
  Mountain,
  Flag,
  Map as MapIcon,
} from "lucide-react";
import Link from "next/link";
import { groups, moods } from "./trips";
import outline from "./outline";
import { districtSlug, districts } from "./places";
import "./trek.css";
import "./paper.css";

const scenes = [
  ["An open Sunday"],
  ["Saved for later"],
  ["Your travel companions"],
  ["Your kind of day"],
  ["The Kerala map"],
  ["Local discoveries"],
];
const pins: [string, number, number, number][] = [
  ["Kasaragod", 144, 571, -571],
  ["Kannur", 151, 581, -582],
  ["Wayanad", 164, 589, 584],
  ["Kozhikode", 155, 593, -594],
  ["Malappuram", 163, 602, -605],
  ["Palakkad", 176, 610, 601],
  ["Thrissur", 169, 616, -616],
  ["Ernakulam", 174, 626, -627],
  ["Idukki", 186, 633, 622],
  ["Kottayam", 180, 637, 636],
  ["Alappuzha", 175, 642, -640],
  ["Pathanamthitta", 184, 645, 648],
  ["Kollam", 180, 652, -651],
  ["Thiruvananthapuram", 185, 661, -663],
];
function Atlas({ enter }: { enter: (name: string) => void }) {
  return (
    <div className="atlas">
      <div>
        <span className="kicker">14 districts · Kerala</span>
        <h2>
          Where should
          <br />
          <i>we start?</i>
        </h2>
        <p>Pick a district on the map or browse all of Kerala.</p>
        <select
          aria-label="Choose your district"
          value=""
          onChange={(e) => enter(e.target.value)}
        >
          <option value="" disabled>
            Select a district
          </option>
          {districts.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <div className="flex flex-wrap items-center gap-4">
          <button className="all" onClick={() => enter("")}>
            See all places <ArrowRight size={18} />
          </button>
          <Link className="all" href="/districts">
            District guides
          </Link>
        </div>
      </div>
      <svg viewBox="89 560 168 112" aria-label="Illustrated map of Kerala">
        <defs>
          <pattern
            id="hatching"
            width="1"
            height="1"
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 1L1 0" stroke="#5e5548" strokeWidth=".15" />
          </pattern>
        </defs>
        <path
          d={outline}
          fill="url(#hatching)"
          stroke="currentColor"
          strokeWidth=".45"
        />
        {pins.map(([d, x, y, a]) => {
          const tx = a < 0 ? x - 13 : x + 14;
          return (
            <a
              key={d}
              href={`/districts/${districtSlug(d)}`}
              aria-label={`Explore ${d}`}
            >
              <path
                stroke="currentColor"
                strokeWidth=".25"
                fill="none"
                d={"M" + x + " " + y + " L" + tx + " " + Math.abs(a)}
              />
              <circle cx={x} cy={y} r="1" fill="currentColor" />
              <text
                fill="currentColor"
                x={tx + (a < 0 ? -1 : 1)}
                y={Math.abs(a) + 1}
                textAnchor={a < 0 ? "end" : "start"}
              >
                {d}
              </text>
            </a>
          );
        })}
      </svg>
      <a
        className="credit"
        href="https://mapsvg.com/maps/india"
        target="_blank"
        rel="noreferrer"
      >
        Outline adapted from MapSVG · CC BY 4.0
      </a>
    </div>
  );
}
const symbols = [Footprints, Bookmark, Users, Compass, MapIcon, Feather];
function Crossing({ i }: { i: number }) {
  const path =
    i % 2
      ? "M 0 80 C 150 12 240 185 435 111 S 675 32 800 93 S 946 115 1000 70"
      : "M 0 96 C 167 168 257 7 416 77 S 630 151 756 89 S 903 52 1000 101";
  return (
    <div className="crossing" aria-hidden>
      <svg viewBox="0 0 1000 190" preserveAspectRatio="none">
        <path className="track" d={path} pathLength="1" />
        <path className="traced" d={path} pathLength="1" />
      </svg>
      <div className="walker">
        <svg
          viewBox="-18 -45 36 50"
          stroke="currentColor"
          fill="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <g className="torso">
            <circle cx="4" cy="-35" r="3.8" />
            <path d="M-1 -37q4 -10 10 0l3 1H-2Z" />
            <path d="M-2 -30 Q7 -34 7 -27 L3 -15 L-5 -16Z" />
            <rect
              x="-11"
              y="-31"
              width="8"
              height="15"
              rx="3"
              transform="rotate(13 -7 -23)"
            />
            <path d="M2 -28L5 -22L12 -24" fill="none" strokeWidth="3" />
            <path d="M13 -28L10 0" strokeWidth="1.6" />
          </g>
          <path className="far-leg" strokeWidth="3.7" fill="none" />
          <path className="near-leg" strokeWidth="4" fill="none" />
        </svg>
      </div>
    </div>
  );
}
function PaperCoast() {
  const edge =
    "M-50 -50H595 C720 156 453 170 563 343 C664 502 400 545 492 713 C580 864 351 916 336 1100 H-50Z";
  return (
    <svg
      aria-hidden
      className="coast"
      preserveAspectRatio="none"
      viewBox="0 0 1200 1000"
    >
      {["#e7aa35", "#f0743e", "#b4371e", "#07473b"].map((ink, j) => (
        <path
          key={ink}
          transform={"translate(" + (3 - j) * 36 + " 0)"}
          d={edge}
          fill={ink}
        />
      ))}
    </svg>
  );
}
export default function Trek({
  enter,
  contribute,
}: {
  enter: (district: string, group?: string, mood?: string) => void;
  contribute: () => void;
}) {
  const [group, G] = useState(""),
    [mood, V] = useState("");
  const suggest = (district = "") => enter(district, group, mood);

  const root = useRef<HTMLElement>(null),
    menu = useRef<HTMLButtonElement>(null);
  const [index, setIndex] = useState(0),
    [open, setOpen] = useState(false);
  function go(i: number) {
    setOpen(false);
    const target = document.getElementById("stop-" + i)!;
    target.focus({ preventScroll: true });
    window.scrollTo({
      top: target.getBoundingClientRect().top + scrollY,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  useEffect(() => {
    const el = root.current!;
    const chapters = Array.from(el.querySelectorAll<HTMLElement>(".stop"));
    const routes = Array.from(
      el.querySelectorAll<HTMLElement>(".crossing"),
    ).map((node) => {
      const path = node.querySelector<SVGPathElement>(".track")!;
      return {
        node,
        path,
        len: path.getTotalLength(),
        walker: node.querySelector<HTMLElement>(".walker")!,
        legs: node.querySelectorAll<SVGPathElement>(".far-leg,.near-leg"),
      };
    });
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    let frame = 0;
    function draw() {
      frame = 0;
      const h = innerHeight;
      const bounds = chapters.map((n) => n.getBoundingClientRect());
      const at = bounds.reduce((acc, b, i) => (b.top < h * 0.47 ? i : acc), 0);
      setIndex(at);
      el.classList.toggle("past-start", bounds[0].top < -60);
      el.style.setProperty(
        "--progress",
        String(clamp(-bounds[0].top / (bounds[5].top - bounds[0].top))),
      );
      chapters.forEach((n, i) => {
        const b = bounds[i];
        if (b.top > h || b.bottom < 0) return;
        n.style.setProperty(
          "--drift",
          reduced.matches ? "0px" : -b.top * 0.075 + "px",
        );
        n.style.setProperty(
          "--pencil",
          String(1 - clamp((h * 0.98 - b.top) / (0.55 * h))),
        );
      });
      routes.forEach(({ node, path, len, walker, legs }) => {
        const box = node.getBoundingClientRect();
        if (box.top > h || box.bottom < 0) return;
        const t = reduced.matches
          ? 0.5
          : 0.07 + 0.86 * clamp((h - box.top) / (h + box.height));
        const point = path.getPointAtLength(t * len);
        const distance = (point.x * box.width) / 1000;
        const cycle = (distance / 27) * Math.PI * 2;
        node.style.setProperty("--distance", String(t));
        walker.style.transform =
          "translate3d(" +
          distance +
          "px," +
          (point.y * box.height) / 190 +
          "px,0)";
        legs.forEach((leg, j) => {
          const phase = cycle + j * Math.PI,
            footX = Math.cos(phase) * 7,
            footY = -Math.max(0, Math.sin(phase)) * 5;
          const kneeX = footX * 0.42 + Math.max(0, Math.sin(phase)) * 4 + 1;
          leg.setAttribute(
            "d",
            "M-1 -17 L" +
              kneeX +
              " " +
              (-9 + footY * 0.5) +
              " L" +
              footX +
              " " +
              (footY - 1) +
              " h3",
          );
        });
      });
    }
    function request() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function close(e: KeyboardEvent) {
      if (e.key === "Escape" && el.querySelector(".trailmenu")) {
        setOpen(false);
        menu.current?.focus();
      }
    }
    draw();
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    window.addEventListener("keydown", close);
    const observer = new ResizeObserver(request);
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
      window.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <section id="home" ref={root} aria-label="A Sunday in Kerala">
      <div className="trailnav">
        <div className="mast">
          <button className="wordmark" onClick={() => go(0)}>
            <Compass size={37} strokeWidth={1.5} />
            Naadodi
          </button>
          <div className="quick">
            <button onClick={() => go(2)}>Plan a trip</button>
            <button onClick={() => go(4)}>Districts</button>
            <button onClick={contribute}>Add a place</button>
          </div>
          <div className="tools">
            <button
              className="jump"
              ref={menu}
              aria-expanded={open}
              aria-controls="trailmenu"
              onClick={() => setOpen(!open)}
            >
              <span>Chapters</span>
              <b>0{index + 1} / 06</b>
              {open ? <X size={17} /> : <ChevronDown size={17} />}
            </button>
            <button
              className="skip"
              onClick={() => {
                setOpen(false);
                suggest();
              }}
            >
              Explore <ArrowRight size={17} />
            </button>
          </div>
          {open && (
            <>
              <button
                className="dismiss"
                tabIndex={-1}
                aria-label="Close chapters"
                onClick={() => setOpen(false)}
              />
              <div className="trailmenu" id="trailmenu">
                {scenes.map(([name], i) => {
                  const Icon = symbols[i];
                  return (
                    <button
                      key={name}
                      aria-current={index === i ? "step" : undefined}
                      onClick={() => go(i)}
                    >
                      <Icon size={19} /> {name}
                      <span>0{i + 1}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
      <div id="stop-0" className="stop landscape view0" tabIndex={-1}>
        <PaperCoast />
        <div className="passage">
          <div className="kicker" lang="ml">
            ഈ ഞായറാഴ്ച എങ്ങോട്ട്?
          </div>
          <h1>
            Sunday in
            <br />
            <i>Kerala</i>
          </h1>
          <p>
            That waterfall in your saved reels? Let’s find it and make a plan.
          </p>
          <button className="plan" onClick={() => go(2)}>
            Plan my Sunday <ArrowRight size={19} />
          </button>
        </div>
        <div className="collage">
          <img
            src="/ride.webp"
            fetchPriority="high"
            alt="Two friends riding a motorbike past the tea hills and palms of Kerala"
          />
        </div>
        <button className="turnpage" onClick={() => go(1)}>
          <ArrowDown size={17} /> Scroll for the story
        </button>
      </div>
      <div id="stop-1" className="stop landscape reverse view1" tabIndex={-1}>
        <div className="cut" aria-hidden="true" />
        <div className="passage">
          <div className="kicker">
            <Bookmark size={17} />
            Saved for later
          </div>
          <h2>
            Saved the reel.
            <br />
            <i>Lost the place?</i>
          </h2>
          <p>
            You know the song by heart. Nobody in the group chat remembers the
            name of the falls.
          </p>
          <p>
            Try the waterfall guide. Pick a district, bookmark a spot and open
            the route in Maps.
          </p>
          <button
            className="descend"
            onClick={() => enter("", "", "Waterfall guide")}
          >
            <span>
              <ArrowDown size={19} />
            </span>
            Browse waterfalls
          </button>
        </div>
        <Crossing i={1} />
      </div>
      <div id="stop-2" className="stop companions" tabIndex={-1}>
        <div className="kicker" lang="ml">
          ഒന്ന് പോയാലോ?
        </div>
        <h2>
          Who’s <i>coming along?</i>
        </h2>
        <div className="photos">
          {groups.map((g) => (
            <button
              key={g.name}
              aria-pressed={group === g.name}
              onClick={() => G(group === g.name ? "" : g.name)}
            >
              <img loading="lazy" src={"/" + g.image + ".webp"} alt="" />
              <strong>
                {g.name}
                {group === g.name && <Check size={20} />}
              </strong>
              <small>{g.caption}</small>
            </button>
          ))}
        </div>
        <button className="descend" onClick={() => go(3)}>
          <span>
            <ArrowDown size={19} />
          </span>
          Choose your kind of day
        </button>
      </div>
      <div id="stop-3" className="stop landscape view3" tabIndex={-1}>
        <div className="cut" aria-hidden="true" />
        <div className="passage">
          <div className="kicker" lang="ml">
            ഈ ഞായറാഴ്ച എങ്ങോട്ട്?
          </div>
          <h2>
            What sounds
            <br />
            <i>good to you?</i>
          </h2>
          <p>
            {group
              ? (
                  {
                    Family: "A day out with the family",
                    Friends: "A trip with friends",
                    Partner: "A day for two",
                    Solo: "A day to yourself",
                  } as Record<string, string>
                )[group] + ". "
              : ""}
            Pick a mood to bring matching places to the top of your list.
          </p>
          <div className="moods">
            {moods.map((x) => (
              <button
                key={x.name}
                onClick={() => V(mood === x.name ? "" : x.name)}
                aria-pressed={mood === x.name}
              >
                {mood === x.name && <Check size={16} />}
                {x.name}
              </button>
            ))}
          </div>
          <div className="actionsA">
            <button className="skip" onClick={() => suggest()}>
              Find places <ArrowRight size={17} />
            </button>
            <button onClick={() => go(4)}>
              Choose a district <ArrowDown size={16} />
            </button>
          </div>
        </div>
        <Crossing i={3} />
      </div>
      <div id="stop-4" className="stop atlas-page" tabIndex={-1}>
        <Atlas enter={suggest} />
        <button className="restart" onClick={() => go(5)}>
          Share a local spot <ArrowDown size={17} />
        </button>
      </div>
      <div id="stop-5" className="stop landscape reverse view5" tabIndex={-1}>
        <div className="cut" aria-hidden="true" />
        <div className="passage">
          <div className="kicker">
            <Feather size={17} />
            Local discoveries
          </div>
          <h2>
            Show us your
            <br />
            <i>local spot.</i>
          </h2>
          <p>
            Maybe it’s a bend in the river or a beach where you grew up playing
            cricket. Share a public place you’d take a friend.
          </p>
          <div className="actionsA">
            <button className="skip" onClick={contribute}>
              Add a place <Feather size={18} />
            </button>
            <button onClick={() => suggest()}>
              Explore Kerala <ArrowDown size={16} />
            </button>
          </div>
        </div>
        <button className="restart" onClick={() => go(0)}>
          <ArrowUp size={16} />
          Back to the start
        </button>
      </div>
    </section>
  );
}
