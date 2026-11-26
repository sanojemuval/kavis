-- KAVIS CMS bridge: retain the existing React CMS document shape while using
-- Supabase Auth, PostgreSQL, Storage, and a server-side contact submission function.
-- Public content only belongs in site_settings.public_content. Contact messages
-- remain in the separately protected contact_messages table.

insert into public.site_settings (id, public_content)
values ('main', '{}'::jsonb)
on conflict (id) do nothing;

-- Explicitly ensure no anonymous write access to public CMS data or private messages.
revoke insert, update, delete on public.site_settings from anon;
revoke all on public.private_settings from anon, authenticated;
revoke insert on public.contact_messages from anon, authenticated;

-- Authenticated admins can maintain messages; RLS still checks the trusted JWT claim.
grant select, update, delete on public.contact_messages to authenticated;
drop policy if exists "Admins manage contact messages" on public.contact_messages;
create policy "Admins manage contact messages"
  on public.contact_messages for all to authenticated
  using (public.is_kavis_admin())
  with check (public.is_kavis_admin());

-- Atomic rate-limit state used only by the Edge Function's service-role RPC.
create table if not exists public.contact_submission_limits (
  ip_hash text primary key,
  window_started_at timestamptz not null default now(),
  submissions integer not null default 0
);
alter table public.contact_submission_limits enable row level security;
revoke all on public.contact_submission_limits from anon, authenticated;

create or replace function public.kavis_submit_contact(
  p_ip_hash text,
  p_name text,
  p_email text,
  p_organization text,
  p_subject text,
  p_message text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  attempt_count integer;
begin
  if length(trim(coalesce(p_name, ''))) < 1 or length(p_name) > 120
     or length(trim(coalesce(p_email, ''))) < 3 or length(p_email) > 200
     or p_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
     or length(trim(coalesce(p_message, ''))) < 1 or length(p_message) > 5000
     or length(coalesce(p_organization, '')) > 200
     or length(coalesce(p_subject, '')) > 160
     or length(coalesce(p_ip_hash, '')) <> 64 then
    raise exception 'Invalid contact submission';
  end if;

  delete from public.contact_submission_limits where window_started_at < now() - interval '1 day';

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

  if attempt_count > 5 then
    raise exception 'Rate limit exceeded';
  end if;

  insert into public.contact_messages(name, email, organization, subject, message)
  values (trim(p_name), lower(trim(p_email)), nullif(trim(coalesce(p_organization, '')), ''),
          nullif(trim(coalesce(p_subject, '')), ''), trim(p_message));
end;
$$;

revoke all on function public.kavis_submit_contact(text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.kavis_submit_contact(text,text,text,text,text,text) to service_role;
