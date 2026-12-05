-- Internal Coordination view over the submitted report revisions.
begin;
create function humanhub.coordinator_staff_progress(
 p_project uuid, p_from date, p_to date, p_phase text, p_program text
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not humanhub.pilot_role(p_project,array['coordinator','manager']) then
  raise exception 'not authorized' using errcode='42501';
 end if;
 if p_from is null or p_to is null or p_from>p_to or p_to>current_date
    or (p_phase is not null and p_phase not in ('original','expansion','shared'))
    or (p_program is not null and p_program not in ('EDU','PROT','WASH','INS')) then
  raise exception 'invalid progress filters' using errcode='22023';
 end if;

 with current_reports as materialized (
  select distinct on (s.id) r.id, r.author_id, r.state,
   s.phase, s.program_code, s.activity_key, s.logical_code
  from humanhub.sessions s
  join humanhub.field_reports r on r.session_id=s.id and r.project_id=s.project_id
  where s.project_id=p_project and s.day between p_from and p_to
    and (p_phase is null or s.phase=p_phase)
    and (p_program is null or s.program_code=p_program)
    and r.state in ('review','validated','returned')
  order by s.id,r.revision desc
 ),
 professional_ids as (
  select m.user_id from humanhub.memberships m
  where m.project_id=p_project and m.active and m.role='field'
  union
  select r.author_id from current_reports r
 ),
 professionals as (
  select i.user_id,
   coalesce(nullif(trim(s.full_name), ''),
    case when u.email::text ~ '^hh-[a-f0-9]{12}@humanhub\.invalid$'
      then upper(split_part(u.email::text,'@',1)) end,
    'Profesional '||left(i.user_id::text,8)) as name
  from professional_ids i
  left join humanhub.staff_profiles s on s.user_id=i.user_id
  left join auth.users u on u.id=i.user_id
 ),
 totals as (
  select r.author_id, r.phase, r.program_code, r.activity_key, r.logical_code, r.state,
   count(*) as reports, count(d.report_id) as reports_with_reach,
   sum(d.attendances) as attendances,
   sum(case when d.report_id is not null then coalesce(q.school,0) end) as school_kits,
   sum(case when d.report_id is not null then coalesce(q.menstrual,0) end) as menstrual_kits
  from current_reports r
  left join humanhub.report_reach d on d.report_id=r.id and r.state<>'returned'
  left join lateral (
   select sum((item->>'quantity')::integer) filter (where item->>'type'='school') as school,
    sum((item->>'quantity')::integer) filter (where item->>'type'='menstrual') as menstrual
   from jsonb_array_elements(d.supplies) item
  ) q on true
  group by r.author_id,r.phase,r.program_code,r.activity_key,r.logical_code,r.state
 )
 select jsonb_build_object(
  'professionals',coalesce((select jsonb_agg(to_jsonb(p) order by p.name,p.user_id) from professionals p),'[]'::jsonb),
  'activities',coalesce((select jsonb_agg(to_jsonb(t) order by t.activity_key,t.phase,t.state) from totals t),'[]'::jsonb)
 ) into result;
 return result;
end $$;

create function public.hh_coordinator_staff_progress(
 p_project uuid, p_from date, p_to date, p_phase text, p_program text
) returns jsonb
language sql stable security invoker set search_path='' as $$
 select humanhub.coordinator_staff_progress(p_project,p_from,p_to,p_phase,p_program);
$$;

revoke all on function humanhub.coordinator_staff_progress(uuid,date,date,text,text),
 public.hh_coordinator_staff_progress(uuid,date,date,text,text)
 from public,anon,authenticated,service_role;
grant execute on function humanhub.coordinator_staff_progress(uuid,date,date,text,text),
 public.hh_coordinator_staff_progress(uuid,date,date,text,text) to authenticated;
commit;
