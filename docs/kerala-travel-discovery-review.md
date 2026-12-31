# Naadodi (Kerala Travel Discovery) — Backend, SEO & AI Architecture Review

**Prepared from:** Uploaded PRD & architecture diagram (`Draft v1, 31 Dec 2026`) + live inspection of the cloned prototype at [naadodi](../naadodi)  
**Lenses:** Backend Architecture (`/agency-backend-architect`) · Technical & Content SEO (`/agency-seo-specialist`) · Applied AI/ML Engineering (`/agency-ai-engineer`)

![Submitted Kerala Travel Discovery Architecture Diagram](./assets/architecture.png)

---

## Executive Verdict

The PRD makes strong foundational choices for a solo-developer v1: a **modular monolith** (`Django 5.2 LTS` + `Django Ninja` + `PostgreSQL/PostGIS/pg_trgm` + `Redis` + `Celery` + `Cloudflare R2` + `Turnstile`), clear `services.py` / `selectors.py` boundaries, direct-to-R2 uploads, and an explicit **"no AI trip planning in v1"** scope guard.

However, comparing the PRD against the actual [naadodi](../naadodi) codebase surfaces **four launch-blocking gaps**:

1. **Rendering & Routing Mismatch (Backend + SEO):** [next.config.mjs](../naadodi/next.config.mjs) sets `output: 'export'`, [app/page.tsx](../naadodi/app/page.tsx) is a pure `"use client"` SPA using `localStorage`, and every place opens in a `<dialog>` modal with **no indexable district or place URLs**.
2. **Public Upload & Auth Topology Risk (Backend):** Unauthenticated `POST /uploads` + cross-origin cookie sessions (`django-allauth`) need explicit quarantine prefixes, Turnstile enforcement, magic-byte validation, EXIF/GPS stripping, and same-origin routing to avoid abuse and mobile Safari cookie failures.
3. **Search, Language & CWV Readiness (SEO):** SVG district pins (`<g role="button">`) are uncrawlable, Malayalam hero copy lacks `lang="ml"`, images share 5 placeholder `.webp` illustrations with empty `alt=""`, and global GSAP + 7 Fontsource weights risk missing the `2.5s` 4G LCP target.
4. **Single-Admin Moderation Bottleneck (AI):** Without low-cost, human-in-the-loop triage (transliteration-aware dedup, pHash/blur/OCR/NSFW checks, Manglish-safe spam scoring), a single admin will quickly get overwhelmed by guest photo reviews and reel duplicates.

---

## 1. Backend Architecture Review

### What Is Strong (Keep As-Is)
- **Modular monolith** (`accounts`, `places`, `reviews`, `moderation`, `core`) with `services.py` (writes) and `selectors.py` (reads) — right-sized for 1 developer.
- **Direct-to-R2 signed uploads + Celery resizing** keeps image I/O off Gunicorn workers.
- **Denormalized `avg_rating` and `review_count`** on `Place` + Redis caching for fast public reads.
- **Role-gated moderation** and keeping Django Admin for categories, users, and featured flags saves weeks of UI work.

### Critical Architecture Fixes Needed Before Phase 1

#### 1.1 Resolve the Frontend Integration & Auth Topology
- **Current state:** [next.config.mjs](../naadodi/next.config.mjs) builds a static export (`output: 'export'`), which cannot run dynamic SSR/ISR for newly approved places.
- **Recommended choice:** Keep the existing React/Tailwind/GSAP brand UI, **remove `output: 'export'`**, and deploy **Next.js App Router (SSR + ISR)** calling Django Ninja. Serve both behind **one domain** via Cloudflare/Nginx path routing:
  - `https://naadodi.in/*` → Next.js (SSR/ISR public pages + client forms)
  - `https://naadodi.in/api/v1/*` and `/accounts/*` → Gunicorn/Django Ninja
  - `https://media.naadodi.in/*` → Cloudflare R2 public bucket (resized WebP only)
