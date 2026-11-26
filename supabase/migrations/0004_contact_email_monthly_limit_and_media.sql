-- KAVIS contact reliability, monthly email limit, and expanded media types.
-- Apply after migrations 0001, 0002, and 0003.

create table if not exists public.contact_email_monthly_limits (
  email text primary key,
  month_start date not null,
  submissions integer not null default 0 check (submissions >= 0),
  updated_at timestamptz not null default now()
);
alter table public.contact_email_monthly_limits enable row level security;
revoke all on public.contact_email_monthly_limits from public, anon, authenticated;

-- Update allowed media formats and keep the bucket below common request limits.
update storage.buckets
set public = true,
    file_size_limit = 52428800,
    allowed_mime_types = array[
      'image/jpeg','image/png','image/webp','image/gif','image/avif',
      'video/mp4','video/webm','video/quicktime'
    ]
where id = 'kavis-public-assets';

-- Replace the existing service-aware RPC with per-email monthly throttling.
drop function if exists public.kavis_submit_contact(text,text,text,text,text,text,text,text,text);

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
declare
  attempt_count integer;
  email_attempt_count integer;
  this_month date := date_trunc('month', now())::date;
  normalized_email text := lower(trim(coalesce(p_email, '')));
begin
  if length(trim(coalesce(p_name, ''))) < 1 or length(p_name) > 120
     or length(normalized_email) < 3 or length(normalized_email) > 200
     or normalized_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
     or length(trim(coalesce(p_message, ''))) < 1 or length(p_message) > 5000
     or length(coalesce(p_organization, '')) > 200
     or length(coalesce(p_subject, '')) > 160
     or length(coalesce(p_ip_hash, '')) <> 64
     or coalesce(p_category, 'general') not in ('general', 'services')
     or length(coalesce(p_service_id, '')) > 80
     or length(coalesce(p_service_name, '')) > 160 then
    raise exception 'Invalid contact submission';
  end if;

  -- Three successful or attempted submissions per normalized email per calendar month.
  insert into public.contact_email_monthly_limits(email, month_start, submissions)
  values (normalized_email, this_month, 1)
  on conflict (email) do update
    set month_start = excluded.month_start,
        submissions = case
          when public.contact_email_monthly_limits.month_start = this_month
            then public.contact_email_monthly_limits.submissions + 1
          else 1
        end,
        updated_at = now()
  returning submissions into email_attempt_count;

  if email_attempt_count > 3 then
    raise exception 'Monthly email limit reached: a maximum of 3 messages per email address is allowed each month.';
  end if;

  -- Additional short-window IP abuse protection.
  delete from public.contact_submission_limits
  where window_started_at < now() - interval '1 day';
  insert into public.contact_submission_limits(ip_hash, window_started_at, submissions)
  values (p_ip_hash, now(), 1)
  on conflict (ip_hash) do update
    set submissions = case
      when public.contact_submission_limits.window_started_at < now() - interval '10 minutes' then 1
      else public.contact_submission_limits.submissions + 1
    end,
    window_started_at = case
      when public.contact_submission_limits.window_started_at < now() - interval '10 minutes' then now()
      else public.contact_submission_limits.window_started_at
    end
  returning submissions into attempt_count;
  if attempt_count > 5 then raise exception 'Rate limit exceeded'; end if;

  insert into public.contact_messages(name, email, organization, subject, message, category, service_id, service_name)
  values (trim(p_name), normalized_email, nullif(trim(coalesce(p_organization, '')), ''),
          nullif(trim(coalesce(p_subject, '')), ''), trim(p_message), coalesce(p_category, 'general'),
          nullif(trim(coalesce(p_service_id, '')), ''), nullif(trim(coalesce(p_service_name, '')), ''));
end;
$$;

revoke all on function public.kavis_submit_contact(text,text,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.kavis_submit_contact(text,text,text,text,text,text,text,text,text) to service_role;
