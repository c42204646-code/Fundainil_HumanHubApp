do $test$
declare p uuid; sp uuid; f uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); rep uuid; ages jsonb; vuln jsonb:='{"pregnancy":null,"disability_nna":null,"disability_adult":null,"displacement":null,"lactation":null}'; dy date:=current_date-1; sl integer; cd text:='HH-FFFF'||upper(substr(encode(extensions.gen_random_bytes(4),'hex'),1,8)); x record;
begin begin
 select id into strict p from humanhub.projects where code='EDUCO-SANDBOX'; select id into strict sp from humanhub.spaces where project_id=p and code='PILOT-01';
 select i into sl from generate_series(1,20) i where not exists(select 1 from humanhub.sessions where project_id=p and space_id=sp and day=dy and shift='AM' and slot=i) limit 1;
 select jsonb_object_agg(a||'_'||s,case when a='10-13' and s='f' then 1 else 0 end) into ages from unnest(array['0-2','3-5','6-9','10-13','14-17','18-59','60plus','unknown']) a cross join unnest(array['f','m','u']) s;
 insert into auth.users(id,email,email_confirmed_at) values(f,'coded-field@example.invalid',now()),(c,'coded-coord@example.invalid',now());
 insert into humanhub.memberships(project_id,user_id,role) values(p,f,'field'),(p,c,'coordinator');
 perform set_config('request.jwt.claim.sub',f::text,true);execute 'set local role authenticated';
 if (select count(*) from public.hh_pilot_options(p) where activity_key in ('KIT-ESCOLAR','KIT-MENSTRUAL') and logical_code='A2.2')<>4 or exists(select 1 from public.hh_pilot_options(p) where activity_key in ('KIT-ESCOLAR','KIT-MENSTRUAL') and logical_code<>'A2.2') then raise exception 'kit options';end if;
 rep:=public.hh_submit_coded_activity(p,sp,dy,'AM',sl,'expansion','EDU','EDU-REFUERZO','O2.03','Synthetic activity','Synthetic outcome','','[]',ages,vuln,'[]','',jsonb_build_array(jsonb_build_object('code',cd,'age',11,'sex','female')));
 select * into strict x from public.hh_pilot_recurrence_preview(p,'EDU','expansion',dy+1,'AM',1,jsonb_build_array(cd));if x.prior_project<>0 then raise exception 'pending counted';end if;
 execute 'reset role';perform set_config('request.jwt.claim.sub',c::text,true);execute 'set local role authenticated';
 perform public.hh_pilot_review(p,rep,'validated','fixture review');
 execute 'reset role';perform set_config('request.jwt.claim.sub',f::text,true);execute 'set local role authenticated';
 select * into strict x from public.hh_pilot_recurrence_preview(p,'EDU','expansion',dy+1,'AM',1,jsonb_build_array(cd));if x.prior_project<>1 or x.prior_program<>1 or x.prior_phase<>1 then raise exception 'repeat not detected';end if;
 select * into strict x from public.hh_pilot_recurrence_preview(p,'WASH','original',dy+1,'AM',1,jsonb_build_array(cd));if x.prior_project<>1 or x.prior_program<>0 or x.prior_phase<>0 then raise exception 'scope isolation';end if;
 select * into strict x from public.hh_pilot_recurrence_preview(p,'EDU','expansion',dy,'AM',sl,jsonb_build_array(cd));if x.prior_project<>0 then raise exception 'same session counted';end if;
 execute 'reset role';raise exception 'rollback' using errcode='P7701';exception when sqlstate 'P7701' then null;end;
end $test$;select 'PASS: kit codes, pending excluded, validated list and scoped recurrence' as result;