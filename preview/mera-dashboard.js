"use strict";

const MERA_PROGRAMS={EDU:"Educación",PROT:"Protección",WASH:"WASH",INS:"Entrega de insumos"};
const MERA_SUPPLIES={school:"Kits escolares",menstrual:"Kits de higiene menstrual",hygiene:"Insumos de higiene"};
const MERA_COLORS=["#2467a2","#0c8165","#ad6b22"];
const meraNumber=new Intl.NumberFormat("es-VE");
const meraValue=value=>value==null?"Sin datos":meraNumber.format(value);
const meraSum=(rows,read)=>rows.reduce((sum,row)=>{
 const value=read(row);
 return value==null?sum:(sum??0)+Number(value);
},null);
const meraSessions=rows=>meraSum(rows,row=>row.sessions)??0;
const meraSupplied=(rows,type)=>rows.some(row=>row.validated_reach>0)
 ?rows.reduce((sum,row)=>sum+row.supplies.reduce((quantity,item)=>quantity+(item.type===type?Number(item.quantity):0),0),0)
 :null;

function meraSupplyRows(rows){
 const totals=new Map();
 for(const row of rows){
  for(const item of row.supplies){
   const label=MERA_SUPPLIES[item.type]??item.label;
   totals.set(label,(totals.get(label)??0)+Number(item.quantity));
  }
 }
 return [...totals].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"es"));
}

function meraVulnerabilityValue(rows,key){
 return meraSum(rows,row=>row.vulnerabilities[key]?.total);
}

function meraGoals(rows,source,identity){
 const quantity={
  coverage:identity&&(identity.coverage_linked_attendances>0||identity.coverage_unlinked_attendances===0)?identity.coverage_unique_nna:null,
  ps_sessions:meraSessions(rows.filter(row=>["PS-GRUPAL","PS-INDIVIDUAL"].includes(row.activity_key))),
  hygiene:meraSessions(rows.filter(row=>row.activity_key==="HIGIENE")),
  school_kits:meraSupplied(rows,"school"),
  menstrual_kits:meraSupplied(rows,"menstrual")
 };
 return projectCatalog.indicators.filter(indicator=>indicator[source]!=null).map(indicator=>{
  const target=indicator[source],value=quantity[indicator.id]??null;
  return {indicator,target,value,pending:value==null?null:Math.max(0,target-value)};
 });
}

function meraTrend(ctx,canvas,rows){
 const left=76,right=748,top=32,bottom=212;
 const index=month=>Number(month.slice(0,4))*12+Number(month.slice(5,7));
 const first=index(rows[0][0]),span=Math.max(1,index(rows.at(-1)[0])-first);
 const scale=Math.max(1,Math.ceil(Math.max(...rows.map(([,value])=>value??0))/4));
 const xFor=month=>left+(index(month)-first)/span*(right-left);
 const yFor=value=>bottom-value/(4*scale)*(bottom-top);
 ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.font="15px system-ui";ctx.textBaseline="middle";
 for(let i=0;i<=4;i++){
  const value=i*scale,y=yFor(value);
  ctx.fillStyle="#e8eff5";ctx.fillRect(left,y,right-left,1);
  ctx.fillStyle="#18344d";ctx.textAlign="right";ctx.fillText(meraValue(value),left-9,y);
 }
 ctx.textAlign="center";
 const step=Math.ceil(rows.length/9);
 let previous=null;
 rows.forEach(([month,value],i)=>{
  const x=xFor(month);
  if(i%step===0||i===rows.length-1){ctx.fillStyle="#18344d";ctx.fillText(month,x,bottom+24)}
  if(value==null){previous=null;return}
  const y=yFor(value);
  if(previous&&index(month)-index(previous.month)===1){
   ctx.strokeStyle=MERA_COLORS[0];ctx.lineWidth=3;
   ctx.beginPath();ctx.moveTo(xFor(previous.month),yFor(previous.value));ctx.lineTo(x,y);ctx.stroke();
  }
  ctx.fillStyle=MERA_COLORS[0];ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();
  previous={month,value};
 });
}

