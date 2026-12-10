-- App Dashboard, Krarim side of the Zwei bridge (2026-12-10).
-- A random key lives in a schema the API does not expose, with all access revoked.
-- public.zwei_key() hands it only to Christian's three accounts (same guard as app_activity()).
-- Zwei's public.zwei_activity(p_key) only answers when sha256(key) matches its pinned hash.
-- The key is generated here and never read by a person; only its hash is copied to Zwei.
-- One transaction: all or nothing. Re-running is safe: an existing key is kept.
begin;

create schema if not exists dashboard_private;
revoke all on schema dashboard_private from public, anon, authenticated;

create table if not exists dashboard_private.bridge_keys (
  name text primary key,
  key text not null
);
revoke all on dashboard_private.bridge_keys from public, anon, authenticated;
alter table dashboard_private.bridge_keys enable row level security;  -- no policies: only the function reads it

insert into dashboard_private.bridge_keys (name, key)
values ('zwei', encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || clock_timestamp()::text, 'UTF8')), 'hex'))
on conflict (name) do nothing;

create or replace function public.zwei_key()
returns text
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
  return (select key from dashboard_private.bridge_keys where name = 'zwei');
end;
$$;

revoke all on function public.zwei_key() from public, anon;
grant execute on function public.zwei_key() to authenticated;

commit;

-- Only the hash, for pinning in Zwei's function:
select encode(sha256(convert_to(key, 'UTF8')), 'hex') as zwei_key_sha256 from dashboard_private.bridge_keys where name = 'zwei';
