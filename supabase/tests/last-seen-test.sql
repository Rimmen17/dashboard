-- Test for last-seen.sql (the dashboard itself: app-seen-test.sql). Ends in an error on purpose, so everything is
-- ROLLED BACK; the error message lists PASS/FAIL per check. Uses fake sessions only, inside
-- the rolled-back run; no real session is touched.
do $$
declare
  nic uuid := (select id from auth.users where email = 'nicolai@familiekalender.example');
  alb uuid := (select id from auth.users where email = 'alberte@familiekalender.example');
  sid uuid := gen_random_uuid();
  t timestamptz;
  res text := '';
begin
  -- Backfill: Alberte has no session but logged in, so she has a time.
  select seen_at into t from dashboard_private.last_seen where user_id = alb;
  res := res || format(E'\n%s alberte backfilled from her last log-in :: %s',
    case when t = (select last_sign_in_at from auth.users where id = alb) then 'PASS' else 'FAIL' end, t);

  -- A new session records now().
  insert into auth.sessions (id, user_id, created_at, updated_at) values (sid, nic, now(), now());
  select seen_at into t from dashboard_private.last_seen where user_id = nic;
  res := res || format(E'\n%s new session records the time :: %s', case when t = now() then 'PASS' else 'FAIL' end, t);

  -- Deleting every session keeps the time.
  delete from auth.sessions where user_id = nic;
  t := dashboard_private.last_seen_at(nic);
  res := res || format(E'\n%s time survives deleted sessions :: %s', case when t = now() then 'PASS' else 'FAIL' end, t);

  -- An older value never replaces a newer one.
  insert into dashboard_private.last_seen (user_id, seen_at) values (nic, now() - interval '1 day')
    on conflict (user_id) do update set seen_at = greatest(dashboard_private.last_seen.seen_at, excluded.seen_at);
  select seen_at into t from dashboard_private.last_seen where user_id = nic;
  res := res || format(E'\n%s older time does not win :: %s', case when t = now() then 'PASS' else 'FAIL' end, t);

  -- A failing record never blocks a session.
  alter table dashboard_private.last_seen add constraint test_block check (false) not valid;
  begin
    insert into auth.sessions (id, user_id, created_at, updated_at) values (gen_random_uuid(), alb, now(), now());
    res := res || E'\nPASS session still created when recording fails :: ';
  exception when others then
    res := res || format(E'\nFAIL session still created when recording fails :: %s', sqlerrm);
  end;
  alter table dashboard_private.last_seen drop constraint test_block;

  -- Visitors cannot read the helper.
  perform set_config('role', 'anon', true);
  begin
    perform dashboard_private.last_seen_at(nic);
    res := res || E'\nFAIL visitor refused :: was allowed';
  exception when others then
    res := res || format(E'\nPASS visitor refused :: %s', sqlerrm);
  end;
  perform set_config('role', 'postgres', true);

  raise exception 'RESULTS:%', res;
exception when others then
  if sqlerrm like 'RESULTS:%' then raise; end if;
  raise exception 'RESULTS:% \nSTOPPED BY ERROR: %', res, sqlerrm;
end;
$$;
