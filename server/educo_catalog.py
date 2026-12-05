"""Marco Lógico de la Propuesta consolidada Fundainil-Educo."""
PROJECT_TITLE = "Espacios de Apoyo y Educación Alternativa en Situación de Emergencias: fortalecimiento y ampliación de entornos protectores para la continuidad educativa y el bienestar psicosocial de NNA afectados por la emergencia sísmica en Venezuela."
PROJECT_PERIOD = ["2026-10-05","2027-05-04"]
ACTIVITY_DEFINITIONS = [["A1.1", "Sesiones grupales de apoyo psicosocial", "PROT", "PS-GRUPAL", "ps_group", "both"], ["A1.2", "Atención individual y canalización de casos", "PROT", "PS-INDIVIDUAL", "pap", "both"], ["A1.3", "Prevención de violencias, orientación familiar y formación de líderes", "PROT", "PREVENCION-VIOLENCIAS", "violence", "both"], ["A1.4", "Instalación de lavamanos portátiles y agua segura", "WASH", "PUNTOS-WASH", "wash_points", "original"], ["A1.5", "Jornadas de promoción de lavado de manos e higiene", "WASH", "HIGIENE", "hygiene", "both"], ["A2.1", "Habilitación y preparación pedagógica de Espacios Temporales de Aprendizaje (ETA)", "EDU", "ETA-PREPARACION", "fixed", "both"], ["A2.2", "Distribución de kits escolares y de aprendizaje", "INS", "KIT-ESCOLAR", "school_kits", "both"], ["A2.2", "Distribución de kits de higiene menstrual", "INS", "KIT-MENSTRUAL", "menstrual_kits", "both"], ["A2.3", "Jornadas educativas diferenciadas por edad y recuperación de aprendizajes", "EDU", "EDU-REFUERZO", "education_sessions", "both"], ["A2.4", "Actividades de aprendizaje socioemocional (SEL)", "EDU", "SEL", "sel", "both"], ["A2.5", "Capacitación, apoyo psicosocial y bienestar del facilitador/equipo (cuidar al cuidador)", "EDU", "CUIDAR-CUIDADOR", "selfcare", "both"]]
INTEGRATED_TARGETS = {"coverage": 2800, "ps_sessions": 380, "women": 120, "leaders": 180, "women_leaders": 24, "selfcare": 160, "wash_points": 8, "hygiene": 4, "fixed": 4, "mobile": 4, "school_kits": 1100, "menstrual_kits": 750, "trips": 120, "indirect": 7964, "safe_water": 75, "sio2": 80, "sio1": 75, "route_rate": 100, "inclusion": 80, "education_regular": 80, "materials": 2000, "direct": 3236}

