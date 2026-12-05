const ORIGIN="https://humanhub-sandbox.vercel.app";
function reply(status,body){return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":ORIGIN,"Vary":"Origin","X-Content-Type-Options":"nosniff"}})}
Deno.serve(async req=>{
 if(req.headers.get("origin")!==ORIGIN)return new Response(null,{status:403});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"apikey, content-type, authorization","Vary":"Origin"}});
 if(req.method!=="POST")return reply(405,{error:"method"});
 try{
  const reader=req.body?.getReader();if(!reader)return reply(400,{error:"invalid"});
  let size=0;const chunks=[];
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return reply(413,{error:"invalid"})}chunks.push(value)}
  const bytes=new Uint8Array(size);let off=0;for(const chunk of chunks){bytes.set(chunk,off);off+=chunk.byteLength}
  const b=JSON.parse(new TextDecoder().decode(bytes));
  if(!b||typeof b.token!=="string"||!/^[a-f0-9]{64}$/.test(b.token)||typeof b.password!=="string"||b.password.length<12||new TextEncoder().encode(b.password).length>72)return reply(400,{error:"invalid"});
  const base=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!base||!key)return reply(503,{error:"unavailable"});
  const headers={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
  const consumed=await fetch(base+"/rest/v1/rpc/hh_consume_manager_recovery",{method:"POST",headers,body:JSON.stringify({p_token:b.token})});
  if(!consumed.ok)return reply(503,{error:"unavailable"});
  const id=await consumed.json();
  if(typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id))return reply(403,{error:"expired"});
  // Auth's supported admin endpoint performs password hashing. Never log credentials.
  const updated=await fetch(base+"/auth/v1/admin/users/"+id,{method:"PUT",headers,body:JSON.stringify({password:b.password})});
  if(!updated.ok)return reply(503,{error:"unavailable"});
  return reply(200,{success:true});
 }catch{return reply(503,{error:"unavailable"})}
});