function meraChart(title,headers,rows,{stacked=false,trend=false}={}){
 const figure=node("figure",null,"mera-chart");
 figure.append(node("h3",title));
 if(!rows.length||rows.every(row=>row.slice(1).every(value=>value==null))){
  figure.append(node("p","Sin datos para esta selección.","empty"));
  return figure;
 }
 if(stacked){
  const legend=node("p",null,"mera-legend");
  headers.slice(1).forEach((label,i)=>legend.append(node("span",label,"mera-key mera-key-"+i)));
  figure.append(legend);
 }
 const canvas=node("canvas");canvas.width=780;canvas.height=58+rows.length*38;
 const lineChart=trend&&rows.length>1;
 if(lineChart)canvas.height=258;
 canvas.setAttribute("role","img");canvas.setAttribute("aria-label",title+". Consulta el detalle numérico debajo.");
 const ctx=canvas.getContext("2d");
 if(ctx){
  if(lineChart)meraTrend(ctx,canvas,rows);
  else{
   const left=238,right=682,top=20,rowHeight=38;
   const max=Math.max(1,...rows.map(row=>row.slice(1).reduce((sum,n)=>sum+(n??0),0)));
   const capacity=right-left;
   ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.font="16px system-ui";ctx.textBaseline="middle";
   rows.forEach(([label,...values],i)=>{
    const y=top+i*rowHeight;
    let display=label;
    while(ctx.measureText(display).width>left-22)display=display.endsWith("…")?display.slice(0,-2)+"…":display.slice(0,-1)+"…";
    ctx.fillStyle="#18344d";ctx.fillText(display,10,y);
    ctx.fillStyle="#e8eff5";ctx.fillRect(left,y-9,capacity,18);
    let offset=left;
    values.forEach((value,j)=>{
     if(value==null)return;
     const width=value/max*capacity;
     ctx.fillStyle=MERA_COLORS[j%MERA_COLORS.length];ctx.fillRect(offset,y-9,width,18);offset+=width;
    });
    const total=values.every(value=>value==null)?null:values.reduce((sum,value)=>sum+(value??0),0);
    ctx.fillStyle="#18344d";ctx.fillText(total==null?"S/D":meraValue(total),right+10,y);
   });
  }
  const chart=node("div",null,"mera-chart-scroll");chart.append(canvas);figure.append(chart);
 }
 const data=node("details",null,"mera-chart-data");
 data.append(node("summary","Ver datos"),dataTable(headers,rows.map(([label,...values])=>[label,...values.map(meraValue)])));
 if(!ctx)data.open=true;
 figure.append(data);
 return figure;
}

function meraGoalPanel(rows,source,toDate,identity){
 const box=node("section",null,"card mera-goals"),scope=source==="integrated"?"Proyecto consolidado":phaseShort(source);
 box.append(node("h2","Avance del Marco Lógico"),
  node("p",scope+" · Acumulado del proyecto hasta "+toDate+". Los filtros de área, actividad y fecha inicial se aplican a los gráficos de atención.","section-caption"));
 const goals=meraGoals(rows,source,identity);
 const grid=node("div",null,"mera-goal-grid");
 for(const {indicator,target,value,pending} of goals.filter(goal=>["coverage","ps_sessions","hygiene","school_kits","menstrual_kits"].includes(goal.indicator.id))){
  const tile=node("div",null,"mera-goal");
  const h=node("h3",indicator.label);
  tile.append(h,node("p",indicator.code,"section-caption"));
  if(value!=null){
   const bar=node("progress");bar.max=target;bar.value=Math.min(value,target);bar.setAttribute("aria-label",indicator.label);
   tile.append(bar);
  }
  tile.append(node("p",meraValue(value)+" de "+meraValue(target),"mera-goal-total"),
   node("p",pending==null?"Avance pendiente de medición":meraValue(pending)+" pendientes · "+meraNumber.format(Math.round(value/target*100))+" %","section-caption"));
  if(indicator.id==="coverage"&&identity?.coverage_unlinked_attendances>0){
   tile.append(node("p",meraValue(identity.coverage_unlinked_attendances)+" asistencias de NNA elegibles siguen pendientes de vinculación. El avance refleja los códigos confirmados.","section-caption"));
  }
  grid.append(tile);
 }
 if(grid.childElementCount)box.append(grid);
 if(!goals.length){box.append(node("p","Esta fuente carece de metas propias en el Marco Lógico.","section-caption"));return box}
 const details=node("details",null,"mera-target-detail");
 details.append(node("summary","Ver todas las metas y su medición"),
  dataTable(["Indicador","Meta","Registrado","Pendiente","Medio de verificación"],goals.map(({indicator,value,pending})=>[
   indicator.code+" · "+indicator.label,formatTarget(indicator,source),value==null?"Por medir":meraValue(value),
   pending==null?"—":meraValue(pending),indicator.evidence
  ])));
 box.append(details);
 return box;
}

