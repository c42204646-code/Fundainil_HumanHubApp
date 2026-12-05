-- Route activity evidence through the existing photo limits and access policies.
begin;
create or replace function public.hh_submit_nominal_activity(
 p_project uuid,p_space uuid,p_day date,p_shift text,p_slot integer,p_phase text,p_program text,p_activity text,p_logical text,p_strategy text,p_outcome text,p_challenges text,p_photos jsonb,p_age_sex jsonb,p_vulnerabilities jsonb,p_supplies jsonb,p_other text,p_rows jsonb,p_method text,p_authorized boolean
) returns uuid language plpgsql security invoker set search_path='' as $$
declare row_data jsonb; nm text; age_value integer; sex_value text; group_age text; sex_key text; key_name text; counts jsonb; report uuid; i integer:=0; seen text[]:=array[]::text[]; row_key text;
begin
 if auth.uid() is null or not humanhub.pilot_role(p_project,array['field','coordinator','manager']) or p_authorized is distinct from true then raise exception 'not authorized'; end if;
 if p_method is null or p_method not in ('manual','ai_local','mixed') then raise exception 'invalid method'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'invalid list'; end if;
 if jsonb_array_length(p_rows) not between 1 and 100 or octet_length(p_rows::text)>80000 then raise exception 'invalid list size'; end if;
 select jsonb_object_agg(a||'_'||b,0) into counts from unnest(array['0-2','3-5','6-9','10-13','14-17','18-59','60plus','unknown']) a cross join unnest(array['f','m','u']) b;
 for row_data in select value from jsonb_array_elements(p_rows) loop
  if jsonb_typeof(row_data) is distinct from 'object' then raise exception 'invalid row'; end if;
  if (select count(*) from jsonb_object_keys(row_data))<>3 or not (row_data ?& array['full_name','age','sex']) or jsonb_typeof(row_data->'full_name') is distinct from 'string' then raise exception 'invalid row'; end if;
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
  row_key=lower(regexp_replace(nm,'[[:space:]]+',' ','g'))||'|'||coalesce(age_value::text,'?');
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
 end loop;
 return report;
end $$;
commit;
