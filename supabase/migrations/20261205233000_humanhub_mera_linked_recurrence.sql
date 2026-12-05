-- Calculate recurrence inside the database. Return counts only, across both funding streams.
begin;
create function humanhub.mera_recurrence(
 p_project uuid,p_from date,p_to date,p_phase text,p_program text,p_activity text,p_goal_from date,p_goal_to date
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; coverage_activities text[]:=array['PS-GRUPAL','PS-INDIVIDUAL','PREVENCION-VIOLENCIAS','EDU-REFUERZO','SEL'];
begin
 if auth.uid() is null or not humanhub.pilot_role(p_project,array['monitoring','coordinator','manager','director','auditor']) then
  raise exception 'not authorized' using errcode='42501';
 end if;
 if p_from is null or p_to is null or p_goal_from is null or p_goal_to is null
  or p_from>p_to or p_to>current_date or p_goal_to>p_to
  or (p_phase is not null and p_phase not in ('original','expansion','shared')) then
  raise exception 'invalid recurrence filters' using errcode='22023';
 end if;

 with sessions as materialized (
  select s.id,s.day,s.program_code,s.activity_key,s.logical_code,eligible.id as report_id,
   eligible.state,eligible.attendances,eligible.age_sex
  from humanhub.sessions s
  join lateral (
   select r.id,r.state,d.attendances,d.age_sex
   from humanhub.field_reports r
   join humanhub.report_reach d on d.report_id=r.id
   left join humanhub.participant_lists l on l.report_id=r.id
   where r.project_id=s.project_id and r.session_id=s.id
    and (r.state='validated' or (r.state='review' and l.confirmed_at is not null))
   order by r.revision desc limit 1
  ) eligible on true
  where s.project_id=p_project and s.day between least(p_from,p_goal_from) and p_to
   and (p_phase is null or s.phase=p_phase)
 ),
 attendance_links as materialized (
  select s.id,s.day,s.program_code,s.activity_key,s.logical_code,l.participant_id,i.age
  from sessions s join humanhub.nominal_identity_links l on l.report_id=s.report_id
  join humanhub.participant_list_items i on i.report_id=l.report_id and i.row_number=l.row_number
  union
  select s.id,s.day,s.program_code,s.activity_key,s.logical_code,a.participant_id,b.age_at_session
  from sessions s
  join humanhub.pilot_coded_reports pr on pr.report_id=s.report_id
  join humanhub.attendance a on a.batch_id=pr.batch_id and a.session_id=s.id and a.project_id=p_project
  join humanhub.batch_rows b on b.batch_id=a.batch_id and b.participant_id=a.participant_id
  where s.state='validated'
 ),
 period_sessions as (
  select * from sessions s where s.day between p_from and p_to
   and (p_program is null or s.program_code=p_program)
   and (p_activity is null or s.activity_key=p_activity)
 ),
 period_links as materialized (
  select a.* from attendance_links a join period_sessions s using(id)
 ),
 people as (
  select participant_id,count(distinct id) as visits from period_links group by participant_id
 ),
 activity_people as (
  select a.activity_key,a.participant_id,min(a.logical_code) as logical_code,count(distinct a.id) as visits
  from period_links a group by a.activity_key,a.participant_id
 ),
 activity_counts as (
  select activity_key,min(logical_code) as logical_code,count(*) as unique_people,
   count(*) filter(where visits>1) as recurrent_people,count(*) filter(where visits=1) as nonrecurrent_people,
   sum(visits) as linked_attendances
  from activity_people group by activity_key
 ),
 goal_links as (
  select distinct a.id,a.participant_id from attendance_links a
  where a.day between p_goal_from and p_goal_to and a.age between 3 and 17 and a.activity_key=any(coverage_activities)
 ),
 goal_attendances as (
  select coalesce(sum(value::integer),0) as total
  from sessions s cross join lateral jsonb_each_text(s.age_sex)
  where s.day between p_goal_from and p_goal_to and s.activity_key=any(coverage_activities)
    and key ~ '^(3-5|6-9|10-13|14-17)_(f|m|u)$'
 )
 select jsonb_build_object(
  'unique_people',(select count(*) from people),
  'nonrecurrent_people',(select count(*) from people where visits=1),
  'recurrent_people',(select count(*) from people where visits>1),
  'linked_attendances',(select count(distinct (id,participant_id)) from period_links),
  'unlinked_attendances',greatest((select coalesce(sum(attendances),0) from period_sessions)
    -(select count(distinct (id,participant_id)) from period_links),0),
  'activities',coalesce((select jsonb_agg(to_jsonb(a) order by a.activity_key) from activity_counts a),'[]'::jsonb),
  'coverage_unique_nna',(select count(distinct participant_id) from goal_links),
  'coverage_linked_attendances',(select count(*) from goal_links),
  'coverage_unlinked_attendances',greatest((select total from goal_attendances)-(select count(*) from goal_links),0)
 ) into result;
 return result;
end $$;

create function public.hh_mera_recurrence(
 p_project uuid,p_from date,p_to date,p_phase text,p_program text,p_activity text,p_goal_from date,p_goal_to date
) returns jsonb
language sql stable security invoker set search_path='' as $$
 select humanhub.mera_recurrence(p_project,p_from,p_to,p_phase,p_program,p_activity,p_goal_from,p_goal_to);
$$;
revoke all on function humanhub.mera_recurrence(uuid,date,date,text,text,text,date,date),
 public.hh_mera_recurrence(uuid,date,date,text,text,text,date,date) from public,anon,authenticated,service_role;
grant execute on function humanhub.mera_recurrence(uuid,date,date,text,text,text,date,date),
 public.hh_mera_recurrence(uuid,date,date,text,text,text,date,date) to authenticated;
commit;