const MERA_METRICS={
 attendances:["Asistencias registradas",rows=>meraSum(rows,row=>row.attendances)],
 sessions:["Sesiones validadas",meraSessions],
 ...Object.fromEntries(HH_VULN.map(([key,label])=>[key,[label,rows=>meraVulnerabilityValue(rows,key)]])),
 ...Object.fromEntries(Object.entries(MERA_SUPPLIES).map(([key,label])=>[key,[label,rows=>meraSupplied(rows,key)]]))
};
const MERA_GROUPS={
 month:["Mes",row=>row.day.slice(0,7),key=>key],
 source:["Fuente",row=>row.phase,phaseShort],
 program:["Área",row=>row.program_code,key=>MERA_PROGRAMS[key]??key],
 activity:["Actividad",row=>row.activity_key,(key,row)=>activityCode(row)+" · "+activityLabel(row)]
};

function meraGrouped(rows,group,read){
 const [,key,label]=MERA_GROUPS[group];
 const groups=new Map();
 for(const row of rows){
  const id=key(row),items=groups.get(id)??[];
  items.push(row);groups.set(id,items);
 }
 return [...groups.entries()]
  .map(([id,items])=>[label(id,items[0]),read(items)])
  .sort((a,b)=>group==="month"?a[0].localeCompare(b[0]):(b[1]??-1)-(a[1]??-1)||a[0].localeCompare(b[0],"es"));
}

function meraResults(rows){
 const figures=node("div",null,"mera-chart-grid");
 const vulnerability=HH_VULN.map(([key,label])=>[label,meraVulnerabilityValue(rows,key),meraSum(rows,row=>row.vulnerabilities[key]?.reported)??0]);
 const supplyRows=meraSupplyRows(rows);
 const demographics=HH_AGES.map(([key,label])=>[label,...HH_SEX.map(([sex])=>meraSum(rows,row=>row.age_sex[key+"_"+sex]))]);
 figures.append(
  meraChart("Asistencias por edad y sexo",["Edad",...HH_SEX.map(([,label])=>label)],demographics,{stacked:true}),
  meraChart("Sesiones validadas por área",["Área","Sesiones"],meraGrouped(rows,"program",meraSessions)),
  meraChart("Asistencias por condición de atención",["Condición","Asistencias"],vulnerability.map(([label,value])=>[label,value])),
  meraChart("Insumos entregados",["Insumo","Unidades"],supplyRows)
 );
 const coverage=node("details",null,"mera-target-detail");
 coverage.append(node("summary","Cobertura del registro de condiciones"),
  dataTable(["Condición","Asistencias","Reportes validados con dato"],vulnerability.map(([label,value,count])=>[label,meraValue(value),meraValue(count)])));
 return [figures,coverage];
}

