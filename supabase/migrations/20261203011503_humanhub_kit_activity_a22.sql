-- A2.2 is documented in both project phases. Preserve previous report history.
insert into humanhub.activity_phase_links(project_id,program_code,activity_key,phase,logical_code)
select l.project_id,l.program_code,l.activity_key,l.phase,'A2.2'
from humanhub.activity_phase_links l join humanhub.projects p on p.id=l.project_id
where p.code='EDUCO-SANDBOX' and l.activity_key in ('KIT-ESCOLAR','KIT-MENSTRUAL') and l.logical_code='POR-VALIDAR' and l.phase in ('original','expansion')
on conflict do nothing;
create or replace function public.hh_pilot_options(p_project uuid)
returns table(space_id uuid,space_label text,program_code text,program_label text,activity_key text,activity_label text,phase text,logical_code text)
language sql stable security invoker set search_path='' as $$
 select sp.id,sp.name,l.program_code,g.label,l.activity_key,a.label,l.phase,l.logical_code
 from humanhub.spaces sp join humanhub.activity_phase_links l on l.project_id=sp.project_id
 join humanhub.activity_types a on a.project_id=l.project_id and a.activity_key=l.activity_key and a.program_code=l.program_code
 join humanhub.programs g on g.project_id=l.project_id and g.code=l.program_code
 where sp.project_id=p_project and sp.code='PILOT-01'
 and humanhub.pilot_role(p_project,array['field','coordinator','manager'])
 and not(l.activity_key in ('KIT-ESCOLAR','KIT-MENSTRUAL') and l.logical_code<>'A2.2')
 order by g.label,l.phase,a.label;
$$;
