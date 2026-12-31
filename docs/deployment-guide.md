# Naadodi — Deployment Guide & End-to-End Flow Walkthrough

**Repo:** [Travel-Project](..) · **Latest commit:** `0aec3da` (`main`, 1 commit ahead of `origin/main` — not pushed yet)

---

## 1. What Is Implemented Now (Plain English)

| Layer | Status | What Exists Right Now |
| --- | --- | --- |
| **Next.js 16 Frontend (`naadodi/`)** | Ready & verified (`53/53` build) | Removed static export; real SEO pages (`/districts`, `/districts/[district]`, `/districts/[district]/[category]`, `/places/[slug]`), `robots.txt`, `sitemap.xml`, `noindex` on thin category pages (`< 3` places), JSON-LD (`WebSite`, `Organization`, `BreadcrumbList`, `ItemList`, `TouristAttraction`), real `<a href>` SVG map pins, and `POST /api/revalidate` webhook. |
| **API Client Wiring (`naadodi/app/api.ts`)** | Ready (dual-mode) | Toggleable with `NEXT_PUBLIC_API_MODE=demo` (uses 16 starter spots + `localStorage`) vs `live` (calls `/api/v1/*` with cookies + `Idempotency-Key`, plus Helpful & Report buttons on reviews). |
| **Django 5.2 LTS + Ninja Backend (`backend/`)** | Scaffolded & syntax/unit tested (needs Docker/Postgres to run) | Modular monolith (`accounts`, `places`, `reviews`, `moderation`, `core`), PostGIS + `pg_trgm`, versioned Redis cache, Turnstile-gated presigned R2 `quarantine/` uploads, Celery EXIF/GPS strip + `pHash` + blur check + 3 WebP widths, append-only `ModerationLog`, EN/ML/Manglish spam triage, and `django` → Next.js revalidate call. |
| **Kerala GeoJSON Loader** | Ready (`10/10` unit tests passed) | `python manage.py load_kerala_districts <file.geojson>` handles all 14 districts (including aliases like `Calicut`, `Trivandrum`, `Alleppey`, `Trichur`), repairs invalid geometries, promotes `Polygon` → `MultiPolygon`, supports `--dry-run`, and seeds the 5 starter categories. |
| **Not yet connected** | Waiting on your accounts/VPS | Live PostgreSQL/PostGIS DB, Redis, Cloudflare R2 buckets, Turnstile keys, Google OAuth credentials, authoritative Kerala district GeoJSON file, and hosting server. |

---

## 2. Real-World Example: How Everything Flows Together

Suppose **Arjun (from Kozhikode)** discovers a lesser-known waterfall near Kozhikode and submits it. Later, **Amina (from Malappuram)** visits it and posts a guest review **with a photo** (no account!).

```mermaid
sequenceDiagram
    participant U as Browser (Arjun / Amina)
    participant CF as Cloudflare (CDN + Turnstile)
    participant NX as Nginx (Same Domain)
    participant FE as Next.js (SSR/ISR)
    participant API as Django Ninja
    participant DB as PostgreSQL + PostGIS
    participant R2Q as R2 quarantine/
    participant W as Celery Worker
    participant R2P as R2 public/

    Note over U,R2P: Step A — Arjun submits a new place (Member)
    U->>NX: POST /api/v1/uploads (photo + Turnstile token)
    NX->>API: Same-origin cookie + X-Correlation-ID
    API->>R2Q: Generate 5-min presigned POST (JPEG/PNG/WebP/HEIC, max 8MB)
    U->>R2Q: Direct photo upload (bypasses Django RAM/CPU!)
    U->>API: POST /api/v1/me/submissions (name="Vazhachaal", pin, upload_id)
    API->>DB: PostGIS ST_Covers (+300m coastal buffer) checks pin is inside district
    API->>DB: Saves Place (status=pending, name_normalized="valacal")
    API--)W: transaction.on_commit() queues photo job in Redis
    W->>R2Q: Downloads raw photo, strips ALL EXIF/GPS, checks blur + pHash
    W->>R2P: Writes 400w / 800w / 1600w WebP copies & deletes raw file

    Note over U,R2P: Step B — Admin approves in queue
    U->>API: GET /api/v1/admin/submissions
    API->>DB: Flags possible duplicate within 200m (pg_trgm + normalized name)
    U->>API: POST /api/v1/admin/submissions/{id}/decision (approve)
    API->>DB: Sets status=approved, approved_at=NOW, appends ModerationLog
    API->>FE: POST /api/revalidate (x-revalidate-secret) -> instant fresh SEO page!

    Note over U,R2P: Step C — Amina posts a Guest review + photo (no login!)
    U->>API: POST /api/v1/places/{slug}/reviews (name, hometown, photo, Turnstile)
    API->>API: triage_review_text() checks URL/phone/spam (Manglish-safe)
    API->>DB: Clean text-only -> published immediately; photo/link/spam -> pending_moderation
    U->>FE: Next visitor loads GET /places/{slug} from Redis/ISR cache (<300ms)
```

