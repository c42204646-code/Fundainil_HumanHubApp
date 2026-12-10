do $test$
declare p uuid; sp uuid; f uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); m uuid:=gen_random_uuid(); rep uuid; legacy_rep uuid; hand uuid; ages jsonb; vuln jsonb:='{"pregnancy":1,"disability_nna":1,"disability_adult":0,"displacement":null,"lactation":null}'; met jsonb; dy date;
begin begin
 select id into strict p from humanhub.projects where code='EDUCO-SANDBOX'; select id into strict sp from humanhub.spaces where project_id=p and code='PILOT-01';
 select current_date-i into strict dy from generate_series(0,30) i
 where not exists(select from humanhub.sessions where project_id=p and day=current_date-i) order by i limit 1;
 select jsonb_object_agg(a||'_'||s,case when a='10-13' and s='f' then 2 when a='18-59' and s='f' then 1 else 0 end) into ages from unnest(array['0-2','3-5','6-9','10-13','14-17','18-59','60plus','unknown']) a cross join unnest(array['f','m','u']) s;
 insert into auth.users(id,email,email_confirmed_at) values(f,'reach-field@example.invalid',now()),(c,'reach-coord@example.invalid',now()),(m,'reach-mera@example.invalid',now());
 insert into humanhub.memberships(project_id,user_id,role) values(p,f,'field'),(p,c,'coordinator'),(p,m,'monitoring');
 perform set_config('request.jwt.claim.sub',f::text,true);execute 'set local role authenticated';
 begin
   perform public.hh_submit_activity(p,sp,dy,'PM',1,'expansion','INS','KIT-ESCOLAR','POR-VALIDAR','Synthetic activity','Synthetic outcome','','[]',
    ages,vuln || '{"lgbtq":4}'::jsonb,'[{"type":"school","label":"Kits escolares","quantity":3}]','');
   raise exception 'LGBTQ count larger than attendance was accepted' using errcode='P7703';
 exception when raise_exception then
   if sqlerrm <> 'invalid vulnerability count' then raise; end if;
 end;
 rep:=public.hh_submit_activity(p,sp,dy,'PM',1,'expansion','INS','KIT-ESCOLAR','POR-VALIDAR','Synthetic activity','Synthetic outcome','','[]',
  ages,vuln || '{"lgbtq":1}'::jsonb,'[{"type":"school","label":"Kits escolares","quantity":3}]','');
 legacy_rep:=public.hh_submit_activity(p,sp,dy,'PM',2,'expansion','INS','KIT-ESCOLAR','POR-VALIDAR','Legacy synthetic activity','','','[]',
  ages,vuln,'[{"type":"school","label":"Kits escolares","quantity":3}]','');
 if not exists(select from public.hh_report_reach(p) where report_id=rep and attendances=3 and vulnerabilities->>'lgbtq'='1')
   or not exists(select from public.hh_report_reach(p) where report_id=legacy_rep and not (vulnerabilities ? 'lgbtq'))
   then raise exception 'reach mismatch';end if;
 begin perform public.hh_report_metrics(p,'expansion',dy,dy);raise exception 'field aggregate allowed' using errcode='P7702';exception when raise_exception then null;end;
 execute 'reset role';perform set_config('request.jwt.claim.sub',c::text,true);execute 'set local role authenticated';
 perform public.hh_pilot_review(p,rep,'validated','fixture review');
 perform public.hh_pilot_review(p,legacy_rep,'validated','legacy fixture review');
 met:=public.hh_report_metrics(p,'expansion',dy,dy);
 if not (met->'validated_report_ids' @> jsonb_build_array(rep)) or (met->>'attendances')::integer<3 then raise exception 'metrics mismatch';end if;
 if met->'vulnerabilities'->'lgbtq' is distinct from '{"total":1,"reported":1}'::jsonb then raise exception 'Coordination LGBTQ count mismatch';end if;
 hand:=public.hh_send_coordination(p,'expansion',dy,dy,'Synthetic consolidated narrative');
 execute 'reset role';perform set_config('request.jwt.claim.sub',m::text,true);execute 'set local role authenticated';
 if (select count(*) from public.hh_coordination_inbox(p) where id=hand)<>1 then raise exception 'handoff missing';end if;
 if (select count(*) from public.hh_report_reach(p) where report_id=rep)<>0 then raise exception 'MERA raw reach leaked';end if;
 if not exists(select from jsonb_array_elements(public.hh_mera_dashboard(p,dy,dy)) row
   where row->'vulnerabilities'->'lgbtq'='{"total":1,"reported":1}'::jsonb) then raise exception 'MERA LGBTQ count mismatch';end if;
 execute 'reset role';raise exception 'rollback' using errcode='P7701';exception when sqlstate 'P7701' then null;end;
end $test$;select 'PASS: reach submission, coordinator validation, server metrics, MERA handoff and isolation' as result;
