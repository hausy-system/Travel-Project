# Naadodi Backend (Django 5.2 LTS + Django Ninja + PostGIS)

Modular monolith implementing the approved architecture review for Kerala Travel Discovery:

- **Same-origin routing (`nginx/naadodi.conf`)**: `/api/v1/*`, `/accounts/*`, and `/admin/*` proxy to Django while `/*` proxies to Next.js SSR/ISR (`HttpOnly`, `SameSite=Lax` cookies).
- **Hardened uploads (`apps/core/api.py`, `apps/core/tasks.py`)**: Turnstile-gated presigned POST into private `quarantine/` R2 bucket, HEIC support, `Image.MAX_IMAGE_PIXELS` bomb protection, EXIF/GPS strip, `pHash` + blur check, 3 WebP widths (`400w`/`800w`/`1600w`), daily orphan sweep.
- **Spatial & transliteration safety (`apps/places/selectors.py`)**: `ST_Covers` with 300 m coastal buffer (`Kappil`, `Marari`, `Bekal`), 200 m + `pg_trgm` + phonetic Kerala name normalization.
- **Hybrid review moderation & fairness (`apps/core/triage.py`, `apps/reviews/api.py`)**: Clean text-only reviews publish immediately; photos/links/phones/spam hold for review; 3 **distinct** reporter fingerprints auto-hide pending admin review.
- **Append-only audit log (`apps/moderation/models.py`)**: Stores `snapshot_json` for resubmit diffing. Restrict DB role to `INSERT`/`SELECT` on `moderation_moderationlog`.

## Run with Docker Compose

```bash
cp .env.example .env
# Fill in secrets, R2 buckets (separate quarantine & public + 3rd backup bucket), Turnstile key
docker compose up --build -d
docker compose exec web python manage.py makemigrations
docker compose exec web python manage.py migrate
```

## Run pure-Python triage/normalization tests (no Docker needed)

```bash
python -m unittest discover -s tests -v
```
