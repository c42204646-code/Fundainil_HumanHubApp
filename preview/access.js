"use strict";
// Only the publishable key may be present in browser source. Access token stays in memory.
const BASE="https://wakitroyztkypiadasyh.supabase.co", KEY="sb_publishable_tqWlxKplCrx01YR7j61FJw_Gku8Tsg6";
let accessToken=null,expiryTimer=null,authEpoch=0,projects=[],panelEpoch=0,currentLogin="";
let inviteToken="",recoveryToken="",emailRecoveryToken="";
const loginAlias=value=>/^HH-[A-F0-9]{12}$/i.test(value)?value.toLowerCase()+"@humanhub.invalid":value;
const displayLogin=value=>/^hh-[a-f0-9]{12}@humanhub\.invalid$/i.test(value)?value.split("@")[0].toUpperCase():value;
const $=id=>document.getElementById(id);
const message=t=>{$("message").textContent=t};
const node=(tag,t,cls)=>{const e=document.createElement(tag);if(t!=null)e.textContent=t;if(cls)e.className=cls;return e};
async function api(path,method="GET",payload,token=accessToken){
 const headers={apikey:KEY,Accept:"application/json"};
 if(token)headers.Authorization="Bearer "+token;
 if(payload!==undefined)headers["Content-Type"]="application/json";
 const res=await fetch(BASE+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload),cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});
 if(!res.ok)throw new Error("HTTP "+res.status);
 return res.status===204?null:await res.json();
}
function reset(text){
 authEpoch++;panelEpoch++;$("workspace").classList.remove("module-active");phaseRegistry=[];accessToken=null;projects=[];currentLogin="";clearTimeout(expiryTimer);
 if($("pilot-panel"))$("pilot-panel").replaceChildren();$("staff-panel").replaceChildren();$("staff-panel").hidden=true;$("enrollment").hidden=true;$("signup-password").value="";$("signup-submit").disabled=false;$("workspace").hidden=true;$("signin").hidden=false;$("projects").replaceChildren();$("catalog-content").replaceChildren();$("catalog").hidden=true;$("password").value="";$("login").disabled=false;
 message(text??"");
}
function renderProjects(){
 const container=$("projects");container.replaceChildren();
 for(const p of projects){
  const box=node("section",null,"card institutional-project");const welcome=node("div",null,"welcome");const logo=node("img",null,"educo-logo");logo.src="/intelligence/educo-logo.svg";logo.alt="Educo";welcome.append(logo,node("h1","¿Qué deseas realizar?"),node("p","Selecciona tu área de trabajo."));box.append(welcome,node("p","Rol asignado: "+({field:"Campo",coordinator:"Coordinación",monitoring:"MERA",manager:"Gerencia",director:"Dirección",auditor:"Auditoría"}[p.member_role]??"No reconocido")));
  const grid=node("div",null,"project-grid");
  for(const [allowed,label,mode] of [[p.field_access,"Reporte de campo","field"],[p.coord_access,"Coordinación","coord"],[p.mera_access,"MERA","mera"]]){
   const card=node("div",null,"tile");card.append(node("span",({field:"✎",coord:"▤",mera:"▥"})[mode],"symbol"),node("h2",label),node("p",({field:"Registro diario de actividades y evidencias",coord:"Supervisión, validación e informes",mera:"Monitoreo de metas y resultados"})[mode]),node("span",allowed?"Acceso autorizado":"Sin permiso","tag "+(allowed?"green":"orange")));if(allowed&&p.project_code==="EDUCO-SANDBOX"){const b=node("button","Abrir módulo","btn");b.type="button";b.onclick=()=>openPilot(p.project_id,mode);card.append(b)}grid.append(card);
  }
  box.append(grid);
  const b=node("button","Consultar catálogo en Supabase","btn secondary");b.type="button";b.addEventListener("click",()=>readCatalog(p.project_id));box.append(b);container.append(box);
 }
}
async function readCatalog(projectId){
 const epoch=authEpoch;
 if(!accessToken)return;
 $("catalog").hidden=true;message("Consultando catálogo autorizado…");
 try{
  const fresh=await api("/rest/v1/rpc/hh_my_access","POST",{});
  if(epoch!==authEpoch)return;
  if(!Array.isArray(fresh)||!fresh.some(p=>p.project_id===projectId)){reset("Tu acceso ya no está activo. Contacta a administración.");return}
  projects=fresh;renderProjects();
  const rows=await api("/rest/v1/rpc/hh_project_catalog","POST",{p_project:projectId});
  if(epoch!==authEpoch)return;
  if(!Array.isArray(rows))throw Error("Invalid data");
  const table=node("table"),head=node("thead"),tr=node("tr"),body=node("tbody");["Código","Indicador","Tipo de medición"].forEach(x=>tr.append(node("th",x)));head.append(tr);table.append(head,body);
  for(const row of rows){const r=node("tr");[row.indicator_code,row.label,({unique:"Personas únicas",event:"Eventos",stock:"Existencias",rate:"Tasa"}[row.kind]??row.kind)].forEach(x=>r.append(node("td",x)));body.append(r)}
  $("catalog-content").replaceChildren(node("p",rows.length+" definiciones consultadas en la base de datos."),table);$("catalog").hidden=false;message("Consulta completada.");
 }catch(e){if(epoch===authEpoch)reset("No se pudo verificar el acceso. Inicia sesión nuevamente.")}
}

const rpc=(name,payload)=>api("/rest/v1/rpc/"+name,"POST",payload);
const phaseShort=phase=>({original:"Educo · Proyecto original",expansion:"Educo · Proyecto de ampliación",shared:"Educo · Atribución compartida"}[phase]??"Educo · Fase no definida");
let phaseRegistry=[];
const projectPhase=phase=>{const p=phaseRegistry.find(x=>x.phase===phase);return p?(p.reference_code?p.reference_code+" · ":"")+p.title+(p.document_status==="proposed"?" (propuesta)":""):phaseShort(phase)};
async function renderStaff(metadata={}){
 const epoch=authEpoch,panel=$("staff-panel");panel.hidden=false;panel.replaceChildren();
 const rows=await rpc("hh_my_staff_profile",{});if(epoch!==authEpoch)return;
 let profile=rows[0];
 if(!projects.length&&(profile?.state==="pending"||(!profile&&metadata.hh_name&&metadata.hh_specialty&&metadata.hh_title))){
  const details=profile?{p_name:profile.full_name,p_specialty:profile.specialty,p_title:profile.job_title}:{p_name:metadata.hh_name,p_specialty:metadata.hh_specialty,p_title:metadata.hh_title};
  try{await rpc("hh_request_staff_access",details);if(epoch!==authEpoch)return;projects=await rpc("hh_my_access",{});if(epoch!==authEpoch)return;renderProjects();profile=(await rpc("hh_my_staff_profile",{}))[0];if(epoch!==authEpoch)return;message(projects.length?"Cuenta activa. Ya puedes ingresar a tu módulo.":"Acceso no habilitado. Contacta a gerencia.");}catch{if(epoch===authEpoch)message("No se pudo activar la cuenta. Comprueba tu perfil o contacta a gerencia.")}
 }
 if(profile){panel.append(node("h2","Mi perfil institucional"),node("p",profile.full_name+" · "+profile.job_title),node("p","Estado: "+(projects.length?"Activo":profile.state==="rejected"?"Acceso rechazado":"Sin acceso activo")))}
 else if(!projects.length){
  const form=node("form"),name=fieldControl("Nombres y apellidos","text"),specialty=fieldControl("Profesión o especialidad","text"),title=fieldControl("Cargo en FUNDAINIL","text");
  for(const [x,min,max] of [[name,3,160],[specialty,2,120],[title,2,120]]){x.e.required=true;x.e.minLength=min;x.e.maxLength=max}
  const btn=node("button","Activar mi cuenta","btn wide");btn.type="submit";
  form.append(name.l,specialty.l,title.l,btn);panel.append(node("h2","Completa tu perfil profesional"),node("p","El acceso de campo se activa automáticamente."),form);
  form.onsubmit=async e=>{e.preventDefault();btn.disabled=true;try{await rpc("hh_request_staff_access",{p_name:name.e.value,p_specialty:specialty.e.value,p_title:title.e.value});if(epoch!==authEpoch)return;projects=await rpc("hh_my_access",{});if(epoch!==authEpoch)return;renderProjects();await renderStaff();message(projects.length?"Cuenta activa.":"Sin acceso activo. Contacta a gerencia.")}catch{if(epoch===authEpoch){message("No se pudo activar la cuenta.");btn.disabled=false}}};
 }
 if(/^HH-[A-F0-9]{12}$/.test(currentLogin)){const copyId=node("button","Copiar mi usuario","btn secondary");copyId.type="button";copyId.onclick=async()=>{try{await navigator.clipboard.writeText(currentLogin);message("Usuario copiado.")}catch{message("Tu usuario es "+currentLogin)}};panel.append(node("p","Tu usuario: "+currentLogin),copyId,node("p","Guárdalo junto con tu clave. No se envían correos de recuperación.","section-caption"))}
 if(!projects.length){const btn=node("button","Actualizar estado de acceso","btn secondary");btn.type="button";btn.onclick=async()=>{try{const fresh=await rpc("hh_my_access",{});if(epoch!==authEpoch)return;projects=fresh;renderProjects();await renderStaff()}catch{if(epoch===authEpoch)message("No se pudo consultar el estado.")}};panel.append(btn)}
 for(const p of projects.filter(x=>x.member_role==="manager"&&x.project_code==="EDUCO-SANDBOX")){
  const admin=node("section",null,"card"),out=node("div"),load=node("button","Actualizar directorio","btn secondary");load.type="button";
  let registrationURL="";
  const issue=node("button","Generar enlace para el equipo","btn"),copy=node("button","Copiar enlace","btn secondary"),link=node("a","Abrir registro","btn secondary"),url=node("input");issue.type=copy.type="button";copy.disabled=true;link.hidden=true;link.target="_blank";link.rel="noopener noreferrer";url.readOnly=true;url.hidden=true;url.setAttribute("aria-label","Enlace privado de registro");
  issue.onclick=async()=>{if(registrationURL&&!confirm("¿Generar otro enlace? El anterior dejará de funcionar."))return;issue.disabled=true;try{const token=await rpc("hh_issue_staff_invite",{p_project:p.project_id});if(epoch!==authEpoch)return;if(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token))throw Error("invalid invite");registrationURL="https://humanhub-sandbox.vercel.app/registro#inv="+token;url.value=registrationURL;url.hidden=false;link.href=registrationURL;link.hidden=false;copy.disabled=false;message("Enlace generado. Compártelo solo con tu equipo. Es válido durante 14 días o 20 intentos.")}catch{if(epoch===authEpoch)message("No se pudo generar el enlace.")}finally{if(epoch===authEpoch)issue.disabled=false}};
  copy.onclick=async()=>{if(!registrationURL)return;try{await navigator.clipboard.writeText(registrationURL);message("Enlace de registro copiado.")}catch{url.select();message("Copia el enlace del campo.")}};
  const invite=node("div",null,"actions");invite.append(issue,copy,link);
  admin.append(node("h2","Administración de profesionales"),node("p","Genera un enlace y compártelo con todo tu equipo. Los nuevos profesionales se registran sin correo y sin aprobación. Puedes cambiar su rol o suspender su acceso."),invite,url,node("p","El enlace es válido durante 14 días y hasta 20 intentos. Generar otro invalida el anterior. No lo publiques fuera del equipo.","section-caption"),load,out);panel.append(admin);
  async function list(){load.disabled=true;try{
   const req=await rpc("hh_staff_directory",{p_project:p.project_id});if(epoch!==authEpoch)return;out.replaceChildren();
   if(!req.length){out.append(node("p","Aún no hay otros perfiles registrados."));return}
   for(const r of req){const box=node("div",null,"card");box.append(node("h3",r.full_name),node("p","Usuario: "+displayLogin(r.email)),node("p",r.job_title),node("p",r.active?"Acceso activo":r.member_role?"Acceso suspendido":"Sin acceso activo"));
    if(["field","coordinator","monitoring"].includes(r.member_role)){
     const role=fieldControl("Perfil autorizado","select",[["field","Profesional de campo"],["coordinator","Coordinación"],["monitoring","MERA"]]);role.e.value=r.member_role;box.append(role.l);
     const controls=node("div",null,"actions");
     for(const [active,label] of [[r.active,"Guardar rol"],[!r.active,r.active?"Suspender acceso":"Reactivar acceso"]]){
      const btn=node("button",label,"btn secondary");btn.type="button";btn.onclick=async()=>{if(!confirm(label+" para "+r.full_name+"?"))return;btn.disabled=true;try{await rpc("hh_manage_staff_access",{p_project:p.project_id,p_user:r.user_id,p_role:role.e.value,p_active:active});if(epoch===authEpoch){message("Permisos actualizados.");await list()}}catch{if(epoch===authEpoch){message("No se pudieron actualizar los permisos.");btn.disabled=false}}};controls.append(btn)
     }box.append(controls)
    }out.append(box)
   }
  }catch{if(epoch===authEpoch)out.textContent="No se pudo consultar el directorio."}finally{if(epoch===authEpoch)load.disabled=false}}
  load.onclick=list;await list();
 }
}

function dateLocal(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}
function fieldControl(label,type,opts=[]){
 const l=node("label",label),e=node(type==="select"?"select":type==="textarea"?"textarea":"input");
 if(type==="select"){for(const [v,t] of opts){const o=node("option",t);o.value=v;e.append(o)}}
 else if(type!=="textarea")e.type=type;
 if(type==="textarea")e.maxLength=1000;
 l.append(e);return {l,e};
}
function dataTable(headers,rows){
 const t=node("table"),head=node("thead"),h=node("tr"),body=node("tbody");
 headers.forEach(x=>h.append(node("th",x)));head.append(h);t.append(head,body);
 rows.forEach(row=>{const r=node("tr");row.forEach(x=>{const c=node("td");if(x instanceof Node)c.append(x);else c.textContent=String(x??"");r.append(c)});body.append(r)});
 const wrap=node("div",null,"scroll");wrap.append(t);return wrap;
}