# (id, code, label, measurement, original, expansion, operational, evidence)
ROWS = [
 ("coverage","SO.1","NNA únicos de 3 a 17 años alcanzados","unique",1500,1300,None,"Listados codificados depurados"),
 ("education","R2 / A2.3–A2.4","NNA únicos en refuerzo educativo","unique",None,None,None,"Listados y registro pedagógico"),
 ("psychosocial","R1 / A1.1–A1.2","NNA únicos en apoyo psicosocial","unique",None,None,None,"Listas codificadas y fichas PS"),
 ("ps_sessions","R1.P4 / A1.1–A1.2","Sesiones de apoyo psicosocial individual y grupal","event",200,180,None,"Registro diferenciado de sesiones individuales y grupales"),
 ("ps_group","A1.1","Sesiones grupales de apoyo psicosocial","event",None,None,None,"Registro de sesiones"),
 ("pap","A1.2","Atenciones individuales / PAP","event",None,None,None,"Registro agregado de atención"),
 ("violence","R1.P5 / A1.3","Talleres de orientación familiar (6 en la ampliación)","event",None,6,None,"Fichas y asistencia"),
 ("caregivers","A1.3","Madres, padres y cuidadores únicos vinculados","unique",None,None,None,"Listados depurados"),
 ("women","R1.P5 / A1.3","Mujeres, madres y cuidadoras orientadas","unique",None,120,None,"Listados y fichas de orientación; subconjunto"),
 ("leaders","R1.P6 / A1.3","Líderes y facilitadores comunitarios formados","unique",130,50,None,"Asistencia y evaluación breve"),
 ("women_leaders","R1.P6 / A1.3","Lideresas comunitarias fortalecidas (incluidas en los 180)","unique",None,None,None,"Registro y evaluación; seis por comunidad"),
 ("teachers","A2.5","Docentes / facilitadores únicos vinculados","unique",None,None,None,"Listados depurados"),
 ("facilitators","A2.5","Facilitadores comunitarios capacitados","unique",None,None,None,"Listados y evaluación"),
 ("selfcare","R2.P4 / A2.5","Docentes y facilitadores fortalecidos (más equipo de campo sin cuota)","unique",160,None,None,"Registro de formación"),
 ("wash_points","R1.P3 / A1.4","Puntos de lavado de manos y agua segura operativos","stock",8,None,None,"Lista de cotejo y calidad del agua; sin nuevas instalaciones de ampliación"),
 ("hygiene","R1.P3 / A1.5","Jornadas comunitarias de promoción de higiene (mínimo)","event",None,None,None,"Registro de sesiones y lista de cotejo"),
 ("fixed","R1.P1 / A2.1","ETA fijos habilitados y operativos","stock",None,None,None,"Lista de verificación de funcionamiento"),
 ("mobile","R1.P2","Rutas móviles de atención comunitaria activas","stock",None,None,None,"Planificación y jornadas verificadas; no son equipos independientes"),
 ("eta","A2.1","ETA habilitados y operativos","stock",None,None,None,"Lista de cotejo; evitar duplicar espacios fijos"),
 ("school_kits","R2.P1 / A2.2","Kits escolares y de aprendizaje entregados","event",500,600,None,"Focalización, actas de entrega e inventario"),
 ("menstrual_kits","R2.P2 / A2.2","Kits de higiene menstrual entregados","event",400,350,None,"Diagnóstico de necesidad, actas confidenciales e inventario"),
 ("education_sessions","A2.3","Sesiones de nivelación educativa","event",None,None,None,"Planificación y registro de sesiones"),
 ("sel","A2.4","Actividades de aprendizaje socioemocional","event",None,None,None,"Registro pedagógico"),
 ("protection_routes","A1.2 / SO.1","Espacios con rutas de protección verificadas y activas","stock",None,None,None,"Protocolos y directorios; no sumar verificaciones"),
 ("communities","SO.1","Comunidades priorizadas con intervención verificada","stock",None,None,None,"Ficha territorial y evidencia"),
 ("trips","R1.P2","Traslados logísticos ejecutados","event",48,72,None,"Bitácora y comprobantes"),
 ("field_days","PLAN","Jornadas comunitarias ejecutadas","event",None,None,None,"Agenda y acta de jornada"),
 ("indirect","Población objetivo","Familiares indirectos","unique",None,None,None,"Caracterización familiar, excluir directos y duplicidades"),
 ("quality","OG-I1","Asistencia pertinente, accesible, oportuna, segura y participativa","rate",None,None,None,"Encuesta de percepción"),
 ("wellbeing","OG-I2","Mejora del bienestar psicosocial de NNA y cuidadores","rate",None,None,None,"Evaluación pre/post"),
 ("continuity","OG-I3","Mejor acceso o continuidad educativa de NNA","rate",None,None,None,"Evaluación y seguimiento educativo"),
 ("case_route","R1","Casos de desprotección con ruta activada y seguimiento","rate",None,None,None,"Registro agregado confidencial"),
 ("risk_knowledge","R1","Capacidad para identificar riesgos y utilizar rutas","rate",None,None,None,"Evaluación de aprendizaje"),
 ("safe_water","R1 / A1.5","NNA participantes con hábitos adecuados de higiene y agua segura","rate",None,None,None,"Lista de cotejo y evaluación"),
 ("academic_sel","R2","Avances académicos e integración socioemocional","rate",None,None,None,"Evaluaciones pre/post"),
 ("sio2","OG / SIO 2","NNA consultados que se sienten seguros, respetados y respaldados","rate",None,None,None,"Encuesta de percepción y satisfacción"),
 ("sio1","OG / SIO 1","NNA evaluados al inicio y al cierre que mejoran al menos una competencia","rate",None,None,None,"Evaluación inicial y final adaptada a edad"),
 ("route_rate","SO.1","ETA fijos y rutas móviles que aplican procedimientos de protección y retroalimentación","rate",None,None,None,"Listas de verificación de los 4 ETA fijos y 4 rutas móviles"),
 ("inclusion","SO.1","NNA y cuidadores consultados que conocen los canales y valoran el trato inclusivo","rate",None,None,None,"Encuestas a NNA y cuidadores"),
 ("education_regular","R2 / A2.3–A2.4","NNA inscritos con participación educativa regular","rate",None,None,None,"Registros de inscripción y asistencia"),
 ("materials","R1.P5 / A1.3","Materiales formativos impresos","event",1500,500,None,"Inventario y registros de entrega"),
 ("direct","Población objetivo","Participantes directos únicos","unique",None,None,None,"Registros individualizados y depurados"),
]
CATALOG = {r[0]:dict(id=r[0],code=r[1],label=r[2],kind=r[3],original=r[4],expansion=r[5],operational=r[6],evidence=r[7],integrated=INTEGRATED_TARGETS.get(r[0])) for r in ROWS}
AGES = ["3-5","6-9","10-13","14-17","18"]
COMMUNITIES = ["Naiguatá","Caraballeda","Caucagüita","Caricuao"]
ACTIVITIES = {
 "original":["A1.1", "A1.2", "A1.3", "A1.4", "A1.5", "A2.1", "A2.2", "A2.3", "A2.4", "A2.5"],
 "expansion":["A1.1", "A1.2", "A1.3", "A1.5", "A2.1", "A2.2", "A2.3", "A2.4", "A2.5"],
}
