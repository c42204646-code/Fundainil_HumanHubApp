do $test$
declare u uuid:=gen_random_uuid(); p uuid; t text:=encode(extensions.gen_random_bytes(32),'hex'); expired text:=encode(extensions.gen_random_bytes(32),'hex'); result uuid;
begin begin
 select id into strict p from humanhub.projects where code='EDUCO-SANDBOX';
 insert into auth.users(id,email,email_confirmed_at) values(u,'fixture-reset@example.invalid',now());
 insert into humanhub.memberships(project_id,user_id,role) values(p,u,'manager');
 insert into humanhub.manager_recovery(token_hash,user_id,expires_at) values(extensions.digest(t,'sha256'),u,now()+interval '5 minutes'),(extensions.digest(expired,'sha256'),u,now()-interval '1 minute');
 execute 'set local role service_role';
 if public.hh_consume_manager_recovery(expired) is not null then raise exception 'expired accepted'; end if;
 if public.hh_consume_manager_recovery(t) is distinct from u then raise exception 'incorrect target';end if;
 if public.hh_consume_manager_recovery(t) is not null then raise exception 'replay accepted';end if;
 execute 'reset role';
 if has_function_privilege('anon','public.hh_consume_manager_recovery(text)','EXECUTE') or has_function_privilege('authenticated','public.hh_consume_manager_recovery(text)','EXECUTE') then raise exception 'client privilege'; end if;
 raise exception 'rollback fixture' using errcode='P7701';
 exception when sqlstate 'P7701' then null;end;
end $test$; select 'PASS: bound target, expiry, single use, no client execution' as result;