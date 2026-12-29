-- Test for app-seen.sql and activity.sql. Ends in an error on purpose, so everything is
-- ROLLED BACK; the error message lists PASS/FAIL per check. No real visit is changed.
do $$
declare
  anders uuid := (select id from auth.users where email = 'anders@familiekalender.example');
  chris uuid := (select id from auth.users where email = 'christian@familiekalender.example');
  before jsonb; after jsonb; n int; res text := '';
begin
  delete from dashboard_private.app_last_seen where user_id in (anders, chris);

  perform set_config('request.jwt.claims', json_build_object('sub', chris, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  before := public.app_activity();
  perform set_config('role', 'postgres', true);
  select count(*) into n from dashboard_private.app_last_seen where user_id = chris;
  res := res || format(E'\n%s reading the dashboard is not a visit :: %s', case when n = 0 then 'PASS' else 'FAIL' end, n);

  -- A new log-in alone marks no app as used.
  insert into auth.sessions (id, user_id, created_at, updated_at) values (gen_random_uuid(), anders, now(), now());
  select count(*) into n from dashboard_private.app_last_seen where user_id = anders;
  res := res || format(E'\n%s a log-in alone is not a visit :: %s', case when n = 0 then 'PASS' else 'FAIL' end, n);

  -- Anders opens AMR.
  perform set_config('request.jwt.claims', json_build_object('sub', anders, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  perform public.app_seen('amr');
  begin
    perform public.app_seen('nope');
    res := res || E'\nFAIL unknown app refused :: was allowed';
  exception when check_violation then res := res || E'\nPASS unknown app refused';
  end;
  begin
    perform public.app_activity();
    res := res || E'\nFAIL Anders cannot read the dashboard :: was allowed';
  exception when insufficient_privilege then res := res || E'\nPASS Anders cannot read the dashboard';
  end;
  begin
    perform 1 from dashboard_private.app_last_seen;
    res := res || E'\nFAIL table closed to users :: was allowed';
  exception when insufficient_privilege then res := res || E'\nPASS table closed to users';
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', chris, 'role', 'authenticated')::text, true);
  after := public.app_activity();
  perform set_config('role', 'postgres', true);

  select count(*) into n from jsonb_array_elements(after->'apps') a, jsonb_array_elements(a->'users') u
    where a->>'key' = 'amr' and u->>'name' = 'Anders' and (u->>'last_seen')::timestamptz = now();
  res := res || format(E'\n%s AMR visit shows on AMR :: %s', case when n = 1 then 'PASS' else 'FAIL' end, n);
  select count(*) into n from jsonb_array_elements(after->'apps') a, jsonb_array_elements(a->'users') u
    where a->>'key' <> 'amr' and (u->>'last_seen')::timestamptz = now();
  res := res || format(E'\n%s AMR visit shows nowhere else :: %s', case when n = 0 then 'PASS' else 'FAIL' end, n);
  select count(*) into n from jsonb_array_elements(after->'apps') a;
  res := res || format(E'\n%s all 7 apps returned :: %s', case when n = 7 then 'PASS' else 'FAIL' end, n);
  select count(*) into n from jsonb_array_elements(before->'apps') a join jsonb_array_elements(after->'apps') b on a->>'key' = b->>'key'
    where a->'stats' is distinct from b->'stats' or a->'last_activity' is distinct from b->'last_activity';
  res := res || format(E'\n%s counts unchanged by a visit :: %s', case when n = 0 then 'PASS' else 'FAIL' end, n);

  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
  begin
    perform public.app_seen('amr');
    res := res || E'\nFAIL visitor refused :: was allowed';
  exception when insufficient_privilege then res := res || E'\nPASS visitor refused';
  end;
  perform set_config('role', 'postgres', true);

  raise exception 'RESULTS:%', res;
exception when others then
  if sqlerrm like 'RESULTS:%' then raise; end if;
  raise exception 'RESULTS:% STOPPED BY ERROR: %', res, sqlerrm;
end;
$$;
