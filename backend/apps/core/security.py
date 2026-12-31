from datetime import date

import httpx
from django.conf import settings
from django.core.cache import cache

from .triage import hash_fingerprint


def client_fingerprint(request, explicit_cookie: str = "") -> str:
    """Hashes client IP with daily salt so raw IPs are never stored in DB."""
    forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
    ip = forwarded or request.META.get("REMOTE_ADDR", "unknown")
    source = explicit_cookie or ip
    return hash_fingerprint(source, settings.IP_HASH_SALT, date.today().isoformat())


def check_rate_limit(scope: str, key: str, limit: int, window_seconds: int = 60) -> bool:
    """Simple fixed-window Redis limiter. Returns True if allowed."""
    cache_key = f"rl:{scope}:{key}"
    if cache.add(cache_key, 1, timeout=window_seconds):
        return True
    try:
        count = cache.incr(cache_key)
    except ValueError:
        cache.set(cache_key, 1, timeout=window_seconds)
        return True
    return count <= limit


def verify_turnstile(token: str | None, remote_ip: str = "") -> bool:
    """Fail-closed Turnstile verification with strict 3s timeout."""
    if settings.TURNSTILE_BYPASS_DEV and settings.DEBUG:
        return True
    if not token or not settings.TURNSTILE_SECRET_KEY:
        return False
    try:
        res = httpx.post(
            "https://challenges.cloudflare.com/turnstile/v0/siteverify",
            data={
                "secret": settings.TURNSTILE_SECRET_KEY,
                "response": token,
                "remoteip": remote_ip,
            },
            timeout=3.0,
        )
        return res.status_code == 200 and bool(res.json().get("success"))
    except httpx.HTTPError:
        return False
