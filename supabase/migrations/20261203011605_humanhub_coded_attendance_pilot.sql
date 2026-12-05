-- Only reserved synthetic participant codes in this pilot. No nominal identities.
create table humanhub.pilot_coded_reports(
 report_id uuid primary key references humanhub.field_reports(id),
 batch_id uuid not null unique references humanhub.attendance_batches(id)
);
alter table humanhub.pilot_coded_reports enable row level security;
revoke all on humanhub.pilot_coded_reports from public,anon,authenticated,service_role;
create function humanhub.stage_pilot_coded_list(p_report uuid,p_rows jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare r record; item jsonb; b uuid; pid uuid; code text; a integer; sex text; agekey text; sexkey text; ag jsonb:='{}'; n integer;
begin
 select f.id,f.project_id,f.session_id,f.author_id,f.state,d.age_sex,d.attendances into strict r
 from humanhub.field_reports f join humanhub.report_reach d on d.report_id=f.id where f.id=p_report for update of f;
 if auth.uid() is null or r.author_id<>auth.uid() or r.state<>'review' or not exists(select 1 from humanhub.memberships m join humanhub.projects p on p.id=m.project_id where m.project_id=r.project_id and m.user_id=auth.uid() and m.active and m.role in ('field','coordinator') and p.active and p.code='EDUCO-SANDBOX') then raise exception 'not authorized';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 100 or jsonb_array_length(p_rows)<>r.attendances then raise exception 'invalid list size';end if;
 if (select count(distinct x->>'code') from jsonb_array_elements(p_rows) x)<>r.attendances then raise exception 'duplicate code';end if;
 insert into humanhub.attendance_batches(project_id,session_id,evidence_ref,submitted_by) values(r.project_id,r.session_id,'PILOT_CODED_LIST',auth.uid()) returning id into b;
 for item in select value from jsonb_array_elements(p_rows) loop
  code:=item->>'code';sex:=item->>'sex';
  if code is null or code !~ '^HH-FFFF[0-9A-F]{8}$' or sex is null or sex not in ('female','male','unknown') or coalesce(item->>'age','') !~ '^[0-9]{1,3}$' or (select count(*) from jsonb_object_keys(item))<>3 then raise exception 'invalid synthetic row';end if;
  a:=(item->>'age')::integer;if a>120 then raise exception 'invalid age';end if;
  agekey:=case when a<=2 then '0-2' when a<=5 then '3-5' when a<=9 then '6-9' when a<=13 then '10-13' when a<=17 then '14-17' when a<=59 then '18-59' else '60plus' end;
  sexkey:=case sex when 'female' then 'f' when 'male' then 'm' else 'u' end;
  ag:=jsonb_set(ag,array[agekey||'_'||sexkey],to_jsonb(coalesce((ag->>(agekey||'_'||sexkey))::integer,0)+1));
  insert into humanhub.participants(code,category) values(code,case when a<18 then 'NNA' else 'Adulto' end) on conflict on constraint participants_code_key do nothing;
  select x.id into strict pid from humanhub.participants x where x.code=code;
  if exists(select 1 from humanhub.project_participants pp where pp.participant_id=pid and pp.project_id<>r.project_id) then raise exception 'code outside pilot';end if;
  insert into humanhub.project_participants(project_id,participant_id) values(r.project_id,pid) on conflict do nothing;
  insert into humanhub.batch_rows(project_id,batch_id,session_id,participant_id,age_at_session,sex_recorded) values(r.project_id,b,r.session_id,pid,a,sex);
 end loop;
 if exists(select 1 from jsonb_each_text(r.age_sex) x where x.value::integer<>coalesce((ag->>x.key)::integer,0)) then raise exception 'demographic matrix does not match list';end if;
 insert into humanhub.pilot_coded_reports values(p_report,b);
end $$;
revoke all on function humanhub.stage_pilot_coded_list(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function humanhub.stage_pilot_coded_list(uuid,jsonb) to authenticated;
create function public.hh_submit_coded_activity(p_project uuid,p_space uuid,p_day date,p_shift text,p_slot integer,p_phase text,p_program text,p_activity text,p_logical text,p_strategy text,p_outcome text,p_challenges text,p_photos jsonb,p_age_sex jsonb,p_vulnerabilities jsonb,p_supplies jsonb,p_other text,p_rows jsonb) returns uuid
language plpgsql security invoker set search_path='' as $$
declare report uuid;
begin
 report:=public.hh_submit_activity(p_project,p_space,p_day,p_shift,p_slot,p_phase,p_program,p_activity,p_logical,p_strategy,p_outcome,p_challenges,p_photos,p_age_sex,p_vulnerabilities,p_supplies,p_other);
 perform humanhub.stage_pilot_coded_list(report,p_rows);
 return report;
end $$;
revoke all on function public.hh_submit_coded_activity(uuid,uuid,date,text,integer,text,text,text,text,text,text,text,jsonb,jsonb,jsonb,jsonb,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.hh_submit_coded_activity(uuid,uuid,date,text,integer,text,text,text,text,text,text,text,jsonb,jsonb,jsonb,jsonb,text,jsonb) to authenticated;
create function humanhub.review_pilot_coded_list() returns trigger
language plpgsql security definer set search_path='' as $$
declare b uuid;
begin
 if old.state='review' and new.state in ('validated','returned') then
  select batch_id into b from humanhub.pilot_coded_reports where report_id=new.id;
  if b is not null then
   if auth.uid() is null or new.reviewed_by<>auth.uid() then raise exception 'invalid reviewer';end if;
   if new.state='validated' then perform humanhub.approve_attendance_batch(b,auth.uid());
   else update humanhub.attendance_batches set state='discarded',reviewed_by=auth.uid(),reviewed_at=now() where id=b and state='review';end if;
  end if;
 end if;
 return new;
end $$;
revoke all on function humanhub.review_pilot_coded_list() from public,anon,authenticated,service_role;
create trigger pilot_coded_list_review after update of state on humanhub.field_reports for each row execute function humanhub.review_pilot_coded_list();
create function humanhub.pilot_recurrence_preview(p_project uuid,p_program text,p_phase text,p_day date,p_shift text,p_slot integer,p_codes jsonb)
returns table(code text,prior_project bigint,prior_program bigint,prior_phase bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from humanhub.memberships m join humanhub.projects p on p.id=m.project_id where m.project_id=p_project and m.user_id=auth.uid() and m.active and m.role in ('field','coordinator','manager') and p.active and p.code='EDUCO-SANDBOX') then raise exception 'not authorized';end if;
 if jsonb_typeof(p_codes) is distinct from 'array' or jsonb_array_length(p_codes) not between 1 and 100 or p_day is null or p_shift not in ('AM','PM') or p_slot not between 1 and 20 or p_phase not in ('original','expansion') or p_program not in ('EDU','PROT','WASH','INS') or exists(select 1 from jsonb_array_elements_text(p_codes) c where c !~ '^HH-FFFF[0-9A-F]{8}$') then raise exception 'invalid preview';end if;
 return query select c.code,count(s.id),count(s.id) filter(where s.program_code=p_program),count(s.id) filter(where s.phase=p_phase)
 from (select distinct value as code from jsonb_array_elements_text(p_codes)) c
 left join humanhub.participants x on x.code=c.code
 left join humanhub.attendance a on a.participant_id=x.id and a.project_id=p_project
 left join humanhub.pilot_coded_reports pr on pr.batch_id=a.batch_id
 left join humanhub.sessions s on s.id=a.session_id and pr.batch_id is not null and (s.day,s.shift,s.slot)<(p_day,p_shift,p_slot)
 group by c.code order by c.code;
end $$;
create function public.hh_pilot_recurrence_preview(p_project uuid,p_program text,p_phase text,p_day date,p_shift text,p_slot integer,p_codes jsonb)
returns table(code text,prior_project bigint,prior_program bigint,prior_phase bigint)
language sql stable security invoker set search_path='' as $$select * from humanhub.pilot_recurrence_preview(p_project,p_program,p_phase,p_day,p_shift,p_slot,p_codes)$$;
revoke all on function humanhub.pilot_recurrence_preview(uuid,text,text,date,text,integer,jsonb),public.hh_pilot_recurrence_preview(uuid,text,text,date,text,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function humanhub.pilot_recurrence_preview(uuid,text,text,date,text,integer,jsonb),public.hh_pilot_recurrence_preview(uuid,text,text,date,text,integer,jsonb) to authenticated;
