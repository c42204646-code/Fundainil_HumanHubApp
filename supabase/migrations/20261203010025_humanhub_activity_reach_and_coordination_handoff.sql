-- Supplemental delivery types are provisional activity references, not contract targets.
insert into humanhub.programs(project_id,code,label)
select id,'INS','Entrega de insumos' from humanhub.projects where code='EDUCO-SANDBOX' on conflict do nothing;
insert into humanhub.activity_types(project_id,program_code,activity_key,label)
select p.id,v.program,v.key,v.label from humanhub.projects p cross join (values
 ('INS','KIT-ESCOLAR','Entrega de kits escolares'),('INS','KIT-MENSTRUAL','Entrega de kits de higiene menstrual'),('INS','OTRO-INSUMO','Entrega de otros insumos'),('EDU','OTRA-EDU','Otra actividad educativa'),('PROT','OTRA-PROT','Otra actividad de protección'),('WASH','OTRA-WASH','Otra actividad WASH')
) v(program,key,label) where p.code='EDUCO-SANDBOX' on conflict do nothing;
insert into humanhub.activity_phase_links(project_id,program_code,activity_key,phase,logical_code)
select a.project_id,a.program_code,a.activity_key,v.phase,'POR-VALIDAR' from humanhub.activity_types a join humanhub.projects p on p.id=a.project_id cross join (values('original'),('expansion')) v(phase)
where p.code='EDUCO-SANDBOX' and a.activity_key in ('KIT-ESCOLAR','KIT-MENSTRUAL','OTRO-INSUMO','OTRA-EDU','OTRA-PROT','OTRA-WASH') on conflict do nothing;
create table humanhub.report_reach(
 report_id uuid primary key references humanhub.field_reports(id),
 age_sex jsonb not null, attendances integer not null check(attendances between 0 and 10000),
 vulnerabilities jsonb not null, supplies jsonb not null, other_activity text not null default '',
 created_at timestamptz not null default now()
);
alter table humanhub.report_reach enable row level security;
revoke all on humanhub.report_reach from public,anon,authenticated,service_role;
grant select on humanhub.report_reach to authenticated;
create policy reach_read on humanhub.report_reach for select to authenticated using(
 exists(select 1 from humanhub.field_reports r where r.id=report_id and humanhub.pilot_role(r.project_id,array['field','coordinator','manager','director']))
);
create function humanhub.add_report_reach(p_report uuid,p_age_sex jsonb,p_vulnerabilities jsonb,p_supplies jsonb,p_other text) returns void
language plpgsql security definer set search_path='' as $$
declare r record; k text; v jsonb; total integer:=0; z integer; item jsonb; typ text; seen text[]:=array[]::text[];
begin
 select f.project_id,f.author_id,f.state,s.activity_key into strict r from humanhub.field_reports f join humanhub.sessions s on s.id=f.session_id where f.id=p_report for update of f;
 if auth.uid() is null or r.author_id<>auth.uid() or r.state<>'review' or not exists(select 1 from humanhub.memberships m join humanhub.projects p on p.id=m.project_id where m.user_id=auth.uid() and m.project_id=r.project_id and m.active and m.role in ('field','coordinator','manager') and p.active and p.code='EDUCO-SANDBOX') then raise exception 'not authorized';end if;
 if jsonb_typeof(p_age_sex) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_age_sex))<>24 then raise exception 'invalid age/sex';end if;
 for k,v in select key,value from jsonb_each(p_age_sex) loop
  if k !~ '^(0-2|3-5|6-9|10-13|14-17|18-59|60plus|unknown)_(f|m|u)$' or jsonb_typeof(v)<>'number' or v::text !~ '^[0-9]{1,5}$' then raise exception 'invalid age/sex';end if;
  z:=v::text::integer;total:=total+z;
 end loop;
 if total>10000 then raise exception 'invalid total';end if;
 if jsonb_typeof(p_vulnerabilities) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_vulnerabilities))<>5 then raise exception 'invalid vulnerabilities';end if;
 for k,v in select key,value from jsonb_each(p_vulnerabilities) loop
  if k not in ('pregnancy','disability_nna','disability_adult','displacement','lactation') then raise exception 'invalid vulnerability';end if;
  if v='null'::jsonb then continue;end if;
  if jsonb_typeof(v)<>'number' or v::text !~ '^[0-9]{1,5}$' or v::text::integer>total then raise exception 'invalid vulnerability count';end if;
 end loop;
 if jsonb_typeof(p_supplies) is distinct from 'array' or jsonb_array_length(p_supplies)>10 then raise exception 'invalid supplies';end if;
 for item in select value from jsonb_array_elements(p_supplies) loop
  typ:=item->>'type';
  if typ is null or typ not in ('school','menstrual','hygiene','other') or typ=any(seen) or jsonb_typeof(item->'quantity') is distinct from 'number' or coalesce(item->>'quantity','') !~ '^[1-9][0-9]{0,4}$' or length(trim(coalesce(item->>'label',''))) not between 1 and 120 or (select count(*) from jsonb_object_keys(item))<>3 then raise exception 'invalid supply';end if;
  seen:=array_append(seen,typ);
 end loop;
 if r.activity_key='KIT-ESCOLAR' and not 'school'=any(seen) or r.activity_key='KIT-MENSTRUAL' and not 'menstrual'=any(seen) or r.activity_key='OTRO-INSUMO' and not ('other'=any(seen) or 'hygiene'=any(seen)) then raise exception 'delivery requires quantities';end if;
 if length(trim(coalesce(p_other,'')))>160 or (r.activity_key like 'OTRA-%' and length(trim(coalesce(p_other,'')))<3) then raise exception 'describe other activity';end if;
 insert into humanhub.report_reach(report_id,age_sex,attendances,vulnerabilities,supplies,other_activity)
 values(p_report,p_age_sex,total,p_vulnerabilities,p_supplies,trim(coalesce(p_other,'')));
