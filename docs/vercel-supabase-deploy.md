# Naadodi — \$0/Month Launch Guide (Option 1: Vercel + Supabase + R2)

**Branch:** `development` (`Travel-Project/naadodi`). Includes the `get_place_coords` RPC and `/submit` Leaflet pin picker. The Django `backend/` folder remains untouched in the repo as a future scale-up reference.

---

## 1. Create Free Accounts (Total: \$0/month)

1. **Supabase Free** (Postgres + PostGIS + `pg_trgm` + Google/Email Auth)
   - Create a project in **Mumbai (`ap-south-1`)** or Singapore (`ap-southeast-1`).
   - Open **SQL Editor → New query**, paste [schema.sql](../naadodi/supabase/schema.sql), and click **Run**.
   - From **Settings → API**, copy:
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     - `SUPABASE_SERVICE_ROLE_KEY` *(server-only secret — never expose to client!)*
   - *(For Google Sign-in)*: **Authentication → Providers → Google** → paste your Google Cloud OAuth Client ID & Secret, and set the callback URL Supabase displays.
   - *(To make yourself Admin)*: sign in once on `/me`, then in Supabase **Table Editor → `profiles`**, change your row's `role` from `member` to `admin`.

2. **Cloudflare R2 Free** (10 GB storage, \$0 egress)
   - Create bucket `naadodi-media`.
   - Connect a custom domain (e.g., `media.naadodi.in`) or enable the R2 public dev URL for testing.
   - Configure **CORS** on `naadodi-media` allowing `PUT` from `https://<your-vercel-domain>` and `http://localhost:3000`.
   - Create an R2 API token (Object Read & Write scoped to `naadodi-media`).

3. **Cloudflare Turnstile** (free spam protection)
   - Create a widget for your Vercel/custom domain → copy `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.

4. *(Optional)* **Upstash Redis Free** (shared rate limits across Vercel regions)
   - Create a free database in Mumbai (`ap-south-1`) → copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.

---

## 2. Deploy `naadodi/` to Vercel (\$0 Hobby Plan)

1. Push your local commits to GitHub:
   ```bash
   git push origin main
   ```
2. On [Vercel](https://vercel.com), click **Add New → Project**, import `hausy-system/Travel-Project`, and set **Root Directory** to `naadodi`.
3. Add these **Environment Variables** in Vercel (matching [naadodi/.env.example](../naadodi/.env.example)):

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://<your-domain-or-vercel-app>` |
| `NEXT_PUBLIC_API_MODE` | `live` *(or `demo` before keys are ready)* |
| `NEXT_PUBLIC_API_URL` | *(leave empty — same-origin `/api/v1/*`)* |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key |
| `R2_ENDPOINT_URL` | `https://<account-id>.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID` | R2 token access key |
| `R2_SECRET_ACCESS_KEY` | R2 token secret key |
| `R2_BUCKET` | `naadodi-media` |
| `R2_PUBLIC_BASE_URL` | `https://media.naadodi.in` (or R2 public URL) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Turnstile site key |
| `TURNSTILE_SECRET_KEY` | Turnstile secret key |
| `IP_HASH_SALT` | Random 32-byte hex (`openssl rand -hex 32`) |
| `VISITOR_COOKIE_SECRET` | Random 32-byte hex |
| `REVALIDATE_SECRET` | Random 32-byte hex |
| `UPSTASH_REDIS_REST_URL` | *(optional)* |
| `UPSTASH_REDIS_REST_TOKEN` | *(optional)* |

4. Click **Deploy**. Check:
   - `https://<your-site>/api/v1/health` → `{"status":"ok","mode":"supabase"}`
   - `https://<your-site>/robots.txt` and `https://<your-site>/sitemap.xml`
   - `https://<your-site>/me` (sign in with Google)
   - `https://<your-site>/admin` (approve/reject pending submissions)

---

## 3. Keep in Mind on Free Tiers
- **Vercel Hobby** is for personal / non-commercial projects.
- **Supabase Free** pauses after 7 days with zero activity (easy one-click wake-up, or stays awake once visited regularly).
- **Turnstile widget in UI:** Before enforcing `TURNSTILE_SECRET_KEY` for guests, add the visible Turnstile widget token to the guest review & photo forms (otherwise `POST /api/v1/places/[slug]/reviews` returns `403 Verification failed` for unauthenticated guests in production — which is intentional fail-closed security!).
