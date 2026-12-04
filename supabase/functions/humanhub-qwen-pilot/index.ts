// Retired. HumanHub uses manual attendance entry. This endpoint has no external calls or secrets.
Deno.serve(() => new Response(JSON.stringify({error:"manual_only"}),{status:410,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}}));