- **Why same-origin routing matters:** Eliminates CORS preflights and `SameSite=None` third-party cookie rejection on iOS Safari while keeping `django-allauth` `HttpOnly; Secure; SameSite=Lax` session cookies + CSRF airtight.
- **Requirement C1 (Auth round-trip):** Strictly allowlist `next` redirect paths (relative paths starting with `/` and not `//`) to prevent open redirects, and snapshot in-progress form fields to `sessionStorage` before sending the user to Google/email sign-in.

#### 1.2 Hardened Media Upload & Celery Processing Pipeline

`POST /uploads` is marked **Public, rate limited** (needed for guest review photos in R2). Never let unauthenticated clients write directly into a public bucket path.

```mermaid
sequenceDiagram
    participant U as Web UI (Guest or Member)
    participant CF as Cloudflare + Turnstile
    participant API as Django Ninja API
    participant R2Q as R2 (quarantine/ private)
    participant W as Celery Worker
    participant R2P as R2 (public/ via CDN)
    participant DB as PostgreSQL + PostGIS

    U->>CF: POST /api/v1/uploads + Turnstile token + file metadata
    CF->>API: Verify Turnstile (3s timeout, fail-closed)
    API->>DB: Insert PendingUpload (status=quarantined, expires=+24h)
    API-->>U: Presigned POST policy (strict Content-Type, max size, 5m TTL)
    U->>R2Q: Direct upload (JPEG/PNG/WebP/HEIC)
    U->>API: POST /places/{slug}/reviews or /me/submissions (upload_ids + Idempotency-Key)
    API->>DB: Commit record (status=pending_moderation)
    API--)W: transaction.on_commit() enqueue process_upload(upload_id)
    W->>R2Q: Fetch raw bytes (magic-byte check + Pillow/libvips MAX_IMAGE_PIXELS)
    W->>W: Strip ALL EXIF/GPS, check pHash/blur/safety, transcode WebP (400w/800w/1600w)
    W->>R2P: Upload clean WebP variants
    W->>R2Q: Delete raw quarantined object
    W->>DB: Update PendingUpload=ready, invalidate Redis keys
```

- **Important Kerala mobile detail:** Accept **HEIC/HEIF** uploads (`pillow-heif` or `libvips`) because many iPhone photos fail silently on strict JPEG/PNG policies.
- **Celery reliability rules:** Enable `task_acks_late=True`, exponential backoff retries (max 3), idempotent task handlers, a **dead-letter queue (DLQ)** for poison images, and `transaction.on_commit()` before dispatching any task so workers never hit missing rows.
- **Daily Celery Beat cleanup:** Sweep orphaned `quarantine/` objects older than 24 h and purge objects attached to permanently deleted/rejected records.

#### 1.3 Database Schema & Spatial Guardrail Upgrades

Additions to the PRD data model that prevent subtle production bugs:

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Store real high-res Kerala administrative polygons (NOT app/outline.ts SVG!)
ALTER TABLE districts
  ALTER COLUMN boundary TYPE geometry(MultiPolygon, 4326);
CREATE INDEX idx_districts_boundary ON districts USING gist (boundary);

-- Places: globally unique slug, locality, strict status enum, soft delete, updated_at
CREATE TYPE place_status AS ENUM (
  'pending', 'changes_requested', 'approved', 'rejected', 'archived'
);

ALTER TABLE places
  ADD COLUMN locality VARCHAR(120) NOT NULL,
  ADD COLUMN status place_status NOT NULL DEFAULT 'pending',
  ADD COLUMN avg_rating NUMERIC(3,2) NOT NULL DEFAULT 0.00 CHECK (avg_rating BETWEEN 0 AND 5),
  ADD COLUMN review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  ADD COLUMN approved_at TIMESTAMPTZ NULL,
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN deleted_at TIMESTAMPTZ NULL;

