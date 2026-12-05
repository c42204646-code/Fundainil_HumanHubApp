do $test$
declare p uuid; sp uuid; f uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); m uuid:=gen_random_uuid(); rep uuid; hand uuid; ages jsonb; vuln jsonb:='{"pregnancy":1,"disability_nna":1,"disability_adult":0,"displacement":null,"lactation":null}'; met jsonb; dy date:=current_date; sl integer;
begin begin
 select id into strict p from humanhub.projects where code='EDUCO-SANDBOX'; select id into strict sp from humanhub.spaces where project_id=p and code='PILOT-01';
 select i into sl from generate_series(1,20) i where not exists(select 1 from humanhub.sessions where project_id=p and space_id=sp and day=dy and shift='PM' and slot=i) limit 1;
 if sl is null then raise exception 'no fixture slot';end if;
 select jsonb_object_agg(a||'_'||s,case when a='10-13' and s='f' then 2 when a='18-59' and s='f' then 1 else 0 end) into ages from unnest(array['0-2','3-5','6-9','10-13','14-17','18-59','60plus','unknown']) a cross join unnest(array['f','m','u']) s;
 insert into auth.users(id,email,email_confirmed_at) values(f,'reach-field@example.invalid',now()),(c,'reach-coord@example.invalid',now()),(m,'reach-mera@example.invalid',now());
 insert into humanhub.memberships(project_id,user_id,role) values(p,f,'field'),(p,c,'coordinator'),(p,m,'monitoring');
 perform set_config('request.jwt.claim.sub',f::text,true);execute 'set local role authenticated';
 rep:=public.hh_submit_activity(p,sp,dy,'PM',sl,'expansion','INS','KIT-ESCOLAR','POR-VALIDAR','Synthetic activity','Synthetic outcome','','[]',ages,vuln,'[{"type":"school","label":"Kits escolares","quantity":3}]','');
 if (select attendances from public.hh_report_reach(p) where report_id=rep)<>3 then raise exception 'reach mismatch';end if;
 begin perform public.hh_report_metrics(p,'expansion',dy,dy);raise exception 'field aggregate allowed' using errcode='P7702';exception when raise_exception then null;end;
 execute 'reset role';perform set_config('request.jwt.claim.sub',c::text,true);execute 'set local role authenticated';
 perform public.hh_pilot_review(p,rep,'validated','fixture review');
 met:=public.hh_report_metrics(p,'expansion',dy,dy);
 if not (met->'validated_report_ids' @> jsonb_build_array(rep)) or (met->>'attendances')::integer<3 then raise exception 'metrics mismatch';end if;
 hand:=public.hh_send_coordination(p,'expansion',dy,dy,'Synthetic consolidated narrative');
 execute 'reset role';perform set_config('request.jwt.claim.sub',m::text,true);execute 'set local role authenticated';
 if (select count(*) from public.hh_coordination_inbox(p) where id=hand)<>1 then raise exception 'handoff missing';end if;
 if (select count(*) from public.hh_report_reach(p) where report_id=rep)<>0 then raise exception 'MERA raw reach leaked';end if;
 execute 'reset role';raise exception 'rollback' using errcode='P7701';exception when sqlstate 'P7701' then null;end;
end $test$;select 'PASS: reach submission, coordinator validation, server metrics, MERA handoff and isolation' as result;