-- Adopt the consolidated proposal while retaining historical session references.
begin;
update humanhub.projects set name='Espacios de Apoyo y Educación Alternativa en Situación de Emergencias: fortalecimiento y ampliación de entornos protectores para la continuidad educativa y el bienestar psicosocial de NNA afectados por la emergencia sísmica en Venezuela.'
where code='EDUCO-SANDBOX';
update humanhub.project_phases f set title=p.name
from humanhub.projects p where p.id=f.project_id and p.code='EDUCO-SANDBOX';

create temporary table consolidated_activity (
 logical_code text, label text, program_code text, activity_key text, funding text
) on commit drop;
insert into consolidated_activity values
 ('A1.1', 'Sesiones grupales de apoyo psicosocial', 'PROT', 'PS-GRUPAL', 'both'),
 ('A1.2', 'Atención individual y canalización de casos', 'PROT', 'PS-INDIVIDUAL', 'both'),
 ('A1.3', 'Prevención de violencias, orientación familiar y formación de líderes', 'PROT', 'PREVENCION-VIOLENCIAS', 'both'),
 ('A1.4', 'Instalación de lavamanos portátiles y agua segura', 'WASH', 'PUNTOS-WASH', 'original'),
 ('A1.5', 'Jornadas de promoción de lavado de manos e higiene', 'WASH', 'HIGIENE', 'both'),
 ('A2.1', 'Habilitación y preparación pedagógica de Espacios Temporales de Aprendizaje (ETA)', 'EDU', 'ETA-PREPARACION', 'both'),
 ('A2.2', 'Distribución de kits escolares y de aprendizaje', 'INS', 'KIT-ESCOLAR', 'both'),
 ('A2.2', 'Distribución de kits de higiene menstrual', 'INS', 'KIT-MENSTRUAL', 'both'),
 ('A2.3', 'Jornadas educativas diferenciadas por edad y recuperación de aprendizajes', 'EDU', 'EDU-REFUERZO', 'both'),
 ('A2.4', 'Actividades de aprendizaje socioemocional (SEL)', 'EDU', 'SEL', 'both'),
 ('A2.5', 'Capacitación, apoyo psicosocial y bienestar del facilitador/equipo (cuidar al cuidador)', 'EDU', 'CUIDAR-CUIDADOR', 'both');

insert into humanhub.activity_types(project_id,program_code,activity_key,label)
select p.id,a.program_code,a.activity_key,a.label
from humanhub.projects p cross join consolidated_activity a
where p.code='EDUCO-SANDBOX'
on conflict(project_id,activity_key) do update set label=excluded.label;

insert into humanhub.activity_phase_links(project_id,program_code,activity_key,phase,logical_code)
select p.id,a.program_code,a.activity_key,f.phase,a.logical_code
from humanhub.projects p
join humanhub.project_phases f on f.project_id=p.id
cross join consolidated_activity a
where p.code='EDUCO-SANDBOX' and f.phase in ('original','expansion')
and (a.funding='both' or a.funding=f.phase)
on conflict do nothing;