function meraIdentityPanel(identity,message=""){
 const panel=node("section",null,"card mera-identity");
 panel.append(node("h2","Beneficiarios únicos y recurrencia"));
 if(!identity){
  const status=node("p",message||"Consultando vínculos de asistencia…","status");
  status.setAttribute("role","status");panel.append(status);return panel;
 }
 const measurable=identity.linked_attendances>0||identity.unlinked_attendances===0;
 panel.append(metricCards([
  ["Beneficiarios únicos vinculados",meraValue(measurable?identity.unique_people:null)],
  ["Una sesión · No recurrentes",meraValue(measurable?identity.nonrecurrent_people:null)],
  ["Dos o más sesiones · Recurrentes",meraValue(measurable?identity.recurrent_people:null)],
  ["Asistencias sin vínculo",meraValue(identity.unlinked_attendances)]
 ]));
 panel.append(node("p","La recurrencia se calcula dentro de los filtros seleccionados. Una persona cuenta una vez en el total y una vez en cada tipo de actividad en el que participó. Los resultados por actividad pueden compartir personas.","section-caption"));
 if(identity.unlinked_attendances>0)panel.append(node("p","Las asistencias sin código aportan al total de participaciones. Los conteos de personas y recurrencia reflejan únicamente las filas vinculadas.","section-caption"));
 if(identity.activities.length)panel.append(dataTable(
  ["Actividad","Únicos","No recurrentes","Recurrentes","Asistencias vinculadas"],
  identity.activities.map(row=>[activityCode(row)+" · "+activityLabel(row),meraValue(row.unique_people),
   meraValue(row.nonrecurrent_people),meraValue(row.recurrent_people),meraValue(row.linked_attendances)])
 ));
 return panel;
}