/* Two optional activity-evidence photos. Re-encode in memory; do not keep original files or metadata. */
function evidencePicker(container){
 const doc=document, rows=[null,null], states=[], pending=[false,false];
 const el=(tag,text,cls)=>{const e=doc.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
 const grid=el("div",null,"grid"),notice=el("p","Adjunta hasta dos fotografías de materiales o recursos, sin rostros, listas, nombres ni información personal. Formatos JPEG, PNG o WebP. Añade una descripción a cada imagen.","section-caption");container.append(notice,grid);
 const encode=async file=>{
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>10*1024*1024)throw Error("Formato no admitido o archivo superior a 10 MB.");
  const url=URL.createObjectURL(file);
  try{
   const img=new Image();img.src=url;await img.decode();
   if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40000000)throw Error("Imagen demasiado grande.");
   const canvas=doc.createElement("canvas");let scale=Math.min(1,1200/Math.max(img.naturalWidth,img.naturalHeight));
   for(let i=0;i<5;i++){
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL("image/jpeg",0.75);
    if(data.startsWith("data:image/jpeg;base64,")&&data.length<=349000)return data;
    scale*=0.75;
   }
   throw Error("No se pudo reducir la imagen.");
  }finally{URL.revokeObjectURL(url)}
 };
 for(let i=0;i<2;i++){
  let epoch=0;const box=el("div",null,"upload evidence-slot"),img=el("img",null,"evidence-preview"),caption=el("input"),msg=el("p",null,"section-caption"),buttons=el("div",null,"actions");
  img.alt="Vista previa de evidencia "+(i+1);img.hidden=true;caption.placeholder="Descripción breve de la actividad";caption.maxLength=240;caption.setAttribute("aria-label","Descripción de foto "+(i+1));caption.hidden=true;
  const camera=el("input"),gallery=el("input");for(const inp of [camera,gallery]){inp.type="file";inp.accept="image/jpeg,image/png,image/webp";inp.hidden=true}camera.setAttribute("capture","environment");
  const pick=(text,inp)=>{const b=el("button",text,"btn secondary");b.type="button";b.onclick=()=>inp.click();return b};
  const clear=el("button","Quitar foto","btn secondary");clear.type="button";clear.hidden=true;
  const reset=()=>{epoch++;pending[i]=false;rows[i]=null;img.removeAttribute("src");img.hidden=true;caption.value="";caption.hidden=true;clear.hidden=true;msg.textContent="";camera.value=gallery.value=""};
  clear.onclick=reset;
  const load=async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;reset();const request=++epoch;pending[i]=true;msg.textContent="Preparando fotografía…";try{const data=await encode(file);if(request!==epoch)return;rows[i]=data;img.src=data;img.hidden=false;caption.hidden=false;clear.hidden=false;msg.textContent="Foto lista. Añade una descripción."}catch(err){if(request===epoch)msg.textContent=err.message||"No se pudo leer la foto."}finally{if(request===epoch)pending[i]=false}};
  camera.onchange=gallery.onchange=load;
  buttons.append(pick("Tomar foto",camera),pick("Adjuntar",gallery),clear);
  box.append(el("strong","Evidencia "+(i+1)),img,caption,buttons,camera,gallery,msg);grid.append(box);states.push({caption,reset});
 }
 return {clear:()=>states.forEach(s=>s.reset()),get:()=>{if(pending.some(Boolean))throw Error("Espera a que las fotografías estén listas.");return rows.flatMap((data,i)=>{if(!data)return [];const caption=states[i].caption.value.trim();if(!caption)throw Error("Añade una descripción a cada fotografía.");return [{jpeg:data.split(",")[1],caption}]})}};
}
async function appendEvidence(doc,photos){
 if(!photos.length)return;
 const h=document.createElement("h2");h.textContent="Evidencias fotográficas";doc.append(h);
 for(const p of photos){const figure=document.createElement("figure"),img=document.createElement("img"),cap=document.createElement("figcaption");figure.className="evidence-figure";img.src="data:image/jpeg;base64,"+(p.jpeg??p.jpeg_base64);img.alt=p.caption;cap.textContent=p.caption;figure.append(img,cap);doc.append(figure);try{await img.decode()}catch{img.remove();cap.textContent+=" (imagen no disponible)"}}
}

function metricCards(items){const box=node("div",null,"metrics");for(const [label,value] of items){const card=node("div",null,"metric");card.append(node("small",label),node("strong",String(value)));box.append(card)}return box}
function programBars(counts,title){const box=node("section",null,"card");box.append(node("h2",title));const entries=Object.entries(counts),max=Math.max(1,...entries.map(([,v])=>v));if(!entries.length){box.append(node("p","Sin registros para la selección.","muted"));return box}for(const [key,v] of entries){const row=node("div",null,"bar-row"),track=node("div",null,"bar-track"),meter=node("meter");meter.max=max;meter.value=v;meter.setAttribute("aria-label",key+": "+v);track.append(meter);row.append(node("span",({EDU:"Educación",PROT:"Protección",WASH:"WASH"})[key]??key),track,node("strong",String(v)));box.append(row)}return box}
const HH_AGES=[["0-2","0–2 años"],["3-5","3–5 años"],["6-9","6–9 años"],["10-13","10–13 años"],["14-17","14–17 años"],["18-59","18–59 años"],["60plus","60 años o más"],["unknown","Edad sin informar"]];
const HH_SEX=[["f","Femenino"],["m","Masculino"],["u","Sin informar"]];
const HH_VULN=[["pregnancy","Embarazadas"],["disability_nna","NNA con discapacidad"],["disability_adult","Adultos con discapacidad"],["displacement","Personas desplazadas"],["lactation","Personas en lactancia"]];
const HH_SUPPLIES=[["school","Kits escolares"],["menstrual","Kits de higiene menstrual"],["hygiene","Insumos de higiene"],["other","Otros insumos"]];
const numberOrMissing=v=>v==null?"N/D":String(v);
function reachFields(){
 const section=node("section",null,"card reach-section"),controls={},vulns={},supplies={};
 section.append(node("h2","3. Participantes y entregas"),node("p","Registra asistencias del encuentro, no beneficiarios únicos. Las condiciones de vulnerabilidad pueden coincidir en una misma persona.","section-caption"));
 const matrix=node("div",null,"reach-matrix");matrix.append(node("strong","Edad"),...HH_SEX.map(([,label])=>node("strong",label)));
 const count=node("p","Total: 0 asistencias","reach-total");
 function refresh(){count.textContent="Total: "+Object.values(controls).reduce((sum,e)=>sum+Number(e.value||0),0)+" asistencias"}
 for(const [age,label] of HH_AGES){matrix.append(node("span",label));for(const [sex,sexLabel] of HH_SEX){const e=node("input");e.type="number";e.inputMode="numeric";e.min="0";e.max="10000";e.step="1";e.value="0";e.setAttribute("aria-label",label+", "+sexLabel);e.oninput=refresh;controls[age+"_"+sex]=e;matrix.append(e)}}
 const vg=node("div",null,"grid");for(const [k,label] of HH_VULN){const x=fieldControl(label,"number");x.e.min="0";x.e.max="10000";x.e.step="1";x.e.inputMode="numeric";x.e.placeholder="Sin informar";vulns[k]=x.e;vg.append(x.l)}
 const sg=node("div",null,"grid");for(const [k,label] of HH_SUPPLIES){const x=fieldControl(label+" · unidades","number");x.e.min="0";x.e.max="99999";x.e.step="1";x.e.inputMode="numeric";x.e.value="0";supplies[k]=x.e;sg.append(x.l)}
 const otherSupply=fieldControl("Nombre de otro insumo","text");otherSupply.e.maxLength=120;
 section.append(matrix,count,node("h3","Condiciones de vulnerabilidad"),node("p","Deja vacío si no se dispone del dato. Escribe 0 solo cuando se haya comprobado que no hubo casos.","section-caption"),vg,node("h3","Insumos entregados"),sg,otherSupply.l);
 return {section,fill(rows){for(const e of Object.values(controls))e.value="0";for(const r of rows){const a=r.age,age=a==null?"unknown":a<=2?"0-2":a<=5?"3-5":a<=9?"6-9":a<=13?"10-13":a<=17?"14-17":a<=59?"18-59":"60plus",sex=r.sex==="female"?"f":r.sex==="male"?"m":"u";const e=controls[age+"_"+sex];e.value=String(Number(e.value)+1)}refresh()},get(){const age_sex=Object.fromEntries(Object.entries(controls).map(([k,e])=>[k,Number(e.value||0)])),total=Object.values(age_sex).reduce((a,b)=>a+b,0),vulnerabilities=Object.fromEntries(Object.entries(vulns).map(([k,e])=>[k,e.value===""?null:Number(e.value)]));
 if(total>10000||Object.values(age_sex).some(v=>!Number.isInteger(v)||v<0)||Object.values(vulnerabilities).some(v=>v!==null&&(!Number.isInteger(v)||v<0||v>total)))throw Error("Revisa el total de participantes y las condiciones de vulnerabilidad.");
 const items=HH_SUPPLIES.flatMap(([k,label])=>{const q=Number(supplies[k].value||0);if(!Number.isInteger(q)||q<0||q>99999)throw Error("Revisa la cantidad de insumos.");if(q===0)return [];const name=k==="other"?otherSupply.e.value.trim():label;if(!name)throw Error("Especifica el nombre del otro insumo.");return [{type:k,label:name,quantity:q}]});return {age_sex,vulnerabilities,supplies:items}},clear(){for(const e of Object.values(controls))e.value="0";for(const e of Object.values(vulns))e.value="";for(const e of Object.values(supplies))e.value="0";otherSupply.e.value="";refresh()}};
}
function metricDetail(m){const section=node("div",null,"reach-summary");section.append(metricCards([["Sesiones validadas",m.sessions??"N/D"],["Asistencias registradas",numberOrMissing(m.attendances)],["Reportes con desagregados",m.reports_with_reach??"N/D"],["Personas únicas","N/D"]]),node("p","Asistencias: suma de participaciones; una persona puede aparecer en varias sesiones. N/D indica que el dato no está disponible.","section-caption"));
 const a=m.age_sex??{};if(Object.keys(a).length)section.append(node("h3","Edad y sexo"),dataTable(["Edad","Femenino","Masculino","Sin informar"],HH_AGES.map(([k,l])=>[l,...HH_SEX.map(([x])=>numberOrMissing(a[k+"_"+x]))])));
 const v=m.vulnerabilities??{};section.append(node("h3","Vulnerabilidades"),dataTable(["Condición","Asistencias","Reportes informados"],HH_VULN.map(([k,l])=>[l,numberOrMissing(v[k]?.total),v[k]?.reported??0])));
 section.append(node("h3","Insumos entregados"),m.supplies?.length?dataTable(["Insumo","Unidades"],m.supplies.map(x=>[x.label,x.quantity])):node("p","Sin cantidades registradas."));
 if(m.activities?.length)section.append(node("h3","Actividades validadas"),dataTable(["Área","Actividad","Código","Sesiones"],m.activities.map(x=>[x.program_code,x.activity_key,x.logical_code,x.total])));
 return section}
