-- App Dashboard: one read-only function that summarises usage of every app in the Krarim project.
-- Only Christian's three accounts may call it. Returns names, counts and timestamps only:
-- no titles, notes, amounts or photos.
-- One transaction: all or nothing.
begin;

create or replace function public.app_activity()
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
  if auth.uid() is null or auth.uid() not in (
    'b1cdfc4e-2789-4e39-8f84-d2300be38e0d'::uuid,  -- christian@rimmens
    '2c23ebee-8f97-480e-9542-49dc8620888d'::uuid,  -- christian@familiekalender (Rimbak)
    '000232da-314e-4151-be6a-639ca636fb17'::uuid   -- christian@kririm
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'generated_at', now(),
    'apps',
      -- Krarim, Kririm, The Rimmens: one shared set of tables split by space
      (select jsonb_agg(jsonb_build_object(
          'key', s.space,
          'users', (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'last_seen', ls.t) order by ls.t desc nulls last), '[]')
                    from public.profiles p
                    left join lateral (select max(greatest(se.refreshed_at, se.updated_at)) t from auth.sessions se where se.user_id = p.id) ls on true
                    where p.space = s.space),
          'stats', jsonb_build_object(
            'events_total', (select count(*) from public.events e where e.space = s.space),
            'events_7d', (select count(*) from public.events e where e.space = s.space and e.created_at >= w),
            'items_total', (select count(*) from public.items i where i.space = s.space),
            'items_7d', (select count(*) from public.items i where i.space = s.space and i.created_at >= w),
            'items_done_7d', (select count(*) from public.items i where i.space = s.space and i.done_at >= w),
            'responses_7d', (select count(*) from public.responses r join public.events e on e.id = r.event_id where e.space = s.space and r.updated_at >= w),
            'changes_24h', (select count(*) from public.events e where e.space = s.space and e.created_at >= d)
                         + (select count(*) from public.items i where i.space = s.space and (i.created_at >= d or i.done_at >= d))
          ),
          'last_activity', greatest(
            (select max(e.created_at) from public.events e where e.space = s.space),
            (select max(greatest(i.created_at, i.done_at)) from public.items i where i.space = s.space),
            (select max(r.updated_at) from public.responses r join public.events e on e.id = r.event_id where e.space = s.space))
        ) order by s.space)
       from (values ('krarim'), ('kririm'), ('rimmens')) s(space))
      || jsonb_build_array(
      -- Rimbak
      jsonb_build_object(
        'key', 'rimbak',
        'users', (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'last_seen', ls.t) order by ls.t desc nulls last), '[]')
                  from rimbak.profiles p
                  left join lateral (select max(greatest(se.refreshed_at, se.updated_at)) t from auth.sessions se where se.user_id = p.id) ls on true),
        'stats', jsonb_build_object(
          'events_total', (select count(*) from rimbak.events),
          'events_7d', (select count(*) from rimbak.events where created_at >= w),
          'responses_7d', (select count(*) from rimbak.responses where updated_at >= w),
          'changes_24h', (select count(*) from rimbak.events where created_at >= d) + (select count(*) from rimbak.responses where updated_at >= d)
        ),
        'last_activity', greatest((select max(created_at) from rimbak.events), (select max(updated_at) from rimbak.responses))
      ),
      -- AMR Jobs
      jsonb_build_object(
        'key', 'amr',
        'users', (select coalesce(jsonb_agg(jsonb_build_object('name', initcap(split_part(u.email, '@', 1)), 'last_seen', ls.t)), '[]')
                  from public.amr_members m join auth.users u on u.id = m.user_id
                  left join lateral (select max(greatest(se.refreshed_at, se.updated_at)) t from auth.sessions se where se.user_id = m.user_id) ls on true),
        'stats', jsonb_build_object(
          'jobs', (select count(*) from public.amr_jobs),
          'entries_total', (select count(*) from public.amr_entries),
          'entries_7d', (select count(*) from public.amr_entries where created_at >= w),
          'changes_24h', (select count(*) from public.amr_entries where created_at >= d)
        ),
        'last_activity', (select max(created_at) from public.amr_entries)
      ),
      -- Automater
      jsonb_build_object(
        'key', 'automater',
        'users', (select coalesce(jsonb_agg(jsonb_build_object('name', initcap(split_part(u.email, '@', 1)), 'last_seen', ls.t)), '[]')
                  from public.automat_admins a join auth.users u on u.id = a.user_id
                  left join lateral (select max(greatest(se.refreshed_at, se.updated_at)) t from auth.sessions se where se.user_id = a.user_id) ls on true),
        'stats', jsonb_build_object(
          'visits_total', (select max(count) from public.automat_visit_counter),
          'products_active', (select count(*) from public.automat_products where active)
        ),
        'last_activity', null
      ),
      -- N-traening
      jsonb_build_object(
        'key', 'ntraening',
        'users', (select coalesce(jsonb_agg(jsonb_build_object('name', initcap(split_part(u.email, '@', 1)), 'last_seen', greatest(t.updated_at, ls.t))), '[]')
                  from public.training_state t join auth.users u on u.id = t.owner
                  left join lateral (select max(greatest(se.refreshed_at, se.updated_at)) t from auth.sessions se where se.user_id = t.owner) ls on true),
        'stats', jsonb_build_object('saves_7d', (select count(*) from public.training_state where updated_at >= w)),
        'last_activity', (select max(updated_at) from public.training_state)
      )
    )
  );
end;
$$;

revoke all on function public.app_activity() from public, anon;
grant execute on function public.app_activity() to authenticated;

commit;