**Why this matters in real life:**
- **If Amina uploads a 6 MB iPhone HEIC photo over 4G**, it goes straight to private `quarantine/` R2 — your server doesn't choke, and her phone's GPS coordinates inside the photo EXIF are wiped **before** anyone ever sees the image.
- **If someone tries to spam-hide Amina's review**, they can't — auto-hide requires **3 distinct salted reporter fingerprints** (not 3 clicks from the same user).
- **If Arjun misspells a name** (*"Vazhachaal"* instead of *"Vazhachal"*), `normalize_kerala_name()` + `pg_trgm` + `200 m` PostGIS catches it for the admin.
- **When you approve the place**, Google immediately gets a real crawlable URL (`/places/...`), `TouristAttraction` JSON-LD, breadcrumbs, and an updated `/sitemap.xml` — zero `<dialog>` modals hiding content.

---

## 3. Step-by-Step Production Deployment Guide

### Prerequisites (Create These Accounts First)
1. **Domain name** (e.g., `naadodi.in`) pointed to **Cloudflare** (free plan gives DNS, HTTPS, CDN, and DDoS protection).
2. **VPS in Mumbai or Bangalore** (2 vCPU, 4 GB RAM, 40+ GB SSD — e.g., AWS Lightsail/EC2 `ap-south-1` Mumbai, GCP `asia-south1` Mumbai, or DigitalOcean `blr1` Bangalore). Install Docker + Docker Compose.
3. **Cloudflare R2** — create **3 private/scoped buckets**:
   - `naadodi-quarantine` (private — NO public domain! Add lifecycle rule to delete objects after 2 days as safety net)
   - `naadodi-public` (served through custom domain `https://media.naadodi.in`)
   - `naadodi-backups` (private — nightly encrypted Postgres dumps)
   - Create one R2 API token scoped only to `quarantine` + `public` for the app, and a separate token for backups.
4. **Cloudflare Turnstile** site key + secret key (free tier — protects guest reviews, reports, and photo uploads without forcing accounts).
5. **Google Cloud Console OAuth 2.0 Client** (for `django-allauth` "Sign in with Google"). Authorized callback: `https://naadodi.in/accounts/google/login/callback/`.
6. **Authoritative Kerala District GeoJSON file** (14 administrative district polygons in `EPSG:4326` — e.g., official Kerala State Spatial Data Infrastructure / DataMeet India districts dataset).

---

### Step 1: Clone Repo & Configure Environment on Server

```bash
git clone https://github.com/hausy-system/Travel-Project.git
cd Travel-Project
```

#### Backend `.env` (`backend/.env`)
```bash
cp backend/.env.example backend/.env
```
Fill in **real strong secrets** (generate with `openssl rand -hex 32`):
- `DJANGO_SECRET_KEY`, `VISITOR_COOKIE_SECRET`, `IP_HASH_SALT`, `NEXT_REVALIDATE_SECRET`
- `DJANGO_DEBUG=0`
- `ALLOWED_HOSTS=naadodi.in,www.naadodi.in`
- `CSRF_TRUSTED_ORIGINS=https://naadodi.in,https://www.naadodi.in`
- `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, matching `DATABASE_URL`
- `R2_ENDPOINT_URL`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_QUARANTINE_BUCKET`, `R2_PUBLIC_BUCKET`, `R2_PUBLIC_BASE_URL`
- `TURNSTILE_SECRET_KEY` and `TURNSTILE_BYPASS_DEV=0`
- `NEXT_REVALIDATE_URL=http://host.docker.internal:3000/api/revalidate` (or `http://frontend:3000/api/revalidate` if you run Next.js inside Docker Compose)

> **Security note:** Update `backend/docker-compose.yml` to change `env_file: .env.example` → `env_file: .env` when deploying to production!

#### Frontend `.env.local` (`naadodi/.env.local`)
```bash
cp naadodi/.env.example naadodi/.env.local
```
Set:
```env
NEXT_PUBLIC_SITE_URL=https://naadodi.in
NEXT_PUBLIC_API_MODE=live
NEXT_PUBLIC_API_URL=
INTERNAL_API_URL=http://127.0.0.1:8000
REVALIDATE_SECRET=<exact same value as NEXT_REVALIDATE_SECRET in backend/.env>
```

