"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { apiFetch } from "../api";

type DuplicateHint = {
  id: string;
  name: string;
  slug: string;
  district_name: string;
  status: string;
  similarity: number;
};

type PendingPlace = {
  id: string;
  name: string;
  slug: string;
  district: string;
  category: string;
  locality: string;
  description: string;
  contributor: string;
  created_at: string;
  possible_duplicates?: DuplicateHint[];
};

export default function AdminClient() {
  const [token, setToken] = useState<string | null>(null);
  const [items, setItems] = useState<PendingPlace[]>([]);
  const [msg, setMsg] = useState("");
  const configured = Boolean(getSupabaseBrowser());

  useEffect(() => {
    const sb = getSupabaseBrowser();
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => {
      setToken(data.session?.access_token || null);
    });
  }, []);

  useEffect(() => {
    if (!token) return;
    apiFetch<PendingPlace[]>("/admin/submissions", { accessToken: token })
      .then(setItems)
      .catch((err) =>
        setMsg(err instanceof Error ? err.message : "Admin access required."),
      );
  }, [token]);

  async function decide(
    id: string,
    action: "approve" | "request_changes" | "reject",
  ) {
    if (!token) return;
    let reason = "";
    if (action !== "approve") {
      reason = window.prompt(`Reason for ${action.replace("_", " ")}:`)?.trim() || "";
      if (!reason) return;
    }
    try {
      await apiFetch(`/admin/submissions/${id}/decision`, {
        method: "POST",
        accessToken: token,
        body: JSON.stringify({ action, reason }),
      });
      setItems((prev) => prev.filter((p) => p.id !== id));
      setMsg(`Marked ${action.replace("_", " ")}.`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Action failed.");
    }
  }

  if (!configured) {
    return (
      <div className="facts-card mt-6">
        <h2>Connect Supabase first</h2>
        <p className="muted">
          Once Supabase is configured and your profile row has{" "}
          <code>role = &apos;admin&apos;</code>, pending submissions appear here.
        </p>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="facts-card mt-6">
        <p className="muted">
          Sign in on <code>/me</code> using your admin account first.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-8 grid gap-4">
      {msg && <p role="status" className="muted">{msg}</p>}
      {items.length === 0 ? (
        <p className="muted">No pending submissions right now.</p>
      ) : (
        items.map((item) => (
          <article key={item.id} className="facts-card">
            <h2>{item.name}</h2>
            <p className="muted">
              {item.locality}, {item.district} · {item.category} · by {item.contributor}
            </p>
            <p className="mt-3">{item.description}</p>
            {item.possible_duplicates && item.possible_duplicates.length > 0 && (
              <p className="tips" role="alert">
                <strong>Possible duplicate within 200 m:</strong>{" "}
                {item.possible_duplicates
                  .map(
                    (d) =>
                      `${d.name} (${d.status}, sim ${Math.round(d.similarity * 100)}%)`,
                  )
                  .join(" · ")}
              </p>
            )}
            <div className="action-bar">
              <button className="pill small" onClick={() => decide(item.id, "approve")}>
                Approve
              </button>
              <button
                className="action-btn"
                onClick={() => decide(item.id, "request_changes")}
              >
                Request changes
              </button>
              <button
                className="action-btn"
                onClick={() => decide(item.id, "reject")}
              >
                Reject
              </button>
            </div>
          </article>
        ))
      )}
    </div>
  );
}
