"use strict";

const HH_PARTICIPANT_CODE=/^HH-[A-F0-9]{12}$/;
const HH_NEW_PARTICIPANT_CODES=new Set(["new","new_distinct"]);

const normalizedIdentityName=value=>value.trim().replace(/\s+/g," ").toLowerCase();

async function lookupParticipantCodes(project,name){
 const codes=await rpc("hh_find_participant_codes",{p_project:project,p_name:name});
 if(!Array.isArray(codes)||codes.some(code=>typeof code!=="string"||!HH_PARTICIPANT_CODE.test(code))){
  throw Error("Invalid lookup response");
 }
 return [...new Set(codes)];
}

function participantIdentityControl({project,name,initial="",initialMatches=[],editable,changed,position}){
 const box=node("div",null,"participant-identity"),input=node("input"),actions=node("div",null,"actions");
 const find=node("button","Buscar por nombre","btn secondary"),issue=node("button","Generar código nuevo","btn secondary");
 const status=node("p",null,"section-caption"),matches=node("div",null,"participant-candidates");
 let code=initial,beforeIssue="",search=0;
 input.type="text";input.maxLength=15;input.autocomplete="off";input.spellcheck=false;input.placeholder="HH-…";
 input.setAttribute("aria-label","Código de beneficiario, fila "+position);status.setAttribute("role","status");
 find.type=issue.type="button";
 function show(){
  input.value=HH_NEW_PARTICIPANT_CODES.has(code)?"":code;input.readOnly=HH_NEW_PARTICIPANT_CODES.has(code);
  input.placeholder=HH_NEW_PARTICIPANT_CODES.has(code)?"Al guardar se generará":"HH-…";
  issue.textContent=HH_NEW_PARTICIPANT_CODES.has(code)?"Cancelar código nuevo":"Generar código nuevo";
 }
 function choose(value,deferred=false){
  if(!editable())return;
  search++;find.disabled=issue.disabled=false;code=value;matches.replaceChildren();status.textContent="";show();changed(code,deferred);
 }
 input.oninput=()=>choose(input.value.trim().toUpperCase());
 function offerChoices(codes,term,allowNew,automatic=false){
  status.textContent=codes.length
   ?"Coincidencia de nombre. Reutiliza un código si es la misma persona o confirma que es nueva."
   :"Sin coincidencias exactas. Si conoces el código, escríbelo.";
  for(const candidate of codes){
   const select=node("button",candidate,"btn secondary");select.type="button";select.onclick=()=>{
    if(name().trim()===term)choose(candidate);
   };matches.append(select);
  }
  if(allowNew){
   const different=node("button","Es una persona distinta","btn secondary");different.type="button";
   different.onclick=()=>{
    if(!editable()||name().trim()!==term)return;
    beforeIssue=code;choose("new_distinct");status.textContent="Se generará un código nuevo al guardar.";
   };
   matches.append(different);
  }
  if(automatic){
   const pending=node("button","Dejar vínculo pendiente","btn secondary");pending.type="button";
   pending.onclick=()=>{if(name().trim()===term)choose("",true)};
   matches.append(pending);
  }
 }
 async function searchCodes(forIssue){
  if(!editable())return;
  const term=name().trim();
  if(term.length<3){status.textContent="Escribe el nombre completo para buscar.";return}
  const version=++search;find.disabled=issue.disabled=true;matches.replaceChildren();status.textContent="Buscando códigos…";
  try{
   const codes=await lookupParticipantCodes(project,term);
   if(!editable()||version!==search||name().trim()!==term)return;
   if(forIssue&&!codes.length&&!code){
    beforeIssue=code;choose("new");
    status.textContent="Se generará el código al guardar.";
    return;
   }
   offerChoices(codes,term,forIssue);
  }catch{if(editable()&&version===search)status.textContent="No se pudo buscar el código."}
  finally{if(version===search)find.disabled=issue.disabled=!editable()}
 }
 issue.onclick=()=>{
  if(HH_NEW_PARTICIPANT_CODES.has(code)){choose(beforeIssue);return}
  void searchCodes(true);
 };
 find.onclick=()=>searchCodes(false);
 actions.append(find,issue);box.append(input,actions,status,matches);show();
 if(initialMatches.length&&!code)offerChoices(initialMatches,name().trim(),true,true);
 return box;
}

