-- One floating-contact message per normalized email address per calendar day.
-- Apply after migrations 0001 through 0004.

create table if not exists public.contact_email_daily_limits (
  email text primary key,
  last_sent_on date not null,
  updated_at timestamptz not null default now()
);

alter table public.contact_email_daily_limits enable row level security;
revoke all on public.contact_email_daily_limits from public, anon, authenticated;

create or replace function public.kavis_submit_floating_contact(
  p_name text,
  p_email text,
  p_subject text,
  p_message text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_email text := lower(trim(coalesce(p_email, '')));
  accepted_email text;
  kigali_today date := (now() at time zone 'Africa/Kigali')::date;
begin
  if length(trim(coalesce(p_name, ''))) < 1 or length(p_name) > 120
     or length(normalized_email) < 3 or length(normalized_email) > 200
     or normalized_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
     or length(trim(coalesce(p_message, ''))) < 1 or length(p_message) > 5000
     or length(coalesce(p_subject, '')) > 160 then
    raise exception 'Invalid contact submission';
  end if;

  -- Atomic claim: only the first submission for an email on the current date succeeds.
  insert into public.contact_email_daily_limits(email, last_sent_on, updated_at)
  values (normalized_email, kigali_today, now())
  on conflict (email) do update
    set last_sent_on = kigali_today, updated_at = now()
    where public.contact_email_daily_limits.last_sent_on < kigali_today
  returning email into accepted_email;

  if accepted_email is null then
    raise exception 'Daily email limit reached: one message per email address per day.';
  end if;

  insert into public.contact_messages(name, email, subject, message, category)
  values (trim(p_name), normalized_email,
          nullif(trim(coalesce(p_subject, '')), ''), trim(p_message), 'general');
end;
$$;

revoke all on function public.kavis_submit_floating_contact(text,text,text,text) from public, anon, authenticated;
grant execute on function public.kavis_submit_floating_contact(text,text,text,text) to service_role;
