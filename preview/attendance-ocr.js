"use strict";

const HH_OCR_ROOT="/intelligence/vendor/ocr";
let hhOcrLibrary=null;

function loadAttendanceOcr(){
 if(globalThis.Tesseract?.createWorker)return Promise.resolve(globalThis.Tesseract);
 if(!hhOcrLibrary){
  hhOcrLibrary=new Promise((resolve,reject)=>{
   const script=document.createElement("script");
   script.src=HH_OCR_ROOT+"/tesseract.min.js";
   script.onload=()=>globalThis.Tesseract?.createWorker
    ?resolve(globalThis.Tesseract):reject(Error("Motor OCR no disponible"));
   script.onerror=()=>{script.remove();reject(Error("No se pudo cargar el lector OCR"))};
   document.head.append(script);
  }).catch(error=>{hhOcrLibrary=null;throw error});
 }
 return hhOcrLibrary;
}

const foldOcrText=text=>text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();

function ocrAttendanceRows(data){
 const omit=/\b(autorizo|autorizacion|fundainil|observaciones|responsable|firma|actividad|fecha|total|registro|asistencia|proyecto|participantes|cedula|apellidos|nombres|telefono|direccion|consentimiento)\b/;
 const rows=[];
 function add(name,age,sex){
  name=name.replace(/^[\s|:;,._]+|[\s|:;,._]+$/g,"").replace(/\s+/g," ");
  const plausible=/^[\p{L}\p{M} .’'\-]{3,120}$/u.test(name)&&/\p{L}{2}/u.test(name)&&!omit.test(foldOcrText(name));
  const parts=String(age??"").trim().match(/^(\d{1,3})(?:\s*a(?:ñ|n)os?)?$/i);
  const ageValue=parts&&Number(parts[1])<=120?Number(parts[1]):null;
  const marker=foldOcrText(String(sex??"").trim());
  const sexValue=/^(f|femenino|mujer)$/.test(marker)?"female":/^(m|masculino|hombre)$/.test(marker)?"male":"unknown";
  if(plausible||ageValue!==null)rows.push({name:plausible?name:"",age:ageValue,sex:sexValue,aiReview:true,source:"ai_local"});
 }
 const words=String(data.tsv??"").split(/\r?\n/).map(line=>line.split("\t")).filter(c=>c.length>=12&&c[0]==="5")
  .map(c=>({x:Number(c[6]),y:Number(c[7])+Number(c[9])/2,h:Number(c[9]),text:c.slice(11).join("\t").trim()}))
  .filter(w=>w.text&&Number.isFinite(w.x)&&Number.isFinite(w.y)&&w.h>0).sort((a,b)=>a.y-b.y||a.x-b.x);
 const lines=[];
 for(const word of words){
  const previous=lines.at(-1);
  if(previous&&Math.abs(word.y-previous.y)<=Math.max(4,Math.min(word.h,previous.h)*0.65)){
   previous.words.push(word);
   previous.y+=(word.y-previous.y)/previous.words.length;
  }else lines.push({y:word.y,h:word.h,words:[word]});
 }
 function column(text){
  const label=foldOcrText(text).replace(/[^a-z]/g,"");
  if(/^(nombres?(?:y?apellidos?)?|apellidos?)$/.test(label))return "name";
  if(/^(edad|edades)$/.test(label))return "age";
  if(/^(sexo|genero)$/.test(label))return "sex";
  if(/^(cedula|ci|documento|firma|telefono|direccion|numero|observaciones)$/.test(label))return "ignore";
  return null;
 }
 for(const [i,line] of lines.entries()){
  const columns=line.words.map(word=>({x:word.x,key:column(word.text)})).filter(c=>c.key).sort((a,b)=>a.x-b.x);
  if(!columns.some(c=>c.key==="name")||!columns.some(c=>c.key==="age"))continue;
  const boundaries=columns.map((cell,j)=>({...cell,from:cell.x-(j?Math.min(32,(cell.x-columns[j-1].x)*0.25):32)})).reverse();
  for(const record of lines.slice(i+1)){
   const fields={name:[],age:[],sex:[]};
   const ordered=record.words.sort((a,b)=>a.x-b.x);
   if(omit.test(foldOcrText(ordered.map(word=>word.text).join(" "))))continue;
   for(const word of ordered){
    if(!/[\p{L}\p{N}]/u.test(word.text))continue;
    const cell=boundaries.find(c=>word.x>=c.from);
    if(cell&&Object.hasOwn(fields,cell.key))fields[cell.key].push(word.text);
   }
   const name=fields.name.join(" "),age=fields.age.join(" ");
   if(name||age)add(name,age,fields.sex.join(" "));
  }
  return rows;
 }

 // Without a recognized header, import only rows that contain a plausible name and explicit age.
 for(let line of String(data.text??"").split(/\r?\n/)){
  line=line.trim();
  if(!line||omit.test(foldOcrText(line)))continue;
  line=line.replace(/^\d{1,3}[.)]?\s+(?=\p{L})/u,"").replace(/[|;]+/g," ").replace(/\s+/g," ");
  const match=line.match(/^(.+?)\s+(\d{1,3})(?:\s+a(?:ñ|n)os?)?(?:\s+(F|M|femenino|masculino))?$/i);
  if(!match)continue;
  const name=match[1].replace(/(?:\b[VvEe][.-]?\s*)?\b\d[\d.,-]{3,}\d\b/g," ").trim();
  if(!/^[\p{L}\p{M} .’'\-]{3,120}$/u.test(name))continue;
  add(name,match[2],match[3]);
 }
 return rows;
}

async function recognizeAttendanceOcr(image,signal,onProgress){
 const T=await hhBounded(loadAttendanceOcr(),30000,signal,"Carga del lector OCR agotada");
 const dir=location.origin+HH_OCR_ROOT;
 const opening=T.createWorker("spa",1,{
  workerPath:dir+"/worker.min.js",corePath:dir+"/core",langPath:dir+"/lang",workerBlobURL:false,
  logger:message=>{
   if(signal.aborted)return;
   if(message.status==="recognizing text")onProgress("Leyendo texto en el dispositivo · "+Math.round((message.progress||0)*100)+"%");
   else onProgress("Preparando lector OCR local…");
  }
 });
 let ready=false;
 opening.then(worker=>{if(!ready&&signal.aborted)void worker.terminate().catch(()=>{})},()=>{});
 const worker=await hhBounded(opening,60000,signal,"Inicio del lector OCR agotado");
 ready=true;
 try{
  await hhBounded(worker.setParameters({tessedit_pageseg_mode:"6",preserve_interword_spaces:"1"}),10000,signal,"Configuración del lector OCR agotada");
  const result=await hhBounded(worker.recognize(image,{}, {text:true,tsv:true}),90000,signal,"Lectura OCR agotada");
  return ocrAttendanceRows(result.data);
 }finally{await worker.terminate().catch(()=>{})}
}