async function renderNominalReportList(container,project,report,canEdit,alive){
 const args={p_project:project,p_report:report.report_id};
 const [list,links]=await Promise.all([rpc("hh_report_participant_list",args),rpc("hh_nominal_identity_codes",args)]);
 if(!alive())return;
 if(!list.length){container.replaceChildren(node("p","Sin lista nominal disponible.","section-caption"));return}
 let codes=new Map(links.map(item=>[item.row_number,item.code]));
 const headings=["N°","Nombres y apellidos","Edad","Sexo","Código de beneficiario","Revisión"];
 const rows=codeCell=>list.map(row=>[row.row_number,row.full_name,row.age??"Sin informar",
  row.sex==="female"?"F":row.sex==="male"?"M":"S/I",codeCell(row),row.review_flag?"Dato sin informar":"Confirmado"]);
 const message=node("p",null,"status");message.setAttribute("role","status");
 const edit=node("button","Vincular o corregir códigos","btn secondary");edit.type="button";
 function summary(text=""){
  container.replaceChildren(dataTable(headings,rows(row=>codes.get(row.row_number)??(row.age==null?"Pendiente · falta edad":"Pendiente"))),
   node("p","Lista de acceso restringido. Los códigos se reutilizan en otras actividades.","section-caption"));
  if(canEdit)container.append(edit);
  message.textContent=text;container.append(message);
 }
 edit.onclick=()=>{
  let saving=false;
  const pending=new Map(codes);
  const save=node("button","Guardar vínculos","btn"),cancel=node("button","Cancelar","btn secondary");
  save.type=cancel.type="button";
  const controls=dataTable(headings,rows(row=>participantIdentityControl({
   project,name:()=>row.full_name,initial:codes.get(row.row_number),position:row.row_number,
   editable:()=>alive()&&controls.isConnected&&!saving,changed:code=>pending.set(row.row_number,code)
  })));
  save.onclick=async()=>{
   if(saving)return;
   const changes=list.filter(row=>(pending.get(row.row_number)||null)!==(codes.get(row.row_number)||null))
    .map(row=>({row_number:row.row_number,expected_code:codes.get(row.row_number)||null,code:pending.get(row.row_number)||null}));
   if(!changes.length){summary();return}
   if(changes.some(row=>row.code&&!HH_NEW_PARTICIPANT_CODES.has(row.code)&&!HH_PARTICIPANT_CODE.test(row.code))){
    message.textContent="Comprueba el formato de los códigos ingresados.";return;
   }
   if(changes.some(change=>HH_NEW_PARTICIPANT_CODES.has(change.code)&&list.find(row=>row.row_number===change.row_number)?.age==null)){
    message.textContent="Para emitir un código nuevo se requiere la edad. Puedes reutilizar un código existente.";return;
   }
   const inputs=[...controls.querySelectorAll("input,button")],previouslyDisabled=inputs.map(input=>input.disabled);
   saving=save.disabled=cancel.disabled=true;inputs.forEach(input=>input.disabled=true);
   message.textContent="Guardando vínculos…";
   try{
    const updated=await rpc("hh_update_nominal_identity_codes",{...args,p_changes:changes});
    if(!alive()||!controls.isConnected)return;
    codes=new Map(updated.map(item=>[item.row_number,item.code]));
    summary("Vínculos actualizados.");
   }catch{
    if(alive()&&controls.isConnected)message.textContent="No se pudieron guardar los vínculos. Verifica que los códigos existan en el proyecto y no se repitan. Si alguien más editó la lista, vuelve a abrirla.";
   }finally{
    if(alive()&&controls.isConnected){saving=save.disabled=cancel.disabled=false;inputs.forEach((input,i)=>input.disabled=previouslyDisabled[i])}
   }
  };
  cancel.onclick=()=>summary();
  const actions=node("div",null,"actions");actions.append(save,cancel);
  message.textContent="";
  container.replaceChildren(node("p","Si la persona ya tiene código, reutilízalo. Deja el campo vacío cuando falte confirmar la identidad.","section-caption"),
   controls,actions,message);
 };
 summary();
}
