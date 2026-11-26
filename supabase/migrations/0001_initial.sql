-- KAVIS Partners: complete initial Supabase schema + security policies.
-- Apply ONLY to a new/test Supabase project (or after backing up existing data).
-- This does not create an Auth user or set any password. Create the admin user
-- through Supabase Auth Dashboard, using the configured initial email below.
-- Credential changes should require re-authentication and Supabase Auth email
-- confirmation (enable confirmation for email changes; preferably both addresses).

begin;


-- Initial administrator email allowlist (single-admin deployment).
create table if not exists public.kavis_admin_config (
  id boolean primary key default true check (id = true),
  admin_email text not null,
  updated_at timestamptz not null default now(),
  constraint kavis_admin_email_format check (admin_email = lower(admin_email) and admin_email like '%@%')
);
insert into public.kavis_admin_config (id, admin_email)
values (true, 'sanojemuval@gmail.com')
on conflict (id) do nothing;

alter table public.kavis_admin_config enable row level security;
revoke all on public.kavis_admin_config from anon, authenticated;

-- Admin role is granted only when the Auth user email matches the trusted config.
-- This trigger cannot be invoked as an authenticated client to elevate privileges.
create or replace function public.kavis_sync_admin_role()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare configured_email text;
  metadata jsonb;
begin
  select admin_email into configured_email from public.kavis_admin_config where id = true;
  metadata := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  if lower(coalesce(new.email, '')) = configured_email then
    metadata := metadata || jsonb_build_object('role', 'kavis_admin');
  else
    metadata := metadata - 'role';
  end if;
  new.raw_app_meta_data := metadata;
  return new;
end;
$$;
revoke all on function public.kavis_sync_admin_role() from public, anon, authenticated;
drop trigger if exists kavis_sync_admin_role on auth.users;
create trigger kavis_sync_admin_role
before insert or update of email on auth.users
for each row execute function public.kavis_sync_admin_role();

-- Re-apply role to the Auth user when the allowlisted email changes through trusted tooling.
create or replace function public.kavis_apply_admin_role_from_config()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'kavis_admin')
   where lower(coalesce(email, '')) = new.admin_email;
  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'role'
   where lower(coalesce(email, '')) <> new.admin_email
     and coalesce(raw_app_meta_data ->> 'role', '') = 'kavis_admin';
  return new;
end;
$$;
revoke all on function public.kavis_apply_admin_role_from_config() from public, anon, authenticated;
drop trigger if exists kavis_apply_admin_role_from_config on public.kavis_admin_config;
create trigger kavis_apply_admin_role_from_config
after update of admin_email on public.kavis_admin_config
for each row execute function public.kavis_apply_admin_role_from_config();

-- Updated-at helper.
create or replace function public.kavis_set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end; $$;


-- Admin check reads trusted app_metadata.role claim.
create or replace function public.is_kavis_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'kavis_admin', false);
$$;
revoke all on function public.is_kavis_admin() from public;
grant execute on function public.is_kavis_admin() to anon, authenticated;

-- Public-facing configuration only. Never store credentials or private settings here.
create table if not exists public.site_settings (
  id text primary key default 'main' check (id = 'main'),
  public_content jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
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

-- Security audit events (no secrets or password values are stored).
create table if not exists public.admin_security_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in ('email_change_requested','email_change_confirmed','password_change_requested','password_change_confirmed','password_reset_requested','mfa_enabled','mfa_disabled','session_revoked')),
  actor_user_id uuid references auth.users(id) on delete set null,
  event_details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Enable RLS.
alter table public.site_settings enable row level security;
alter table public.private_settings enable row level security;
alter table public.services enable row level security;
alter table public.governance_profiles enable row level security;
alter table public.clients enable row level security;
alter table public.partners enable row level security;
alter table public.gallery_items enable row level security;
alter table public.careers enable row level security;
alter table public.contact_messages enable row level security;
alter table public.admin_security_events enable row level security;

-- Remove named policies to make the migration rerunnable in a controlled project.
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
drop policy if exists "Admin reads security events" on public.admin_security_events;
drop policy if exists "Admin inserts own security events" on public.admin_security_events;

-- Grants.
revoke all on public.private_settings from anon, authenticated;
grant select, insert, update, delete on public.private_settings to authenticated;
revoke all on public.contact_messages from anon, authenticated;
grant select on public.site_settings, public.services, public.governance_profiles, public.clients, public.partners, public.gallery_items, public.careers to anon, authenticated;
grant insert, update, delete on public.site_settings, public.services, public.governance_profiles, public.clients, public.partners, public.gallery_items, public.careers to authenticated;
grant select, update, delete on public.contact_messages to authenticated;
revoke all on public.admin_security_events from anon, authenticated;
grant select, insert on public.admin_security_events to authenticated;

-- Policies: public may read only public rows; admin claims required for writes.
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
create policy "Admin reads security events" on public.admin_security_events for select to authenticated using (public.is_kavis_admin());
create policy "Admin inserts own security events" on public.admin_security_events for insert to authenticated with check (public.is_kavis_admin() and actor_user_id = auth.uid());

-- Public contact form insert remains intentionally blocked. Use a validated server/Edge Function
-- with rate limiting, spam protection, and service-role key kept server-side only.

-- updated_at triggers.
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
drop trigger if exists set_gallery_updated_at on public.gallery_items;
create trigger set_gallery_updated_at before update on public.gallery_items for each row execute function public.kavis_set_updated_at();
drop trigger if exists set_careers_updated_at on public.careers;
create trigger set_careers_updated_at before update on public.careers for each row execute function public.kavis_set_updated_at();

-- Storage bucket for public media assets; private credentials must never be uploaded here.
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

commit;


-- IMPORTANT AFTER APPLYING:
-- 1) Create the admin user via Supabase Authentication (email: sanojemuval@gmail.com).
-- 2) The auth.users trigger assigns app_metadata.role=kavis_admin to that email.
-- 3) Password must be set in Supabase Auth (or its invite flow), not SQL.
-- 4) Configure Auth email confirmations: require confirmations for email changes
--    (enable confirmations for BOTH current and new email when the project setting allows).
-- 5) Use Supabase Auth reauthentication before password updates; email-first verification
--    should be implemented in the application flow. This SQL does not send emails itself.
-- 6) When changing the administrator email, update kavis_admin_config.admin_email
--    only after the old/current address verification and Supabase's new-address
--    confirmation have completed. Perform that allowlist update using trusted
--    admin/server-side tooling; never expose SQL admin access to the browser.
