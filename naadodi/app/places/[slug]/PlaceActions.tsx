"use client";

import { FormEvent, useEffect, useState } from "react";
import { Bookmark, MapPin, Share2, Star, Check, ThumbsUp, Flag } from "lucide-react";
import type { Place } from "../../places";
import { placeSlug } from "../../places";
import {
  API_MODE,
  ApiReview,
  fetchReviews,
  markReviewHelpful,
  postReview,
  reportReviewById,
  toggleSavedPlaceApi,
} from "../../api";

type Review = {
  id?: string;
  place: string;
  author: string;
  hometown?: string;
  note: string;
  tips?: string;
  stars: number;
  visitDate?: string;
  kind?: "Guest" | "Member";
  helpfulCount?: number;
};

type Journal = {
  saved: string[];
  pending: Place[];
  approved: Place[];
  reviews: Review[];
};

const blank: Journal = { saved: [], pending: [], approved: [], reviews: [] };
const placeKey = (p: Pick<Place, "name" | "district">) =>
  `${p.name} · ${p.district}`;

function mapApiReview(r: ApiReview, key: string): Review {
  return {
    id: r.id,
    place: key,
    author: r.display_name,
    hometown: r.hometown,
    note: r.body,
    tips: r.tips || undefined,
    stars: r.rating,
    visitDate: r.visit_date || undefined,
    kind: r.label,
    helpfulCount: r.helpful_count,
  };
}