end $$;
revoke all on function humanhub.add_report_reach(uuid,jsonb,jsonb,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function humanhub.add_report_reach(uuid,jsonb,jsonb,jsonb,text) to authenticated;
create function public.hh_submit_activity(p_project uuid,p_space uuid,p_day date,p_shift text,p_slot integer,p_phase text,p_program text,p_activity text,p_logical text,p_strategy text,p_outcome text,p_challenges text,p_photos jsonb,p_age_sex jsonb,p_vulnerabilities jsonb,p_supplies jsonb,p_other text) returns uuid
language plpgsql security invoker set search_path='' as $$
declare report uuid;
begin
 report:=public.hh_pilot_submit_photos(p_project,p_space,p_day,p_shift,p_slot,p_phase,p_program,p_activity,p_logical,p_strategy,p_outcome,p_challenges,p_photos);
 perform humanhub.add_report_reach(report,p_age_sex,p_vulnerabilities,p_supplies,p_other);
 return report;
end $$;
create function public.hh_report_reach(p_project uuid) returns table(report_id uuid,age_sex jsonb,attendances integer,vulnerabilities jsonb,supplies jsonb,other_activity text) language sql stable security invoker set search_path='' as $$
 select d.report_id,d.age_sex,d.attendances,d.vulnerabilities,d.supplies,d.other_activity from humanhub.report_reach d join humanhub.field_reports r on r.id=d.report_id where r.project_id=p_project and humanhub.pilot_role(p_project,array['field','coordinator','manager','director']) order by r.created_at desc limit 200
$$;
revoke all on function public.hh_submit_activity(uuid,uuid,date,text,integer,text,text,text,text,text,text,text,jsonb,jsonb,jsonb,jsonb,text),public.hh_report_reach(uuid) from public,anon,authenticated,service_role;
grant execute on function public.hh_submit_activity(uuid,uuid,date,text,integer,text,text,text,text,text,text,text,jsonb,jsonb,jsonb,jsonb,text),public.hh_report_reach(uuid) to authenticated;
-- Consolidated immutable snapshots: metrics calculated on server, not supplied by the browser.
create table humanhub.coordination_handoffs(
 id uuid primary key default gen_random_uuid(), project_id uuid not null references humanhub.projects(id),
 phase text not null check(phase in ('original','expansion')), period_start date not null, period_end date not null,
 metrics jsonb not null, narrative text not null check(length(narrative) between 1 and 8000),
 submitted_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 check(period_start<=period_end)
);
alter table humanhub.coordination_handoffs enable row level security;
revoke all on humanhub.coordination_handoffs from public,anon,authenticated,service_role;
create function humanhub.report_metrics(p_project uuid,p_phase text,p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from humanhub.memberships m join humanhub.projects p on p.id=m.project_id where m.user_id=auth.uid() and m.project_id=p_project and m.active and m.role in ('coordinator','manager','monitoring','director','auditor') and p.active and p.code='EDUCO-SANDBOX') then raise exception 'not authorized';end if;
 if p_phase not in ('original','expansion') or p_from is null or p_to is null or p_from>p_to or p_to>current_date then raise exception 'invalid period';end if;
 with validated as materialized (select distinct on(s.id) s.id,s.program_code,s.activity_key,s.logical_code,r.id report_id from humanhub.sessions s join humanhub.field_reports r on r.session_id=s.id and r.project_id=s.project_id where s.project_id=p_project and s.phase=p_phase and s.day between p_from and p_to and r.state='validated' order by s.id,r.revision desc),
 reach as materialized (select d.* from validated v join humanhub.report_reach d on d.report_id=v.report_id),
 age as (select j.key,sum(j.value::text::integer) total from reach cross join lateral jsonb_each(age_sex) j group by j.key),
 vuln as (select j.key,sum(case when j.value='null'::jsonb then null else j.value::text::integer end) total,count(*) filter(where j.value<>'null'::jsonb) reported from reach cross join lateral jsonb_each(vulnerabilities) j group by j.key),
 supplies as (select j->>'type' type,j->>'label' label,sum((j->>'quantity')::integer) quantity from reach cross join lateral jsonb_array_elements(supplies) j group by 1,2),
 activities as (select program_code,activity_key,logical_code,count(*) total from validated group by 1,2,3)
 select jsonb_build_object('sessions',(select count(*) from validated),'reports_with_reach',(select count(*) from reach),'attendances',(select sum(attendances) from reach),'age_sex',coalesce((select jsonb_object_agg(key,total) from age),'{}'::jsonb),'vulnerabilities',coalesce((select jsonb_object_agg(key,jsonb_build_object('total',total,'reported',reported)) from vuln),'{}'::jsonb),'supplies',coalesce((select jsonb_agg(to_jsonb(supplies) order by type,label) from supplies),'[]'::jsonb),'activities',coalesce((select jsonb_agg(to_jsonb(activities) order by program_code,activity_key) from activities),'[]'::jsonb),'unique_beneficiaries',null,'validated_report_ids',coalesce((select jsonb_agg(report_id order by report_id) from validated),'[]'::jsonb)) into result;
 return result;
end $$;
create function humanhub.send_coordination(p_project uuid,p_phase text,p_from date,p_to date,p_narrative text) returns uuid
language plpgsql security definer set search_path='' as $$
declare m jsonb; out_id uuid;
begin
 if auth.uid() is null or not exists(select 1 from humanhub.memberships m join humanhub.projects p on p.id=m.project_id where m.user_id=auth.uid() and m.project_id=p_project and m.active and m.role in ('coordinator','manager') and p.active and p.code='EDUCO-SANDBOX') then raise exception 'not authorized';end if;
 m:=humanhub.report_metrics(p_project,p_phase,p_from,p_to);
 if (m->>'sessions')::integer=0 then raise exception 'no validated reports';end if;
 insert into humanhub.coordination_handoffs(project_id,phase,period_start,period_end,metrics,narrative,submitted_by) values(p_project,p_phase,p_from,p_to,m,trim(p_narrative),auth.uid()) returning id into out_id;
 insert into humanhub.audit(project_id,actor_id,event,object_id) values(p_project,auth.uid(),'coordination_report_sent_to_mera',out_id);
 return out_id;
end $$;
create function humanhub.list_coordination(p_project uuid) returns table(id uuid,phase text,period_start date,period_end date,metrics jsonb,narrative text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from humanhub.memberships m join humanhub.projects p on p.id=m.project_id where m.user_id=auth.uid() and m.project_id=p_project and m.active and m.role in ('coordinator','manager','monitoring','director','auditor') and p.active and p.code='EDUCO-SANDBOX') then raise exception 'not authorized';end if;
 return query select h.id,h.phase,h.period_start,h.period_end,h.metrics,h.narrative,h.created_at from humanhub.coordination_handoffs h where h.project_id=p_project order by h.created_at desc limit 100;
end $$;
create function public.hh_report_metrics(p_project uuid,p_phase text,p_from date,p_to date) returns jsonb language sql stable security invoker set search_path='' as $$select humanhub.report_metrics(p_project,p_phase,p_from,p_to)$$;
create function public.hh_send_coordination(p_project uuid,p_phase text,p_from date,p_to date,p_narrative text) returns uuid language sql security invoker set search_path='' as $$select humanhub.send_coordination(p_project,p_phase,p_from,p_to,p_narrative)$$;
create function public.hh_coordination_inbox(p_project uuid) returns table(id uuid,phase text,period_start date,period_end date,metrics jsonb,narrative text,created_at timestamptz) language sql stable security invoker set search_path='' as $$select * from humanhub.list_coordination(p_project)$$;
revoke all on function humanhub.report_metrics(uuid,text,date,date),humanhub.send_coordination(uuid,text,date,date,text),humanhub.list_coordination(uuid),public.hh_report_metrics(uuid,text,date,date),public.hh_send_coordination(uuid,text,date,date,text),public.hh_coordination_inbox(uuid) from public,anon,authenticated,service_role;
grant execute on function humanhub.report_metrics(uuid,text,date,date),humanhub.send_coordination(uuid,text,date,date,text),humanhub.list_coordination(uuid),public.hh_report_metrics(uuid,text,date,date),public.hh_send_coordination(uuid,text,date,date,text),public.hh_coordination_inbox(uuid) to authenticated;
