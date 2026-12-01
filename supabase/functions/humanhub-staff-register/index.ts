// Public entry is authenticated by an expiring, bounded-use manager invitation.
// No credentials, invite tokens, or submitted personal fields are logged.
const ORIGIN="https://humanhub-sandbox.vercel.app";
const DOMAIN="humanhub.invalid";
function reply(status,body,origin){
 const headers={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin===ORIGIN)headers["Access-Control-Allow-Origin"]=ORIGIN;
 return new Response(JSON.stringify(body),{status,headers});
}
Deno.serve(async req=>{
 const origin=req.headers.get("origin");
 if(origin!==ORIGIN)return reply(403,{error:"origin"},origin);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"apikey, content-type, authorization","Access-Control-Max-Age":"600","Vary":"Origin"}});
 if(req.method!=="POST")return reply(405,{error:"method"},origin);
 try{
  const reader=req.body?.getReader();if(!reader)return reply(400,{error:"invalid"},origin);
  let size=0;const chunks=[];
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return reply(413,{error:"invalid"},origin)}chunks.push(value)}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
  let b;try{b=JSON.parse(new TextDecoder().decode(bytes))}catch{return reply(400,{error:"invalid"},origin)}
  if(!b||typeof b!=="object")return reply(400,{error:"invalid"},origin);
  const clean=(x,min,max)=>typeof x==="string"&&x.trim().length>=min&&x.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(x)?x.trim():null;
  const first=clean(b.first,1,70),last=clean(b.last,1,80),title=clean(b.title,2,120),pass=b.password,token=b.invite;
  if(!first||!last||!title||typeof pass!=="string"||pass.length<12||new TextEncoder().encode(pass).length>72||typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token))return reply(400,{error:"invalid"},origin);
  const base=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!base||!key)return reply(503,{error:"unavailable"},origin);
  const headers={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
  const consumed=await fetch(base+"/rest/v1/rpc/hh_consume_staff_invite",{method:"POST",headers,body:JSON.stringify({p_token:token})});
  if(!consumed.ok)return reply(503,{error:"unavailable"},origin);
  if(await consumed.json()!==true)return reply(403,{error:"invite"},origin);
  const random=crypto.getRandomValues(new Uint8Array(6));
  const username="HH-"+Array.from(random,b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
  const email=username.toLowerCase()+"@"+DOMAIN;
  // This is an internal, non-deliverable identifier, not a verified real-world email.
  // Supabase Auth hashes the chosen password; no custom password storage.
  const created=await fetch(base+"/auth/v1/admin/users",{method:"POST",headers,body:JSON.stringify({email,password:pass,email_confirm:true,user_metadata:{hh_name:first+" "+last,hh_specialty:title,hh_title:title}})});
  if(!created.ok)return reply(503,{error:"unavailable"},origin);
  return reply(201,{username},origin);
 }catch{return reply(503,{error:"unavailable"},origin)}
});
