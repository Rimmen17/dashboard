-- App Dashboard: a lasting "last seen" per account, so a user never falls back to "aldrig"
-- when their sessions are deleted (log out, revoked token). A trigger on auth.sessions records
-- the time whenever a session is created or renewed (log in, app opened after a pause, and about
-- hourly while in use). The trigger can never stop a log-in: any error inside it is ignored.
-- Not shown on the dashboard any more: it is per login, not per app (see app-seen.sql). Still recorded.
-- One transaction.
begin;

create schema if not exists dashboard_private;
revoke all on schema dashboard_private from public, anon, authenticated;

create table if not exists dashboard_private.last_seen (
  user_id uuid primary key references auth.users (id) on delete cascade,
  seen_at timestamptz not null
);
alter table dashboard_private.last_seen enable row level security;
revoke all on dashboard_private.last_seen from public, anon, authenticated;

create or replace function dashboard_private.record_last_seen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into dashboard_private.last_seen (user_id, seen_at)
    values (new.user_id, now())
    on conflict (user_id) do update
      set seen_at = greatest(dashboard_private.last_seen.seen_at, excluded.seen_at);
  exception when others then
    null; -- never block a log-in or a token refresh
  end;
  return null;
end;
$$;

drop trigger if exists sessions_record_last_seen on auth.sessions;
create trigger sessions_record_last_seen
  after insert or update on auth.sessions
  for each row execute function dashboard_private.record_last_seen();

-- The newest of: the lasting record, any live session, the last log-in.
create or replace function dashboard_private.last_seen_at(p_user uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(greatest(
    coalesce((select l.seen_at from dashboard_private.last_seen l where l.user_id = p_user), '-infinity'),
    coalesce((select max(greatest(s.refreshed_at, s.updated_at, s.created_at)) from auth.sessions s where s.user_id = p_user), '-infinity'),
    coalesce((select u.last_sign_in_at from auth.users u where u.id = p_user), '-infinity')
  ), '-infinity'::timestamptz);
$$;
revoke all on function dashboard_private.last_seen_at(uuid) from public, anon, authenticated;

-- Start from what is known today.
insert into dashboard_private.last_seen (user_id, seen_at)
select u.id, t.seen
from auth.users u
cross join lateral (select greatest(
  coalesce((select max(greatest(s.refreshed_at, s.updated_at, s.created_at)) from auth.sessions s where s.user_id = u.id), '-infinity'),
  coalesce(u.last_sign_in_at, '-infinity')) as seen) t
where t.seen > '-infinity'
on conflict (user_id) do update set seen_at = greatest(dashboard_private.last_seen.seen_at, excluded.seen_at);

commit;