function meraDashboard(project,alive){
 const box=node("div",null,"mera-dashboard"),filterBox=node("section",null,"card mera-filter"),filters=node("div",null,"grid");
 const [start,end]=projectCatalog.period,today=dateLocal(),lastDate=end<today?end:today;
 const from=fieldControl("Desde","date"),to=fieldControl("Hasta","date");
 from.e.value=start<lastDate?start:lastDate;from.e.max=to.e.max=today;to.e.value=lastDate;
 const phase=fieldControl("Fuente de financiamiento","select",[["","Todas"],...phaseRegistry.map(p=>[p.phase,phaseShort(p.phase)])]);
 const program=fieldControl("Área de intervención","select",[["","Todas"],...Object.entries(MERA_PROGRAMS)]);
 const activity=fieldControl("Actividad","select",[["","Todas"]]);
 const load=node("button","Consultar resultados","btn"),status=node("p",null,"status"),out=node("div");
 status.setAttribute("role","status");load.type="button";
 filters.append(from.l,to.l,phase.l,program.l,activity.l);
 filterBox.append(filters,load,status);
 const explorer=node("section",null,"card"),explorerFilters=node("div",null,"grid");
 const measure=fieldControl("Qué quieres medir","select",Object.entries(MERA_METRICS).map(([key,[label]])=>[key,label]));
 const group=fieldControl("Ver por","select",Object.entries(MERA_GROUPS).map(([key,[label]])=>[key,label]));
 const chart=node("div");explorerFilters.append(measure.l,group.l);
 explorer.append(node("h2","Explorar resultados"),explorerFilters,chart);
 const report=node("section",null,"card hh-consolidated");
 const narrative=fieldControl("Narrativa del informe","textarea");narrative.e.maxLength=16000;
 const reportStatus=node("p",null,"status"),actions=node("div",null,"actions");
 const pdf=node("button","Descargar informe con gráficos","btn"),print=node("button","Imprimir informe","btn secondary");
 pdf.type=print.type="button";pdf.disabled=print.disabled=true;reportStatus.setAttribute("role","status");
 actions.append(pdf,print);report.append(node("h2","Informe MERA"),narrative.l,actions,reportStatus);
 const inbox=coordinationInbox(project,alive,"mera",entry=>{
  const text=phaseShort(entry.phase)+" · "+entry.period_start+" a "+entry.period_end+"\n"+entry.narrative;
  const current=narrative.e.value.trim();
  if(current.includes(text)){reportStatus.textContent="Esta narrativa ya está incorporada.";return}
  const combined=[current,text].filter(Boolean).join("\n\n");
  if(combined.length>narrative.e.maxLength){reportStatus.textContent="Acorta la narrativa actual antes de incorporar otro informe.";return}
  narrative.e.value=combined;
  reportStatus.textContent="Narrativa de Coordinación incorporada con sus fechas y fuente.";
 });
 report.append(inbox.box);void inbox.refresh();
 box.append(filterBox,out,explorer,report);
 let data=null,version=0,identity=null,identityVersion=0,identityMessage="";

 function populateActivities(){
  const selection=activity.e.value,choices=new Map();
  for(const [code,label,area,key,,funding] of projectCatalog.activityDefinitions){
   if((!program.e.value||program.e.value===area)&&(!phase.e.value||funding==="both"||funding===phase.e.value))
    choices.set(key,code+" · "+label);
  }
  for(const row of data?.rows??[]){
   if((!program.e.value||row.program_code===program.e.value)&&(!phase.e.value||row.phase===phase.e.value))
    choices.set(row.activity_key,activityCode(row)+" · "+activityLabel(row));
  }
  activity.e.replaceChildren();
  for(const [key,label] of [["","Todas"],...choices]){
   const option=node("option",label);option.value=key;activity.e.append(option);
  }
  if(choices.has(selection))activity.e.value=selection;
 }

 function selection(){
  if(!data)return null;
  const sources=data.rows.filter(row=>!phase.e.value||row.phase===phase.e.value);
  const rows=sources.filter(row=>row.day>=data.from&&(!program.e.value||row.program_code===program.e.value)
   &&(!activity.e.value||row.activity_key===activity.e.value));
  const goalRows=sources.filter(row=>row.day>=start&&row.day<=end);
  return {rows,goalRows,source:phase.e.value||"integrated",cutoff:data.to<end?data.to:end};
 }

 function summary(rows){
  return metricCards([
   ["Sesiones validadas",meraValue(meraSessions(rows))],
   ["Asistencias registradas",meraValue(meraSum(rows,row=>row.attendances))],
   ["Kits escolares",meraValue(meraSupplied(rows,"school"))],
   ["Kits menstruales",meraValue(meraSupplied(rows,"menstrual"))],
   ["Asistencias de embarazadas",meraValue(meraVulnerabilityValue(rows,"pregnancy"))],
   ["Asistencias de NNA con discapacidad",meraValue(meraVulnerabilityValue(rows,"disability_nna"))]
  ]);
 }
 function notes(rows){
  const attendanceReports=meraSum(rows,row=>row.reports_with_reach)??0;
  const validatedReach=meraSum(rows,row=>row.validated_reach)??0;
  return node("p",meraValue(attendanceReports)+" reportes aportan asistencias. "+
   meraValue(validatedReach)+" de "+meraValue(meraSessions(rows))+
   " reportes validados tienen desagregados e insumos declarados. Las asistencias incluyen listas aprobadas por el profesional. "+
   "Una asistencia puede figurar en varias condiciones.","section-caption");
 }
 function explorerChart(rows){
  const [title,read]=MERA_METRICS[measure.e.value];
  return meraChart(title+" por "+MERA_GROUPS[group.e.value][0].toLowerCase(),[MERA_GROUPS[group.e.value][0],title],meraGrouped(rows,group.e.value,read),{trend:group.e.value==="month"});
 }
 function renderExplorer(){
  const current=selection();
  chart.replaceChildren(...(current?[explorerChart(current.rows)]:[]));
 }
 function render(){
  const current=selection();
  if(!current)return;
  const {rows,goalRows,source,cutoff}=current;
  const token=++identityVersion;
  const metrics=node("div"),goals=node("div");
  identity=null;identityMessage="";
  metrics.append(meraIdentityPanel(null));goals.append(meraGoalPanel(goalRows,source,cutoff,null));
  out.replaceChildren(summary(rows),notes(rows),metrics,...meraResults(rows),goals);
  renderExplorer();
  pdf.disabled=print.disabled=true;
  const args={
   p_project:project,p_from:data.from,p_to:data.to,p_phase:phase.e.value||null,
   p_program:program.e.value||null,p_activity:activity.e.value||null,p_goal_from:start,p_goal_to:cutoff
  };
  return rpc("hh_mera_recurrence",args).then(result=>{
   if(!alive()||token!==identityVersion||!data)return;
   if(!Array.isArray(result?.activities))throw Error("Invalid recurrence response");
   identity=result;
   metrics.replaceChildren(meraIdentityPanel(identity));goals.replaceChildren(meraGoalPanel(goalRows,source,cutoff,identity));
  }).catch(()=>{
   if(!alive()||token!==identityVersion||!data)return;
   identityMessage="No se pudieron consultar los vínculos. Puedes actualizar el tablero para intentarlo nuevamente.";
   metrics.replaceChildren(meraIdentityPanel(null,identityMessage));
  }).finally(()=>{
   if(alive()&&token===identityVersion&&data)pdf.disabled=print.disabled=false;
  });
 }

 async function query(){
  const token=++version;identityVersion++;data=null;out.replaceChildren();chart.replaceChildren();pdf.disabled=print.disabled=true;
  if(!from.e.value||!to.e.value||from.e.value>to.e.value||to.e.value>today){
   status.textContent="Selecciona un período válido.";load.disabled=false;return;
  }
  const fromDate=from.e.value,toDate=to.e.value;
  load.disabled=true;status.textContent="Consultando reportes…";
  try{
   const rows=await rpc("hh_mera_dashboard",{p_project:project,p_from:fromDate<start?fromDate:start,p_to:toDate});
   if(!alive()||token!==version)return;
   if(!Array.isArray(rows))throw Error("Respuesta inválida");
   data={rows,from:fromDate,to:toDate};populateActivities();await render();
   if(!alive()||token!==version)return;
   status.textContent=rows.length?"":"Sin reportes disponibles hasta la fecha seleccionada.";
  }catch{
   if(alive()&&token===version)status.textContent="No se pudo consultar el tablero. Intenta nuevamente.";
  }finally{
   if(alive()&&token===version)load.disabled=false;
  }
 }
 function exportReport(save){
  const current=selection();if(!current)return;
  const {rows,goalRows,source,cutoff}=current,content=node("div");
  const scope=source==="integrated"?"Todas las fuentes":phaseShort(source);
  const area=program.e.value?MERA_PROGRAMS[program.e.value]:"Todas las áreas";
  const chosen=activity.e.selectedOptions[0]?.textContent??"Todas";
  content.append(node("p",scope+" · "+area+" · Actividad: "+chosen),node("h3","Narrativa cualitativa"),
   node("p",narrative.e.value.trim()||"Sin narrativa incorporada."),summary(rows),notes(rows),
   meraIdentityPanel(identity,identityMessage),...meraResults(rows),explorerChart(rows),meraGoalPanel(goalRows,source,cutoff,identity));
  if(save===printReport)for(const detail of content.querySelectorAll("details"))detail.open=true;
  try{save("Informe MERA",projectCatalog.title+" · "+data.from+" a "+data.to,content)}
  catch{reportStatus.textContent="No se pudo generar el informe."}
 }
 pdf.onclick=()=>exportReport(savePdfReport);print.onclick=()=>exportReport(printReport);
 load.onclick=query;
 for(const {e} of [from,to])e.onchange=()=>{
  version++;identityVersion++;data=null;out.replaceChildren();chart.replaceChildren();load.disabled=false;pdf.disabled=print.disabled=true;
  status.textContent="Consulta los resultados para aplicar el nuevo período.";
 };
 phase.e.onchange=program.e.onchange=()=>{populateActivities();render()};
 activity.e.onchange=render;measure.e.onchange=group.e.onchange=renderExplorer;
 populateActivities();
 return {box,load:query};
}
