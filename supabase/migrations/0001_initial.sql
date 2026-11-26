-- KAVIS Partners secure CMS foundation for a NEW Supabase project.
-- Apply to a test project first. This migration intentionally keeps private settings
-- separate from publicly-readable site content. It does NOT create an Auth user.


-- Updated-at helper
create or replace function public.kavis_set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end; $$;


-- Admin helper: assign app_metadata.role='kavis_admin' only using trusted server-side admin tooling.
create or replace function public.is_kavis_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'kavis_admin', false);
$$;
revoke all on function public.is_kavis_admin() from public;
grant execute on function public.is_kavis_admin() to anon, authenticated;

-- Public-facing website configuration ONLY. Do not put admin/security settings here.
create table if not exists public.site_settings (
  id text primary key default 'main' check (id = 'main'),
  public_content jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
-- Private server configuration, recipient email, and other operational settings.
create table if not exists public.private_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.site_settings (id, public_content) values ('main', '{}'::jsonb)
on conflict (id) do nothing;

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(), title text not null, slug text unique,
  description text not null default '', details text[] not null default '{}', image_path text,
  published boolean not null default false, sort_order integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.governance_profiles (
  id uuid primary key default gen_random_uuid(), group_type text not null check (group_type in ('board','management')),
  full_name text not null, title text not null, biography text not null default '', photo_path text,
  published boolean not null default false, sort_order integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(), name text not null, description text not null default '',
  logo_path text, website_url text, published boolean not null default false, sort_order integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(), name text not null, description text not null default '',
  logo_path text, website_url text, published boolean not null default false, sort_order integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.gallery_items (
  id uuid primary key default gen_random_uuid(), title text not null, caption text not null default '',
  category text not null default '', image_path text not null, published boolean not null default false,
  sort_order integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.careers (
  id uuid primary key default gen_random_uuid(), title text not null, location text not null default '',
  employment_type text not null default '', description text not null default '', application_email text,
  closing_date date, published boolean not null default false, sort_order integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(), name text not null, email text not null,
  organization text, subject text, message text not null,
  created_at timestamptz not null default now(), read_at timestamptz
);

-- Enable RLS on every table.
alter table public.site_settings enable row level security;
alter table public.private_settings enable row level security;
alter table public.services enable row level security;
alter table public.governance_profiles enable row level security;
alter table public.clients enable row level security;
alter table public.partners enable row level security;
alter table public.gallery_items enable row level security;
alter table public.careers enable row level security;
alter table public.contact_messages enable row level security;

-- Remove previous named policies on reruns of this file (policy names are scoped to tables).
drop policy if exists "Public reads site settings" on public.site_settings;
drop policy if exists "Admins manage site settings" on public.site_settings;
drop policy if exists "Admins manage private settings" on public.private_settings;
drop policy if exists "Public reads published services" on public.services;
drop policy if exists "Admins manage services" on public.services;
drop policy if exists "Public reads published profiles" on public.governance_profiles;
drop policy if exists "Admins manage governance profiles" on public.governance_profiles;
drop policy if exists "Public reads published clients" on public.clients;
drop policy if exists "Admins manage clients" on public.clients;
drop policy if exists "Public reads published partners" on public.partners;
drop policy if exists "Admins manage partners" on public.partners;
drop policy if exists "Public reads published gallery" on public.gallery_items;
drop policy if exists "Admins manage gallery" on public.gallery_items;
drop policy if exists "Public reads published careers" on public.careers;
drop policy if exists "Admins manage careers" on public.careers;
drop policy if exists "Admins manage contact messages" on public.contact_messages;

-- Grant only required privileges. RLS policies provide row-level restrictions.
revoke all on public.private_settings from anon, authenticated;
grant select, insert, update, delete on public.private_settings to authenticated;
revoke all on public.contact_messages from anon, authenticated;
grant select on public.site_settings, public.services, public.governance_profiles, public.clients, public.partners, public.gallery_items, public.careers to anon, authenticated;
grant insert, update, delete on public.site_settings, public.services, public.governance_profiles, public.clients, public.partners, public.gallery_items, public.careers to authenticated;
grant select, update, delete on public.contact_messages to authenticated;

-- Public can read only the single public settings row. Private values are never stored here.
create policy "Public reads site settings" on public.site_settings for select to anon, authenticated using (id = 'main');
create policy "Admins manage site settings" on public.site_settings for all to authenticated using (public.is_kavis_admin()) with check (public.is_kavis_admin());
create policy "Admins manage private settings" on public.private_settings for all to authenticated using (public.is_kavis_admin()) with check (public.is_kavis_admin());
create policy "Public reads published services" on public.services for select to anon, authenticated using (published = true);
create policy "Admins manage services" on public.services for all to authenticated using (public.is_kavis_admin()) with check (public.is_kavis_admin());
create policy "Public reads published profiles" on public.governance_profiles for select to anon, authenticated using (published = true);
create policy "Admins manage governance profiles" on public.governance_profiles for all to authenticated using (public.is_kavis_admin()) with check (public.is_kavis_admin());
create policy "Public reads published clients" on public.clients for select to anon, authenticated using (published = true);
create policy "Admins manage clients" on public.clients for all to authenticated using (public.is_kavis_admin()) with check (public.is_kavis_admin());
create policy "Public reads published partners" on public.partners for select to anon, authenticated using (published = true);
create policy "Admins manage partners" on public.partners for all to authenticated using (public.is_kavis_admin()) with check (public.is_kavis_admin());
create policy "Public reads published gallery" on public.gallery_items for select to anon, authenticated using (published = true);
create policy "Admins manage gallery" on public.gallery_items for all to authenticated using (public.is_kavis_admin()) with check (public.is_kavis_admin());
create policy "Public reads published careers" on public.careers for select to anon, authenticated using (published = true);
create policy "Admins manage careers" on public.careers for all to authenticated using (public.is_kavis_admin()) with check (public.is_kavis_admin());
create policy "Admins manage contact messages" on public.contact_messages for all to authenticated using (public.is_kavis_admin()) with check (public.is_kavis_admin());

-- Keep public contact submission closed: only a validated server/Edge Function using service role
-- may insert. Do NOT grant anon insert or expose service-role credentials in frontend code.

-- updated_at triggers
 drop trigger if exists set_site_settings_updated_at on public.site_settings;
create trigger set_site_settings_updated_at before update on public.site_settings for each row execute function public.kavis_set_updated_at();
drop trigger if exists set_private_settings_updated_at on public.private_settings;
create trigger set_private_settings_updated_at before update on public.private_settings for each row execute function public.kavis_set_updated_at();
drop trigger if exists set_services_updated_at on public.services;
create trigger set_services_updated_at before update on public.services for each row execute function public.kavis_set_updated_at();
drop trigger if exists set_governance_updated_at on public.governance_profiles;
create trigger set_governance_updated_at before update on public.governance_profiles for each row execute function public.kavis_set_updated_at();
drop trigger if exists set_clients_updated_at on public.clients;
create trigger set_clients_updated_at before update on public.clients for each row execute function public.kavis_set_updated_at();
drop trigger if exists set_partners_updated_at on public.partners;
create trigger set_partners_updated_at before update on public.partners for each row execute function public.kavis_set_updated_at();
drop trigger if exists set_careers_updated_at on public.careers;
create trigger set_careers_updated_at before update on public.careers for each row execute function public.kavis_set_updated_at();

-- Create a public assets bucket. Uploaded files are constrained to media MIME types and 50 MiB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kavis-public-assets', 'kavis-public-assets', true, 52428800,
  array['image/jpeg','image/png','image/webp','image/svg+xml','video/mp4','video/webm'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "Public reads KAVIS public assets" on storage.objects;
drop policy if exists "KAVIS admins upload assets" on storage.objects;
drop policy if exists "KAVIS admins update assets" on storage.objects;
drop policy if exists "KAVIS admins delete assets" on storage.objects;
create policy "Public reads KAVIS public assets" on storage.objects for select to anon, authenticated using (bucket_id = 'kavis-public-assets');
create policy "KAVIS admins upload assets" on storage.objects for insert to authenticated with check (bucket_id = 'kavis-public-assets' and public.is_kavis_admin());
create policy "KAVIS admins update assets" on storage.objects for update to authenticated using (bucket_id = 'kavis-public-assets' and public.is_kavis_admin()) with check (bucket_id = 'kavis-public-assets' and public.is_kavis_admin());
create policy "KAVIS admins delete assets" on storage.objects for delete to authenticated using (bucket_id = 'kavis-public-assets' and public.is_kavis_admin());

-- No admin Auth user is created by SQL. Create it in Supabase Auth, then assign the role
-- only from a trusted server-side process. Never set app_metadata from the client.
