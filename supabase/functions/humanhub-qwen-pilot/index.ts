// Temporary paid vision pilot. The only image sent to OpenRouter is this server-owned synthetic sample.
// Never accept client-supplied photographs or participant data in this pilot.
const ORIGIN = "https://humanhub-sandbox.vercel.app";
const MODEL = "qwen/qwen3-vl-235b-a22b-instruct";
const ROUTER = "https://openrouter.ai/api/v1";
const TEST_IMAGE = "data:image/png;base64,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";
const EXPECTED = [
  { nombre_apellido: "Participante Ensayo 01", cedula: "00000001", edad: 24, sexo: "F" },
  { nombre_apellido: "Participante Ensayo 02", cedula: "00000002", edad: 31, sexo: "M" },
  { nombre_apellido: "Participante Ensayo 03", cedula: "00000003", edad: 19, sexo: "F" },
  { nombre_apellido: "Participante Ensayo 04", cedula: "00000004", edad: 42, sexo: "M" },
];
const PROMPT = "Lee la imagen fija de prueba HumanHub, código HH-DEMO-2026. Contiene exactamente cuatro filas ficticias. Devuelve exclusivamente JSON válido, sin Markdown ni explicaciones, con esta estructura exacta: {\"version\":1,\"participantes\":[{\"nombre_apellido\":\"Participante Ensayo 01\",\"cedula\":\"00000001\",\"edad\":24,\"sexo\":\"F\",\"revisar\":false}]}. Una fila por participante, en el orden original. Transcribe nombre, cédula, edad y sexo exactamente como aparecen. La cédula es texto y conserva los ceros iniciales. Sexo solo puede ser F o M si aparece explícitamente. No deduzcas, no inventes, no completes ni agregues filas. Si un dato no se distingue, usa null y marca revisar=true.";
function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": ORIGIN,
      "Vary": "Origin",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