function reportReachDetail(r){const box=node("div");if(!r){box.append(node("p","Desagregados no registrados.","section-caption"));return box}box.append(node("p","Asistencias: "+r.attendances),dataTable(["Edad","F","M","S/I"],HH_AGES.map(([k,l])=>[l,...HH_SEX.map(([x])=>numberOrMissing(r.age_sex?.[k+"_"+x]))])),dataTable(["Vulnerabilidad","Cantidad"],HH_VULN.map(([k,l])=>[l,numberOrMissing(r.vulnerabilities?.[k])])),node("p","Insumos: "+(r.supplies?.map(x=>x.label+": "+x.quantity).join("; ")||"Sin cantidades registradas")));if(r.other_activity)box.append(node("p","Otra actividad: "+r.other_activity));return box}
function printReport(title,subtitle,content){
 const old=document.getElementById("print-report");if(old)old.remove();const root=node("article",null,"print-only");root.id="print-report";
 root.append(node("h1","FUNDAINIL · HumanHub"),node("h2",title),node("p",subtitle),node("p","Documento de validación operativa. No acredita ejecución contractual."),content);
 document.body.append(root);try{window.print()}finally{root.remove()}
}
function savePdfReport(title,subtitle,content,photos=[]){
 const Pdf=window.jspdf?.jsPDF;if(!Pdf)throw Error("Motor PDF no disponible. Usa imprimir / guardar como PDF.");
 const doc=new Pdf({unit:"mm",format:"a4",compress:true});let y=18;
 const room=h=>{if(y+h>278){doc.addPage();y=18}};
 const write=(value,{size=10,bold=false,space=2}={})=>{
  const clean=String(value??"").replace(/[^\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\n]/g," ").trim();if(!clean)return;
  doc.setFont("helvetica",bold?"bold":"normal");doc.setFontSize(size);doc.setTextColor(bold?7:30,bold?54:41,bold?100:59);
  for(const line of doc.splitTextToSize(clean,176)){room(size*.44+2);doc.text(line,17,y);y+=size*.44+1}y+=space;
 };
 write("FUNDAINIL · HumanHub / Educo",{size:17,bold:true});write(title,{size:14,bold:true});write(subtitle);write("Documento de validación operativa — no acredita ejecución contractual.",{size:9});
 function render(el){
  if(!el)return;const tag=el.tagName?.toLowerCase();if(tag==="table"){for(const tr of el.querySelectorAll("tr"))write(Array.from(tr.children).map(td=>td.textContent.trim()).join(" | "),{size:9,bold:!!tr.querySelector("th"),space:1});y+=3;return}
  if(["h1","h2","h3","h4"].includes(tag)){write(el.textContent,{size:12,bold:true});return}
  if(tag==="p"||tag==="small"){write(el.textContent);return}
  if(el.classList?.contains("metric")){write(el.textContent.replace(/(\D)(\d)/,"$1: $2"),{bold:true});return}
  if(el.children?.length)for(const child of el.children)render(child);else write(el.textContent);
 }
 render(content);
 for(const p of photos){const jpeg=p.jpeg??p.jpeg_base64;if(!jpeg)continue;try{const data="data:image/jpeg;base64,"+jpeg,props=doc.getImageProperties(data);const scale=Math.min(176/props.width,90/props.height);room(props.height*scale+15);doc.addImage(data,"JPEG",17,y,props.width*scale,props.height*scale);y+=props.height*scale+4;write(p.caption||"Evidencia fotográfica",{size:9})}catch{write("Evidencia no disponible en el PDF.")}}
 const pages=doc.getNumberOfPages();for(let i=1;i<=pages;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(100);doc.text("HumanHub · "+i+" / "+pages,17,288)}
 doc.save("HumanHub-"+dateLocal()+"-"+title.toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,35)+".pdf");
}
function downloadReport(title,subtitle,content){
 const root=node("article");root.append(node("h1","FUNDAINIL · HumanHub"),node("h2",title),node("p",subtitle),node("p","Documento de validación operativa. No acredita ejecución contractual."),content);
 const html='<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Informe HumanHub</title><style>body{font:15px/1.5 system-ui;color:#13243a;max-width:850px;margin:24px auto;padding:16px}table{border-collapse:collapse;width:100%;margin:12px 0}td,th{border:1px solid #ccd6e1;padding:7px;text-align:left}.metric{display:inline-block;padding:8px 15px}.metric strong{display:block;font-size:20px}h1,h2{color:#073664}p{white-space:pre-wrap;overflow-wrap:anywhere}</style><body>'+root.outerHTML+'</body></html>';
 const url=URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"})),a=node("a");a.href=url;a.download="HumanHub-informe-"+dateLocal()+".html";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function consolidatedSection(project,mode,alive){
 const box=node("section",null,"card hh-consolidated"),filters=node("div",null,"grid"),out=node("div"),status=node("p",null,"status"),phase=fieldControl("Proyecto","select",phaseRegistry.filter(p=>["original","expansion"].includes(p.phase)).map(p=>[p.phase,phaseShort(p.phase)])),from=fieldControl("Desde","date"),to=fieldControl("Hasta","date");
 to.e.value=dateLocal();from.e.value=to.e.value.slice(0,8)+"01";filters.append(phase.l,from.l,to.l);
 const narrative=fieldControl(mode==="coord"?"Narrativa cualitativa de coordinación":"Narrativa final de gerencia","textarea");narrative.e.maxLength=8000;narrative.e.placeholder="Avances, logros, dificultades, recomendaciones y próximos pasos";
 const load=node("button","Generar informe","btn"),save=node("button","Descargar PDF","btn secondary"),send=node("button","Enviar a MERA","btn green");load.type=save.type=send.type="button";save.disabled=send.disabled=true;let last=null;
 const print=node("button","Guardar como PDF / imprimir","btn secondary"),draft=node("button","Redactar resumen de métricas","btn secondary");print.type=draft.type="button";print.disabled=draft.disabled=true;
 const actions=node("div",null,"actions");actions.append(load,draft,save,print);if(mode==="coord")actions.append(send);
 box.append(node("h2",mode==="coord"?"Informe consolidado de coordinación":"Informe final de MERA y gerencia"),node("p","Cálculo de resultados sobre reportes validados. Las metas contractuales y las personas únicas aún no están integradas.","section-caption"),filters,narrative.l,actions,status,out);
 const invalidate=()=>{last=null;save.disabled=send.disabled=print.disabled=draft.disabled=true;out.replaceChildren()};for(const e of [phase.e,from.e,to.e])e.onchange=invalidate;
 async function query(){if(!phase.e.value||!from.e.value||!to.e.value||from.e.value>to.e.value){status.textContent="Selecciona un proyecto y período válido.";return}load.disabled=true;try{const args={p_project:project,p_phase:phase.e.value,p_from:from.e.value,p_to:to.e.value};const m=await rpc("hh_report_metrics",args);if(!alive())return;last={args,m};out.replaceChildren(metricDetail(m));save.disabled=print.disabled=draft.disabled=false;send.disabled=!m.sessions;status.textContent="Consolidado actualizado."}catch{if(alive())status.textContent="No se pudo generar el consolidado."}finally{if(alive())load.disabled=false}}
 load.onclick=query;
 function exportConsolidated(fn){if(!last)return;const content=metricDetail(last.m);content.append(node("h3","Narrativa cualitativa"),node("p",narrative.e.value.trim()||"No incorporada."));fn(mode==="coord"?"Informe de coordinación":"Informe de MERA",projectPhase(last.args.p_phase)+" · "+last.args.p_from+" a "+last.args.p_to,content)}
 save.onclick=()=>{try{exportConsolidated(savePdfReport)}catch{status.textContent="No se pudo descargar PDF. Usa Guardar como PDF / imprimir."}};print.onclick=()=>exportConsolidated(printReport);
 draft.onclick=()=>{if(!last)return;const m=last.m,period=last.args.p_from+" al "+last.args.p_to,lines=["Durante el período del "+period+", se registraron "+m.sessions+" sesiones validadas en el circuito de HumanHub."];
 if(m.attendances!=null)lines.push("Los "+m.reports_with_reach+" reportes con desagregados consignaron "+m.attendances+" asistencias. Esta cifra no representa personas únicas.");else lines.push("No se dispone de desagregados de asistencia para el período.");
 if(m.supplies?.length)lines.push("Entregas registradas: "+m.supplies.map(x=>x.label+": "+x.quantity+" unidades").join("; ")+".");
 lines.push("La valoración cualitativa, los logros, las dificultades y los próximos pasos deben documentarse con los reportes de Coordinación. No se ha calculado cumplimiento contractual.");
 narrative.e.value=(lines.join("\n\n")+(narrative.e.value.trim()?"\n\nNarrativa aportada:\n"+narrative.e.value.trim():"")).slice(0,8000);status.textContent="Resumen de métricas generado; revisa y completa la narrativa."};
 send.onclick=async()=>{if(!last||!narrative.e.value.trim()){status.textContent="Incorpora la narrativa antes de enviar.";return}if(!confirm("¿Enviar el consolidado a MERA?"))return;send.disabled=true;try{await rpc("hh_send_coordination",{...last.args,p_narrative:narrative.e.value.trim()});if(alive()){status.textContent="Informe enviado a la bandeja de MERA.";await inbox()}}catch{if(alive())status.textContent="No se pudo enviar el informe."}finally{if(alive())send.disabled=false}};
 const received=node("section",null,"card"),list=node("div"),refresh=node("button","Actualizar informes","btn secondary");refresh.type="button";received.append(node("h3",mode==="coord"?"Informes remitidos a MERA":"Informes recibidos de Coordinación"),refresh,list);box.append(received);
 async function inbox(){refresh.disabled=true;try{const rows=await rpc("hh_coordination_inbox",{p_project:project});if(!alive())return;list.replaceChildren();if(!rows.length)list.append(node("p","Aún no hay informes remitidos."));for(const r of rows){const item=node("details",null,"handoff"),summary=node("summary",phaseShort(r.phase)+" · "+r.period_start+" a "+r.period_end),dl=node("button","Descargar informe recibido","btn secondary");dl.type="button";dl.onclick=()=>{const content=metricDetail(r.metrics);content.append(node("h3","Narrativa de coordinación"),node("p",r.narrative));savePdfReport("Informe de coordinación remitido",projectPhase(r.phase)+" · "+r.period_start+" a "+r.period_end,content)};const use=node("button","Incorporar narrativa al informe","btn secondary");use.type="button";use.onclick=()=>{if(narrative.e.value.trim()&&!confirm("¿Añadir esta narrativa al texto actual?"))return;narrative.e.value=(narrative.e.value.trim()+"\n\nCoordinación · "+r.period_start+" a "+r.period_end+"\n"+r.narrative).trim().slice(0,8000);status.textContent="Narrativa incorporada. Verifica que corresponda al período seleccionado."};const pdf=node("button","Guardar PDF del informe recibido","btn secondary");pdf.type="button";pdf.onclick=()=>{const content=metricDetail(r.metrics);content.append(node("h3","Narrativa de coordinación"),node("p",r.narrative));printReport("Informe de coordinación remitido",projectPhase(r.phase)+" · "+r.period_start+" a "+r.period_end,content)};item.append(summary,metricDetail(r.metrics),node("p",r.narrative),dl,pdf);if(mode==="mera")item.append(use);list.append(item)}}catch{if(alive())list.textContent="No se pudo consultar la bandeja."}finally{if(alive())refresh.disabled=false}}
 refresh.onclick=inbox;inbox();return box
}
let localOcrLoad=null;
function loadLocalOcr(){
 if(window.Tesseract?.createWorker)return Promise.resolve(window.Tesseract);
 if(!localOcrLoad)localOcrLoad=new Promise((resolve,reject)=>{const el=document.createElement("script");el.src="/intelligence/vendor/ocr/tesseract.min.js";el.onload=()=>window.Tesseract?.createWorker?resolve(window.Tesseract):reject(Error("Motor no disponible"));el.onerror=()=>reject(Error("No se pudo cargar OCR"));document.head.append(el)}).catch(e=>{localOcrLoad=null;throw e});
 return localOcrLoad;
}
async function ocrLocalPhotos(files,progress,alive){
 const T=await loadLocalOcr();if(!alive())return [];
 const dir=location.origin+"/intelligence/vendor/ocr";
 const worker=await T.createWorker("spa",1,{workerPath:dir+"/worker.min.js",corePath:dir+"/core",langPath:dir+"/lang",workerBlobURL:false,cacheMethod:"none",logger:m=>{if(alive())progress(m.status==="recognizing text"?"Reconociendo texto · "+Math.round((m.progress||0)*100)+"%":"Preparando lector OCR…")}});
 try{
  await worker.setParameters({tessedit_pageseg_mode:"6",preserve_interword_spaces:"1"});
  const results=[];
  for(const [i,file] of files.entries()){
   if(!alive())return [];
   if(!file.type.startsWith("image/")||file.size>15*1024*1024)throw Error("Selecciona una imagen de hasta 15 MB.");
   progress("Procesando foto "+(i+1)+" de "+files.length+"…");
   const url=URL.createObjectURL(file);
   try{
    const img=new Image();img.src=url;await img.decode();
    if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>50000000)throw Error("Imagen demasiado grande.");
    const scale=Math.min(1,2500/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const res=await worker.recognize(canvas,{}, {text:true,tsv:true});results.push({text:res.data.text,tsv:res.data.tsv,confidence:res.data.confidence});
    canvas.width=canvas.height=1;
   }finally{URL.revokeObjectURL(url)}
  }
  return results;
 }finally{await worker.terminate()}
}
function normalizeOcrList(text){
 return text.split(/\r?\n/).map(line=>{
  const trimmed=line.trim();
  if(!trimmed)return "";
  // Normalize only complete rows. Keep every ambiguous line intact for review.
  if(/^(?:n[.°º]?\s+)?c[oó]digo[\s;|,]+edad[\s;|,]+sexo$/i.test(trimmed))return "Código;Edad;Sexo";
  const m=trimmed.match(/^(?:\d{1,3}[.)]?\s+)?(HH\s*[-–]\s*FFFF[0-9A-F]{8})[\s;,|]+(\d{1,3})[\s;,|]+(F|M|SI|S\/I|FEMENINO|MASCULINO)\s*$/i);
  if(!m)return trimmed;
  const code=m[1].replace(/\s/g,"").replace("–","-").toUpperCase(),sex=({FEMENINO:"F",MASCULINO:"M"})[m[3].toUpperCase()]||m[3].toUpperCase();
  return code+";"+m[2]+";"+sex;
 }).filter(Boolean).join("\n");
}
function parseCodedRows(text){
 const rows=[],seen=new Set(),duplicates=[];
 for(const [i,line] of text.split(/\r?\n/).entries()){
  if(!line.trim())continue;
  if(/^\s*c[oó]digo\s*[,;|\t]/i.test(line))continue;
  const parts=line.trim().split(/\s*[,;|\t]\s*/);if(parts.length!==3)throw Error("Fila "+(i+1)+": usa código; edad; sexo.");
  const code=parts[0].toUpperCase(),age=Number(parts[1]),sex=({F:"female",M:"male",SI:"unknown","S/I":"unknown",U:"unknown"})[parts[2].toUpperCase()];
  if(!/^HH-FFFF[0-9A-F]{8}$/.test(code)||!/^\d{1,3}$/.test(parts[1])||!Number.isInteger(age)||age>120||!sex)throw Error("Fila "+(i+1)+": código de ensayo, edad de 0 a 120 y sexo F/M/SI requeridos.");
  if(seen.has(code)){duplicates.push(code);continue}seen.add(code);rows.push({code,age,sex});
  if(rows.length>100)throw Error("Máximo 100 filas por sesión.");
 }
 if(!rows.length)throw Error("Introduce al menos una fila de prueba.");
 if(duplicates.length)throw Error("Códigos duplicados: "+[...new Set(duplicates)].join(", ")+". Revisa y elimina filas repetidas antes de aplicar.");
 return rows
}
function parseNominalPhoto(photo){
 const fold=v=>String(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z]/g,"");
 const clean=v=>String(v??"").replace(/^[\s|:;,._]+|[\s|:;,._]+$/g,"").trim().slice(0,120);
 const ageOf=v=>{const m=String(v??"").trim().match(/^(\d{1,3})(?:\s*a(?:ñ|n)os?)?$/i);return m&&Number(m[1])<=120?Number(m[1]):null};
 const make=(name,surname,age,raw,confidence)=>({name:clean(name),surname:clean(surname),age,sex:"unknown",raw:raw.slice(0,220),confidence});
 const words=String(photo.tsv??"").split(/\r?\n/).map(line=>line.split("\t")).filter(c=>c.length>=12&&c[0]==="5"&&c.slice(11).join("\t").trim()).map(c=>({x:Number(c[6]),y:Number(c[7])+Number(c[9])/2,w:Number(c[8]),h:Number(c[9]),conf:Number(c[10]),text:c.slice(11).join("\t").trim()})).filter(w=>Number.isFinite(w.x)&&Number.isFinite(w.y)&&w.h>0);
 const groups=[];
 for(const w of words.sort((a,b)=>a.y-b.y||a.x-b.x)){let line=groups.find(g=>Math.abs(g.y-w.y)<=Math.max(4,Math.min(g.h,w.h)*.55));if(!line){line={y:w.y,h:w.h,words:[]};groups.push(line)}line.words.push(w);line.y=line.words.reduce((a,b)=>a+b.y,0)/line.words.length}
 groups.sort((a,b)=>a.y-b.y);for(const line of groups)line.words.sort((a,b)=>a.x-b.x);
 let header=-1,cols=[];
 for(const [i,line] of groups.entries()){const names=line.words.filter(w=>/^(nombre|nombres|apellido|apellidos|edad|edades)$/.test(fold(w.text)));const n=names.find(w=>/^nombre/.test(fold(w.text))),a=names.find(w=>/^apellido/.test(fold(w.text))),e=names.find(w=>/^edad/.test(fold(w.text)));if(n&&a&&e&&n.x<a.x&&a.x<e.x){header=i;cols=[n.x,a.x,e.x];break}}
 if(header>=0){
  const rows=[];
  // Assign words to columns using the header's horizontal positions. Uncertain cells remain editable.
  const b1=cols[1]-Math.max(3,(cols[1]-cols[0])*.13),b2=cols[2]-Math.max(3,(cols[2]-cols[1])*.17);
  for(const g of groups.slice(header+1)){const buckets=[[],[],[]];for(const w of g.words){if(/^[|]+$/.test(w.text))continue;if(w.x<cols[0]-Math.max(15,(cols[1]-cols[0])*.3)&&/^\d+[.)]?$/.test(w.text))continue;buckets[w.x<b1?0:w.x<b2?1:2].push(w.text)}
   const raw=g.words.map(w=>w.text).join(" "),v=buckets.map(b=>b.join(" "));if(!v.some(Boolean)||/^(total|firma|observaciones|fecha|responsable)\b/i.test(raw))continue;
   const age=ageOf(v[2]);if(!v[0]&&!v[1]&&age===null)continue;
   rows.push(make(v[0],v[1],age,raw,Math.round(g.words.reduce((a,b)=>a+Math.max(0,b.conf),0)/g.words.length)));
  }if(rows.length)return rows;
 }
 // Fallback when the photo has no identifiable column headers.
 const rows=[];
 for(let line of String(photo.text??"").split(/\r?\n/)){line=line.trim();if(!line||/^(total|firma|observaciones|fecha|responsable|lista de|registro de|nombres?\b.*\bedad|apellidos?\b.*\bedad)/i.test(line))continue;
  line=line.replace(/^\d{1,3}[.)]?\s+(?=\p{L})/u,"");const raw=line;
  let cells=line.split(/\s*[;|\t]\s*|\s{2,}/).filter(Boolean);
  if(cells.length===3){rows.push(make(cells[0],cells[1],ageOf(cells[2]),raw,photo.confidence??0));continue}
  const m=line.match(/^(.+?)\s+(\d{1,3})(?:\s*a(?:ñ|n)os?)?\s*$/i);
  if(m&&/\p{L}/u.test(m[1])){const parts=m[1].trim().split(/\s+/);const split=parts.length===2?1:parts.length===4?2:0;rows.push(make(split?parts.slice(0,split).join(" "):m[1],split?parts.slice(split).join(" "):"",ageOf(m[2]),raw,photo.confidence??0));continue}
  if(/\p{L}/u.test(line))rows.push(make(line,"",null,raw,photo.confidence??0));
 }
 return rows;
}
// FUNDAINIL form: combined name, identity document, age. No network image upload.
function hhGridPoint(c,u,v){const a=c[0],b=c[1],d=c[2],e=c[3];return {x:(1-v)*((1-u)*a.x+u*b.x)+v*((1-u)*d.x+u*e.x),y:(1-v)*((1-u)*a.y+u*b.y)+v*((1-u)*d.y+u*e.y)}}
function hhGridValid(c,n,b1,b2){
 if(!Number.isInteger(n)||n<1||n>40||!(b1>.15&&b2>b1+.1&&b2<.97))return false;
 if(c.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1))return false;
 return c[1].x-c[0].x>.15&&c[3].x-c[2].x>.15&&c[2].y-c[0].y>.06&&c[3].y-c[1].y>.06;
}
// Snap each horizontal boundary to the printed line near its expected position.
// This keeps progressively displaced rows from cutting handwriting.
function hhDetectRows(source,c,n){
 const sw=source.width,sh=source.height,px=source.hhPixels??(source.hhPixels=source.getContext("2d").getImageData(0,0,sw,sh).data);
 const gray=(u,v)=>{const p=hhGridPoint(c,u,v),x=Math.round(p.x*(sw-1)),y=Math.round(p.y*(sh-1));if(x<0||x>=sw||y<0||y>=sh)return 255;const j=(y*sw+x)*4;return .299*px[j]+.587*px[j+1]+.114*px[j+2]};
 const height=Math.max(1,sh*((c[2].y-c[0].y)+(c[3].y-c[1].y))/2),delta=Math.max(.0025,4/height),step=Math.max(.0007,1.5/height),range=Math.min(.04,.36/n);
 function score(v,slope){let sum=0,hits=0;for(let i=0;i<80;i++){const u=.04+.92*i/79,t=v+slope*(u-.5),a=gray(u,t),b=gray(u,t-delta),d=gray(u,t+delta),contrast=Math.max(0,Math.min(60,(b+d)/2-a));sum+=contrast;if(contrast>12)hits++}return {score:sum/80+12*hits/80,coverage:hits/80}}
 const rows=[];
 for(let i=0;i<=n;i++){
  const expected=i/n;let best={v:expected,slope:0,score:0,coverage:0};
  for(let v=expected-range;v<=expected+range+.00001;v+=step)for(const slope of [-.018,-.009,0,.009,.018]){
   const q=score(v,slope);if(q.score>best.score)best={v,slope,...q};
  }
  const detected=best.score>=14&&best.coverage>=.22;
  rows.push(detected?{v:best.v,slope:best.slope,detected:true,score:best.score}:{v:expected,slope:0,detected:false,score:best.score});
 }
 // Preserve row order at both edges. Ambiguous intersections need manual review.
 for(let i=1;i<rows.length;i++)if([0,1].some(u=>(rows[i].v+rows[i].slope*(u-.5))-(rows[i-1].v+rows[i-1].slope*(u-.5))<.35/n))return Array.from({length:n+1},(_,j)=>({v:j/n,slope:0,detected:false}));
 return rows;
}
function hhRowEdge(c,row,u){return hhGridPoint(c,u,row.v+row.slope*(u-.5))}
function hhRowCorners(c,rows,i){return [hhRowEdge(c,rows[i],0),hhRowEdge(c,rows[i],1),hhRowEdge(c,rows[i+1],0),hhRowEdge(c,rows[i+1],1)]}
function hhCellCrop(source,c,u0,u1,v0,v1,kind){
 const a=hhGridPoint(c,u0,v0),b=hhGridPoint(c,u1,v0),d=hhGridPoint(c,u0,v1),e=hhGridPoint(c,u1,v1);
 const sw=source.width,sh=source.height,w=Math.max(40,Math.round(Math.hypot((b.x-a.x)*sw,(b.y-a.y)*sh))),h=Math.max(25,Math.round(Math.hypot((d.x-a.x)*sw,(d.y-a.y)*sh)));
 const insetX=kind==="age"?.035:.016,insetY=.045;
 const scale=Math.min(3,Math.max(1,110/h)),out=document.createElement("canvas"),pad=14;
 out.width=Math.ceil(w*scale)+pad*2;out.height=Math.ceil(h*scale)+pad*2;
 const ctx=out.getContext("2d",{willReadFrequently:true});ctx.fillStyle="#fff";ctx.fillRect(0,0,out.width,out.height);
 // Rectify perspective by sampling within the selected quadrilateral.
 const cw=out.width-pad*2,ch=out.height-pad*2,px=source.hhPixels??(source.hhPixels=source.getContext("2d").getImageData(0,0,sw,sh).data),dest=ctx.createImageData(cw,ch);
 const gray=(x,y)=>{const i=(Math.min(sh-1,Math.max(0,y))*sw+Math.min(sw-1,Math.max(0,x)))*4;return .299*px[i]+.587*px[i+1]+.114*px[i+2]};
 for(let j=0;j<ch;j++){
  const v=insetY+((j+.5)/ch)*(1-2*insetY),l=hhGridPoint(c,u0+(u1-u0)*insetX,v0+(v1-v0)*v),r=hhGridPoint(c,u1-(u1-u0)*insetX,v0+(v1-v0)*v);
  for(let k=0;k<cw;k++){
   const u=(k+.5)/cw,x=(l.x+(r.x-l.x)*u)*(sw-1),y=(l.y+(r.y-l.y)*u)*(sh-1),ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
   const g=Math.round((1-fy)*((1-fx)*gray(ix,iy)+fx*gray(ix+1,iy))+fy*((1-fx)*gray(ix,iy+1)+fx*gray(ix+1,iy+1))),p=(j*cw+k)*4;
   dest.data[p]=dest.data[p+1]=dest.data[p+2]=g;dest.data[p+3]=255;
  }
 }
 ctx.putImageData(dest,pad,pad);
 const im=ctx.getImageData(0,0,out.width,out.height),data=im.data;let lo=255,hi=0;const hist=new Uint32Array(256);
 for(let i=0;i<data.length;i+=4){const g=Math.round(.299*data[i]+.587*data[i+1]+.114*data[i+2]);hist[g]++}
 let count=0,total=data.length/4;for(let k=0;k<256;k++){count+=hist[k];if(count>=total*.025){lo=k;break}}
 count=0;for(let k=255;k>=0;k--){count+=hist[k];if(count>=total*.18){hi=k;break}}
 if(hi-lo<25){lo=0;hi=255}
 for(let i=0;i<data.length;i+=4){const g=Math.round(.299*data[i]+.587*data[i+1]+.114*data[i+2]),v=Math.max(0,Math.min(255,Math.round((g-lo)*255/(hi-lo))));data[i]=data[i+1]=data[i+2]=v}
 ctx.putImageData(im,0,0);return out;
}
async function hhReadFormCells(source,c,n,b1,b2,progress,alive,edges=null){
 const T=await loadLocalOcr(),dir=location.origin+"/intelligence/vendor/ocr";
 if(!alive())return [];
 const worker=await T.createWorker("spa",1,{workerPath:dir+"/worker.min.js",corePath:dir+"/core",langPath:dir+"/lang",workerBlobURL:false,cacheMethod:"none"});
 const rows=Array.from({length:n},(_,i)=>({name:"",surname:"",document:"",age:null,sex:"unknown",raw:"",confidence:null,sourceRow:i+1,cellPreviews:[]}));
 try{
  for(const [kind,u0,u1,whitelist] of [["name",0,b1,""],["document",b1,b2,"0123456789.-"],["age",b2,1,"0123456789"]]){
   await worker.setParameters({tessedit_pageseg_mode:"7",tessedit_char_whitelist:whitelist,preserve_interword_spaces:"1"});
   for(let i=0;i<n;i++){
    if(!alive())return [];
    progress("Leyendo "+(kind==="name"?"nombre y apellido":kind==="document"?"cédula":"edad")+" · fila "+(i+1)+" de "+n);
    const crop=edges?hhCellCrop(source,hhRowCorners(c,edges,i),u0,u1,0,1,kind):hhCellCrop(source,c,u0,u1,i/n,(i+1)/n,kind);
    try{
     // Keep only temporary local crop previews; no upload, logs, or persisted nominal identifiers.
     rows[i].cellPreviews.push({kind,url:crop.toDataURL("image/jpeg",.82)});
     const res=await worker.recognize(crop,{}, {text:true});
     const raw=String(res.data.text??"").trim().replace(/\s+/g," "),conf=Number(res.data.confidence??0);
     if(kind==="name"){rows[i].name=conf>=55&&raw.split(/\s+/).filter(x=>/\p{L}{2,}/u.test(x)).length>=2?raw.slice(0,120):"";rows[i].confidence=conf}
     if(kind==="document"){const digits=raw.replace(/\D/g,"");rows[i].document=conf>=65&&/^[\d.\-\s]{5,20}$/.test(raw)&&digits.length>=5&&digits.length<=12?digits:""}
     if(kind==="age"){rows[i].age=/^\d{1,3}$/.test(raw)&&Number(raw)<=120&&conf>=65?Number(raw):null;rows[i].ageConfidence=conf}
    }finally{crop.width=crop.height=1}
   }
  }
  return rows;
 }finally{await worker.terminate()}
}
function hhFormPhotoPicker(onRows,outerAlive,status){
 const box=node("section",null,"card hh-grid-picker"),input=node("input"),cam=node("input"),choose=node("button","Adjuntar planilla","btn secondary"),take=node("button","Fotografiar planilla FUNDAINIL","btn"),count=fieldControl("Número de filas con participantes","number"),first=fieldControl("Límite nombre / cédula (%)","number"),second=fieldControl("Límite cédula / edad (%)","number"),view=node("canvas"),panel=node("div"),pointInfo=node("p",null,"section-caption"),align=node("button","Ajustar las 4 esquinas","btn secondary"),run=node("button","Leer celdas y generar lista","btn wide"),discard=node("button","Quitar fotografía","btn secondary");
 let source=null,corners=[],stage=-1,revision=0,busy=false,active=true,photoSerial=0,photoKey=0,edges=null,adjustIndex=-1;
 for(const e of [cam,input]){e.type="file";e.accept="image/*";e.hidden=true}cam.setAttribute("capture","environment");for(const b of [choose,take,align,run,discard])b.type="button";take.onclick=()=>cam.click();choose.onclick=()=>input.click();
 count.e.min="1";count.e.max="40";count.e.step="1";count.e.value="10";for(const e of [first.e,second.e]){e.min="1";e.max="99";e.step="1";e.inputMode="numeric"}first.e.value="53";second.e.value="87";
 view.setAttribute("aria-label","Guía de filas y columnas de la planilla");view.className="hh-grid-canvas";panel.hidden=true;
 const buttons=node("div",null,"actions");buttons.append(take,choose);
 const controls=node("div",null,"grid");controls.append(count.l,first.l,second.l);
 const cmds=node("div",null,"actions"),snap=node("button","Detectar líneas reales","btn secondary"),rowSelect=fieldControl("Ajustar un límite horizontal","select",[]),adjust=node("button","Mover línea seleccionada","btn secondary");snap.type=adjust.type="button";cmds.append(align,snap,discard);controls.append(rowSelect.l,adjust);panel.append(node("p","Ajusta el marco a las filas ocupadas, desde el borde izquierdo de Nombre/Apellido hasta el borde derecho de Edad. Excluye encabezados y observaciones. Comprueba las líneas azules.", "section-caption"),view,pointInfo,controls,cmds,run);
 box.append(node("h3","Lectura por celdas · formato FUNDAINIL"),node("p","Detección de líneas impresas cerca de la guía inicial. Azul: límite detectado o ajustado; naranja: límite estimado. Revisa la posición antes de leer. El OCR manuscrito es una sugerencia, no una transcripción validada. Para validar usa una planilla con datos inventados.","section-caption"),buttons,input,cam,panel);
 const num=()=>Number(count.e.value),b1=()=>Number(first.e.value)/100,b2=()=>Number(second.e.value)/100;
 function valid(){return !!source&&corners.length===4&&hhGridValid(corners,num(),b1(),b2())}
 function edgeList(){return edges?.length===num()+1?edges:Array.from({length:num()+1},(_,i)=>({v:i/num(),slope:0,detected:false}))}
 function syncRows(){rowSelect.e.replaceChildren();for(let i=0;i<=num()&&i<=40;i++){const o=node("option",i===0?"Inicio de primera fila":"Final de fila "+i);o.value=String(i);rowSelect.e.append(o)}}
 function detect(){if(!valid()||busy)return;adjustIndex=-1;edges=hhDetectRows(source,corners,num());syncRows();redraw();status.textContent=edges.filter(r=>r.detected).length+" de "+(num()+1)+" límites detectados. Verifica la cuadrícula y ajusta cualquier línea dudosa antes de leer."}
 snap.onclick=detect;adjust.onclick=()=>{if(!valid()||busy)return;adjustIndex=Number(rowSelect.e.value);stage=-1;redraw()};
 function redraw(){
  if(!source)return;const ctx=view.getContext("2d"),w=view.width,h=view.height;ctx.clearRect(0,0,w,h);ctx.drawImage(source,0,0,w,h);
  if(corners.length===4&&valid()){
   ctx.strokeStyle="#006be6";ctx.lineWidth=Math.max(2,w/350);
   function line(a,b){ctx.beginPath();ctx.moveTo(a.x*w,a.y*h);ctx.lineTo(b.x*w,b.y*h);ctx.stroke()}
   const r=edgeList();for(const u of [0,b1(),b2(),1])line(hhRowEdge(corners,r[0],u),hhRowEdge(corners,r[r.length-1],u));
   for(let i=0;i<r.length;i++){ctx.strokeStyle=i===adjustIndex?"#e46b12":r[i].detected||r[i].manual?"#006be6":"#a86d15";line(hhRowEdge(corners,r[i],0),hhRowEdge(corners,r[i],1))}
  }
  for(const p of corners){ctx.beginPath();ctx.arc(p.x*w,p.y*h,Math.max(5,w/90),0,Math.PI*2);ctx.fillStyle="#00b875";ctx.fill()}
  pointInfo.textContent=adjustIndex>=0?"Toca la línea impresa correspondiente al límite seleccionado.":stage>=0?["Toca esquina superior izquierda de la primera fila (Nombre).","Toca esquina superior derecha de la primera fila (Edad).","Toca esquina inferior izquierda de la última fila.","Toca esquina inferior derecha de la última fila."][stage]:(valid()?"Comprueba la cuadrícula y pulsa Leer celdas.":"Revisa las cuatro esquinas, filas y límites de columnas.");
  run.disabled=busy||stage>=0||adjustIndex>=0||!valid();
 }
 align.onclick=()=>{if(busy||!source)return;corners=[];edges=null;adjustIndex=-1;stage=0;redraw()};
 view.addEventListener("pointerup",e=>{if(busy||!source)return;const rect=view.getBoundingClientRect(),p={x:Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height))};if(adjustIndex>=0&&valid()){const r=edgeList().map(x=>({...x})),i=adjustIndex,top=hhGridPoint(corners,.5,0),bottom=hhGridPoint(corners,.5,1),u=Math.max(0,Math.min(1,(p.x-corners[0].x)/(corners[1].x-corners[0].x))),t=hhGridPoint(corners,u,0),b=hhGridPoint(corners,u,1),v=(p.y-t.y)/(b.y-t.y)-r[i].slope*(u-.5);if(Number.isFinite(v)&&(i===0||v-r[i-1].v>.35/num())&&(i===num()||r[i+1].v-v>.35/num())&&v>-.15&&v<1.15){r[i]={...r[i],v,manual:true};edges=r;adjustIndex=-1}else{status.textContent="El límite debe quedar entre las dos filas contiguas.";return}redraw();return}if(stage<0)return;corners.push(p);stage++;if(stage===4){stage=-1;detect()}redraw()});
 count.e.addEventListener("change",()=>{edges=null;syncRows();detect()});for(const e of [first.e,second.e])e.addEventListener("input",redraw);
 function reset(){revision++;if(source){delete source.hhPixels;source.width=source.height=1;source=null}corners=[];edges=null;adjustIndex=-1;stage=-1;panel.hidden=true;cam.value=input.value="";view.width=view.height=1}
 discard.onclick=()=>{reset();status.textContent="Fotografía retirada."};
 async function load(file){
  cam.value=input.value="";if(!file||busy||!active)return;
  if(!file.type.startsWith("image/")||file.size>15*1024*1024){status.textContent="Selecciona una imagen de hasta 15 MB.";return}
  reset();photoKey=++photoSerial;const id=++revision,url=URL.createObjectURL(file);
  try{const img=new Image();img.src=url;await img.decode();if(!outerAlive()||id!==revision||!active)return;
   if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>50000000)throw Error("Imagen demasiado grande.");
   const scale=Math.min(1,3000/Math.max(img.naturalWidth,img.naturalHeight));source=document.createElement("canvas");source.width=Math.round(img.naturalWidth*scale);source.height=Math.round(img.naturalHeight*scale);const ctx=source.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,source.width,source.height);ctx.drawImage(img,0,0,source.width,source.height);
   view.width=Math.min(900,source.width);view.height=Math.round(view.width*source.height/source.width);
   corners=[{x:.094,y:.224},{x:.839,y:.227},{x:.085,y:.762},{x:.829,y:.765}];count.e.value="10";first.e.value="53";second.e.value="87";panel.hidden=false;syncRows();detect();redraw();
  }catch(err){if(outerAlive()&&id===revision)status.textContent=err.message||"No se pudo abrir la imagen."}finally{URL.revokeObjectURL(url)}
 }
 cam.onchange=()=>load(cam.files?.[0]);input.onchange=()=>load(input.files?.[0]);
 run.onclick=async()=>{if(!valid()||busy||stage>=0||adjustIndex>=0)return;busy=true;const id=++revision,ref=source;for(const e of [take,choose,align,discard,count.e,first.e,second.e,run,snap,adjust,rowSelect.e])e.disabled=true;
  try{const rows=await hhReadFormCells(ref,corners.map(x=>({...x})),num(),b1(),b2(),t=>{if(outerAlive()&&id===revision)status.textContent=t},()=>outerAlive()&&active&&id===revision,edgeList().map(x=>({...x})));
   if(outerAlive()&&active&&id===revision){onRows(rows,photoKey);status.textContent="Se prepararon "+rows.length+" filas de la planilla. Revisa cada lectura contra su recorte original."}
  }catch(err){if(outerAlive()&&id===revision)status.textContent="No se pudo completar la lectura por celdas. "+(err.message||"Intenta de nuevo.")}finally{busy=false;for(const e of [take,choose,align,discard,count.e,first.e,second.e,snap,adjust,rowSelect.e])e.disabled=false;redraw()}
 };
 return {box,clear:reset,isBusy:()=>busy,setActive(v){active=v;if(!v)reset()}};
}
const HH_IMPORT_PROMPT='Analiza esta planilla de ENSAYO con datos inventados. Devuelve exclusivamente JSON válido, sin Markdown, con estructura {"version":1,"participantes":[{"nombre_apellido":"Nombre de ensayo","cedula":null,"edad":11,"sexo":null,"revisar":false}]}. Una fila por participante visible, en el orden original. Transcribe nombre y apellido juntos exactamente como aparecen. Usa null para datos ausentes o ilegibles; no inventes ni completes información. Cédula: solo identificador de ensayo, como texto de dígitos. Edad: número entero de 0 a 120 o null. Sexo: "F", "M" o null, exclusivamente si consta de forma explícita. Marca revisar:true si hay cualquier duda. No incluyas filas vacías, encabezados, firmas ni observaciones. No deduzcas sexo por el nombre. No incluyas datos reales, fotos identificables ni documentos de identidad auténticos.';
const HH_IMPORT_SAMPLE="{\"version\":1,\"participantes\":[{\"nombre_apellido\":\"Participante Ensayo 01\",\"cedula\":\"00000001\",\"edad\":67,\"sexo\":null,\"revisar\":false},{\"nombre_apellido\":\"Participante Ensayo 02\",\"cedula\":\"00000002\",\"edad\":62,\"sexo\":null,\"revisar\":false},{\"nombre_apellido\":\"Participante Ensayo 03\",\"cedula\":\"00000003\",\"edad\":52,\"sexo\":null,\"revisar\":false},{\"nombre_apellido\":\"Participante Ensayo 04\",\"cedula\":\"00000004\",\"edad\":49,\"sexo\":null,\"revisar\":false},{\"nombre_apellido\":\"Participante Ensayo 05\",\"cedula\":\"00000005\",\"edad\":71,\"sexo\":null,\"revisar\":false},{\"nombre_apellido\":\"Participante Ensayo 06\",\"cedula\":\"00000006\",\"edad\":68,\"sexo\":null,\"revisar\":false},{\"nombre_apellido\":\"Participante Ensayo 07\",\"cedula\":\"00000007\",\"edad\":48,\"sexo\":null,\"revisar\":false},{\"nombre_apellido\":\"Participante Ensayo 08\",\"cedula\":\"00000008\",\"edad\":63,\"sexo\":null,\"revisar\":false},{\"nombre_apellido\":\"Participante Ensayo 09\",\"cedula\":\"00000009\",\"edad\":82,\"sexo\":null,\"revisar\":false},{\"nombre_apellido\":\"Participante Ensayo 10\",\"cedula\":\"00000010\",\"edad\":75,\"sexo\":null,\"revisar\":false}]}";
function hhParseAIImport(text){
 if(typeof text!=="string"||text.length>70000)throw Error("Archivo o texto demasiado grande (máximo 70.000 caracteres).");
 let clean=text.trim().replace(/^\uFEFF/,"");const fence=clean.match(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i);if(fence)clean=fence[1].trim();
 let data;try{data=JSON.parse(clean)}catch{throw Error("El resultado debe ser JSON válido. Copia únicamente la respuesta estructurada.")}
 if(!data||typeof data!=="object"||Array.isArray(data)||data.version!==1||Object.keys(data).some(k=>!["version","participantes"].includes(k))||!Array.isArray(data.participantes)||data.participantes.length<1||data.participantes.length>100)throw Error("Formato incorrecto: versión 1 y entre 1 y 100 participantes.");
 const str=(v,max)=>v===null||v===undefined?"":typeof v==="string"&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v)?v.trim():null;
 return data.participantes.map((r,i)=>{
  const bad=()=>{throw Error("Fila "+(i+1)+": revisa el formato de nombre, cédula, edad, sexo o revisar.")};
  if(!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).some(k=>!["nombre_apellido","cedula","edad","sexo","revisar"].includes(k)))bad();
  const name=str(r.nombre_apellido,120),doc=str(r.cedula,18),age=r.edad??null,sex=r.sexo??null;
  if(name===null||doc===null||(doc&&!/^[0-9]{1,12}$/.test(doc))||(age!==null&&(!Number.isInteger(age)||age<0||age>120))||![null,"F","M"].includes(sex)||(r.revisar!==undefined&&typeof r.revisar!=="boolean"))bad();
  return {name,surname:"",document:doc,age,sex:sex==="F"?"female":sex==="M"?"male":"unknown",sourceRow:i+1,aiReview:r.revisar===true||!name||age===null,raw:"",confidence:null};
 });
}
async function hhQwenRequest(payload){
 if(!accessToken)throw Error("session");
 const r=await fetch(BASE+"/functions/v1/humanhub-qwen-pilot",{method:"POST",headers:{apikey:KEY,Authorization:"Bearer "+accessToken,"Content-Type":"application/json"},body:JSON.stringify(payload),cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});
 const b=await r.json().catch(()=>({error:"unavailable"}));if(!r.ok){const e=Error(b.error||"unavailable");e.remaining=b.remaining;throw e}return b
}
async function hhQwenImage(file){
 if(!file||!file.type.startsWith("image/")||file.size>15*1024*1024)throw Error("image");
 const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>50000000)throw Error("image");
 const scale=Math.min(1,2200/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement("canvas");c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
 try{for(const q of [.88,.74,.60]){const data=c.toDataURL("image/jpeg",q);if(data.length<=2800000)return data}throw Error("image")}finally{c.width=c.height=1}
 }finally{URL.revokeObjectURL(url)}
}
function nominalListCapture(reach,alive){
 const box=node("section",null,"card"),status=node("p",null,"status"),table=node("div"),summary=node("p",null,"reach-total"),camera=node("input"),gallery=node("input"),confirmation=node("label",null,"check"),confirmed=node("input"),add=node("button","Añadir participante","btn secondary"),clear=node("button","Limpiar lista","btn secondary");
 let rows=[],reading=false,revision=0,active=true,unresolved=false,gridPicker=null,qwenBusy=false,qwenReset=()=>{};
 for(const e of [camera,gallery]){e.type="file";e.accept="image/*";e.hidden=true}camera.setAttribute("capture","environment");gallery.multiple=true;
 confirmed.type="checkbox";confirmation.append(confirmed,document.createTextNode(" Confirmo que revisé cada fila y que esta lista de ensayo no contiene datos reales."));
 add.type=clear.type="button";const actions=node("div",null,"actions");
 function pick(label,inp){const b=node("button",label,"btn");b.type="button";b.onclick=()=>inp.click();actions.append(b);return b}
 const camBtn=pick("Tomar foto de la lista",camera),galBtn=pick("Adjuntar listas",gallery);actions.append(add,clear);
 box.append(node("h3","Lista de participantes · Nombre, apellido, cédula y edad"),node("p","Usa únicamente nombres inventados durante la validación. Las fotos, nombres y cédulas se mantienen en la memoria de este dispositivo; no se envían a Supabase ni se incorporan al PDF. Las cantidades sí se guardan.","section-caption"),actions,camera,gallery,status,summary,table,confirmation,node("p","Si no aparece sexo en la lista, queda sin informar. Selecciónalo solo si el dato está disponible. La recurrencia nominal aún no está habilitada.","section-caption"));
 const aiBox=node("section",null,"card hh-ai-import"),aiText=fieldControl("Pegar resultado JSON de ChatGPT","textarea"),aiStatus=node("p",null,"status"),aiFile=node("input"),aiApply=node("button","Importar lista y calcular cantidades","btn wide"),aiCopy=node("button","Copiar instrucciones para ChatGPT","btn secondary"),aiSample=node("button","Probar con 10 participantes de ensayo","btn secondary"),aiAttach=node("button","Abrir archivo JSON","btn secondary");
 aiText.e.maxLength=70000;aiText.e.placeholder='{"version":1,"participantes":[...]}';aiFile.type="file";aiFile.accept=".json,application/json";aiFile.hidden=true;
 for(const b of [aiApply,aiCopy,aiSample,aiAttach])b.type="button";
 const aiActions=node("div",null,"actions");aiActions.append(aiCopy,aiSample,aiAttach);
 const promptDetails=node("details"),promptText=node("textarea");promptText.value=HH_IMPORT_PROMPT;promptText.readOnly=true;promptText.setAttribute("aria-label","Instrucciones para copiar a ChatGPT");promptDetails.append(node("summary","Ver instrucciones para ChatGPT"),promptText);
 const openChat=node("a","Abrir ChatGPT en otra pestaña","btn secondary");openChat.href="https://chatgpt.com/";openChat.target="_blank";openChat.rel="noopener noreferrer";aiActions.append(openChat);
 aiBox.append(node("h3","Método recomendado: importar lista desde ChatGPT"),node("p","1. Copia las instrucciones. 2. En ChatGPT, adjunta una planilla de ensayo con datos inventados. 3. Copia el resultado JSON y pégalo aquí. 4. Pulsa Importar lista. HumanHub no analiza la fotografía mediante ChatGPT directamente; este método no realiza llamadas de API.","section-caption"),aiActions,promptDetails,aiFile,aiText.l,aiApply,aiStatus);
 box.insertBefore(aiBox,actions);
 if(projects.some(p=>p.project_code==="EDUCO-SANDBOX"&&p.member_role==="manager")){
  const qb=node("section",null,"card"),state=node("p","Comprueba la conexión antes de procesar.","status"),quota=node("p","Cuota de HumanHub: hasta 50 intentos en 24 horas.","reach-total"),check=node("button","Comprobar conexión Qwen","btn secondary"),take=node("button","Tomar foto con Qwen","btn"),choose=node("button","Adjuntar planilla de ensayo","btn secondary"),cameraAI=node("input"),fileAI=node("input"),confirmAI=node("input"),attest=node("label",null,"check"),buttons=node("div",null,"actions");let ready=false;
  for(const e of [cameraAI,fileAI]){e.type="file";e.accept="image/*";e.hidden=true}cameraAI.setAttribute("capture","environment");for(const e of [check,take,choose])e.type="button";take.disabled=choose.disabled=true;confirmAI.type="checkbox";attest.append(confirmAI,document.createTextNode(" Confirmo que la fotografía contiene exclusivamente datos inventados. Autorizo enviarla a OpenRouter para probar Qwen."));
  buttons.append(check,take,choose);qb.append(node("h3","IA visual Qwen · Prueba de gerencia"),node("p","Una foto → una solicitud. Solo documentos de ensayo, nunca nombres, cédulas o fotografías reales de beneficiarios. Se envía la imagen al proveedor externo; no se guarda en HumanHub. Los datos extraídos necesitan revisión.","notice"),quota,attest,buttons,cameraAI,fileAI,state);box.insertBefore(qb,aiBox);
  const sync=()=>{take.disabled=choose.disabled=!ready||!confirmAI.checked||qwenBusy};
  confirmAI.onchange=sync;qwenReset=()=>{confirmAI.checked=false;cameraAI.value=fileAI.value="";sync()};
  const labels={not_configured:"Falta configurar la clave API en Supabase.",invalid_key:"La clave de OpenRouter no fue aceptada.",no_free_model:"Qwen gratuito no está disponible o cambió de tarifa. No se envió la foto.",provider_unavailable:"No hay un proveedor gratuito que cumpla las condiciones o está saturado. No se usará un modelo de pago.",provider_limit:"OpenRouter alcanzó su cuota o capacidad.",quota:"Límite de solicitudes alcanzado.",invalid_result:"Qwen devolvió un resultado que no se pudo validar.",incomplete:"Respuesta incompleta o no válida.",image:"Imagen no admitida o demasiado grande.",session:"Vuelve a iniciar sesión.",manager:"Solo gerencia puede realizar esta prueba.",unavailable:"No se pudo conectar al servicio."};
  function showQuota(r){if(Number.isInteger(r.remaining))quota.textContent="Intentos disponibles en HumanHub: "+r.remaining+" / 50 (últimas 24 horas)."}
  check.onclick=async()=>{check.disabled=true;try{const r=await hhQwenRequest({action:"status"});if(!alive()||!active)return;ready=r.configured===true;showQuota(r);state.textContent=ready?"Clave configurada. Falta probar la disponibilidad y lectura de Qwen con una planilla de ensayo.":"Falta configurar OPENROUTER_API_KEY en Supabase → Edge Functions → Secrets."}catch(e){ready=false;state.textContent=labels[e.message]||labels.unavailable}finally{check.disabled=false;sync()}};
  async function process(file){cameraAI.value=fileAI.value="";if(!file||!ready||!confirmAI.checked||qwenBusy||reading||gridPicker?.isBusy()||!active)return;if(rows.length&&!confirm("¿Sustituir la lista actual por los resultados de Qwen?"))return;
   qwenBusy=true;const generation=++revision;sync();check.disabled=true;state.textContent="Preparando fotografía de ensayo…";confirmed.checked=false;
   try{const image=await hhQwenImage(file);if(!alive()||!active||generation!==revision)return;state.textContent="Qwen está interpretando la planilla…";const r=await hhQwenRequest({action:"recognize",synthetic:true,image});if(!alive()||!active||generation!==revision)return;showQuota(r);const next=hhParseAIImport(JSON.stringify(r.list));rows=next;unresolved=false;render();recalc();state.textContent=next.length+" filas extraídas. Verifica los nombres y edades con la planilla y confirma la lista."}
   catch(e){if(alive()&&active&&generation===revision){showQuota(e);state.textContent=labels[e.message]||"No se pudo procesar la lista. No se utilizará ningún modelo de pago."}}finally{qwenBusy=false;check.disabled=false;confirmAI.checked=false;sync()}
  }
  take.onclick=()=>cameraAI.click();choose.onclick=()=>fileAI.click();cameraAI.onchange=()=>process(cameraAI.files?.[0]);fileAI.onchange=()=>process(fileAI.files?.[0]);
 }
 aiCopy.onclick=async()=>{try{await navigator.clipboard.writeText(HH_IMPORT_PROMPT);aiStatus.textContent="Instrucciones copiadas. Pégalas en ChatGPT junto con tu planilla de ensayo."}catch{promptDetails.open=true;promptText.focus();promptText.select();aiStatus.textContent="Selecciona y copia las instrucciones."}};
 aiSample.onclick=()=>{if(qwenBusy||reading||gridPicker?.isBusy()){aiStatus.textContent="Finaliza primero el reconocimiento.";return}if(rows.length&&!confirm("¿Sustituir las filas actuales por diez participantes de ensayo?"))return;reset();aiText.e.value=HH_IMPORT_SAMPLE;applyImport(true)};
 aiAttach.onclick=()=>aiFile.click();
 aiFile.onchange=async()=>{const file=aiFile.files?.[0];aiFile.value="";if(!file)return;if(file.size>70000){aiStatus.textContent="El archivo supera 70 KB.";return}try{const value=await file.text();if(alive()&&active)aiText.e.value=value}catch{aiStatus.textContent="No se pudo abrir el archivo."}};
 function applyImport(replace=false){if(qwenBusy||reading||gridPicker?.isBusy()){aiStatus.textContent="Finaliza primero el reconocimiento de la fotografía.";return}try{
  const next=hhParseAIImport(aiText.e.value);if((replace?0:rows.length)+next.length>100)throw Error("Máximo 100 filas por sesión.");
  if(rows.length&&!replace&&!confirm("¿Añadir esta lista a las filas existentes? Para sustituirlas, limpia primero la lista."))return;
  if(replace)rows=[];rows.push(...next);unresolved=false;render();recalc();aiText.e.value="";aiStatus.textContent=next.length+" filas importadas; "+next.filter(r=>r.aiReview).length+" requieren revisión especial. Confirma la lista antes de enviar.";
 }catch(e){aiStatus.textContent=e.message||"No se pudo importar la lista."}}
 aiApply.onclick=()=>applyImport(false);
 const validAge=r=>Number.isInteger(r.age)&&r.age>=0&&r.age<=120;
 const complete=r=>!!r.name.trim()&&(r.sourceRow!=null||!!r.surname.trim())&&validAge(r);
 function recalc(){const eligible=rows.filter(complete),aged=rows.filter(validAge);reach.fill(aged);summary.textContent=rows.length+" filas · "+aged.length+" edades contabilizadas · "+(rows.length-aged.length)+" edades pendientes · "+eligible.length+" filas completas";confirmed.checked=false}
 function render(){
  table.replaceChildren();
  if(rows.length)table.append(node("h3","Lista editable de participantes"));
  for(const [i,r] of rows.entries()){
   const card=node("section",null,"card"),header=node("div",null,"actions"),label=node("strong","Participante "+(i+1)),remove=node("button","Quitar fila","btn secondary"),fields=node("div",null,"grid"),name=fieldControl(r.sourceRow!=null?"Nombre y apellido (como figura en la planilla)":"Nombre","text"),surname=fieldControl("Apellido","text"),doc=fieldControl("Cédula (opcional, solo revisión local)","text"),age=fieldControl("Edad","number"),sex=fieldControl("Sexo","select",[["unknown","Sin informar"],["female","Femenino"],["male","Masculino"]]),state=node("p",null,"section-caption");
   remove.type="button";remove.onclick=()=>{rows.splice(i,1);render();recalc()};header.append(label,remove);name.e.value=r.name;surname.e.value=r.surname;doc.e.value=r.document??"";doc.e.maxLength=18;doc.e.inputMode="numeric";name.e.maxLength=surname.e.maxLength=120;age.e.min="0";age.e.max="120";age.e.step="1";age.e.inputMode="numeric";age.e.value=r.age??"";sex.e.value=r.sex;
   function describe(){state.textContent=complete(r)?"Fila completa · verificar con la lista original":"Fila incompleta · revisa el nombre y la edad";if(r.aiReview)state.textContent+=" · IA indicó dato dudoso; cotejar";if((r.confidence!=null&&r.confidence<65)||(r.ageConfidence!=null&&r.ageConfidence<65))state.textContent+=" · lectura de baja confianza"}
   function edit(){r.name=name.e.value;r.surname=surname.e.value;r.document=doc.e.value;r.age=age.e.value===""?null:Number(age.e.value);r.sex=sex.e.value;describe();recalc()}
   for(const e of [name.e,surname.e,doc.e,age.e])e.addEventListener("input",edit);sex.e.addEventListener("change",edit);fields.append(name.l);if(r.sourceRow==null)fields.append(surname.l);if(r.sourceRow!=null)fields.append(doc.l);fields.append(age.l,sex.l);describe();card.append(header,fields,state);
   if(r.cellPreviews?.length){const d=node("details"),pics=node("div",null,"hh-cell-previews");d.append(node("summary","Comparar con las celdas originales"));for(const cell of r.cellPreviews){const fig=node("figure"),im=node("img");im.src=cell.url;im.alt=({name:"Nombre y apellido",document:"Cédula",age:"Edad"})[cell.kind];fig.append(im,node("figcaption",im.alt));pics.append(fig)}d.append(pics);if(!complete(r)||r.confidence<65||r.ageConfidence<65)d.open=true;card.append(d)}
   if(r.raw){const d=node("details");d.append(node("summary","Ver lectura original"),node("p",r.raw));card.append(d)}table.append(card);
  }
  if(!rows.length)table.append(node("p","Todavía no hay participantes en la lista.","section-caption"));
 }
 function reset(){revision++;qwenReset();gridPicker?.clear();aiText.e.value="";aiStatus.textContent="";aiFile.value="";rows=[];unresolved=false;confirmed.checked=false;status.textContent="";camera.value=gallery.value="";render();recalc()}
 async function read(files){
  const batch=Array.from(files);camera.value=gallery.value="";if(!batch.length||reading||!active)return;
  if(batch.length>10){status.textContent="Máximo 10 fotos por carga.";return}
  reading=true;const id=++revision;for(const e of [camBtn,galBtn,add,clear])e.disabled=true;status.textContent="Analizando las columnas de la lista…";confirmed.checked=false;
  try{
   const results=await ocrLocalPhotos(batch,t=>{if(alive()&&id===revision)status.textContent=t},()=>alive()&&active&&id===revision);
   if(!alive()||!active||id!==revision)return;
   const extracted=results.flatMap(parseNominalPhoto);
   if(!extracted.length){unresolved=true;status.textContent="No se identificaron filas. Repite la foto o añade las filas manualmente; no se han inventado datos.";return}
   if(rows.length+extracted.length>100){status.textContent="Máximo 100 filas por sesión. Retira filas o usa otra sesión.";unresolved=true;return}
   rows.push(...extracted);unresolved=false;render();recalc();status.textContent="Se extrajeron "+extracted.length+" filas. Revisa la tabla; las cantidades se actualizan al corregirla.";
  }catch(e){if(alive()&&id===revision){unresolved=true;status.textContent="No se pudo analizar la foto. "+(e.message||"Intenta nuevamente.")}}finally{reading=false;for(const e of [camBtn,galBtn,add,clear])e.disabled=false}
 }
 camera.onchange=()=>read(camera.files);gallery.onchange=()=>read(gallery.files);
 add.onclick=()=>{if(rows.length>=100){status.textContent="Máximo 100 filas por sesión.";return}rows.push({name:"",surname:"",age:null,sex:"unknown",raw:"",confidence:null});unresolved=false;render();recalc()};
 clear.onclick=reset;gridPicker=hhFormPhotoPicker((next,key)=>{const otherRows=rows.filter(r=>r.photoKey!==key);if(otherRows.length+next.length>100){unresolved=true;status.textContent="La lista supera 100 filas. Retira filas antes de continuar.";return}rows=[...otherRows,...next.map(r=>({...r,photoKey:key}))];unresolved=false;render();recalc()},()=>alive()&&active,status);const legacy=node("details",null,"card");legacy.append(node("summary","Método alternativo: cámara y OCR local (Tesseract)"),node("p","Lectura experimental. No usa ChatGPT y puede fallar con escritura manuscrita. Si los campos quedan vacíos, utiliza la importación de IA o corrígelos manualmente.","notice"),gridPicker.box,camBtn,galBtn);box.insertBefore(legacy,actions);
 const showCounts=node("button","Ver cuadro de beneficiarios","btn secondary");showCounts.type="button";showCounts.onclick=()=>reach.section.scrollIntoView({block:"start",behavior:"smooth"});actions.append(showCounts);render();
 return {box,clear:reset,setActive(v){active=v;revision++;gridPicker?.setActive(v);box.hidden=!v;if(v){render();recalc()}},getRows(){if(qwenBusy||reading||gridPicker?.isBusy())throw Error("Espera a que termine la lectura de la lista.");if(unresolved)throw Error("Repite la lectura o limpia la lista no reconocida.");if(!rows.length)return null;if(rows.some(r=>!complete(r))||!confirmed.checked)throw Error("Revisa las filas incompletas y confirma la lista antes de enviar.");const docs=rows.map(r=>(r.document??"").replace(/\D/g,"")).filter(Boolean);if(new Set(docs).size!==docs.length)throw Error("Hay cédulas repetidas. Revisa la lista; no se eliminarán registros automáticamente.");const keys=rows.map(r=>(r.name+" "+r.surname).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim()+"|"+r.age);if(new Set(keys).size!==keys.length)throw Error("Hay coincidencias de nombre y edad. Revisa si la lista contiene registros duplicados antes de continuar.");reach.fill(rows);return null},scopeChanged(){}};
}
function codedListCapture(project,reach,getScope,alive,canSave){
 const box=node("section",null,"card"),input=node("input"),status=node("p",null,"status"),area=fieldControl("Texto transcrito o revisión manual","textarea"),result=node("div");
 input.type="file";input.accept="image/*";input.multiple=true;input.setAttribute("aria-label","Seleccionar fotografías de listas codificadas");const camera=node("input");camera.type="file";camera.accept="image/*";camera.setAttribute("capture","environment");camera.setAttribute("aria-label","Tomar fotografía de lista codificada");area.e.maxLength=12000;area.e.placeholder="HH-FFFF00000001;11;F\nHH-FFFF00000002;9;M";
 let approved=null,approvedText="",generation=0;
 const apply=node("button","Actualizar cuadro y recurrencia","btn wide"),clear=node("button","Descartar lista de ensayo","btn secondary");apply.type=clear.type="button";const confirmLabel=node("label",null,"check"),confirmed=node("input");confirmed.type="checkbox";confirmLabel.append(confirmed,document.createTextNode(" Confirmo que revisé la transcripción y los códigos de la lista."));confirmLabel.hidden=true;let reading=false;
 box.append(node("h3","3. Listas codificadas y recurrencia"),node("p","Prueba únicamente con códigos HH-FFFF seguidos de 8 caracteres hexadecimales; no introduzcas nombres, documentos ni fotos identificables. Formato por fila: código; edad; sexo (F, M o SI). El motor OCR procesa las imágenes en este dispositivo; si reconoce filas completas, llena automáticamente el cuadro de edad y sexo y consulta recurrencia. Verifica la transcripción antes de enviar. Las otras condiciones se registran manualmente.","section-caption"),node("p","Tomar fotografía"),camera,node("p","Seleccionar una o varias fotos"),input,status,area.l,apply,clear,result,confirmLabel);
 if(!canSave)box.append(node("p","Gerencia puede consultar el ejemplo, pero el envío de una lista codificada debe realizarlo Campo o Coordinación. La validación exige otra cuenta.","notice"));
 function invalidate(){generation++;approved=null;approvedText="";confirmed.checked=false;confirmLabel.hidden=true;result.replaceChildren();if(area.e.value.trim())status.textContent="Lista modificada. Vuelve a revisarla antes de enviar."}
 area.e.oninput=invalidate;
 function resetCapture(){generation++;approved=null;approvedText="";confirmed.checked=false;confirmLabel.hidden=true;area.e.value="";input.value=camera.value="";status.textContent="";result.replaceChildren()}
 clear.onclick=()=>{resetCapture();reach.fill([])};
 async function read(files){
  const batch=Array.from(files);input.value=camera.value="";
  if(!batch.length||reading)return;
  if(batch.length>10){status.textContent="Selecciona como máximo 10 fotos por carga.";return}
  reading=true;camera.disabled=input.disabled=apply.disabled=clear.disabled=true;area.e.readOnly=true;invalidate();const request=generation;
  status.textContent="Cargando el lector OCR local…";
  try{
   const results=await ocrLocalPhotos(batch,t=>{if(alive()&&request===generation)status.textContent=t},()=>alive()&&request===generation);
   if(!alive()||request!==generation)return;
   const recognized=results.map(r=>normalizeOcrList(r.text)).filter(Boolean).join("\n");
   if(!recognized){status.textContent="No se reconoció texto. Toma una foto más nítida, recta y con buena iluminación.";return}
   const combined=[area.e.value.trim(),recognized].filter(Boolean).join("\n");if(combined.length>12000)throw Error("La lista excede el tamaño permitido.");
   area.e.value=combined;invalidate();
   try{parseCodedRows(area.e.value);await applyRows(true)}catch(err){status.textContent="Texto extraído. Corrige las filas incompletas o los encabezados adicionales y pulsa Actualizar cuadro y recurrencia. "+err.message}
  }catch(err){if(alive())status.textContent="No se pudo leer la fotografía. "+(err.message||"Verifica la conexión inicial y vuelve a intentar.")}finally{reading=false;camera.disabled=input.disabled=apply.disabled=clear.disabled=false;area.e.readOnly=false}
 }
 camera.onchange=()=>read(camera.files);input.onchange=()=>read(input.files);
 async function applyRows(automatic=false){try{
  const rows=parseCodedRows(area.e.value),scope=getScope(),textAtRequest=area.e.value;const g=++generation;apply.disabled=true;approved=null;approvedText="";result.replaceChildren();
  const found=await rpc("hh_pilot_recurrence_preview",{p_project:project,...scope,p_codes:rows.map(r=>r.code)});if(!alive()||g!==generation||area.e.value!==textAtRequest)return;
  if(JSON.stringify(scope)!==JSON.stringify(getScope())){status.textContent="Cambió la actividad o sesión; consulta nuevamente.";return}
  const by=new Map(found.map(r=>[r.code,r]));if(rows.some(r=>!by.has(r.code)))throw Error("Respuesta incompleta");
  reach.fill(rows);approved=rows;approvedText=textAtRequest;confirmed.checked=false;confirmLabel.hidden=false;
  const recurring=rows.filter(r=>Number(by.get(r.code).prior_program)>0).length;
  result.append(metricCards([["Filas únicas",rows.length],["Sin asistencia previa en el área",rows.length-recurring],["Recurrentes en el área",recurring]]),dataTable(["Código de prueba","Estado en el área","Previas en el proyecto","Previas en esta fase"],rows.map(r=>{const x=by.get(r.code);return [r.code,Number(x.prior_program)>0?"Recurrente ("+x.prior_program+" previas)":"Sin asistencia previa",x.prior_project,x.prior_phase]})),node("p","Estado calculado con sesiones validadas anteriores a la fecha, turno y número de sesión seleccionados. El reporte actual solo ingresará al historial tras su validación.","section-caption"));
  status.textContent=(automatic?"Lista reconocida y cuadro actualizado automáticamente. ":"Cuadro de edad y sexo actualizado. ")+"Verifica las filas y confirma la transcripción antes de enviar.";
 }catch(e){status.textContent=e.message?.startsWith("Fila ")||e.message?.startsWith("Códigos ")||e.message?.startsWith("Máximo")||e.message?.startsWith("Introduce")||e.message?.startsWith("Selecciona")?e.message:"No se pudo consultar la lista. Revisa la actividad, fecha y permisos."}finally{if(alive())apply.disabled=false}}
 apply.onclick=()=>applyRows(false);
 return {box,clear:resetCapture,getRows(){if(reading)throw Error("Espera a que termine el reconocimiento de la foto.");if(!area.e.value.trim())return null;if(!canSave)throw Error("Usa una cuenta de Campo o Coordinación para enviar una lista codificada.");if(!approved||approvedText!==area.e.value||!confirmed.checked)throw Error("Revisa, aplica y confirma la transcripción antes de enviar el reporte.");return approved},scopeChanged(){if(reading)return;if(area.e.value.trim()){invalidate();applyRows(false)}}}
}
function localListCapture(project,reach,getScope,alive,canSave){
 const box=node("section",null,"card"),mode=fieldControl("Formato de la lista","select",[["nominal","Nombre, apellido y edad"],["coded","Códigos de participante (ensayo de recurrencia)"]]);
 const nominal=nominalListCapture(reach,alive),coded=codedListCapture(project,reach,getScope,alive,canSave);
 const current=()=>mode.e.value==="coded"?coded:nominal;
 coded.box.hidden=true;box.append(node("h2","2. Fotografía y lectura de listas"),mode.l,nominal.box,coded.box);
 let previous="nominal";mode.e.onchange=()=>{const selected=mode.e.value;if(!confirm("Cambiar el formato descarta la lista actual. ¿Continuar?")){mode.e.value=previous;return}nominal.clear();coded.clear();nominal.setActive(selected==="nominal");coded.box.hidden=selected!=="coded";reach.fill([]);previous=selected};
 return {box,clear(){nominal.clear();coded.clear()},getRows(){return current().getRows()},scopeChanged(){current().scopeChanged()}};
}
async function openPilot(project,mode){
 const epoch=authEpoch,pe=++panelEpoch,panel=$("pilot-panel");if(!accessToken)return;
 const alive=()=>epoch===authEpoch&&pe===panelEpoch&&!!accessToken;
 $("workspace").classList.add("module-active");panel.replaceChildren(node("p","Cargando módulo…","status"));$("catalog").hidden=true;
 try{
  const access=await rpc("hh_my_access",{});if(!alive())return;
  const member=access.find(p=>p.project_id===project&&p.project_code==="EDUCO-SANDBOX");
  if(!member||!({field:member.field_access,coord:member.coord_access,mera:member.mera_access}[mode])){panel.replaceChildren(node("p","No tienes acceso activo a este módulo.","notice"));return}
  const phaseRows=await rpc("hh_project_phases",{p_project:project});if(!alive())return;phaseRegistry=Array.isArray(phaseRows)?phaseRows:[];
  const section=node("section",null,"card"),output=node("div"),status=node("p",null,"status");const nav=node("nav",null,"scope no-print");for(const [key,label,allowed] of [["field","Reporte de campo",member.field_access],["coord","Coordinación",member.coord_access],["mera","MERA",member.mera_access]]){if(!allowed)continue;const b=node("button",label,key===mode?"btn":"btn secondary");b.type="button";b.onclick=()=>openPilot(project,key);nav.append(b)}const back=node("button","← Volver a módulos","btn secondary no-print");back.type="button";back.onclick=()=>{panelEpoch++;panel.replaceChildren();$("workspace").classList.remove("module-active");$("projects").scrollIntoView({block:"start",behavior:"smooth"})};section.append(back,nav);
  section.append(node("h1",({field:"Reporte de campo",coord:"Centro de coordinación",mera:"MERA | Seguimiento de resultados"})[mode]),node("p",({field:"Registro y envío de actividades a revisión",coord:"Supervisión de actividades y resultados",mera:"Sesiones validadas por período y acumulado"})[mode],"muted"),node("p","Validación operativa: utiliza registros simulados. El padrón de beneficiarios y las metas contractuales aún no están integrados. No introduzcas datos personales de participantes ni imágenes identificables.","notice"));
  panel.replaceChildren(section);
  const shortcuts=node("div",null,"actions no-print"),jump=node("button",mode==="field"?"Ver mis reportes y descargar":"Ir a generar informe","btn");jump.type="button";shortcuts.append(jump);section.append(shortcuts);
  jump.onclick=()=>{const target=mode==="field"?output:section.querySelector(".hh-consolidated");if(target)target.scrollIntoView({behavior:"smooth",block:"start"})};
  let reportFilter=null;
  async function listReports(){
   const all=await rpc("hh_pilot_reports",{p_project:project}),details=await rpc("hh_report_reach",{p_project:project});if(!alive())return;const reachById=new Map(details.map(x=>[x.report_id,x]));
   const data=reportFilter?all.filter(r=>(!reportFilter.from.e.value||r.day>=reportFilter.from.e.value)&&(!reportFilter.to.e.value||r.day<=reportFilter.to.e.value)&&(!reportFilter.phase.e.value||r.phase===reportFilter.phase.e.value)&&(!reportFilter.program.e.value||r.program_code===reportFilter.program.e.value)&&(!reportFilter.state.e.value||r.state===reportFilter.state.e.value)):all;
   output.replaceChildren(node("h3",mode==="field"?"Mis reportes / reportes autorizados":"Reportes recibidos"));
   if(mode==="coord"){output.append(metricCards([["Reportes consultados",data.length],["Validados",data.filter(r=>r.state==="validated").length],["Pendientes",data.filter(r=>r.state==="review").length],["Devueltos",data.filter(r=>r.state==="returned").length]]));output.append(node("p","Asistencias disponibles en los reportes con desagregados; las personas únicas aún no están integradas. Consulta de los 200 reportes más recientes.","section-caption"));output.append(programBars(data.filter(r=>r.state==="validated").reduce((a,r)=>(a[r.program_code]=(a[r.program_code]||0)+1,a),{}),"Actividades validadas por área"));}
   if(!data.length){output.append(node("p","No hay reportes registrados.","empty"));return}
   const rows=data.map(r=>{
    const detail=node("div");detail.append(node("p",r.strategy),node("p","Resultado: "+(r.achievements||"No informado")),node("p","Dificultades: "+(r.challenges||"No informadas")),node("p","Revisión: "+(r.review_note||"Sin observaciones")));const reach=reachById.get(r.report_id),reachDisclosure=node("details");reachDisclosure.append(node("summary","Participantes e insumos"),reportReachDetail(reach));detail.append(reachDisclosure);
    const evidence=node("div");const show=node("button","Ver evidencias","btn secondary");show.type="button";show.onclick=async()=>{show.disabled=true;try{const photos=await rpc("hh_pilot_report_photos",{p_project:project,p_report:r.report_id});if(!alive())return;evidence.replaceChildren();if(photos.length)await appendEvidence(evidence,photos);else evidence.append(node("p","Sin fotografías adjuntas.","section-caption"))}catch{if(alive())evidence.textContent="No se pudieron consultar las evidencias."}finally{if(alive())show.disabled=false}};const pdf=node("button","Imprimir / PDF","btn secondary");pdf.type="button";pdf.onclick=async()=>{pdf.disabled=true;try{const photos=await rpc("hh_pilot_report_photos",{p_project:project,p_report:r.report_id});if(!alive())return;const doc=node("article",null,"print-only");doc.id="print-report";doc.append(node("h1","FUNDAINIL · HumanHub / Educo"),node("h2",projectPhase(r.phase)),node("p","Informe de actividades · "+r.day+" · "+r.program_code+" · "+r.logical_code),node("p","Documento de validación operativa — no acredita ejecución real ni cumplimiento contractual."),node("p","Estado: "+({review:"Pendiente",validated:"Validado",returned:"Devuelto"}[r.state]??r.state)),node("h2","Estrategia"),node("p",r.strategy),node("h2","Resultados"),node("p",r.achievements||"No informado"),node("h2","Dificultades"),node("p",r.challenges||"No informadas"),node("h2","Observaciones de revisión"),node("p",r.review_note||"Sin observaciones"));doc.append(reportReachDetail(reach));document.body.append(doc);try{await appendEvidence(doc,photos);if(alive())window.print()}finally{doc.remove()}}catch{if(alive())status.textContent="No se pudo preparar el informe para impresión."}finally{if(alive())pdf.disabled=false}};const dl=node("button","Descargar PDF","btn");dl.type="button";dl.onclick=async()=>{dl.disabled=true;try{const photos=await rpc("hh_pilot_report_photos",{p_project:project,p_report:r.report_id});if(!alive())return;const content=node("div");content.append(node("p","Estado: "+r.state),node("h3","Estrategia"),node("p",r.strategy),node("h3","Resultados"),node("p",r.achievements||"No informado"),node("h3","Dificultades"),node("p",r.challenges||"No informadas"),reportReachDetail(reach));savePdfReport("Reporte de actividad",projectPhase(r.phase)+" · "+r.day+" · "+r.logical_code,content,photos)}catch{if(alive())status.textContent="No se pudo descargar el PDF. Usa la opción de impresión."}finally{if(alive())dl.disabled=false}};detail.append(show,pdf,dl,evidence);
    const ctl=node("div");
    if(mode==="coord"&&r.can_review){
     const note=fieldControl("Observaciones de coordinación","textarea");ctl.append(note.l);
     for(const [decision,label] of [["validated","Validar"],["returned","Devolver"]]){
      const b=node("button",label,decision==="validated"?"btn green":"btn secondary");b.type="button";
      b.onclick=async()=>{if(decision==="returned"&&!note.e.value.trim()){status.textContent="Indica el motivo de devolución.";return}if(!confirm("¿Confirmar "+label.toLowerCase()+" este reporte?"))return;b.disabled=true;try{await rpc("hh_pilot_review",{p_project:project,p_report:r.report_id,p_decision:decision,p_note:note.e.value});if(alive()){status.textContent="Revisión registrada en Supabase.";await listReports()}}catch{if(alive()){status.textContent="No fue posible registrar la revisión.";b.disabled=false}}};
      ctl.append(b);
     }
    }else ctl.textContent=r.own_report?"Reporte propio":"Sin acción disponible";
    return [r.day,r.program_code,r.logical_code,projectPhase(r.phase),({review:"Pendiente",validated:"Validado",returned:"Devuelto"})[r.state]??r.state,detail,ctl];
   });
   const headers=["Fecha","Programa","Actividad","Fase","Estado","Detalle","Acción"],reportTable=dataTable(headers,rows);reportTable.classList.add("activity-report-table");for(const tr of reportTable.querySelectorAll(":scope > table > tbody > tr"))Array.from(tr.children).forEach((td,i)=>td.setAttribute("data-label",headers[i]||""));output.append(reportTable);
  }
  if(mode==="field"){
   const opts=await rpc("hh_pilot_options",{p_project:project});if(!alive())return;
   if(!opts.length){section.append(node("p","Catálogo no disponible.","notice"));return}
   const form=node("form"),grid=node("div",null,"grid");
   const phase=fieldControl("Proyecto al que corresponde el reporte","select",[["","Selecciona el proyecto"],...phaseRegistry.filter(p=>p.phase==="original"||p.phase==="expansion").map(p=>[p.phase,projectPhase(p.phase)])]);phase.e.required=true;
   const activity=fieldControl("Actividad o entrega de insumos","select",[]);activity.e.required=true;const phaseInfo=node("p", "Selecciona un proyecto para vincular su título al reporte.","section-caption");
   function updateActivities(){activity.e.replaceChildren();const blank=node("option","Selecciona una actividad");blank.value="";activity.e.append(blank);opts.forEach((o,i)=>{if(o.phase===phase.e.value){const x=node("option",o.program_label+" · "+(o.logical_code==="POR-VALIDAR"?"Actividad complementaria":o.logical_code)+" · "+o.activity_label);x.value=String(i);activity.e.append(x)}});activity.e.disabled=!phase.e.value;phaseInfo.textContent=phase.e.value?projectPhase(phase.e.value):"Selecciona el proyecto para continuar.";}
   phase.e.onchange=updateActivities;updateActivities();
   const day=fieldControl("Fecha","date");day.e.value=dateLocal();day.e.max=dateLocal();day.e.required=true;
   const shift=fieldControl("Turno","select",[["AM","Mañana"],["PM","Tarde"]]);
   const slot=fieldControl("Sesión del turno (1–20)","number");slot.e.min="1";slot.e.max="20";slot.e.value="1";slot.e.required=true;
   const other=fieldControl("Especificar otra actividad (si aplica)","text");other.e.maxLength=160;const strategy=fieldControl("Estrategia de intervención","textarea");strategy.e.required=true;
   const outcome=fieldControl("Resultados observados","textarea"),challenges=fieldControl("Dificultades y limitaciones","textarea");
   const consent=node("label",null,"check"),check=node("input");check.type="checkbox";check.required=true;consent.append(check,document.createTextNode(" Confirmo que este registro corresponde a un ejercicio de validación y no contiene datos personales de participantes."));
   grid.append(phase.l,phaseInfo,activity.l,other.l,day.l,shift.l,slot.l,strategy.l,outcome.l,challenges.l);
   const button=node("button","Enviar reporte a revisión","btn wide");button.type="submit";
   const photoBlock=node("section",null,"card");photoBlock.append(node("h3","Evidencias fotográficas (opcional)"));const picker=evidencePicker(photoBlock);const reachForm=reachFields(),capture=localListCapture(project,reachForm,()=>{const o=opts[Number(activity.e.value)];if(!phase.e.value||activity.e.value===""||!o||o.phase!==phase.e.value||!day.e.value||!Number.isInteger(Number(slot.e.value))||Number(slot.e.value)<1||Number(slot.e.value)>20)throw Error("Selecciona proyecto, actividad, fecha y sesión.");return {p_program:o.program_code,p_phase:o.phase,p_day:day.e.value,p_shift:shift.e.value,p_slot:Number(slot.e.value)}},alive,["field","coordinator"].includes(member.member_role));for(const e of [phase.e,activity.e,day.e,shift.e,slot.e])e.addEventListener("change",capture.scopeChanged);form.append(node("h2","1. Datos de la actividad"),node("p","Espacio de validación · sede territorial pendiente de configuración","section-caption"),grid,capture.box,reachForm.section,photoBlock,consent);
   const exportActions=node("div",null,"actions"),draftPdf=node("button","Generar y descargar borrador PDF","btn secondary"),recentPdf=node("button","Descargar último reporte enviado (PDF)","btn");draftPdf.type=recentPdf.type="button";recentPdf.disabled=true;
   const exportStatus=node("p",null,"status");exportActions.append(button,draftPdf,recentPdf);form.append(node("h2","4. Guardar y descargar"),exportActions,exportStatus);
   let lastSubmitted=null;
   function currentContent(o,reach){const content=node("div");content.append(node("p","Actividad: "+o.activity_label+" · "+o.logical_code),node("p","Fecha: "+day.e.value+" · Turno: "+shift.e.value+" · Sesión: "+slot.e.value),node("h3","Estrategia"),node("p",strategy.e.value),node("h3","Resultados observados"),node("p",outcome.e.value||"No informado"),node("h3","Dificultades"),node("p",challenges.e.value||"No informadas"),reportReachDetail({...reach,attendances:Object.values(reach.age_sex).reduce((a,b)=>a+b,0),other_activity:other.e.value}));return content}
   draftPdf.onclick=()=>{try{const o=opts[Number(activity.e.value)];if(activity.e.value===""||!o||o.phase!==phase.e.value)throw Error("Selecciona proyecto y actividad antes de descargar.");const reach=reachForm.get(),photos=picker.get();savePdfReport("Borrador no enviado",projectPhase(o.phase),currentContent(o,reach),photos);exportStatus.textContent="Borrador generado. Aún no se ha enviado a Coordinación."}catch(e){exportStatus.textContent=e.message||"No se pudo generar el PDF."}};
   recentPdf.onclick=()=>{if(!lastSubmitted)return;try{savePdfReport("Reporte enviado a coordinación",lastSubmitted.subtitle,lastSubmitted.content,lastSubmitted.photos);exportStatus.textContent="PDF del reporte enviado generado."}catch(e){exportStatus.textContent=e.message||"No se pudo descargar el PDF."}};
   form.onsubmit=async e=>{e.preventDefault();if(!alive()||!check.checked)return;const o=opts[Number(activity.e.value)];if(!phase.e.value||activity.e.value===""||!o||o.phase!==phase.e.value){status.textContent="Selecciona el proyecto y su actividad.";return}let photos,reach,coded;try{photos=picker.get();coded=capture.getRows();reach=reachForm.get()}catch(err){status.textContent=err.message;return}button.disabled=true;try{await rpc(coded?"hh_submit_coded_activity":"hh_submit_activity",{p_project:project,p_space:o.space_id,p_day:day.e.value,p_shift:shift.e.value,p_slot:Number(slot.e.value),p_phase:o.phase,p_program:o.program_code,p_activity:o.activity_key,p_logical:o.logical_code,p_strategy:strategy.e.value,p_outcome:outcome.e.value,p_challenges:challenges.e.value,p_photos:photos,p_age_sex:reach.age_sex,p_vulnerabilities:reach.vulnerabilities,p_supplies:reach.supplies,p_other:other.e.value,...(coded?{p_rows:coded}:{})});if(alive()){lastSubmitted={subtitle:projectPhase(o.phase),content:currentContent(o,reach),photos};recentPdf.disabled=false;exportStatus.textContent="Reporte enviado. Puedes descargar su PDF aquí.";picker.clear();reachForm.clear();capture.clear();other.e.value="";strategy.e.value=outcome.e.value=challenges.e.value="";check.checked=false;status.textContent="Reporte guardado en PostgreSQL y enviado a coordinación.";await listReports()}}catch{if(alive())status.textContent="No se pudo guardar. Revisa la cantidad de insumos, los desagregados, la descripción de otra actividad y el turno/número de sesión."}finally{if(alive())button.disabled=false}};
   section.append(form,status,output);await listReports();
  }else if(mode==="coord"){
   const filterBox=node("section",null,"card"),grid=node("div",null,"grid");
   const from=fieldControl("Desde","date"),to=fieldControl("Hasta","date"),phase=fieldControl("Proyecto","select",[["","Todos"],...phaseRegistry.map(p=>[p.phase,phaseShort(p.phase)])]),program=fieldControl("Área de intervención","select",[["","Todas"],["EDU","Educación"],["PROT","Protección"],["WASH","WASH"],["INS","Entrega de insumos"]]),state=fieldControl("Estado","select",[["","Todos"],["review","Pendiente"],["validated","Validado"],["returned","Devuelto"]]);
   reportFilter={from,to,phase,program,state};grid.append(from.l,to.l,phase.l,program.l,state.l);const refresh=node("button","Consultar reportes","btn"),clear=node("button","Restablecer filtros","btn secondary");refresh.type=clear.type="button";
   const refreshList=async()=>{if(from.e.value&&to.e.value&&from.e.value>to.e.value){status.textContent="El período no es válido.";return}refresh.disabled=true;try{await listReports();if(alive())status.textContent="Consulta actualizada."}catch{if(alive())status.textContent="No se pudieron consultar los reportes."}finally{if(alive())refresh.disabled=false}};
   refresh.onclick=refreshList;clear.onclick=()=>{for(const f of Object.values(reportFilter))f.e.value="";refreshList()};const actions=node("div",null,"actions");actions.append(refresh,clear);filterBox.append(node("h2","Filtros de seguimiento"),grid,actions);section.append(filterBox,status,output,consolidatedSection(project,mode,alive));await listReports()
  }
  else{
   const filters=node("div",null,"grid"),from=fieldControl("Desde","date"),to=fieldControl("Hasta","date");to.e.value=dateLocal();from.e.value=to.e.value.slice(0,8)+"01";const b=node("button","Consultar resultados validados","btn");b.type="button";filters.append(from.l,to.l);section.append(filters,b,status,output,consolidatedSection(project,mode,alive));
   async function load(){if(!from.e.value||!to.e.value||from.e.value>to.e.value){status.textContent="Selecciona un período válido.";return}b.disabled=true;try{
    const rows=await rpc("hh_pilot_mera",{p_project:project,p_from:from.e.value,p_to:to.e.value});if(!alive())return;
    output.replaceChildren(metricCards([["Sesiones validadas · período",rows.reduce((n,r)=>n+Number(r.validated_period),0)],["Sesiones validadas · acumulado",rows.reduce((n,r)=>n+Number(r.validated_accumulated),0)],["Beneficiarios únicos","N/D"],["Asistencias","N/D"]]),programBars(rows.reduce((a,r)=>(a[r.program_code]=(a[r.program_code]||0)+Number(r.validated_period),a),{}),"Sesiones validadas por área"),node("p","Metas contractuales y alcance de participantes: pendientes de integración. No se estiman ni se sustituyen por cifras de ejemplo.","section-caption"),dataTable(["Programa","Actividad","Código","Fase","Meta","Período","Acumulado"],rows.map(r=>[r.program_code,r.activity_key,r.logical_code,projectPhase(r.phase),"N/D",r.validated_period,r.validated_accumulated])));
    status.textContent=rows.length?"Resultados consultados en PostgreSQL.":"No hay sesiones validadas para el período seleccionado.";
   }catch{if(alive())status.textContent="No se pudo consultar el agregado autorizado."}finally{if(alive())b.disabled=false}}
   b.onclick=load;await load();
  }
  if(alive())panel.scrollIntoView({block:"start",behavior:"smooth"});
 }catch(e){if(alive())panel.replaceChildren(node("p","No se pudo cargar el módulo autorizado. Verifica la sesión.","notice"))}
}

