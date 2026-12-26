-- App Dashboard: status of the Craftoria Minecraft server (2026-12-26).
-- One row, overwritten every minute by server/craftoria-status.py, so the table never grows.
-- public.craftoria_report(key, data) can only overwrite that row, and only with the server's key.
-- The key lives on the server; only its sha256 is pinned here (64 random hex characters).
-- public.craftoria_status() hands the row only to Christian's three accounts (same guard as app_activity()).
-- Run last-seen.sql or zwei-key.sql first (they make the schema). One transaction: all or nothing.
begin;

create table if not exists dashboard_private.craftoria_status (
  id boolean primary key default true check (id),
  data jsonb not null,
  reported_at timestamptz not null default now()
);
revoke all on dashboard_private.craftoria_status from public, anon, authenticated;
alter table dashboard_private.craftoria_status enable row level security;  -- no policies: only the functions touch it

create or replace function public.craftoria_report(p_key text, p_data jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_key is null or encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
     <> '86e79577ff30848bc41905642080a91ca960bcee8435fb1feb8ae08b99262f71' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 4000 then
    raise exception 'bad report' using errcode = '22023';
  end if;
  insert into dashboard_private.craftoria_status (id, data, reported_at) values (true, p_data, now())
  on conflict (id) do update set data = excluded.data, reported_at = excluded.reported_at;
end;
$$;

create or replace function public.craftoria_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or auth.uid() not in (
    'b1cdfc4e-2789-4e39-8f84-d2300be38e0d'::uuid,  -- christian@rimmens
    '2c23ebee-8f97-480e-9542-49dc8620888d'::uuid,  -- christian@familiekalender (Rimbak)
    '000232da-314e-4151-be6a-639ca636fb17'::uuid   -- christian@kririm
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (select jsonb_build_object('now', now(), 'reported_at', s.reported_at, 'data', s.data)
          from dashboard_private.craftoria_status s);
end;
$$;

revoke all on function public.craftoria_report(text, jsonb) from public, anon, authenticated;
grant execute on function public.craftoria_report(text, jsonb) to anon;
revoke all on function public.craftoria_status() from public, anon;
grant execute on function public.craftoria_status() to authenticated;

commit;

select proname, proacl::text from pg_proc where proname in ('craftoria_report', 'craftoria_status') order by 1;
