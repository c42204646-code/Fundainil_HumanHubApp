-- Use the existing attempt ledger for authorized field photo transcription.
begin;
create function humanhub.reserve_attendance_vision(p_project uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=auth.uid(); attempts integer; personal integer; minute_attempts integer; now_at timestamptz;
begin
 if actor is null or not humanhub.pilot_role(p_project,array['field','coordinator','manager']) then
  return jsonb_build_object('allowed',false,'reason','forbidden');
 end if;
 -- Serialize quota reservations so concurrent requests cannot bypass the limits.
 perform pg_advisory_xact_lock(482901237::bigint);
 now_at:=clock_timestamp();
 select count(*),count(*) filter(where actor_id=actor),
  count(*) filter(where actor_id=actor and created_at>now_at-interval '1 minute')
 into attempts,personal,minute_attempts
 from humanhub.ai_pilot_attempts
 where project_id=p_project and created_at>now_at-interval '24 hours';
 if attempts>=200 or personal>=30 or minute_attempts>=6 then
  return jsonb_build_object('allowed',false,'reason','quota');
 end if;
 insert into humanhub.ai_pilot_attempts(project_id,actor_id,created_at) values(p_project,actor,now_at);
 return jsonb_build_object('allowed',true);
end $$;

create function public.hh_reserve_attendance_vision(p_project uuid) returns jsonb
language sql volatile security invoker set search_path='' as $$select humanhub.reserve_attendance_vision(p_project)$$;
revoke all on function humanhub.reserve_attendance_vision(uuid),public.hh_reserve_attendance_vision(uuid)
 from public,anon,authenticated,service_role;
grant execute on function humanhub.reserve_attendance_vision(uuid),public.hh_reserve_attendance_vision(uuid) to authenticated;

-- Replace only the check constraint so stored lists keep their original provenance.
alter table humanhub.participant_lists drop constraint participant_lists_entry_method_check;
alter table humanhub.participant_lists add constraint participant_lists_entry_method_check
 check(entry_method in ('manual','ai_local','ai_server','mixed'));

create or replace function public.hh_submit_nominal_activity(
 p_project uuid,p_space uuid,p_day date,p_shift text,p_slot integer,p_phase text,p_program text,p_activity text,p_logical text,p_strategy text,p_outcome text,p_challenges text,p_photos jsonb,p_age_sex jsonb,p_vulnerabilities jsonb,p_supplies jsonb,p_other text,p_rows jsonb,p_method text,p_authorized boolean
) returns uuid language plpgsql security invoker set search_path='' as $$
declare row_data jsonb; nm text; age_value integer; sex_value text; group_age text; sex_key text; key_name text; counts jsonb; report uuid; i integer:=0; seen text[]:=array[]::text[]; row_key text; code text; links jsonb:='[]'::jsonb;
begin
 if auth.uid() is null or not humanhub.pilot_role(p_project,array['field','coordinator','manager']) or p_authorized is distinct from true then raise exception 'not authorized'; end if;
 if p_method is null or p_method not in ('manual','ai_local','ai_server','mixed') then raise exception 'invalid method'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'invalid list'; end if;
 if jsonb_array_length(p_rows) not between 1 and 100 or octet_length(p_rows::text)>80000 then raise exception 'invalid list size'; end if;
 select jsonb_object_agg(a||'_'||b,0) into counts from unnest(array['0-2','3-5','6-9','10-13','14-17','18-59','60plus','unknown']) a cross join unnest(array['f','m','u']) b;
 for row_data in select value from jsonb_array_elements(p_rows) loop
  if jsonb_typeof(row_data) is distinct from 'object' then raise exception 'invalid row'; end if;
  if (select count(*) from jsonb_object_keys(row_data))<>(case when row_data ? 'participant_code' then 4 else 3 end) or not (row_data ?& array['full_name','age','sex']) or jsonb_typeof(row_data->'full_name') is distinct from 'string' then raise exception 'invalid row'; end if;
  nm=btrim(row_data->>'full_name');
  if char_length(nm) not between 1 and 120 or nm ~ '[[:cntrl:]]' then raise exception 'invalid name'; end if;
  age_value=null;
  if row_data->'age' is distinct from 'null'::jsonb then
   if jsonb_typeof(row_data->'age') is distinct from 'number' or coalesce(row_data->>'age','') !~ '^[0-9]{1,3}$' then raise exception 'invalid age'; end if;
   age_value=(row_data->>'age')::integer;
   if age_value>120 then raise exception 'invalid age'; end if;
  end if;
  sex_value=row_data->>'sex';
  if sex_value is null or sex_value not in ('female','male','unknown') then raise exception 'invalid sex'; end if;
  code:=row_data->>'participant_code';
  if code is not null and code not in ('new','new_distinct') and code !~ '^HH-[A-F0-9]{12}$' then
   raise exception 'invalid participant code' using errcode='22023';
  end if;
  row_key=case when code is not null and code not in ('new','new_distinct') then 'code:'||code
   else 'name:'||lower(regexp_replace(nm,'[[:space:]]+',' ','g'))||'|'||coalesce(age_value::text,'?') end;
  if row_key=any(seen) then raise exception 'possible duplicate'; end if; seen=array_append(seen,row_key);
  group_age=case when age_value is null then 'unknown' when age_value<=2 then '0-2' when age_value<=5 then '3-5' when age_value<=9 then '6-9' when age_value<=13 then '10-13' when age_value<=17 then '14-17' when age_value<=59 then '18-59' else '60plus' end;
  sex_key=case sex_value when 'female' then 'f' when 'male' then 'm' else 'u' end;
  key_name=group_age||'_'||sex_key;
  counts=jsonb_set(counts,array[key_name],to_jsonb((counts->>key_name)::integer+1));
 end loop;
 if counts is distinct from p_age_sex then raise exception 'list totals mismatch'; end if;
 report=public.hh_submit_activity(p_project,p_space,p_day,p_shift,p_slot,p_phase,p_program,p_activity,p_logical,p_strategy,p_outcome,p_challenges,p_photos,counts,p_vulnerabilities,p_supplies,p_other);
 insert into humanhub.participant_lists(report_id,entry_method,created_by) values(report,p_method,auth.uid());
 for row_data in select value from jsonb_array_elements(p_rows) loop
  i=i+1;
  insert into humanhub.participant_list_items(report_id,row_number,full_name,age,sex,review_flag)
  values(report,i,btrim(row_data->>'full_name'),(row_data->>'age')::integer,row_data->>'sex',(row_data->>'age' is null or row_data->>'sex'='unknown'));
  if row_data->>'participant_code' is not null then
   links:=links||jsonb_build_array(jsonb_build_object('row_number',i,'expected_code',null,'code',row_data->>'participant_code'));
  end if;
 end loop;
 if jsonb_array_length(links)>0 then
  perform humanhub.update_nominal_identity_codes(p_project,report,links);
 end if;
 return report;
end $$;
commit;
