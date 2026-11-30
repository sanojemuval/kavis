-- Anonymous, privacy-minimal daily visitor analytics for the KAVIS website.
-- Apply after migrations 0001 through 0005. No IP address, name, email, or fingerprint is stored.
create table if not exists public.kavis_daily_visitors (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null,
  visit_date date not null default (now() at time zone 'Africa/Kigali')::date,
  page_path text not null default '/',
  created_at timestamptz not null default now(),
  constraint kavis_daily_visitors_unique_visit unique (visitor_id, visit_date, page_path)
);
alter table public.kavis_daily_visitors enable row level security;
revoke all on public.kavis_daily_visitors from anon, authenticated;
grant select, delete on public.kavis_daily_visitors to authenticated;
drop policy if exists "KAVIS admins read visitor analytics" on public.kavis_daily_visitors;
drop policy if exists "KAVIS admins delete visitor analytics" on public.kavis_daily_visitors;
create policy "KAVIS admins read visitor analytics" on public.kavis_daily_visitors
  for select to authenticated using (public.is_kavis_admin());
create policy "KAVIS admins delete visitor analytics" on public.kavis_daily_visitors
  for delete to authenticated using (public.is_kavis_admin());
create or replace function public.kavis_track_visitor(p_visitor_id uuid, p_page_path text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if p_visitor_id is null or length(coalesce(p_page_path,'')) > 250 or p_page_path !~ '^/' then
    raise exception 'Invalid analytics payload';
  end if;
  insert into public.kavis_daily_visitors(visitor_id,visit_date,page_path)
  values (p_visitor_id,(now() at time zone 'Africa/Kigali')::date,left(p_page_path,250))
  on conflict (visitor_id,visit_date,page_path) do nothing;
end; $$;
revoke all on function public.kavis_track_visitor(uuid,text) from public;
grant execute on function public.kavis_track_visitor(uuid,text) to anon, authenticated;
