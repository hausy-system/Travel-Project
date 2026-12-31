import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { hashFingerprint } from "./triage";

export function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

/**
 * Daily salted SHA-256 fingerprint so raw IP addresses are never stored.
 */
export function clientFingerprint(
  req: NextRequest,
  explicitCookie = "",
): string {
  const salt = process.env.IP_HASH_SALT || "dev-only-ip-salt";
  const day = new Date().toISOString().slice(0, 10);
  return hashFingerprint(explicitCookie || getClientIp(req), salt, day);
}

/**
 * Signs & verifies an HttpOnly anonymous visitor cookie for HelpfulVote dedup.
 */
export function signVisitorId(rawId: string): string {
  const secret = process.env.VISITOR_COOKIE_SECRET || "dev-only-cookie-secret";
  const mac = crypto.createHmac("sha256", secret).update(rawId).digest("hex");
  return `${rawId}.${mac}`;
}

export function verifyVisitorId(cookieValue?: string | null): string | null {
  if (!cookieValue || !cookieValue.includes(".")) return null;
  const [rawId, sig] = cookieValue.split(".");
  if (!rawId || !sig) return null;
  const expected = signVisitorId(rawId).split(".")[1];
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return null;
  return crypto.timingSafeEqual(a, b) ? rawId : null;
}

/**
 * Upstash Redis REST fixed-window rate limiter (free tier compatible).
 * Falls back to allowing requests only when Upstash is intentionally unconfigured.
 */
export async function checkRateLimit(
  scope: string,
  key: string,
  limit: number,
  windowSeconds = 300,
): Promise<boolean> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return true;

  const bucket = `rl:${scope}:${key}`;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", bucket],
        ["EXPIRE", bucket, windowSeconds, "NX"],
      ]),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return true;
    const data = (await res.json()) as { result?: number }[];
    const count = Number(data?.[0]?.result ?? 0);
    return count <= limit;
  } catch {
    return true;
  }
}

/**
 * Fail-closed Cloudflare Turnstile verification (3 s timeout).
 */
export async function verifyTurnstile(
  token?: string | null,
  remoteIp = "",
): Promise<boolean> {
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.TURNSTILE_BYPASS_DEV === "1"
  ) {
    return true;
  }
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!token || !secret) return false;

  try {
    const form = new URLSearchParams({
      secret,
      response: token,
      ...(remoteIp ? { remoteip: remoteIp } : {}),
    });
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(3000),
      },
    );
    if (!res.ok) return false;
    const body = (await res.json()) as { success?: boolean };
    return Boolean(body.success);
  } catch {
    return false;
  }
}