async function bounded(req, limit) {
  const reader = req.body?.getReader();
  if (!reader) throw Error("body");
  let size = 0;
  const chunks = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw Error("size"); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
}
function validOutput(raw) {
  if (typeof raw !== "string" || raw.length > 12000) throw Error("output");
  const clean = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const parsed = JSON.parse(clean);
  if (!parsed || parsed.version !== 1 || Object.keys(parsed).some(k => !["version", "participantes"].includes(k)) ||
      !Array.isArray(parsed.participantes) || parsed.participantes.length !== EXPECTED.length) throw Error("output");
  const participantes = parsed.participantes.map((row, index) => {
    const expected = EXPECTED[index];
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        Object.keys(row).some(k => !["nombre_apellido", "cedula", "edad", "sexo", "revisar"].includes(k))) throw Error("row");
    if (typeof row.nombre_apellido !== "string" || row.nombre_apellido.trim() !== expected.nombre_apellido ||
        typeof row.cedula !== "string" || row.cedula !== expected.cedula ||
        row.edad !== expected.edad || row.sexo !== expected.sexo || typeof row.revisar !== "boolean") throw Error("row");
    return {
      nombre_apellido: expected.nombre_apellido,
      cedula: expected.cedula,
      edad: expected.edad,
      sexo: expected.sexo,
      revisar: row.revisar
    };
  });
  return { version: 1, participantes };
}
function paidVisionModel(modelInfo) {
  const pricing = modelInfo?.pricing;
  return modelInfo?.id === MODEL &&
    modelInfo?.architecture?.input_modalities?.includes("image") === true &&
    pricing &&
    Number(pricing.prompt) > 0 && Number(pricing.prompt) <= 0.00000025 &&
    Number(pricing.completion) > 0 && Number(pricing.completion) <= 0.000002;
}
Deno.serve(async req => {
  if (req.headers.get("origin") !== ORIGIN) return new Response(null, { status: 403 });
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": ORIGIN,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "apikey, content-type, authorization",
        "Vary": "Origin"
      }
    });
  }
  if (req.method !== "POST") return reply(405, { error: "method" });
  try {
    const auth = req.headers.get("authorization") ?? "";
    const base = Deno.env.get("SUPABASE_URL");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!base || !service) return reply(503, { error: "server" });
    if (!/^Bearer [A-Za-z0-9._-]{20,8192}$/.test(auth)) return reply(401, { error: "session" });
    const userResponse = await fetch(base + "/auth/v1/user", {
      headers: { apikey: service, Authorization: auth },
      signal: AbortSignal.timeout(8000)
    });
    if (!userResponse.ok) return reply(401, { error: "session" });
    const user = await userResponse.json();
    if (!/^[a-f0-9-]{36}$/.test(user.id ?? "")) return reply(401, { error: "session" });

    async function quota(reserve) {
      const response = await fetch(base + "/rest/v1/rpc/hh_ai_pilot_quota", {
        method: "POST",
        headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" },
        body: JSON.stringify({ p_actor: user.id, p_reserve: reserve }),
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) throw Error("quota");
      return await response.json();
    }
    const currentQuota = await quota(false);
    if (currentQuota.allowed !== true) return reply(403, { error: "manager" });

    const key = Deno.env.get("OPENROUTER_API_KEY");
    let body;
    try { body = await bounded(req, 10000); }
    catch { return reply(400, { error: "invalid" }); }

    if (body?.action === "status") {
      if (Object.keys(body).length !== 1) return reply(400, { error: "synthetic_only" });
      return reply(200, {
        configured: !!key,
        remaining: currentQuota.remaining,
        model: MODEL,
        testOnly: true,
        imageSource: "server_fixed_synthetic_sample"
      });
    }

    // Strict allowlist: no image, URL, prompt, model or arbitrary fields may arrive from the browser.
    if (body?.action !== "recognize" || body.synthetic !== true || Object.keys(body).length !== 2) {
      return reply(400, { error: "synthetic_only" });
    }
    if (!key) return reply(503, { error: "not_configured" });
    if (currentQuota.remaining <= 0) return reply(429, { error: "quota", remaining: 0 });

    // Only the fixed, fictitious image is sent. No user photograph can reach OpenRouter or its providers.
    const catalogResponse = await fetch(ROUTER + "/models", {
      headers: { Authorization: "Bearer " + key },
      signal: AbortSignal.timeout(10000),
      redirect: "error"
    });
    if (!catalogResponse.ok) return reply(503, { error: "catalog" });
    const catalog = await catalogResponse.json();
    if (!Array.isArray(catalog.data) || !paidVisionModel(catalog.data.find(item => item.id === MODEL))) {
      return reply(503, { error: "model_price_unavailable" });
    }

    const reserved = await quota(true);
    if (reserved.allowed !== true) {
      return reply(reserved.reason === "quota" ? 429 : 403, {
        error: reserved.reason,
        remaining: reserved.remaining
      });
    }

    const response = await fetch(ROUTER + "/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(65000),
      body: JSON.stringify({
        model: MODEL,
        stream: false,
        max_tokens: 1000,
        temperature: 0,
        response_format: { type: "json_object" },
        provider: {
          sort: "price",
          allow_fallbacks: true,
          require_parameters: true,
          max_price: { prompt: 0.25, completion: 2.0 }
        },
        messages: [{
          role: "user",
          content: [
            { type: "text", text: PROMPT },
            { type: "image_url", image_url: { url: TEST_IMAGE } }
          ]
        }]
      })
    });

    if (!response.ok) {
      return reply(response.status === 429 ? 429 : 503, {
        error: response.status === 429 ? "provider_limit" : response.status === 401 ? "invalid_key" : response.status === 402 ? "credits" : "provider_unavailable",
        remaining: reserved.remaining
      });
    }
    const result = await response.json();
    const reportedCost = Number(result.usage?.cost);
    if (result.error || result.choices?.[0]?.finish_reason !== "stop") {
      return reply(502, { error: "incomplete", remaining: reserved.remaining });
    }
    if (Number.isFinite(reportedCost) && reportedCost > 0.01) {
      return reply(502, { error: "cost_guard", remaining: reserved.remaining });
    }
    let list;
    try { list = validOutput(result.choices?.[0]?.message?.content); }
    catch { return reply(502, { error: "invalid_result", remaining: reserved.remaining }); }
    return reply(200, { list, remaining: reserved.remaining, model: MODEL, testOnly: true, costUsd: Number.isFinite(reportedCost) ? reportedCost : null, provider: result.provider ?? null });
  } catch {
    return reply(503, { error: "unavailable" });
  }
});
