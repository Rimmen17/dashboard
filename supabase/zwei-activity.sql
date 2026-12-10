-- App Dashboard, Zwei side (project jvflejeapjixlmvlefgt), 2026-12-10.
-- Answers only when sha256(p_key) matches the pinned hash of the key kept in Krarim
-- (dashboard_private.bridge_keys, handed out only by public.zwei_key() to Christian's accounts).
-- Returns member names, last seen, and drink counts. No drink names or recipes (company confidential).
-- One transaction: all or nothing.
begin;

create or replace function public.zwei_activity(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  w timestamptz := now() - interval '7 days';
  d timestamptz := now() - interval '24 hours';
begin
  if p_key is null or encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
       <> '1f9abe86de3a4b372979e7eab5b402b10db2543318e65ede58c1aece2deb5eaa' then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'generated_at', now(),
    'apps', jsonb_build_array(jsonb_build_object(
      'key', 'zwei',
      'users', (select coalesce(jsonb_agg(jsonb_build_object(
                  'name', case when lower(m.name) = 'zwei' then 'Zwei (fælles konto, alle ansatte)' else m.name end,
                  'last_seen', ls.t) order by ls.t desc nulls last), '[]')
                from public.members m
                left join lateral (select max(greatest(se.refreshed_at, se.updated_at)) t from auth.sessions se where se.user_id = m.id) ls on true),
      'stats', jsonb_build_object(
        'drinks_total', (select count(*) from public.drinks),
        'drinks_new_7d', (select count(*) from public.drinks where created_at >= w),
        'drinks_changed_7d', (select count(*) from public.drinks where updated_at > created_at + interval '1 minute' and updated_at >= w),
        'changes_24h', (select count(*) from public.drinks where created_at >= d or (updated_at > created_at + interval '1 minute' and updated_at >= d))
      ),
      'last_activity', (select max(greatest(created_at, updated_at)) from public.drinks where created_at > '2026-11-02' or updated_at > created_at + interval '1 minute'),
      'last_change_by', (select m.name from public.drinks dr join public.members m on m.id = dr.updated_by order by dr.updated_at desc limit 1)
    ))
  );
end;
$$;

revoke all on function public.zwei_activity(text) from public;
grant execute on function public.zwei_activity(text) to anon, authenticated;

commit;
