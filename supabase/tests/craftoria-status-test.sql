-- Test for craftoria-status.sql. Ends in an error on purpose, so everything is ROLLED BACK;
-- the error message lists PASS/FAIL per check.
do $$
declare
  chris uuid := '2c23ebee-8f97-480e-9542-49dc8620888d';
  joan uuid := (select id from auth.users where email = 'joan@familiekalender.example');
  j jsonb;
  res text := '';
begin
  insert into dashboard_private.craftoria_status (id, data) values (true, '{"state":"test"}')
    on conflict (id) do update set data = excluded.data;

  execute 'set local role anon';
  begin perform public.craftoria_report('wrong', '{}'); res := res || E'\nFAIL wrong key refused';
  exception when insufficient_privilege then res := res || E'\nPASS wrong key refused'; end;
  begin perform public.craftoria_report(null, '{}'); res := res || E'\nFAIL missing key refused';
  exception when insufficient_privilege then res := res || E'\nPASS missing key refused'; end;
  begin perform public.craftoria_status(); res := res || E'\nFAIL visitor cannot read';
  exception when insufficient_privilege then res := res || E'\nPASS visitor cannot read'; end;
  begin perform 1 from dashboard_private.craftoria_status; res := res || E'\nFAIL table closed';
  exception when insufficient_privilege then res := res || E'\nPASS table closed'; end;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', joan, 'role', 'authenticated')::text, true);
  begin perform public.craftoria_status(); res := res || E'\nFAIL Joan refused';
  exception when insufficient_privilege then res := res || E'\nPASS Joan refused'; end;
  perform set_config('request.jwt.claims', json_build_object('sub', chris, 'role', 'authenticated')::text, true);
  j := public.craftoria_status();
  res := res || case when j->'data'->>'state' = 'test' and j ? 'now' and j ? 'reported_at'
    then E'\nPASS' else E'\nFAIL' end || ' Christian reads the row';
  execute 'reset role';
  raise exception 'ROLLED BACK %', res;
end $$;