CREATE UNIQUE INDEX uq_places_slug ON places (slug) WHERE deleted_at IS NULL;
CREATE INDEX idx_places_discovery ON places (district_id, category_id, status) WHERE deleted_at IS NULL;
CREATE INDEX idx_places_location ON places USING gist (location);
CREATE INDEX idx_places_name_trgm ON places USING gin (name gin_trgm_ops);

-- Uploads tracking (quarantine -> ready -> deleted)
CREATE TABLE pending_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  object_key VARCHAR(255) UNIQUE NOT NULL,
  purpose VARCHAR(20) NOT NULL CHECK (purpose IN ('place', 'review')),
  uploader_id UUID NULL REFERENCES users(id),
  anon_hash CHAR(64) NULL, -- SHA-256(daily_salt + ip_or_cookie)
  status VARCHAR(20) NOT NULL DEFAULT 'quarantined',
  phash CHAR(16) NULL,
  variants_json JSONB NULL,
  risk_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Report dedup (prevents 1 actor hiding a review with 3 clicks)
CREATE TABLE reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  reporter_user_id UUID NULL REFERENCES users(id),
  reporter_fingerprint CHAR(64) NOT NULL, -- salted hash, never raw IP
  reason TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (review_id, reporter_fingerprint)
);

-- Append-only moderation audit log with revision snapshot for C5 (resubmits)
CREATE TABLE moderation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type VARCHAR(20) NOT NULL CHECK (target_type IN ('place', 'review')),
  target_id UUID NOT NULL,
  admin_id UUID NULL REFERENCES users(id),
  action VARCHAR(32) NOT NULL,
  reason TEXT NULL,
  snapshot_json JSONB NULL, -- diffable state on request_changes / approve
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Grant INSERT, SELECT only on moderation_logs to the application DB role.
```

**Spatial & Business-Rule Refinements:**
- **District check (`ST_Covers` + coastal tolerance):** For coastal spots (`Kappil Beach`, `Marari Beach`, `Bekal Fort`), GPS pins near the waterline can fall 50–250 m outside simplified polygons. Use `ST_DWithin(d.boundary::geography, :point::geography, 300)` (or `ST_Covers` with a small coastal buffer) and log borderline pins as an admin flag instead of silently blocking valid beaches.
- **Duplicate check SQL:** Combine `ST_DWithin(location::geography, :pt::geography, 200)` with `similarity(name, :name) >= 0.35`. Note that `pg_trgm` misses cross-script/transliteration variants — see Section 3.
- **Atomic rating updates:** Recompute `avg_rating` and `review_count` inside the write transaction (`SELECT id FROM places WHERE id = %s FOR UPDATE`) strictly over `status = 'published'` reviews so hiding/restoring a review (**A4**) updates cards immediately.
- **Review statuses:** Use `pending_moderation`, `published`, `hidden_auto` (3 distinct reporters), `hidden_admin`, `rejected`.
- **Signed `HelpfulVote` cookie:** Issue an `HttpOnly`, HMAC-signed anonymous visitor ID cookie for guests so vote deduplication cannot be spoofed by changing a client cookie.

#### 1.4 API Contract, Caching & Reliability Hardening
- **Pagination:** Use cursor or bounded `limit` (max `20`, matching speed plan) with stable deterministic tie-breaking (`ORDER BY avg_rating DESC, id DESC`).
- **Idempotency & Error Contract:** Require/accept optional `Idempotency-Key` header on `POST /places/{slug}/reviews`, `POST /me/submissions`, and `POST /admin/submissions/{id}/decision` (critical for retries on flaky 4G). Standardize JSON errors (`code`, `message`, `field_errors`, `request_id`).
- **Cache keys & invalidation:** Use explicit versioned Redis keys (`home:v1`, `district:{slug}:cats:v1`, `place:{slug}:v1`), **never `KEYS *`**. Add a short single-flight lock or jittered TTL (5–15 min ± 60s) to prevent cache stampedes. Pair with CDN headers:
  - Public catalog reads: `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`
  - Authenticated `/me/*` & `/admin/*`: `Cache-Control: private, no-store`
- **Observability & SLOs:** Propagate `X-Correlation-ID` across Next.js → Nginx → Gunicorn → Celery. Emit structured JSON logs and track:
  - Public read `p95 < 300ms` (5xx rate `< 0.5%`)
  - Celery image queue age `< 60s` & DLQ depth `== 0`
  - Turnstile rejection / rate-limit spikes
- **Backups & India region:** Deploy in **Mumbai (`ap-south-1` / `asia-south1`)** or **Bangalore (`blr1`)** for low Kerala RTT. Ship encrypted nightly `pg_dump` + WAL archives to a **separate, versioned R2 bucket**, and run a **tested restore drill before launch** (matching the PRD launch check).
- **Privacy:** Hash IPs with a **daily rotating salt** for rate limiting and report deduplication; never persist raw IP addresses alongside guest reviews.

---

## 2. SEO Strategy & Audit

### Current Prototype Gaps (From Codebase Inspection)

| File | Current Issue | SEO Impact |
| --- | --- | --- |
| [next.config.mjs](../naadodi/next.config.mjs) | `output: 'export'` static SPA | Cannot SSR/ISR newly approved places or dynamic metadata |
| [app/page.tsx](../naadodi/app/page.tsx) | Places open inside `<dialog>` modal; no routes | **Zero indexable place/district/category URLs** |
| [app/trek.tsx](../naadodi/app/trek.tsx) | SVG pins use `<g role="button">` + `onClick` | Googlebot cannot crawl district links from the map |
| [app/layout.tsx](../naadodi/app/layout.tsx) | Static title/desc only; no `canonical`, OG, `robots`, `sitemap`, JSON-LD | Missing social cards, rich results & indexation control |
| [app/layout.tsx](../naadodi/app/layout.tsx) + hero | Malayalam tagline (`ഈ ഞായറാഴ്ച എങ്ങോട്ട്?`) inside `<html lang="en">` untagged | Language ambiguity in search indexing |
| [app/page.tsx](../naadodi/app/page.tsx) | Only 5 reused `.webp` illustrations with `alt=""` | Weak Google Images visibility & zero unique place media |
| [app/layout.tsx](../naadodi/app/layout.tsx) + `trek.tsx` | Global GSAP ScrollTrigger + 7 `@fontsource` weights | Heavy JS/font payload risks failing 4G LCP `< 2.5s` |

### Information Architecture & Pre-GSC Cannibalization Map

> [!IMPORTANT]
> **Pre-GSC Rule:** Because the site has no Search Console history yet, assign **one primary URL owner per query intent** before writing any `<title>` or `<h1>`. The homepage is the #1 silent cannibal if it tries to rank for district or place keywords.

| URL Pattern | Role & Indexation Policy | Distinct Title Formula (50–60 chars) | Primary Intent Owner |
| --- | --- | --- | --- |
| `/` | Branded Hub — **Index** (link out to districts) | `Naadodi — Discover Hidden Places in Kerala` | Brand + Kerala discovery hub |
| `/districts` | 14-District Directory — **Index** | `14 Districts of Kerala Travel Guide \| Naadodi` | Broad district browsing |
| `/districts/{district}` | District Pillar — **Index** | `Places to Visit in {District} \| Naadodi` | District-level discovery |
| `/districts/{district}/{category}` | Filtered Hub — **Index only if ≥ 3 published places** (else `noindex,follow`) | `{Category} in {District} — Local Spots \| Naadodi` | District + category queries |
| `/categories/{category}` *(P1)* | Statewide List — **Index** (only if ≥ 5 places) | `Best {Category} in Kerala — Community Picks \| Naadodi` | Statewide category queries |
| `/places/{place-slug}` | Place Leaf — **Index** (max 3 clicks from `/`) | `{Place}, {District} — Timings, Entry Fee & Tips \| Naadodi` | Place-specific practical intent |
| `/contributors/{slug}` *(P1)* | Profile — **`noindex` until ≥ 3 approved places** | `{Name} — Local Guide in {District} \| Naadodi` | Contributor E-E-A-T entity |
| `/?q=`, `/places?...`, `/me/*`, `/admin/*` | Utility/Faceted — **`noindex,follow`** (+ block `/api/`, `/admin/` in `robots.txt`) | — | Prevent crawl budget waste |

**Deconfliction Rules:**
- **Duplicate names across districts** (e.g., *Meenmutty Falls* in Wayanad vs Thiruvananthapuram): include locality/district in the slug (`meenmutty-falls-banasura`), `<title>`, and `<h1>`.
- **Homepage anchor sections** must link via real `<a href="/districts/{slug}">` and `<a href="/places/{slug}">` tags — never trap navigation inside JS click handlers or `<dialog>` modals.
- **Language hygiene:** Tag inline Malayalam text with `<span lang="ml">...</span>` immediately. When Malayalam pages ship post-launch, split into `/ml/...` subdirectories with **reciprocal `hreflang`** (`en-IN`, `ml-IN`, `x-default`).

### Structured Data (JSON-LD) & Sitemaps
Emit only data **visibly rendered on the page** (never fabricate ratings or hours):
- **`/`**: `WebSite` + `Organization`
- **All inner pages**: `BreadcrumbList` (`Home → District → Category → Place`)
- **`/districts/{slug}` and category hubs**: `ItemList` of published places
- **`/places/{slug}`**: `TouristAttraction` with `geo` (`GeoCoordinates`), `address` (`PostalAddress` with `addressRegion: "Kerala"`, `addressCountry: "IN"`), `publicAccess`, `isAccessibleForFree`, `openingHoursSpecification`, `image` (all resized CDN variants), plus `aggregateRating` **only when `review_count >= 1`** and matching `Review` objects
- **`sitemap.xml`**: Dynamically generated by Next.js from PostgreSQL (`status='approved'` places + districts + qualifying categories with real `lastmod` from `updated_at` / last published review). Submit sitemap index if URLs exceed 5,000.

### Core Web Vitals & Mobile 4G Plan (Kerala Target)
- **LCP `< 2.5s`:** Preload hero image (`fetchPriority="high"`, exact `width`/`height`), serve responsive WebP (`srcset` across `400w/800w/1600w`), lazy-load all below-the-fold cards and **defer Leaflet JS until scroll/tap** (render a lightweight static map preview button first).
- **Fonts & JS (`INP < 200ms`):** Switch to `next/font` with `display: 'swap'`; only load `Noto Sans Malayalam` when Malayalam glyphs appear on the route. Dynamically import GSAP ScrollTrigger (`next/dynamic` / route-scoped) so `/places/[slug]` pages stay ultra-lean on mid-range Android devices.
- **CLS `< 0.1`:** Reserve explicit `aspect-ratio` containers on every card image, map frame, and photo carousel.

### E-E-A-T & AI Search / Featured Snippet Optimization
- Surface **first-hand Experience signals** in SSR HTML: `Visit date`, `Hometown`, `Guest` / `Member` badge, `Practical tips`, `Shared by {public_name}`, and `"Admin-verified · Updated {date}"`.
- Add a concise **"Quick Facts"** table/list near the top of every `/places/{slug}` page (**Timings · Entry Fee · Best Time · Access Rules · Nearest Town · Coordinates**) — ideal for Featured Snippets, People Also Ask, and AI Overview citations.
- Target high-intent Kerala long-tail queries naturally through real fields: `"{place} entry fee"`, `"{place} timings"`, `"best time to visit {place}"`, `"how to reach {place}"`, and monsoon/family suitability notes.

---

## 3. AI / ML Engineering Review

### Respecting v1 Scope
The PRD explicitly marks **"AI trip planning"** out of scope for v1. Do **not** add an LLM chatbot in v1. Instead, apply **zero-bloat, privacy-preserving, human-in-the-loop ML/AI** solely to solve the real v1 risks: **single-admin moderation overload**, **spam/unsafe uploads**, and **duplicate/transliterated place names**.

### v1 Practical AI/ML Assists (Near-\$0 Infra Cost, Runs Inside Existing Celery Worker)

```mermaid
flowchart LR
    Sub["New Place or Photo Review"] --> Strip["Strip EXIF/GPS + Magic Bytes"]
    Strip --> Rules["Deterministic Checks: URLs, phone, profanity, pHash, blur"]
    Rules --> Trans["Transliteration + pg_trgm + 200m PostGIS Dedup"]
    Trans --> Opt["Triggered Risk Model: NSFW/OCR (photos) or EN/ML/Manglish toxicity"]
    Opt --> Score["Assign risk_score + flags[]"]
    Score -->|"Clean text-only review"| Pub["Auto-publish (reversible)"]
    Score -->|"Photos, links, or high risk"| Q["Prioritized Admin Queue (Human decides)"]
    Q --> Feedback["Admin override logged as eval / tuning signal"]
```

1. **Transliteration-Aware Duplicate Detection (Fixes `pg_trgm` Blind Spot):**
   - Kerala place names frequently vary in English spelling (*Vazhachal / Vazhachaal*, *Kakkadampoyil / Kakkadam Poyil*, *Meenmutty / Meenmutti*, *Munroe / Munro*).
   - Add a deterministic phonetic/transliteration normalization column (`name_normalized`) alongside `pg_trgm` + `ST_DWithin(200m)` in v1.
   - *(Optional v1.5)* Compute compact multilingual embeddings (`bge-m3` or `paraphrase-multilingual-MiniLM-L12-v2`) in PostgreSQL `pgvector` for semantic duplicate hints (name + description).
2. **Automated Media & Text Triage (Supports the PRD's Review Decision):**
   - **Zero-GPU photo checks** in Celery: perceptual hash (`pHash`) to flag duplicate/scraped reel screenshots, Laplacian variance blur check, aspect/resolution floor, lightweight OCR to catch watermarked promo banners or phone numbers, and an NSFW/violence classifier (local CPU model or privacy-scrubbed API call only after EXIF stripping).
   - **Text triage**: Rule-based detector first (URLs, WhatsApp/Telegram links, Indian phone regex, spam bursts), escalating ambiguous items to a multilingual spam/toxicity classifier. Always **fail-safe to `pending_moderation`** — never silently delete genuine local stories.
   - **Privacy hard rule:** Never send raw EXIF/GPS, cookies, emails, or user IDs to any third-party AI API.
3. **1-Click Admin Extraction Assist *(v1.5)*:**
   - When a contributor submits free text (*"Open 6am–6pm, ₹20 ticket, slippery in monsoon, families OK"*), run an async structured extractor to propose draft badges (`hours`, `fees`, `best_time`, `access_notes`) shown side-by-side inside the admin review screen. Zero hallucination risk because **nothing publishes without admin approval**.

### AI Ethics, Fairness & Evaluation Guardrails (Kerala-Specific)
- **Critical Bias Risk — Manglish & Malayalam False Positives:** Standard English toxicity models systematically misclassify Malayalam script and Romanized Malayalam (*Manglish*), plus harmless place names or rural expressions.
  - Build a **200–300 item golden eval set** spanning English, Malayalam (`ml`), and Manglish across **all 14 districts** (not skewed toward Kochi/TVM).
  - Track **false-positive rate per script/language**, **precision/recall on spam**, **admin override rate** (admin approves an AI-flagged item = hard negative), and **district balance**.
- **Anti-Popularity Bias in Ranking:** Note that [trips.ts](../naadodi/app/trips.ts) uses simple static tag weights (`3 * mood + group`). As `avg_rating` and `review_count` grow, avoid pure popularity sorting that starves quieter districts (Pathanamthitta, Kollam, Kasaragod); apply Bayesian rating smoothing (shrinkage toward global mean for low `review_count`) and district/category diversity caps on the homepage.

### Phase 2 AI Roadmap (Only After ~500+ Approved Places & Real Reviews)
- **Hybrid Retrieval Search:** Combine `pg_trgm` BM25-style lexical search + `pgvector` embeddings + hard PostGIS radius filter (`"quiet misty waterfall within 2h of Kozhikode with parking"`).
- **Grounded "Know Before You Go" Summaries (RAG):** Summarize verified published reviews **with inline review-ID citations** and strict `"not enough recent visitor reports"` abstention — never invent fees, hours, or safety status.
- **Seasonal & Monsoon Safety Alerts:** Combine recent visitor reports (e.g., *"water level high"*, *"landslide closure"*) + IMD/district weather flags to surface caution banners on waterfalls and hill trails.
- **Target Metrics:** Moderation triage cuts admin review time by ≥ 40%; `p95` search latency `< 100ms` (hybrid SQL/pgvector); `< 5%` false-positive rate across English, Malayalam, and Manglish; zero unstripped PII sent externally.

---

## 4. Unified Action Plan (Aligned with PRD Phases)

| Phase | Backend | SEO | AI / Data |
| --- | --- | --- | --- |
| **Phase 1 (Setup)** | Remove `output: 'export'`; same-origin routing; PostGIS + `pg_trgm` + hardened DDL (`pending_uploads`, `moderation_logs`, `reports` uniqueness) | Define URL slugs, `robots.txt`, dynamic `sitemap.xml`, `metadataBase`, `lang="ml"` tagging | Add `name_normalized` phonetic helper + 200-sample EN/ML/Manglish eval sheet |
| **Phase 2 (Discovery)** | Cached `/home`, `/districts`, `/places` APIs with `s-maxage` + versioned Redis keys | Real SSR/ISR routes (`/districts/[slug]`, `/places/[slug]`), crawlable `<a href>` SVG map, JSON-LD (`TouristAttraction`, `BreadcrumbList`), lazy Leaflet + `next/font` | Bayesian rating smoothing for fair card ranking |
| **Phase 3 (Submissions & Admin)** | Turnstile-gated presigned R2 `quarantine/` uploads, HEIC support, Celery EXIF-strip + 3 WebP widths + DLQ, `ST_DWithin` coastal tolerance | Auto-revalidate ISR path on approve (`revalidatePath`) + update sitemap `lastmod` | Transliteration + 200 m dedup hint; pHash/blur/OCR/NSFW triage flags in admin queue |
| **Phase 4 (Reviews & Community)** | Idempotency keys, signed `HelpfulVote` cookie, 3-distinct-reporter auto-hide, atomic `avg_rating` lock | Render guest/member reviews + Quick Facts table in SSR HTML for E-E-A-T & snippets | Auto-publish clean text reviews; hold photos/links/flagged text; log admin overrides |
| **Phase 5 (Launch Hardening)** | Structured logs + `X-Correlation-ID`, load test (`p95 < 300ms`), separate R2 backups + restore drill | Lighthouse Mobile 4G check (LCP `< 2.5s`, INP `< 200ms`, CLS `< 0.1`), Rich Results Test, GSC submit | Verify zero PII in AI calls; review false-positive parity across scripts |
| **Phase 2+ (Post-Launch)** | Read replica if needed; horizontal Gunicorn/Celery scaling | `/ml/...` subdirectories + reciprocal `hreflang`; statewide `/categories/{slug}` hubs | `pgvector` hybrid search, cited RAG summaries, monsoon safety alerts |
