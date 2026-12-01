-- Tighten the public visitor analytics RPC. This does not collect IP addresses or
-- additional identity information. Apply after migration 0006.
create index if not exists kavis_daily_visitors_date_idx on public.kavis_daily_visitors (visit_date);
create index if not exists kavis_daily_visitors_created_at_idx on public.kavis_daily_visitors (created_at desc);
create or replace function public.kavis_track_visitor(p_visitor_id uuid, p_page_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_path text;
  v_today date := (now() at time zone 'Africa/Kigali')::date;
  v_daily_count bigint;
  v_visitor_path_count bigint;
begin
  if p_visitor_id is null or p_page_path is null or length(p_page_path) > 250 then
    return;
  end if;

  -- Only track known public routes, with tightly bounded detail slugs.
  v_path := left(trim(p_page_path), 250);
  if v_path !~ '^(/|/(about|governance|clients|gallery|services|contact|careers)|/services/[a-z0-9-]{1,80}|/careers/[a-z0-9-]{1,80})$' then
    return;
  end if;

  -- Avoid unbounded row growth from anonymous callers. Serialize the daily cap
  -- check so concurrent requests cannot trivially race past the limit.
  perform pg_advisory_xact_lock(hashtext('kavis_analytics_' || v_today::text));
  select count(*) into v_daily_count
  from public.kavis_daily_visitors
  where visit_date = v_today;
  if v_daily_count >= 25000 then
    return;
  end if;

  select count(*) into v_visitor_path_count
  from public.kavis_daily_visitors
  where visitor_id = p_visitor_id and visit_date = v_today;
  if v_visitor_path_count >= 20 then
    return;
  end if;

  insert into public.kavis_daily_visitors(visitor_id, visit_date, page_path)
  values (p_visitor_id, v_today, v_path)
  on conflict (visitor_id, visit_date, page_path) do nothing;
end;
$$;
revoke all on function public.kavis_track_visitor(uuid, text) from public;
grant execute on function public.kavis_track_visitor(uuid, text) to anon, authenticated;
