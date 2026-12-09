const allowedOrigins = new Set([
  "https://humanhub-sandbox.vercel.app",
  "https://humanhub-sandbox-soluciones-tecnologicas.vercel.app",
]);
const aliasPattern = /^[a-z0-9][a-z0-9._-]{2,30}[a-z0-9]$/;

async function credentials(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let length = 0;
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 4096) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream:true });
  }
  try {
    const body = JSON.parse(text + decoder.decode());
    const alias = typeof body?.alias === "string" ? body.alias.trim().toLowerCase() : "";
    const password = body?.password;
    if (aliasPattern.test(alias) && !alias.startsWith("hh-") &&
        typeof password === "string" && password.length >= 1 && password.length <= 1024) {
      return { alias, password };
    }
  } catch {
    return null;
  }
  return null;
}

Deno.serve(async request => {
  const origin = request.headers.get("Origin") ?? "";
  const headers = new Headers({
    "Cache-Control":"no-store", "Content-Type":"application/json",
    "Vary":"Origin", "X-Content-Type-Options":"nosniff",
  });
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers });
  if (!allowedOrigins.has(origin)) return reply(403, {error:"origin"});
  headers.set("Access-Control-Allow-Origin", origin);
  if (request.method === "OPTIONS") {
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "apikey, authorization, content-type");
    return new Response(null, {status:204, headers});
  }
  if (request.method !== "POST") return reply(405, {error:"method"});
  const base = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const publicKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!base || !serviceKey || !publicKey) return reply(503, {error:"unavailable"});

  try {
    const login = await credentials(request);
    if (!login) return reply(400, {error:"invalid_credentials"});
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12000)]);
    const lookup = await fetch(base + "/rest/v1/rpc/hh_resolve_staff_login_alias", {
      method:"POST", headers:{apikey:serviceKey, Authorization:"Bearer " + serviceKey, "Content-Type":"application/json"},
      body:JSON.stringify({p_alias:login.alias}), redirect:"error", signal,
    });
    if (!lookup.ok) return reply(503, {error:"unavailable"});
    const email = await lookup.json();
    const found = typeof email === "string" && email.includes("@");
    // Supabase Auth checks the password and applies its normal rate limit for both cases.
    const auth = await fetch(base + "/auth/v1/token?grant_type=password", {
      method:"POST", headers:{apikey:publicKey, "Content-Type":"application/json"},
      body:JSON.stringify({email:found ? email : "alias-unassigned@example.invalid", password:login.password}),
      redirect:"error", signal,
    });
    if (auth.status === 429) return reply(429, {error:"rate_limit"});
    if (auth.status >= 500) return reply(503, {error:"unavailable"});
    if (!found || !auth.ok) return reply(401, {error:"invalid_credentials"});
    const result = await auth.json();
    if (typeof result.access_token !== "string" || !result.access_token) return reply(503, {error:"unavailable"});
    return reply(200, {
      access_token:result.access_token,
      expires_in:result.expires_in,
      user:{email:result.user?.email, user_metadata:result.user?.user_metadata ?? {}},
    });
  } catch {
    return reply(503, {error:"unavailable"});
  }
});
