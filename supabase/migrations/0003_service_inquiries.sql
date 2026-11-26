-- KAVIS service inquiry routing and service contact metadata.
-- Safe to apply after 0001_initial.sql and 0002_cms_bridge.sql.

alter table public.contact_messages
  add column if not exists category text not null default 'general',
  add column if not exists service_id text,
  add column if not exists service_name text;

alter table public.contact_messages
  drop constraint if exists contact_messages_category_check;
alter table public.contact_messages
  add constraint contact_messages_category_check
  check (category in ('general', 'services'));

-- Replace the original RPC with a version that records the inquiry category.
drop function if exists public.kavis_submit_contact(text,text,text,text,text,text);

create or replace function public.kavis_submit_contact(
  p_ip_hash text,
  p_name text,
  p_email text,
  p_organization text,
  p_subject text,
  p_message text,
  p_category text default 'general',
  p_service_id text default null,
  p_service_name text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare attempt_count integer;
begin
  if length(trim(coalesce(p_name, ''))) < 1 or length(p_name) > 120
     or length(trim(coalesce(p_email, ''))) < 3 or length(p_email) > 200
     or p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
     or length(trim(coalesce(p_message, ''))) < 1 or length(p_message) > 5000
     or length(coalesce(p_organization, '')) > 200
     or length(coalesce(p_subject, '')) > 160
     or length(coalesce(p_ip_hash, '')) <> 64
     or coalesce(p_category, 'general') not in ('general', 'services')
     or length(coalesce(p_service_id, '')) > 80
     or length(coalesce(p_service_name, '')) > 160 then
    raise exception 'Invalid contact submission';
  end if;

  delete from public.contact_submission_limits where window_started_at < now() - interval '1 day';
  insert into public.contact_submission_limits(ip_hash, window_started_at, submissions)
  values (p_ip_hash, now(), 1)
  on conflict (ip_hash) do update
    set submissions = case
      when public.contact_submission_limits.window_started_at < now() - interval '10 minutes' then 1
      else public.contact_submission_limits.submissions + 1 end,
    window_started_at = case
      when public.contact_submission_limits.window_started_at < now() - interval '10 minutes' then now()
      else public.contact_submission_limits.window_started_at end
  returning submissions into attempt_count;
  if attempt_count > 5 then raise exception 'Rate limit exceeded'; end if;

  insert into public.contact_messages(name, email, organization, subject, message, category, service_id, service_name)
  values (trim(p_name), lower(trim(p_email)), nullif(trim(coalesce(p_organization, '')), ''),
          nullif(trim(coalesce(p_subject, '')), ''), trim(p_message), coalesce(p_category, 'general'),
          nullif(trim(coalesce(p_service_id, '')), ''), nullif(trim(coalesce(p_service_name, '')), ''));
end;
$$;
revoke all on function public.kavis_submit_contact(text,text,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.kavis_submit_contact(text,text,text,text,text,text,text,text,text) to service_role;
