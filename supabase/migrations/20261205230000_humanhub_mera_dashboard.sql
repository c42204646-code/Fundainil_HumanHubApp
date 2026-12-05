-- Aggregate field results for the MERA dashboard without exposing report or participant records.
begin;
create function humanhub.mera_dashboard(p_project uuid,p_from date,p_to date)
returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not humanhub.pilot_role(p_project,array['monitoring','coordinator','manager','director','auditor']) then
  raise exception 'not authorized' using errcode='42501';
 end if;
 if p_from is null or p_to is null or p_from>p_to or p_to>current_date then
  raise exception 'invalid date range' using errcode='22023';
 end if;

 with selected as materialized (
  select dense_rank() over(order by s.day,s.phase,s.program_code,s.activity_key,s.logical_code) as bucket,
   s.day,s.phase,s.program_code,s.activity_key,s.logical_code,v.id as validated_id,a.id as attendance_id
  from humanhub.sessions s
  left join lateral (
   select r.id from humanhub.field_reports r
   where r.project_id=s.project_id and r.session_id=s.id and r.state='validated'
   order by r.revision desc limit 1
  ) v on true
  -- Preserve the existing counting rule for professionally confirmed attendance lists.
  left join lateral (
   select r.id from humanhub.field_reports r
   join humanhub.report_reach d on d.report_id=r.id
   left join humanhub.participant_lists l on l.report_id=r.id
   where r.project_id=s.project_id and r.session_id=s.id
    and (r.state='validated' or (r.state='review' and l.confirmed_at is not null))
   order by r.revision desc limit 1
  ) a on true
  where s.project_id=p_project and s.day between p_from and p_to
   and (v.id is not null or a.id is not null)
 ),
 counts as (
  select s.bucket,s.day,s.phase,s.program_code,s.activity_key,s.logical_code,
   count(s.validated_id) as sessions, count(v.report_id) as validated_reach,
   count(a.report_id) as reports_with_reach,sum(a.attendances) as attendances
  from selected s
  left join humanhub.report_reach a on a.report_id=s.attendance_id
  left join humanhub.report_reach v on v.report_id=s.validated_id
  group by s.bucket,s.day,s.phase,s.program_code,s.activity_key,s.logical_code
 ),
 ages as (
  select s.bucket,j.key,sum(j.value::text::integer) as total from selected s
  join humanhub.report_reach d on d.report_id=s.attendance_id
  cross join lateral jsonb_each(d.age_sex) j group by s.bucket,j.key
 ),
 age_totals as (
  select bucket,jsonb_object_agg(key,total) as age_sex from ages group by bucket
 ),
 vulnerabilities as (
  select s.bucket,j.key,sum(nullif(j.value,'null'::jsonb)::text::integer) as total,
   count(*) filter(where j.value<>'null'::jsonb) as reported
  from selected s
  join humanhub.report_reach d on d.report_id=s.validated_id
  cross join lateral jsonb_each(d.vulnerabilities) j group by s.bucket,j.key
 ),
 vulnerability_totals as (
  select bucket,jsonb_object_agg(key,jsonb_build_object('total',total,'reported',reported)) as vulnerabilities
  from vulnerabilities group by bucket
 ),
 supplies as (
  select s.bucket,i->>'type' as type,i->>'label' as label,sum((i->>'quantity')::integer) as quantity
  from selected s
  join humanhub.report_reach d on d.report_id=s.validated_id
  cross join lateral jsonb_array_elements(d.supplies) i group by 1,2,3
 ),
 supply_totals as (
  select bucket,jsonb_agg(jsonb_build_object('type',type,'label',label,'quantity',quantity) order by type,label) as supplies
  from supplies group by bucket
 )
 select coalesce(jsonb_agg((to_jsonb(c)-'bucket')||jsonb_build_object(
  'age_sex',coalesce(a.age_sex,'{}'::jsonb),'vulnerabilities',coalesce(v.vulnerabilities,'{}'::jsonb),
  'supplies',coalesce(s.supplies,'[]'::jsonb)) order by c.bucket),'[]'::jsonb)
 into result
 from counts c left join age_totals a using(bucket)
 left join vulnerability_totals v using(bucket) left join supply_totals s using(bucket);
 return result;
end $$;

create function public.hh_mera_dashboard(p_project uuid,p_from date,p_to date)
returns jsonb
language sql stable security invoker set search_path='' as $$
 select humanhub.mera_dashboard(p_project,p_from,p_to);
$$;
revoke all on function humanhub.mera_dashboard(uuid,date,date),public.hh_mera_dashboard(uuid,date,date)
 from public,anon,authenticated,service_role;
grant execute on function humanhub.mera_dashboard(uuid,date,date),public.hh_mera_dashboard(uuid,date,date) to authenticated;
commit;
