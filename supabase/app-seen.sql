-- App Dashboard: "last seen" per account AND app. Several apps share one login (AMR and the
-- dashboard use the Rimbak login), and Rimbak signs people in to its sister sites in the
-- background, so log-ins cannot tell which app was opened. Each app therefore reports its own
-- visits by calling public.app_seen('<app key>') when a signed-in person opens or returns to it.
-- A caller can only ever record their own account, at the current time.
-- Run before activity.sql (which reads dashboard_private.app_seen_at). One transaction.
begin;

create table if not exists dashboard_private.app_last_seen (
  user_id uuid not null references auth.users (id) on delete cascade,
  app text not null check (app in ('rimbak', 'krarim', 'kririm', 'rimmens', 'amr', 'automater', 'ntraening')),
  seen_at timestamptz not null,
  primary key (user_id, app)
);
alter table dashboard_private.app_last_seen enable row level security;
revoke all on dashboard_private.app_last_seen from public, anon, authenticated;

create or replace function public.app_seen(p_app text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into dashboard_private.app_last_seen (user_id, app, seen_at)
  values (auth.uid(), p_app, now())
  on conflict (user_id, app) do update set seen_at = excluded.seen_at;
end;
$$;
revoke all on function public.app_seen(text) from public, anon;
grant execute on function public.app_seen(text) to authenticated;

create or replace function dashboard_private.app_seen_at(p_user uuid, p_app text)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select s.seen_at from dashboard_private.app_last_seen s where s.user_id = p_user and s.app = p_app;
$$;
revoke all on function dashboard_private.app_seen_at(uuid, text) from public, anon, authenticated;

commit;
