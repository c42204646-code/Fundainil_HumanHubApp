CREATE OR REPLACE FUNCTION humanhub.stage_pilot_coded_list(p_report uuid, p_rows jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record; item jsonb; b uuid; pid uuid; v_code text; a integer; sex text; agekey text; sexkey text; ag jsonb:='{}'; n integer;
begin
 select f.id,f.project_id,f.session_id,f.author_id,f.state,d.age_sex,d.attendances into strict r
 from humanhub.field_reports f join humanhub.report_reach d on d.report_id=f.id where f.id=p_report for update of f;
 if auth.uid() is null or r.author_id<>auth.uid() or r.state<>'review' or not exists(select 1 from humanhub.memberships m join humanhub.projects p on p.id=m.project_id where m.project_id=r.project_id and m.user_id=auth.uid() and m.active and m.role in ('field','coordinator') and p.active and p.code='EDUCO-SANDBOX') then raise exception 'not authorized';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 100 or jsonb_array_length(p_rows)<>r.attendances then raise exception 'invalid list size';end if;
 if (select count(distinct x->>'code') from jsonb_array_elements(p_rows) x)<>r.attendances then raise exception 'duplicate code';end if;
 insert into humanhub.attendance_batches(project_id,session_id,evidence_ref,submitted_by) values(r.project_id,r.session_id,'PILOT_CODED_LIST',auth.uid()) returning id into b;
 for item in select value from jsonb_array_elements(p_rows) loop
  v_code:=item->>'code';sex:=item->>'sex';
  if v_code is null or v_code !~ '^HH-FFFF[0-9A-F]{8}$' or sex is null or sex not in ('female','male','unknown') or coalesce(item->>'age','') !~ '^[0-9]{1,3}$' or (select count(*) from jsonb_object_keys(item))<>3 then raise exception 'invalid synthetic row';end if;
  a:=(item->>'age')::integer;if a>120 then raise exception 'invalid age';end if;
  agekey:=case when a<=2 then '0-2' when a<=5 then '3-5' when a<=9 then '6-9' when a<=13 then '10-13' when a<=17 then '14-17' when a<=59 then '18-59' else '60plus' end;
  sexkey:=case sex when 'female' then 'f' when 'male' then 'm' else 'u' end;
  ag:=jsonb_set(ag,array[agekey||'_'||sexkey],to_jsonb(coalesce((ag->>(agekey||'_'||sexkey))::integer,0)+1));
  insert into humanhub.participants(code,category) values(v_code,case when a<18 then 'NNA' else 'Adulto' end) on conflict on constraint participants_code_key do nothing;
  select x.id into strict pid from humanhub.participants x where x.code=v_code;
  if exists(select 1 from humanhub.project_participants pp where pp.participant_id=pid and pp.project_id<>r.project_id) then raise exception 'code outside pilot';end if;
  insert into humanhub.project_participants(project_id,participant_id) values(r.project_id,pid) on conflict do nothing;
  insert into humanhub.batch_rows(project_id,batch_id,session_id,participant_id,age_at_session,sex_recorded) values(r.project_id,b,r.session_id,pid,a,sex);
 end loop;
 if exists(select 1 from jsonb_each_text(r.age_sex) x where x.value::integer<>coalesce((ag->>x.key)::integer,0)) then raise exception 'demographic matrix does not match list';end if;
 insert into humanhub.pilot_coded_reports values(p_report,b);
end $function$
;