---

### Step 2: Start Backend Stack & Run Database Migrations

```bash
cd backend
docker compose up --build -d
```

Enable PostgreSQL extensions (`postgis` + `pg_trgm`), generate initial migrations, migrate, and create your admin user:

```bash
docker compose exec db psql -U naadodi -d naadodi -c "CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS pg_trgm;"
docker compose exec web python manage.py makemigrations accounts places reviews moderation core
docker compose exec web python manage.py migrate
docker compose exec web python manage.py createsuperuser
```

Set `role = 'admin'` for your superuser (already passes `is_admin_role` via `is_superuser`).

---

### Step 3: Load the 14 Kerala District Polygons & 5 Starter Categories

First run `--dry-run` to validate your GeoJSON before writing anything:

```bash
docker compose cp ./kerala_districts.geojson web:/tmp/kerala_districts.geojson
docker compose exec web python manage.py load_kerala_districts /tmp/kerala_districts.geojson --dry-run
```

If all 14 districts look clean (zero missing), run for real:

```bash
docker compose exec web python manage.py load_kerala_districts /tmp/kerala_districts.geojson
```

*(If you ever need only the 5 categories first: `python manage.py load_kerala_districts --categories-only`.)*

---

### Step 4: Build & Run Next.js Frontend (Node 24)

```bash
cd ../naadodi
npm ci
npm test
npm run build
npm start -- -p 3000 -H 127.0.0.1
```

Run `npm start` under `systemd`, `pm2`, or a Docker container so it auto-restarts on reboot. Notice Nginx ([naadodi.conf](../backend/nginx/naadodi.conf)) routes:
- `/api/v1/*`, `/accounts/*`, `/admin/*` → Django (`web:8000`)
- `/*` → Next.js (`127.0.0.1:3000`)

Add TLS at Cloudflare (**Full (strict)** SSL mode with a Cloudflare Origin Certificate on Nginx port 443).

---

### Step 5: Backups, Restore Drill & Post-Launch Verification

1. **Nightly DB backup** (cron on the VPS):
   ```bash
   0 2 * * * docker compose -f /path/to/backend/docker-compose.yml exec -T db pg_dump -U naadodi naadodi | gzip | aws s3 cp - s3://naadodi-backups/db-$(date +\%F).sql.gz --endpoint-url $R2_ENDPOINT_URL
   ```
   **Mandatory launch test:** restore one dump into a temporary database before going public!
2. **Smoke checks:**
   - `curl https://naadodi.in/api/v1/health` → `{"status":"ok"}`
   - `curl https://naadodi.in/robots.txt` & `https://naadodi.in/sitemap.xml`
   - Submit 1 test place with a phone photo (check EXIF GPS is gone on the final `media.naadodi.in` WebP!)
   - Approve it in Django Admin → confirm `/places/{slug}` renders immediately
   - Submit 1 clean guest review + 1 review containing a link (verify the clean one publishes and the link one holds)
3. **Google Search Console:** Verify `https://naadodi.in`, submit `https://naadodi.in/sitemap.xml`, and inspect one `/places/...` URL in the Rich Results Test to validate `TouristAttraction` + `BreadcrumbList`.

---

## 4. What You Need To Do Next (Action Checklist)

1. **Push your local commit when ready** (`git push origin main` — commit `0aec3da` is currently local only).
2. **Gather accounts & keys:** Domain + Cloudflare DNS, VPS (Mumbai/Bangalore), 3 R2 buckets, Turnstile key, Google OAuth client, and an authoritative 14-district Kerala GeoJSON file.
3. **Build the UI forms for Member features** (Next coding sprint): wire the existing `"Add a place"` modal in [page.tsx](../naadodi/app/page.tsx) to `POST /api/v1/uploads` + `POST /api/v1/me/submissions` with a Turnstile widget + Leaflet pin picker, and add a simple `/me` page for favourites and submission status.
4. **Add starter data migration / seed command** once your GeoJSON is loaded so the 16 starter places are verified (real lat/lng, real photos, hours, fees) before launch.
5. **Expand AI eval set** ([manglish_eval_seed.jsonl](../backend/ai_eval/manglish_eval_seed.jsonl)) from 9 starter rows to 200–300 real EN/Malayalam/Manglish comments across all 14 districts before turning on any ML toxicity model.
