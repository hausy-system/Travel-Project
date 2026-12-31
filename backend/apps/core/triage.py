import hashlib
import re
from dataclasses import dataclass, field


def normalize_kerala_name(value: str) -> str:
    """
    Lightweight phonetic/transliteration normalizer for Kerala place names.
    Collapses common English spelling variants (Vazhachal/Vazhachaal,
    Meenmutty/Meenmutti, Munroe/Munro, Kakkadampoyil/Kakkadam Poyil).
    """
    cleaned = re.sub(r"[^a-z0-9\s]+", " ", value.lower()).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    cleaned = cleaned.replace("aa", "a").replace("ee", "i").replace("oo", "u")
    cleaned = re.sub(r"oe\b", "o", cleaned)
    cleaned = re.sub(r"y\b", "i", cleaned)
    cleaned = cleaned.replace("th", "t").replace("zh", "l").replace("ph", "f")
    cleaned = re.sub(r"([a-z])\1+", r"\1", cleaned)
    return cleaned.replace(" ", "")


def bayesian_rating(avg_rating: float, review_count: int, global_mean: float = 4.0, prior_weight: int = 5) -> float:
    """
    Bayesian shrinkage so spots with 1 five-star review do not crowd out
    well-reviewed places across quieter Kerala districts.
    """
    total = max(0, review_count) + prior_weight
    if total == 0:
        return round(global_mean, 2)
    return round((review_count * avg_rating + prior_weight * global_mean) / total, 2)


def hash_fingerprint(raw_value: str, salt: str, bucket_date: str = "") -> str:
    """Privacy-preserving salted hash for rate limits and report deduplication."""
    payload = f"{salt}:{bucket_date}:{raw_value}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def is_safe_next_path(next_path: str | None) -> bool:
    """Allowlist relative paths only to prevent open-redirect bugs on C1 auth return."""
    if not next_path:
        return False
    return next_path.startswith("/") and not next_path.startswith("//") and "\\" not in next_path


# Deterministic first-pass spam/safety patterns (zero LLM cost, runs before any ML model).
# Deliberately conservative on Manglish/Malayalam tokens to keep false positives low.
URL_PATTERN = re.compile(r"(https?://|www\.|t\.me/|wa\.me/|bit\.ly/)", re.IGNORECASE)
PHONE_PATTERN = re.compile(r"(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b")
SPAM_PHRASES = (
    "dm for collab",
    "whatsapp me",
    "earn money fast",
    "crypto",
    "casino",
    "call girl",
    "telegram channel",
    "promo code",
)


@dataclass(frozen=True)
class TriageResult:
    hold_for_review: bool
    risk_score: float
    flags: list[str] = field(default_factory=list)


def triage_review_text(body: str, tips: str = "", has_photos: bool = False) -> TriageResult:
    """
    Hybrid PRD moderation rule:
    - Clean text-only reviews auto-publish immediately (reversible via reports/admin).
    - Reviews with photos, URLs, phone numbers, or spam signals are held for human review.
    Never silently deletes user stories; admin remains final decision-maker.
    """
    combined = f"{body} {tips}".strip()
    lowered = combined.lower()
    flags: list[str] = []
    score = 0.0

    if has_photos:
        flags.append("has_photos")
        score += 0.35
    if URL_PATTERN.search(combined):
        flags.append("contains_url")
        score += 0.45
    if PHONE_PATTERN.search(combined):
        flags.append("contains_phone")
        score += 0.45
    if any(phrase in lowered for phrase in SPAM_PHRASES):
        flags.append("spam_phrase")
        score += 0.55
    if len(combined) > 0 and sum(1 for ch in combined if ch.isupper()) / max(1, len(combined)) > 0.7 and len(combined) > 25:
        flags.append("excessive_caps")
        score += 0.2

    capped = round(min(1.0, score), 2)
    return TriageResult(
        hold_for_review=bool(has_photos or "contains_url" in flags or "contains_phone" in flags or "spam_phrase" in flags),
        risk_score=capped,
        flags=flags,
    )
