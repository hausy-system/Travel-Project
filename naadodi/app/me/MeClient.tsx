"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { apiFetch } from "../api";

type SavedRow = {
  id: string;
  name: string;
  slug: string;
  district: string;
  category: string;
};

type SubmissionRow = {
  id: string;
  name: string;
  district: string;
  category: string;
  status: string;
  updated_at: string;
};

export default function MeClient() {
  const [token, setToken] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedRow[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [note, setNote] = useState("");
  const configured = Boolean(getSupabaseBrowser());

  useEffect(() => {
    const sb = getSupabaseBrowser();
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => {
      setToken(data.session?.access_token || null);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      setToken(session?.access_token || null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!token) return;
    apiFetch<SavedRow[]>("/me/saved", { accessToken: token })
      .then(setSaved)
      .catch(() => setNote("Could not load saved places."));
    apiFetch<SubmissionRow[]>("/me/submissions", { accessToken: token })
      .then(setSubmissions)
      .catch(() => setNote("Could not load submissions."));
  }, [token]);

  async function signInGoogle() {
    const sb = getSupabaseBrowser();
    if (!sb) return;
    await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/me` },
    });
  }

  async function signOut() {
    await getSupabaseBrowser()?.auth.signOut();
    setToken(null);
    setSaved([]);
    setSubmissions([]);
  }

  if (!configured) {
    return (
      <div className="facts-card mt-6">
        <h2>Demo mode active</h2>
        <p className="muted">
          Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in Vercel (or{" "}
          <code>.env.local</code>) to enable Google sign-in, synced favourites, and
          submission tracking.
        </p>
        <div className="action-bar">
          <Link className="pill small" href="/submit">
            Preview Add a place
          </Link>
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="facts-card mt-6">
        <h2>Sign in to continue</h2>
        <p className="muted mb-4">
          Save favourites and track pending or approved places you share.
        </p>
        <div className="action-bar">
          <button className="pill small" onClick={signInGoogle}>
            Sign in with Google
          </button>
          <Link className="action-btn" href="/submit">
            Add a place
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-8 grid gap-8 md:grid-cols-2">
      {note && <p role="status" className="muted">{note}</p>}
      <section className="facts-card">
        <h2>Saved places ({saved.length})</h2>
        {saved.length === 0 ? (
          <p className="muted">No saved places yet.</p>
        ) : (
          <ul className="facts-list">
            {saved.map((p) => (
              <li key={p.id}>
                <Link href={`/places/${p.slug}`}>{p.name}</Link> — {p.district} ({p.category})
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="facts-card">
        <h2>My submissions ({submissions.length})</h2>
        {submissions.length === 0 ? (
          <p className="muted">You haven’t submitted a place yet.</p>
        ) : (
          <ul className="facts-list">
            {submissions.map((s) => (
              <li key={s.id}>
                <strong>{s.name}</strong> ({s.district}) ·{" "}
                <span className="badge">{s.status.replace("_", " ")}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="action-bar">
        <Link className="pill small" href="/submit">
          Add a place
        </Link>
        <button className="action-btn" onClick={signOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}