export default function PlaceActions({
  place,
}: {
  place: Place & { id?: string };
}) {
  const id = placeKey(place);
  const slug = placeSlug(place);
  const [data, setData] = useState<Journal>(blank);
  const [liveReviews, setLiveReviews] = useState<Review[] | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem("journal1") || "null");
      if (parsed) setData({ ...blank, ...parsed });
    } catch {
      // Storage disabled in private browsing
    }

    if (API_MODE === "live") {
      fetchReviews(slug)
        .then((rows) => setLiveReviews(rows.map((r) => mapApiReview(r, id))))
        .catch(() => setLiveReviews([]));
    }
  }, [slug, id]);

  function persist(change: Partial<Journal>) {
    const next = { ...data, ...change };
    setData(next);
    try {
      localStorage.setItem("journal1", JSON.stringify(next));
    } catch {
      // Non-blocking in demo mode
    }
  }

  const isSaved = data.saved.includes(id);
  const placeReviews =
    API_MODE === "live" && liveReviews !== null
      ? liveReviews
      : data.reviews.filter((r) => r.place === id);

  async function toggleSave() {
    setErrorMsg("");
    const nextSaved = !isSaved;
    if (API_MODE === "live" && place.id) {
      try {
        await toggleSavedPlaceApi(place.id, nextSaved);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Sign in to save places.",
        );
        return;
      }
    }
    persist({
      saved: nextSaved
        ? [...data.saved, id]
        : data.saved.filter((v) => v !== id),
    });
  }

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${place.name} — Naadodi`, url });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  }

  async function submitReview(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatusMsg("");
    setErrorMsg("");
    const form = e.currentTarget;
    const f = new FormData(form);
    const get = (name: string) => String(f.get(name) || "").trim();
    const author = get("author");
    const hometown = get("hometown");
    const note = get("note");
    const tips = get("tips");
    const visitDate = get("visitDate");
    const stars = Number(get("stars")) || 5;
    if (!author || !hometown || !note) return;

    if (API_MODE === "live") {
      try {
        const res = await postReview(slug, {
          display_name: author,
          hometown,
          rating: stars,
          body: note,
          tips,
          visit_date: visitDate || null,
        });
        form.reset();
        if (res.status === "published") {
          const rows = await fetchReviews(slug);
          setLiveReviews(rows.map((r) => mapApiReview(r, id)));
          setStatusMsg("Thanks — your review is now live.");
        } else {
          setStatusMsg(
            "Thanks — your review is queued for quick moderation before appearing publicly.",
          );
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Could not post review.",
        );
      }
      return;
    }

    const review: Review = {
      place: id,
      author,
      hometown,
      stars,
      note,
      tips: tips || undefined,
      visitDate: visitDate || undefined,
      kind: "Guest",
    };
    persist({ reviews: [review, ...data.reviews] });
    setStatusMsg("Saved locally in demo mode.");
    form.reset();
  }

  async function handleHelpful(reviewId?: string) {
    if (API_MODE !== "live" || !reviewId) return;
    try {
      const res = await markReviewHelpful(reviewId);
      setLiveReviews((prev) =>
        (prev || []).map((r) =>
          r.id === reviewId ? { ...r, helpfulCount: res.helpful_count } : r,
        ),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Action failed.");
    }
  }

  async function handleReport(reviewId?: string) {
    if (API_MODE !== "live" || !reviewId) return;
    const reason = window.prompt("Why are you reporting this review?")?.trim();
    if (!reason) return;
    try {
      const res = await reportReviewById(reviewId, reason);
      setStatusMsg(
        res.auto_hidden
          ? "Review hidden pending admin check."
          : "Report received. Thank you.",
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not report.");
    }
  }

  const mapsUrl =
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent(`${place.name}, ${place.district}, Kerala, India`);

  return (
    <>
      <div className="action-bar">
        <a className="pill small" target="_blank" rel="noreferrer" href={mapsUrl}>
          <MapPin size={17} /> Get directions
        </a>
        <button
          className="action-btn"
          aria-pressed={isSaved}
          onClick={toggleSave}
        >
          <Bookmark size={17} fill={isSaved ? "currentColor" : "none"} />
          {isSaved ? "Saved" : "Save place"}
        </button>
        <button className="action-btn" onClick={share}>
          {copied ? <Check size={17} /> : <Share2 size={17} />}
          {copied ? "Link copied" : "Share"}
        </button>
      </div>

      {statusMsg && (
        <p role="status" className="muted">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="tips">
          {errorMsg}
        </p>
      )}

      <section className="reviews-box" aria-labelledby="reviews-heading">
        <h2 id="reviews-heading">Visitor notes ({placeReviews.length})</h2>
        {placeReviews.length === 0 ? (
          <p className="muted">
            {API_MODE === "live"
              ? "No published visitor notes yet. Share your experience after visiting."
              : "No visitor notes in this browser yet. Be the first to share a tip after your visit."}
          </p>
        ) : (
          <ul className="review-list">
            {placeReviews.map((r, i) => (
              <li key={r.id || `${r.author}-${i}`}>
                <div className="review-meta">
                  <strong>{r.author}</strong>
                  <span className="badge">{r.kind || "Guest"}</span>
                  {r.hometown && <span>from {r.hometown}</span>}
                  <span>· {r.stars}/5</span>
                  {r.visitDate && <span>· Visited {r.visitDate}</span>}
                </div>
                <p>{r.note}</p>
                {r.tips && (
                  <p className="tips">
                    <strong>Practical tip:</strong> {r.tips}
                  </p>
                )}
                {API_MODE === "live" && r.id && (
                  <div className="action-bar">
                    <button
                      type="button"
                      className="action-btn"
                      onClick={() => handleHelpful(r.id)}
                    >
                      <ThumbsUp size={14} /> Helpful ({r.helpfulCount || 0})
                    </button>
                    <button
                      type="button"
                      className="action-btn"
                      onClick={() => handleReport(r.id)}
                    >
                      <Flag size={14} /> Report
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <form className="review-form" onSubmit={submitReview}>
          <h3>Add a guest review</h3>
          <p className="muted">
            Your display name and hometown will appear publicly. No account, email, or phone number required.
          </p>
          <div className="form-row">
            <input
              name="author"
              required
              maxLength={50}
              placeholder="Name or username"
              aria-label="Name or username"
            />
            <input
              name="hometown"
              required
              maxLength={60}
              placeholder="Hometown (e.g. Kozhikode)"
              aria-label="Hometown"
            />
            <select name="stars" aria-label="Rating" defaultValue="5">
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} / 5 stars
                </option>
              ))}
            </select>
          </div>
          <textarea
            name="note"
            required
            maxLength={600}
            placeholder="What was your visit like?"
            aria-label="Your review"
          />
          <div className="form-row">
            <input
              name="tips"
              maxLength={240}
              placeholder="Optional: practical tip (parking, footwear, crowd hours)"
              aria-label="Practical tip"
            />
            <input
              name="visitDate"
              type="date"
              aria-label="Visit date (optional)"
            />
          </div>
          <button className="pill small" type="submit">
            <Star size={16} /> Post guest review
          </button>
        </form>
      </section>
    </>
  );
}
