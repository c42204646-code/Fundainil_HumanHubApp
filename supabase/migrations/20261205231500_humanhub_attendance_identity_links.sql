-- Reuse the project participant registry for professionally confirmed nominal attendance.
begin;
create table humanhub.nominal_identity_links (
 report_id uuid not null,
 row_number integer not null,
 project_id uuid not null,
 participant_id uuid not null,
 primary key(report_id,row_number),
 unique(report_id,participant_id),
 foreign key(report_id,row_number) references humanhub.participant_list_items(report_id,row_number) on delete cascade,
 foreign key(project_id,participant_id) references humanhub.project_participants(project_id,participant_id)
);
alter table humanhub.nominal_identity_links enable row level security;
revoke all on humanhub.nominal_identity_links from public,anon,authenticated,service_role;

create function humanhub.normalized_participant_name(p_name text) returns text
language sql immutable strict set search_path='' as $$
 select lower(btrim(regexp_replace(p_name,'[[:space:]]+',' ','g')));
$$;
create index participant_list_normalized_name on humanhub.participant_list_items
 (humanhub.normalized_participant_name(full_name));

create function humanhub.find_participant_codes(p_project uuid,p_name text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not humanhub.pilot_role(p_project,array['field','coordinator','manager']) then
  raise exception 'not authorized' using errcode='42501';
 end if;
 if p_name is null or char_length(btrim(p_name)) not between 3 and 120 then
  raise exception 'invalid name' using errcode='22023';
 end if;
 return (select coalesce(jsonb_agg(matches.code order by matches.code),'[]'::jsonb) from (
  select distinct p.code
  from humanhub.participant_list_items i
  join humanhub.nominal_identity_links l using(report_id,row_number)
  join humanhub.participants p on p.id=l.participant_id
  where l.project_id=p_project and humanhub.normalized_participant_name(i.full_name)=humanhub.normalized_participant_name(p_name)
  order by p.code limit 20
 ) matches);
end $$;

create function humanhub.nominal_identity_codes(p_project uuid,p_report uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from humanhub.field_reports r
  where r.project_id=p_project and r.id=p_report and (
   (r.author_id=auth.uid() and humanhub.pilot_role(p_project,array['field','coordinator','manager']))
   or humanhub.pilot_role(p_project,array['manager'])
  )) then raise exception 'not authorized' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('row_number',l.row_number,'code',p.code) order by l.row_number),'[]'::jsonb)
  from humanhub.nominal_identity_links l join humanhub.participants p on p.id=l.participant_id
  where l.project_id=p_project and l.report_id=p_report);
end $$;

