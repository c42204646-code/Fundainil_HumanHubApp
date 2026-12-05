begin;
create or replace function humanhub.report_metrics(p_project uuid,p_phase text,p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from humanhub.memberships m join humanhub.projects p on p.id=m.project_id where m.user_id=auth.uid() and m.project_id=p_project and m.active and m.role in ('coordinator','manager','monitoring','director','auditor') and p.active and p.code='EDUCO-SANDBOX') then raise exception 'not authorized';end if;
 if p_phase not in ('original','expansion') or p_from is null or p_to is null or p_from>p_to or p_to>current_date then raise exception 'invalid period';end if;
 with validated as materialized (select distinct on(s.id) s.id,s.program_code,s.activity_key,s.logical_code,r.id report_id from humanhub.sessions s join humanhub.field_reports r on r.session_id=s.id and r.project_id=s.project_id where s.project_id=p_project and s.phase=p_phase and s.day between p_from and p_to and r.state='validated' order by s.id,r.revision desc),
 -- A confirmed nominal list contributes even while coordination reviews the report.
 -- Select one eligible revision per session so retries and corrections cannot double-count.
 reach_reports as materialized (
  select distinct on (s.id) r.id as report_id
  from humanhub.sessions s
  join humanhub.field_reports r on r.session_id=s.id and r.project_id=s.project_id
  join humanhub.report_reach d on d.report_id=r.id
  left join humanhub.participant_lists l on l.report_id=r.id
  where s.project_id=p_project and s.phase=p_phase and s.day between p_from and p_to
    and (r.state='validated' or (r.state='review' and l.confirmed_at is not null))
  order by s.id,r.revision desc,r.id
 ),
 reach as materialized (select d.* from reach_reports rr join humanhub.report_reach d on d.report_id=rr.report_id),
 age as (select j.key,sum(j.value::text::integer) total from reach cross join lateral jsonb_each(age_sex) j group by j.key),
 vuln as (select j.key,sum(case when j.value='null'::jsonb then null else j.value::text::integer end) total,count(*) filter(where j.value<>'null'::jsonb) reported from validated v join humanhub.report_reach d on d.report_id=v.report_id cross join lateral jsonb_each(d.vulnerabilities) j group by j.key),
 supplies as (select j->>'type' type,j->>'label' label,sum((j->>'quantity')::integer) quantity from validated v join humanhub.report_reach d on d.report_id=v.report_id cross join lateral jsonb_array_elements(d.supplies) j group by 1,2),
 activities as (select program_code,activity_key,logical_code,count(*) total from validated group by 1,2,3)
 select jsonb_build_object('sessions',(select count(*) from validated),'reports_with_reach',(select count(*) from reach),'attendances',(select sum(attendances) from reach),'age_sex',coalesce((select jsonb_object_agg(key,total) from age),'{}'::jsonb),'vulnerabilities',coalesce((select jsonb_object_agg(key,jsonb_build_object('total',total,'reported',reported)) from vuln),'{}'::jsonb),'supplies',coalesce((select jsonb_agg(to_jsonb(supplies) order by type,label) from supplies),'[]'::jsonb),'activities',coalesce((select jsonb_agg(to_jsonb(activities) order by program_code,activity_key) from activities),'[]'::jsonb),'unique_beneficiaries',null,'validated_report_ids',coalesce((select jsonb_agg(report_id order by report_id) from validated),'[]'::jsonb)) into result;
 return result;
end $$;
commit;