insert into humanhub.indicators(project_id,code,label,kind)
select p.id,i.code,i.label,i.kind
from humanhub.projects p cross join (values
 ('coverage', 'NNA únicos de 3 a 17 años alcanzados', 'unique'),
 ('education', 'NNA únicos en refuerzo educativo', 'unique'),
 ('psychosocial', 'NNA únicos en apoyo psicosocial', 'unique'),
 ('ps_sessions', 'Sesiones de apoyo psicosocial individual y grupal', 'event'),
 ('ps_group', 'Sesiones grupales de apoyo psicosocial', 'event'),
 ('pap', 'Atenciones individuales / PAP', 'event'),
 ('violence', 'Talleres de orientación familiar (6 en la ampliación)', 'event'),
 ('caregivers', 'Madres, padres y cuidadores únicos vinculados', 'unique'),
 ('women', 'Mujeres, madres y cuidadoras orientadas', 'unique'),
 ('leaders', 'Líderes y facilitadores comunitarios formados', 'unique'),
 ('women_leaders', 'Lideresas comunitarias fortalecidas (incluidas en los 180)', 'unique'),
 ('teachers', 'Docentes / facilitadores únicos vinculados', 'unique'),
 ('facilitators', 'Facilitadores comunitarios capacitados', 'unique'),
 ('selfcare', 'Docentes y facilitadores fortalecidos (más equipo de campo sin cuota)', 'unique'),
 ('wash_points', 'Puntos de lavado de manos y agua segura operativos', 'stock'),
 ('hygiene', 'Jornadas comunitarias de promoción de higiene (mínimo)', 'event'),
 ('fixed', 'ETA fijos habilitados y operativos', 'stock'),
 ('mobile', 'Rutas móviles de atención comunitaria activas', 'stock'),
 ('eta', 'ETA habilitados y operativos', 'stock'),
 ('school_kits', 'Kits escolares y de aprendizaje entregados', 'event'),
 ('menstrual_kits', 'Kits de higiene menstrual entregados', 'event'),
 ('education_sessions', 'Sesiones de nivelación educativa', 'event'),
 ('sel', 'Actividades de aprendizaje socioemocional', 'event'),
 ('protection_routes', 'Espacios con rutas de protección verificadas y activas', 'stock'),
 ('communities', 'Comunidades priorizadas con intervención verificada', 'stock'),
 ('trips', 'Traslados logísticos ejecutados', 'event'),
 ('field_days', 'Jornadas comunitarias ejecutadas', 'event'),
 ('indirect', 'Familiares indirectos', 'unique'),
 ('quality', 'Asistencia pertinente, accesible, oportuna, segura y participativa', 'rate'),
 ('wellbeing', 'Mejora del bienestar psicosocial de NNA y cuidadores', 'rate'),
 ('continuity', 'Mejor acceso o continuidad educativa de NNA', 'rate'),
 ('case_route', 'Casos de desprotección con ruta activada y seguimiento', 'rate'),
 ('risk_knowledge', 'Capacidad para identificar riesgos y utilizar rutas', 'rate'),
 ('safe_water', 'NNA participantes con hábitos adecuados de higiene y agua segura', 'rate'),
 ('academic_sel', 'Avances académicos e integración socioemocional', 'rate'),
 ('sio2', 'NNA consultados que se sienten seguros, respetados y respaldados', 'rate'),
 ('sio1', 'NNA evaluados al inicio y al cierre que mejoran al menos una competencia', 'rate'),
 ('route_rate', 'ETA fijos y rutas móviles que aplican procedimientos de protección y retroalimentación', 'rate'),
 ('inclusion', 'NNA y cuidadores consultados que conocen los canales y valoran el trato inclusivo', 'rate'),
 ('education_regular', 'NNA inscritos con participación educativa regular', 'rate'),
 ('materials', 'Materiales formativos impresos', 'event'),
 ('direct', 'Participantes directos únicos', 'unique')
) i(code,label,kind)
where p.code='EDUCO-SANDBOX'
on conflict(project_id,code) do update set label=excluded.label;

create or replace function public.hh_pilot_options(p_project uuid)
returns table(space_id uuid,space_label text,program_code text,program_label text,activity_key text,activity_label text,phase text,logical_code text)
language sql stable security invoker set search_path='' as $$
 select sp.id,sp.name,l.program_code,g.label,l.activity_key,a.label,l.phase,l.logical_code
 from humanhub.spaces sp
 join humanhub.activity_phase_links l on l.project_id=sp.project_id
 join (values
 ('PS-GRUPAL', 'A1.1', 'both'),
 ('PS-INDIVIDUAL', 'A1.2', 'both'),
 ('PREVENCION-VIOLENCIAS', 'A1.3', 'both'),
 ('PUNTOS-WASH', 'A1.4', 'original'),
 ('HIGIENE', 'A1.5', 'both'),
 ('ETA-PREPARACION', 'A2.1', 'both'),
 ('KIT-ESCOLAR', 'A2.2', 'both'),
 ('KIT-MENSTRUAL', 'A2.2', 'both'),
 ('EDU-REFUERZO', 'A2.3', 'both'),
 ('SEL', 'A2.4', 'both'),
 ('CUIDAR-CUIDADOR', 'A2.5', 'both')
 ) planned(activity_key,logical_code,funding)
 on planned.activity_key=l.activity_key and planned.logical_code=l.logical_code
 and (planned.funding='both' or planned.funding=l.phase)
 join humanhub.activity_types a on a.project_id=l.project_id and a.activity_key=l.activity_key and a.program_code=l.program_code
 join humanhub.programs g on g.project_id=l.project_id and g.code=l.program_code
 where sp.project_id=p_project and sp.code='PILOT-01' and l.phase in ('original','expansion')
 and humanhub.pilot_role(p_project,array['field','coordinator','manager'])
 order by l.logical_code,a.label, l.phase;
$$;
commit;