async function loginAccount(login,password){
 const epoch=++authEpoch;$("login").disabled=true;message("Verificando credenciales…");
 const email=loginAlias(login.trim());
 try{
  const data=await api("/auth/v1/token?grant_type=password","POST",{email,password},null);
  if(epoch!==authEpoch)return false;
  if(typeof data.access_token!=="string"||!data.access_token)throw Error("Invalid token");
  accessToken=data.access_token;currentLogin=displayLogin(email);
  const rows=await api("/rest/v1/rpc/hh_my_access","POST",{});
  if(epoch!==authEpoch)return false;
  if(!Array.isArray(rows))throw Error("Invalid access result");
  projects=rows;
  $("signin").hidden=true;$("enrollment").hidden=true;$("workspace").hidden=false;renderProjects();message(rows.length?"Sesión autenticada.":"Cuenta autenticada. Activando tu perfil.");await renderStaff(data.user?.user_metadata??{});if(epoch!==authEpoch)return false;
  const requested=({campo:"field",coordinacion:"coord",mera:"mera"})[location.pathname.split("/").filter(Boolean).pop()];if(requested){const p=projects.find(x=>x.project_code==="EDUCO-SANDBOX"&&({field:x.field_access,coord:x.coord_access,mera:x.mera_access}[requested]));if(p)await openPilot(p.project_id,requested);else message("Tu cuenta no tiene permiso para este módulo.")}
  const duration=Math.min(15*60,Math.max(1,Number(data.expires_in)||60));expiryTimer=setTimeout(()=>reset("La sesión ha expirado. Vuelve a ingresar."),duration*1000);return true;
 }catch{if(epoch===authEpoch)reset("No se pudo iniciar sesión. Verifica tu usuario y clave.");return false}
}
$("login-form").addEventListener("submit",async e=>{e.preventDefault();const login=$("email").value.trim(),pass=$("password").value;$("password").value="";await loginAccount(login,pass)});
$("show-signup").onclick=()=>{$("enrollment").hidden=false;$("signin").hidden=true;message("");$("signup-submit").disabled=!inviteToken;$("invite-help").hidden=!!inviteToken;$("signup-first").focus()};
$("show-login").onclick=()=>{$("enrollment").hidden=true;$("signin").hidden=false;$("signup-password").value="";message("")};
$("show-key").onclick=()=>{$("signup-password").type=$("signup-password").type==="password"?"text":"password";$("show-key").textContent=$("signup-password").type==="password"?"Mostrar clave":"Ocultar clave"};
$("signup-form").addEventListener("submit",async e=>{
 e.preventDefault();const pass=$("signup-password").value,b=$("signup-submit"),first=$("signup-first").value.trim(),last=$("signup-last").value.trim(),title=$("signup-title").value.trim();
 if(!inviteToken){message("Abre el enlace de registro compartido por gerencia.");return}
 if(pass.length<12||new TextEncoder().encode(pass).length>72){message("Utiliza una clave de al menos 12 caracteres (máximo 72 bytes).");return}
 b.disabled=true;
 try{
  const res=await fetch(BASE+"/functions/v1/humanhub-staff-register",{method:"POST",headers:{apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify({first,last,title,password:pass,invite:inviteToken}),cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});
  if(!res.ok){message(res.status===403?"El enlace expiró o agotó sus usos. Solicita uno nuevo a gerencia.":res.status===400?"Revisa los campos y la clave.":"No se pudo crear la cuenta. Contacta a gerencia si el inconveniente continúa.");return}
  const result=await res.json();if(!/^HH-[A-F0-9]{12}$/.test(result.username))throw Error("invalid username");
  $("signup-password").value="";$("email").value=result.username;$("enrollment").hidden=true;$("signin").hidden=false;
  inviteToken="";
  const success=await loginAccount(result.username,pass);
  message((success?"Cuenta creada. ":"Cuenta creada; inicia sesión. ")+"Guarda tu usuario: "+result.username+".");
 }catch{message("No se pudo completar el registro. Contacta a gerencia antes de repetirlo.")}finally{b.disabled=!inviteToken}
});
$("forgot-password").onclick=async()=>{
 const email=$("email").value.trim(),btn=$("forgot-password");
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.toLowerCase().endsWith("@humanhub.invalid")){message("Introduce el correo real de tu cuenta anterior. Las cuentas con código HH requieren asistencia de gerencia.");return}
 btn.disabled=true;try{await api("/auth/v1/recover?redirect_to="+encodeURIComponent("https://humanhub-sandbox.vercel.app/acceso"),"POST",{email},null);message("Si la cuenta puede recibir correo, revisa tu bandeja de entrada y spam para restablecer la contraseña.")}catch{message("No se pudo solicitar el correo de recuperación. Revisa la configuración de correo de Supabase.")}finally{btn.disabled=false}
};
$("recovery-form").addEventListener("submit",async e=>{
 e.preventDefault();const password=$("recovery-password").value,repeat=$("recovery-repeat").value,btn=$("recovery-submit");
 if((!recoveryToken&&!emailRecoveryToken)||password!==repeat||password.length<12||new TextEncoder().encode(password).length>72){message("Las claves deben coincidir y tener al menos 12 caracteres (máximo 72 bytes).");return}
 btn.disabled=true;
 try{
  if(emailRecoveryToken){
   await api("/auth/v1/user","PUT",{password},emailRecoveryToken);
   try{await api("/auth/v1/logout","POST",undefined,emailRecoveryToken)}catch{}
   emailRecoveryToken="";$("recovery-password").value=$("recovery-repeat").value="";$("recovery").hidden=true;$("signin").hidden=false;message("Contraseña restablecida. Inicia sesión con tu usuario y nueva clave.");return
  }
  const r=await fetch(BASE+"/functions/v1/humanhub-manager-recovery",{method:"POST",headers:{apikey:KEY,"Content-Type":"application/json"},body:JSON.stringify({token:recoveryToken,password}),cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});
  if(!r.ok){message(r.status===403?"El enlace ya fue utilizado o venció. Solicita otro.":"No se pudo confirmar el cambio de clave. Solicita un nuevo enlace si el problema continúa.");return}
  const result=await r.json();if(result.success!==true)throw Error("unconfirmed recovery");
  recoveryToken="";$("recovery-password").value=$("recovery-repeat").value="";$("recovery").hidden=true;$("signin").hidden=false;message("Contraseña restablecida. Inicia sesión con tu usuario y nueva clave.");
 }catch{message("No se pudo confirmar el cambio. Si el enlace ya no funciona, solicita uno nuevo.")}finally{btn.disabled=!recoveryToken&&!emailRecoveryToken}
});
$("cancel-recovery").onclick=()=>{recoveryToken="";emailRecoveryToken="";$("recovery-password").value=$("recovery-repeat").value="";$("recovery").hidden=true;$("signin").hidden=false;message("")};
const resetMatch=location.hash.match(/^#reset=([a-f0-9]{64})$/);
const invMatch=location.hash.match(/^#inv=([a-f0-9]{64})$/);
const hashParams=new URLSearchParams(location.hash.slice(1));
if(hashParams.get("type")==="recovery"&&hashParams.get("access_token")){
 emailRecoveryToken=hashParams.get("access_token");history.replaceState(null,"",location.pathname+location.search);$("signin").hidden=true;$("enrollment").hidden=true;$("recovery").hidden=false;$("recovery-password").focus();
}else if(resetMatch){recoveryToken=resetMatch[1];history.replaceState(null,"",location.pathname+location.search);$("signin").hidden=true;$("enrollment").hidden=true;$("recovery").hidden=false;$("recovery-password").focus()}else if(invMatch){inviteToken=invMatch[1];history.replaceState(null,"",location.pathname+location.search);$("show-signup").click()}else if(location.hash){history.replaceState(null,"",location.pathname+location.search);message("Si confirmaste tu correo anterior, inicia sesión con tu clave.")}else if(location.pathname.replace(/\/+$/,"")==="/registro"){$("show-signup").click()}
$("logout").addEventListener("click",async()=>{const old=accessToken;reset("Sesión local cerrada.");if(old){try{await api("/auth/v1/logout","POST",undefined,old)}catch{message("Sesión local cerrada. No se pudo confirmar la revocación remota.")}}});
window.addEventListener("pagehide",()=>{recoveryToken="";emailRecoveryToken="";$("recovery-password").value=$("recovery-repeat").value="";$("recovery").hidden=true;reset("")});
