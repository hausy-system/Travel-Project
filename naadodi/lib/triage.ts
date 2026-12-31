import crypto from "node:crypto";

export type TriageResult = {
  holdForReview: boolean;
  riskScore: number;
  flags: string[];
};

const URL_PATTERN = /(https?:\/\/|www\.|t\.me\/|wa\.me\/|bit\.ly\/)/i;
const PHONE_PATTERN = /(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/;
const SPAM_PHRASES = [
  "dm for collab",
  "whatsapp me",
  "earn money fast",
  "crypto",
  "casino",
  "call girl",
  "telegram channel",
  "promo code",
];

/**
 * Hybrid PRD moderation rule (Manglish & Malayalam conservative):
 * - Clean text-only guest reviews publish immediately (reversible via reports/admin).
 * - Reviews with photos, links, phone numbers, or spam phrases hold for human review.
 */
export function triageReviewText(
  body: string,
  tips = "",
  hasPhotos = false,
): TriageResult {
  const combined = `${body} ${tips}`.trim();
  const lowered = combined.toLowerCase();
  const flags: string[] = [];
  let score = 0;

  if (hasPhotos) {
    flags.push("has_photos");
    score += 0.35;
  }
  if (URL_PATTERN.test(combined)) {
    flags.push("contains_url");
    score += 0.45;
  }
  if (PHONE_PATTERN.test(combined)) {
    flags.push("contains_phone");
    score += 0.45;
  }
  if (SPAM_PHRASES.some((phrase) => lowered.includes(phrase))) {
    flags.push("spam_phrase");
    score += 0.55;
  }
  if (combined.length > 25) {
    const upperCount = (combined.match(/[A-Z]/g) || []).length;
    if (upperCount / combined.length > 0.7) {
      flags.push("excessive_caps");
      score += 0.2;
    }
  }

  return {
    holdForReview:
      hasPhotos ||
      flags.includes("contains_url") ||
      flags.includes("contains_phone") ||
      flags.includes("spam_phrase"),
    riskScore: Number(Math.min(1, score).toFixed(2)),
    flags,
  };
}

export function bayesianRating(
  avgRating: number,
  reviewCount: number,
  globalMean = 4.0,
  priorWeight = 5,
): number {
  const total = Math.max(0, reviewCount) + priorWeight;
  return Number(
    ((reviewCount * avgRating + priorWeight * globalMean) / total).toFixed(2),
  );
}

export function hashFingerprint(
  rawValue: string,
  salt: string,
  bucketDate = "",
): string {
  return crypto
    .createHash("sha256")
    .update(`${salt}:${bucketDate}:${rawValue}`)
    .digest("hex");
}

export function isSafeNextPath(nextPath?: string | null): boolean {
  if (!nextPath) return false;
  return (
    nextPath.startsWith("/") &&
    !nextPath.startsWith("//") &&
    !nextPath.includes("\\")
  );
}
