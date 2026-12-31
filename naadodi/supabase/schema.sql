-- Naadodi (Kerala Travel Discovery) — Option 1: Supabase Free (Postgres + PostGIS + pg_trgm + RLS)
-- Run this once in the Supabase SQL Editor (Dashboard -> SQL Editor -> New query).

create extension if not exists postgis;
create extension if not exists pg_trgm;
create extension if not exists pgcrypto;

-- 1. Districts (load authoritative 14 Kerala district polygons into boundary)
create table if not exists public.districts (
  id bigserial primary key,
  name varchar(60) not null unique,
  slug varchar(60) not null unique,
  boundary geometry(MultiPolygon, 4326)
);
create index if not exists idx_districts_boundary on public.districts using gist (boundary);

-- 2. Categories
create table if not exists public.categories (
  id bigserial primary key,
  name varchar(60) not null unique,
  slug varchar(60) not null unique,
  icon varchar(40) not null default '',
  is_active boolean not null default true
);

-- 3. Profiles (extends auth.users from Supabase Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  public_name varchar(60) not null,
  photo_url text not null default '',
  home_district_id bigint references public.districts(id) on delete set null,
  role varchar(16) not null default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- 4. Places
create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  name varchar(120) not null,
  name_normalized varchar(120) not null,
  slug varchar(140) not null unique,
  district_id bigint not null references public.districts(id) on delete restrict,
  category_id bigint not null references public.categories(id) on delete restrict,
  contributor_id uuid not null references public.profiles(id) on delete restrict,
  locality varchar(120) not null,
  location geography(Point, 4326) not null,
  description text not null check (char_length(description) <= 2000),
  directions text not null default '',
  hours varchar(160) not null default '',
  fees varchar(160) not null default '',
  best_time varchar(160) not null default '',
  access_notes text not null default '',
  status varchar(24) not null default 'pending'
    check (status in ('pending', 'changes_requested', 'approved', 'rejected', 'archived')),
  is_featured boolean not null default false,
  avg_rating numeric(3,2) not null default 0.00 check (avg_rating between 0 and 5),
  review_count integer not null default 0 check (review_count >= 0),
  idempotency_key varchar(80) not null default '',
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_places_discovery
  on public.places (district_id, category_id, status) where deleted_at is null;
create index if not exists idx_places_location on public.places using gist (location);
create index if not exists idx_places_name_trgm on public.places using gin (name gin_trgm_ops);
create index if not exists idx_places_name_norm on public.places (name_normalized);
create unique index if not exists uq_places_contributor_idem
  on public.places (contributor_id, idempotency_key) where idempotency_key <> '';

create table if not exists public.place_photos (
  id bigserial primary key,
  place_id uuid not null references public.places(id) on delete cascade,
  public_url text not null,
  sort_order smallint not null default 0,
  is_published boolean not null default false
);

-- 5. Pending uploads (quarantine tracking before linking to place/review)
create table if not exists public.pending_uploads (
  id uuid primary key default gen_random_uuid(),
  object_key varchar(255) not null unique,
  public_url text not null default '',
  purpose varchar(20) not null check (purpose in ('place', 'review')),
  uploader_id uuid references public.profiles(id) on delete set null,
  anon_hash char(64) not null default '',
  status varchar(20) not null default 'quarantined'
    check (status in ('quarantined', 'ready', 'rejected')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- 6. Reviews, photos, helpful votes & distinct-reporter reports
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  display_name varchar(60) not null,
  hometown varchar(80) not null,
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(body) <= 1500),
  tips varchar(400) not null default '',
  visit_date date,
  status varchar(24) not null default 'published'
    check (status in ('pending_moderation', 'published', 'hidden_auto', 'hidden_admin', 'rejected')),
  risk_score numeric(3,2) not null default 0,
  risk_flags jsonb not null default '[]'::jsonb,
  idempotency_key varchar(80) not null default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_reviews_place_status
  on public.reviews (place_id, status, created_at desc);
create unique index if not exists uq_reviews_place_idem
  on public.reviews (place_id, idempotency_key) where idempotency_key <> '';

create table if not exists public.review_photos (
  id bigserial primary key,
  review_id uuid not null references public.reviews(id) on delete cascade,
  public_url text not null,
  is_published boolean not null default false
);

create table if not exists public.saved_places (
  user_id uuid not null references public.profiles(id) on delete cascade,
  place_id uuid not null references public.places(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, place_id)
);

create table if not exists public.helpful_votes (
  id bigserial primary key,
  review_id uuid not null references public.reviews(id) on delete cascade,
  voter_fingerprint char(64) not null,
  created_at timestamptz not null default now(),
  unique (review_id, voter_fingerprint)
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews(id) on delete cascade,
  reporter_user_id uuid references public.profiles(id) on delete set null,
  reporter_fingerprint char(64) not null,
  reason text not null check (char_length(reason) <= 500),
  status varchar(16) not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (review_id, reporter_fingerprint)
);

-- 7. Append-only moderation audit log
create table if not exists public.moderation_logs (
  id uuid primary key default gen_random_uuid(),
  target_type varchar(16) not null check (target_type in ('place', 'review')),
  target_id uuid not null,
  admin_id uuid references public.profiles(id) on delete set null,
  action varchar(32) not null,
  reason text not null default '',
  snapshot_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_modlog_target
  on public.moderation_logs (target_type, target_id, created_at desc);

-- 8. Spatial & atomic helper RPCs (called from Next.js server routes)
create or replace function public.is_point_in_district(
  p_lng double precision,
  p_lat double precision,
  p_district_id bigint,
  p_buffer_meters double precision default 300
)
returns boolean
language sql
stable
as $$
  select case
    when d.boundary is null then true -- Fallback until GeoJSON boundaries are loaded
    when st_covers(d.boundary, st_setsrid(st_makepoint(p_lng, p_lat), 4326)) then true
    else st_dwithin(
      d.boundary::geography,
      st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
      p_buffer_meters
    )
  end
  from public.districts d
  where d.id = p_district_id;
$$;

create or replace function public.find_possible_duplicates(
  p_name text,
  p_name_norm text,
  p_lng double precision,
  p_lat double precision,
  p_exclude_id uuid default null,
  p_radius_meters double precision default 200
)
returns table (
  id uuid,
  name varchar,
  slug varchar,
  district_name varchar,
  status varchar,
  similarity real
)
language sql
stable
as $$
  select
    p.id,
    p.name,
    p.slug,
    d.name as district_name,
    p.status,
    similarity(p.name, p_name) as similarity
  from public.places p
  join public.districts d on d.id = p.district_id
  where p.deleted_at is null
    and p.status <> 'rejected'
    and (p_exclude_id is null or p.id <> p_exclude_id)
    and st_dwithin(
      p.location,
      st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
      p_radius_meters
    )
    and (similarity(p.name, p_name) >= 0.35 or p.name_normalized = p_name_norm)
  order by similarity desc
  limit 5;
$$;

create or replace function public.recompute_place_rating(p_place_id uuid)
returns void
language plpgsql
security definer
as $$
declare
  v_avg numeric(3,2);
  v_cnt integer;
begin
  perform 1 from public.places where id = p_place_id for update;
  select coalesce(round(avg(rating)::numeric, 2), 0.00), count(*)::integer
    into v_avg, v_cnt
    from public.reviews
   where place_id = p_place_id and status = 'published';

  update public.places
     set avg_rating = v_avg,
         review_count = v_cnt,
         updated_at = now()
   where id = p_place_id;
end;
$$;

create or replace function public.get_place_coords(p_slug text)
returns table (lat double precision, lng double precision)
language sql
stable
as $$
  select
    st_y(p.location::geometry) as lat,
    st_x(p.location::geometry) as lng
  from public.places p
  where p.slug = p_slug
    and p.status = 'approved'
    and p.deleted_at is null
  limit 1;
$$;

create or replace function public.get_top_contributors(p_limit integer default 10)
returns table (
  id uuid,
  public_name varchar,
  home_district varchar,
  approved_count bigint
)
language sql
stable
as $$
  select
    pr.id,
    pr.public_name,
    d.name as home_district,
    count(p.id) as approved_count
  from public.places p
  join public.profiles pr on pr.id = p.contributor_id
  left join public.districts d on d.id = pr.home_district_id
  where p.status = 'approved' and p.deleted_at is null
  group by pr.id, pr.public_name, d.name
  order by approved_count desc, pr.public_name asc
  limit greatest(1, least(p_limit, 50));
$$;

create or replace function public.get_pending_submissions_with_coords(p_limit integer default 50)
returns table (
  id uuid,
  name varchar,
  name_normalized varchar,
  slug varchar,
  locality varchar,
  description text,
  district_name varchar,
  category_name varchar,
  contributor_name varchar,
  lat double precision,
  lng double precision,
  created_at timestamptz
)
language sql
stable
security definer
as $$
  select
    p.id,
    p.name,
    p.name_normalized,
    p.slug,
    p.locality,
    p.description,
    d.name as district_name,
    c.name as category_name,
    pr.public_name as contributor_name,
    st_y(p.location::geometry) as lat,
    st_x(p.location::geometry) as lng,
    p.created_at
  from public.places p
  join public.districts d on d.id = p.district_id
  join public.categories c on c.id = p.category_id
  join public.profiles pr on pr.id = p.contributor_id
  where p.status = 'pending' and p.deleted_at is null
  order by p.created_at asc, p.id asc
  limit greatest(1, least(p_limit, 100));
$$;

-- 9. Row-Level Security (RLS)
alter table public.districts enable row level security;
alter table public.categories enable row level security;
alter table public.profiles enable row level security;
alter table public.places enable row level security;
alter table public.place_photos enable row level security;
alter table public.reviews enable row level security;
alter table public.review_photos enable row level security;
alter table public.saved_places enable row level security;
alter table public.helpful_votes enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_logs enable row level security;
alter table public.pending_uploads enable row level security;

create policy "public_read_districts" on public.districts for select using (true);
create policy "public_read_categories" on public.categories for select using (is_active = true);
create policy "public_read_profiles" on public.profiles for select using (true);
create policy "self_update_profile" on public.profiles for update using (auth.uid() = id);

create policy "public_read_approved_places" on public.places for select
  using ((status = 'approved' and deleted_at is null) or contributor_id = auth.uid() or public.is_admin());
create policy "member_insert_place" on public.places for insert
  with check (contributor_id = auth.uid() and status = 'pending');
create policy "owner_edit_changes_requested" on public.places for update
  using ((contributor_id = auth.uid() and status = 'changes_requested') or public.is_admin());

create policy "public_read_place_photos" on public.place_photos for select
  using (is_published = true or public.is_admin());
create policy "public_read_published_reviews" on public.reviews for select
  using (status = 'published' or public.is_admin());
create policy "public_read_review_photos" on public.review_photos for select
  using (is_published = true or public.is_admin());

create policy "member_manage_saved" on public.saved_places for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "admin_read_modlogs" on public.moderation_logs for select
  using (public.is_admin());

-- 10. Starter seed (14 canonical Kerala districts + 5 starter categories)
insert into public.districts (name, slug) values
  ('Alappuzha', 'alappuzha'),
  ('Ernakulam', 'ernakulam'),
  ('Idukki', 'idukki'),
  ('Kannur', 'kannur'),
  ('Kasaragod', 'kasaragod'),
  ('Kollam', 'kollam'),
  ('Kottayam', 'kottayam'),
  ('Kozhikode', 'kozhikode'),
  ('Malappuram', 'malappuram'),
  ('Palakkad', 'palakkad'),
  ('Pathanamthitta', 'pathanamthitta'),
  ('Thiruvananthapuram', 'thiruvananthapuram'),
  ('Thrissur', 'thrissur'),
  ('Wayanad', 'wayanad')
on conflict (slug) do nothing;

insert into public.categories (name, slug, icon, is_active) values
  ('Hills', 'hills', 'mountain', true),
  ('Beaches', 'beaches', 'waves', true),
  ('Waterfalls', 'waterfalls', 'droplets', true),
  ('Heritage', 'heritage', 'landmark', true),
  ('Backwaters', 'backwaters', 'sailboat', true)
on conflict (slug) do nothing;
