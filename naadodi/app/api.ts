export const API_MODE =
  process.env.NEXT_PUBLIC_API_MODE === "live" ? "live" : "demo";

const PUBLIC_API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(
  /\/$/,
  "",
);
const INTERNAL_API_BASE = (
  process.env.INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  ""
).replace(/\/$/, "");

export function apiUrl(path: string, serverSide = false): string {
  const base = serverSide ? INTERNAL_API_BASE : PUBLIC_API_BASE;
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}/api/v1${cleanPath}`;
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export type ApiReview = {
  id: string;
  display_name: string;
  hometown: string;
  label: "Guest" | "Member";
  rating: number;
  body: string;
  tips: string;
  visit_date: string | null;
  helpful_count: number;
  photos: Record<string, string>[];
  created_at: string;
};

export type ApiPlaceDetail = {
  id: string;
  name: string;
  slug: string;
  district: string;
  district_slug: string;
  locality: string;
  category: string;
  category_slug: string;
  lat: number;
  lng: number;
  description: string;
  directions: string;
  hours: string;
  fees: string;
  best_time: string;
  access_notes: string;
  avg_rating: number;
  review_count: number;
  contributor: { id: string; public_name: string };
  photos: Record<string, string>[];
  updated_at: string;
};

export async function apiFetch<T>(
  path: string,
  options: RequestInit & {
    serverSide?: boolean;
    revalidate?: number;
    accessToken?: string;
  } = {},
): Promise<T> {
  const { serverSide = false, revalidate, accessToken, headers, ...init } = options;
  const res = await fetch(apiUrl(path, serverSide), {
    ...init,
    credentials: serverSide ? undefined : "include",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    ...(serverSide && revalidate !== undefined
      ? { next: { revalidate } }
      : {}),
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) message = String(err.detail);
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export async function fetchReviews(slug: string): Promise<ApiReview[]> {
  return apiFetch<ApiReview[]>(`/places/${encodeURIComponent(slug)}/reviews`);
}

export async function postReview(
  slug: string,
  payload: {
    display_name: string;
    hometown: string;
    rating: number;
    body: string;
    tips?: string;
    visit_date?: string | null;
    turnstile_token?: string | null;
  },
): Promise<{ id: string; status: string }> {
  return apiFetch(`/places/${encodeURIComponent(slug)}/reviews`, {
    method: "POST",
    headers: { "Idempotency-Key": createIdempotencyKey() },
    body: JSON.stringify(payload),
  });
}

export async function markReviewHelpful(
  reviewId: string,
): Promise<{ created: boolean; helpful_count: number }> {
  return apiFetch(`/reviews/${encodeURIComponent(reviewId)}/helpful`, {
    method: "POST",
  });
}

export async function reportReviewById(
  reviewId: string,
  reason: string,
): Promise<{ reported: boolean; auto_hidden: boolean }> {
  return apiFetch(`/reviews/${encodeURIComponent(reviewId)}/report`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function toggleSavedPlaceApi(
  placeId: string,
  save: boolean,
): Promise<{ saved: boolean }> {
  return apiFetch(`/me/saved/${encodeURIComponent(placeId)}`, {
    method: save ? "PUT" : "DELETE",
  });
}