create function humanhub.update_nominal_identity_codes(p_project uuid,p_report uuid,p_changes jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare change jsonb; row_no integer; age_at_session integer; actual text; target text; participant uuid; tries integer; normalized_name text;
begin
 if auth.uid() is null then raise exception 'not authorized' using errcode='42501'; end if;
 perform 1 from humanhub.field_reports r join humanhub.participant_lists l on l.report_id=r.id
  where r.project_id=p_project and r.id=p_report and r.state in ('review','validated') and (
   (r.author_id=auth.uid() and humanhub.pilot_role(p_project,array['field','coordinator','manager']))
   or humanhub.pilot_role(p_project,array['manager'])
  ) for update of r;
 if not found then raise exception 'not authorized' using errcode='42501'; end if;
 if jsonb_typeof(p_changes) is distinct from 'array' then raise exception 'invalid changes' using errcode='22023'; end if;
 if jsonb_array_length(p_changes) not between 1 and 100 then raise exception 'invalid changes' using errcode='22023'; end if;
 if (select count(distinct x->>'row_number') from jsonb_array_elements(p_changes) x)<>jsonb_array_length(p_changes) then
  raise exception 'duplicate attendance row' using errcode='22023';
 end if;
 -- Lock the report for both comparison and replacement. Remove only changed rows to allow code swaps.
 for change in select value from jsonb_array_elements(p_changes) loop
  if jsonb_typeof(change)<>'object' or not (change ?& array['row_number','expected_code','code'])
    or jsonb_typeof(change->'row_number')<>'number' or coalesce(change->>'row_number','') !~ '^[0-9]{1,3}$'
    or jsonb_typeof(change->'expected_code') not in ('null','string') or jsonb_typeof(change->'code') not in ('null','string') then
   raise exception 'invalid row link' using errcode='22023';
  end if;
  row_no:=(change->>'row_number')::integer;
  select i.age,p.code into age_at_session,actual from humanhub.participant_list_items i
   left join humanhub.nominal_identity_links l using(report_id,row_number)
   left join humanhub.participants p on p.id=l.participant_id
   where i.report_id=p_report and i.row_number=row_no;
  if not found then raise exception 'unknown attendance row' using errcode='22023'; end if;
  if actual is distinct from change->>'expected_code' then raise exception 'attendance links have changed' using errcode='40001'; end if;
  target:=change->>'code';
  if target in ('new','new_distinct') and age_at_session is null then raise exception 'age required to issue code' using errcode='22023'; end if;
  if target is not null and target not in ('new','new_distinct') and target !~ '^HH-[A-F0-9]{12}$' then raise exception 'invalid participant code' using errcode='22023'; end if;
 end loop;

 delete from humanhub.nominal_identity_links l
 using jsonb_array_elements(p_changes) x
 where l.report_id=p_report and l.row_number=(x->>'row_number')::integer
 and (x->>'code') is distinct from (x->>'expected_code');

 for change in
  select x.value from jsonb_array_elements(p_changes) x
  join humanhub.participant_list_items i on i.report_id=p_report and i.row_number=(x.value->>'row_number')::integer
  order by humanhub.normalized_participant_name(i.full_name)
 loop
  target:=change->>'code';
  if target is null or target is not distinct from change->>'expected_code' then continue; end if;
  row_no:=(change->>'row_number')::integer;
  if target in ('new','new_distinct') then
   select i.age,humanhub.normalized_participant_name(i.full_name) into strict age_at_session,normalized_name
    from humanhub.participant_list_items i where i.report_id=p_report and i.row_number=row_no;
   perform pg_advisory_xact_lock(hashtextextended(p_project::text||':'||normalized_name,0));
   if target='new' and ((change->>'expected_code') is not null or exists(
    select 1 from humanhub.nominal_identity_links l
    join humanhub.participant_list_items i using(report_id,row_number)
    where l.project_id=p_project and l.report_id<>p_report
     and humanhub.normalized_participant_name(i.full_name)=normalized_name
   )) then raise exception 'possible existing participant; check codes' using errcode='23505'; end if;
   participant:=null;
   for tries in 1..8 loop
    target:='HH-'||upper(left(replace(gen_random_uuid()::text,'-',''),12));
    if target like 'HH-FFFF%' then continue; end if;
    insert into humanhub.participants(code,category) values(target,case when age_at_session<18 then 'NNA' else 'Adulto' end)
     on conflict(code) do nothing returning id into participant;
    exit when participant is not null;
   end loop;
   if participant is null then raise exception 'could not issue participant code'; end if;
   insert into humanhub.project_participants(project_id,participant_id) values(p_project,participant);
  else
   select p.id into participant from humanhub.participants p join humanhub.project_participants pp on pp.participant_id=p.id
    where pp.project_id=p_project and p.code=target;
   if not found then raise exception 'participant code not found in project' using errcode='22023'; end if;
  end if;
  insert into humanhub.nominal_identity_links(report_id,row_number,project_id,participant_id)
   values(p_report,row_no,p_project,participant);
 end loop;
 insert into humanhub.audit(project_id,actor_id,event,object_id)
  values(p_project,auth.uid(),'nominal_attendance_identity_linked',p_report);
 return humanhub.nominal_identity_codes(p_project,p_report);
end $$;

create function public.hh_find_participant_codes(p_project uuid,p_name text) returns jsonb
language sql stable security invoker set search_path='' as $$select humanhub.find_participant_codes(p_project,p_name)$$;
create function public.hh_nominal_identity_codes(p_project uuid,p_report uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select humanhub.nominal_identity_codes(p_project,p_report)$$;
create function public.hh_update_nominal_identity_codes(p_project uuid,p_report uuid,p_changes jsonb) returns jsonb
language sql volatile security invoker set search_path='' as $$select humanhub.update_nominal_identity_codes(p_project,p_report,p_changes)$$;
revoke all on function humanhub.normalized_participant_name(text),humanhub.find_participant_codes(uuid,text),
 humanhub.nominal_identity_codes(uuid,uuid),humanhub.update_nominal_identity_codes(uuid,uuid,jsonb),
 public.hh_find_participant_codes(uuid,text),public.hh_nominal_identity_codes(uuid,uuid),public.hh_update_nominal_identity_codes(uuid,uuid,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function humanhub.normalized_participant_name(text),humanhub.find_participant_codes(uuid,text),humanhub.nominal_identity_codes(uuid,uuid),
 humanhub.update_nominal_identity_codes(uuid,uuid,jsonb),public.hh_find_participant_codes(uuid,text),
 public.hh_nominal_identity_codes(uuid,uuid),public.hh_update_nominal_identity_codes(uuid,uuid,jsonb) to authenticated;

create or replace function public.hh_submit_nominal_activity(
 p_project uuid,p_space uuid,p_day date,p_shift text,p_slot integer,p_phase text,p_program text,p_activity text,p_logical text,p_strategy text,p_outcome text,p_challenges text,p_photos jsonb,p_age_sex jsonb,p_vulnerabilities jsonb,p_supplies jsonb,p_other text,p_rows jsonb,p_method text,p_authorized boolean
) returns uuid language plpgsql security invoker set search_path='' as $$
declare row_data jsonb; nm text; age_value integer; sex_value text; group_age text; sex_key text; key_name text; counts jsonb; report uuid; i integer:=0; seen text[]:=array[]::text[]; row_key text; code text; links jsonb:='[]'::jsonb;
begin
 if auth.uid() is null or not humanhub.pilot_role(p_project,array['field','coordinator','manager']) or p_authorized is distinct from true then raise exception 'not authorized'; end if;
 if p_method is null or p_method not in ('manual','ai_local','mixed') then raise exception 'invalid method'; end if;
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
