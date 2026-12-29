const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };
const MAX_FILE_BYTES = 700 * 1024;
const loginAttempts = new Map();
const SESSION_SECONDS = 60 * 60 * 24 * 7;

function response(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...headers } });
}
function cors(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((v) => v.trim()).filter(Boolean);
  const originAllowed = allowed.includes("*") || allowed.includes(origin);
  return {
    "access-control-allow-origin": originAllowed ? (allowed.includes("*") ? "*" : origin) : "null",
    "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
    "access-control-allow-headers": "Authorization,Content-Type,X-API-Token",
    "access-control-max-age": "86400",
    "vary": "Origin",
  };
}
function withCors(request, env, data, status = 200) {
  return response(data, status, cors(request, env));
}
function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromB64url(value) {
  const base = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base + "=".repeat((4 - (base.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}
function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}
async function createSession(secret) {
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ sub: "shared-team", exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })));
  const body = "v1." + payload;
  return body + "." + await sign(body, secret);
}
async function validSession(request, env) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const expected = await sign(parts[0] + "." + parts[1], env.SESSION_SECRET || "");
  if (!safeEqual(parts[2], expected)) return false;
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(parts[1])));
    return payload.sub === "shared-team" && Number(payload.exp) > Math.floor(Date.now() / 1000);
  } catch { return false; }
}
function cleanNote(input) {
  const n = input || {};
  const data = String(n.data || "").slice(0, 10);
  const mes = String(n.mes || data.slice(0, 7)).slice(0, 7);
  return {
    id: String(n.id || "").slice(0, 100), mes, data,
    fornecedor: String(n.fornecedor || "").slice(0, 160),
    cnpj: String(n.cnpj || "").slice(0, 24),
    valor_total: Number(n.valor_total) || 0,
    categoria: String(n.categoria || "outros").slice(0, 60),
    tipo: String(n.tipo || "nota_fiscal").slice(0, 40),
    forma_pagamento: String(n.forma_pagamento || "").slice(0, 40),
    status_pagamento: String(n.status_pagamento || "nao_pago").slice(0, 40),
    data_pagamento: String(n.data_pagamento || "").slice(0, 10),
    observacoes: String(n.observacoes || "").slice(0, 4000),
    itens_json: JSON.stringify(Array.isArray(n.itens) ? n.itens.slice(0, 500) : []),
    arquivo_id: String(n.arquivo_id || "").slice(0, 100),
    arquivo_tipo: String(n.arquivo_tipo || "imagem").slice(0, 20),
  };
}
function noteFromRow(row) {
  if (!row) return null;
  const { itens_json, ...note } = row;
  let itens = [];
  try { itens = JSON.parse(itens_json || "[]"); } catch {}
  return { ...note, itens };
}

export default {
  async fetch(request, env) {
    const headers = cors(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return withCors(request, env, { ok: true, service: "nota-certa-d1" });
    }

    // Todas as rotas de dados são privadas: somente o proxy server-side da Vercel possui API_TOKEN.
    if (url.pathname.startsWith("/api/")) {
      const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\\s+/i, "");
      const apiToken = request.headers.get("x-api-token") || bearer;
      if (!env.API_TOKEN || !safeEqual(apiToken, env.API_TOKEN)) {
        return withCors(request, env, { ok: false, error: "Acesso não autorizado." }, 401);
      }
    }

    if (url.pathname === "/api/auth/login" && request.method === "POST") {
      if (!env.APP_PASSWORD || !env.SESSION_SECRET) {
        return withCors(request, env, { ok: false, error: "Autenticação ainda não configurada no servidor." }, 503);
      }
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const now = Date.now();
      const attempts = (loginAttempts.get(ip) || []).filter((time) => now - time < 60_000);
      if (attempts.length >= 8) return withCors(request, env, { ok: false, error: "Muitas tentativas. Aguarde um minuto e tente novamente." }, 429);
      const body = await request.json().catch(() => ({}));
      if (!safeEqual(body.password || "", env.APP_PASSWORD)) {
        attempts.push(now); loginAttempts.set(ip, attempts);
        return withCors(request, env, { ok: false, error: "Senha incorreta." }, 401);
      }
      loginAttempts.delete(ip);
      return withCors(request, env, { ok: true, token: await createSession(env.SESSION_SECRET), expires_in: SESSION_SECONDS });
    }

    // O proxy da Vercel valida a sessão do usuário antes de encaminhar as requisições.
    if (!env.DB) return withCors(request, env, { ok: false, error: "Binding D1 DB não configurado." }, 503);

    try {
      if (url.pathname === "/api/notas" && request.method === "GET") {
        const mes = url.searchParams.get("mes");
        const result = mes
          ? await env.DB.prepare("SELECT * FROM notas WHERE mes = ? ORDER BY data DESC, criado_em DESC").bind(mes).all()
          : await env.DB.prepare("SELECT * FROM notas ORDER BY data DESC, criado_em DESC").all();
        return withCors(request, env, { notas: (result.results || []).map(noteFromRow) });
      }
      if (url.pathname === "/api/notas" && request.method === "POST") {
        const n = cleanNote(await request.json());
        if (!n.id || !/^\d{4}-\d{2}$/.test(n.mes) || !n.data || !n.fornecedor || !Number.isFinite(Number(n.valor_total))) {
          return withCors(request, env, { ok: false, error: "Campos obrigatórios inválidos." }, 400);
        }
        const now = new Date().toISOString();
        await env.DB.prepare(`INSERT INTO notas (id,mes,data,fornecedor,cnpj,valor_total,categoria,tipo,forma_pagamento,status_pagamento,data_pagamento,observacoes,itens_json,arquivo_id,arquivo_tipo,criado_em,atualizado_em)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET mes=excluded.mes,data=excluded.data,fornecedor=excluded.fornecedor,cnpj=excluded.cnpj,valor_total=excluded.valor_total,categoria=excluded.categoria,tipo=excluded.tipo,forma_pagamento=excluded.forma_pagamento,status_pagamento=excluded.status_pagamento,data_pagamento=excluded.data_pagamento,observacoes=excluded.observacoes,itens_json=excluded.itens_json,arquivo_id=excluded.arquivo_id,arquivo_tipo=excluded.arquivo_tipo,atualizado_em=excluded.atualizado_em`)
          .bind(n.id,n.mes,n.data,n.fornecedor,n.cnpj,n.valor_total,n.categoria,n.tipo,n.forma_pagamento,n.status_pagamento,n.data_pagamento,n.observacoes,n.itens_json,n.arquivo_id,n.arquivo_tipo,now,now).run();
        return withCors(request, env, { ok: true, nota: { ...n, itens: JSON.parse(n.itens_json) } }, 201);
      }
      const noteMatch = url.pathname.match(/^\/api\/notas\/([^/]+)$/);
      if (noteMatch && request.method === "GET") {
        const row = await env.DB.prepare("SELECT * FROM notas WHERE id = ?").bind(decodeURIComponent(noteMatch[1])).first();
        return row ? withCors(request, env, { nota: noteFromRow(row) }) : withCors(request, env, { error: "Nota não encontrada." }, 404);
      }
      if (noteMatch && request.method === "DELETE") {
        const id = decodeURIComponent(noteMatch[1]);
        const row = await env.DB.prepare("SELECT arquivo_id FROM notas WHERE id = ?").bind(id).first();
        await env.DB.prepare("DELETE FROM notas WHERE id = ?").bind(id).run();
        if (row?.arquivo_id) await env.DB.prepare("DELETE FROM arquivos WHERE id = ?").bind(row.arquivo_id).run();
        return withCors(request, env, { ok: true });
      }
      if (url.pathname === "/api/arquivos" && request.method === "POST") {
        const a = await request.json();
        const dataUrl = String(a.dataUrl || "");
        const encoded = dataUrl.split(",")[1] || "";
        if (!a.id || !/^data:[^;]+;base64,/.test(dataUrl) || encoded.length > Math.ceil(MAX_FILE_BYTES * 4 / 3) + 8) {
          return withCors(request, env, { ok: false, error: "Arquivo inválido ou maior que 700 KiB. Para arquivos maiores será necessário usar R2." }, 413);
        }
        await env.DB.prepare("INSERT INTO arquivos (id,nome,tipo,data_url,criado_em) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET nome=excluded.nome,tipo=excluded.tipo,data_url=excluded.data_url")
          .bind(String(a.id).slice(0,100),String(a.nome || "documento").slice(0,200),String(a.tipo || "application/octet-stream").slice(0,120),dataUrl,new Date().toISOString()).run();
        return withCors(request, env, { ok: true });
      }
      const fileMatch = url.pathname.match(/^\/api\/arquivos\/([^/]+)$/);
      if (fileMatch && request.method === "GET") {
        const row = await env.DB.prepare("SELECT id,nome,tipo,data_url FROM arquivos WHERE id = ?").bind(decodeURIComponent(fileMatch[1])).first();
        return row ? withCors(request, env, row) : withCors(request, env, { error: "Arquivo não encontrado." }, 404);
      }
      if (fileMatch && request.method === "DELETE") {
        await env.DB.prepare("DELETE FROM arquivos WHERE id = ?").bind(decodeURIComponent(fileMatch[1])).run();
        return withCors(request, env, { ok: true });
      }
      return withCors(request, env, { error: "Rota não encontrada." }, 404);
    } catch (error) {
      return withCors(request, env, { ok: false, error: "Erro interno ao acessar o banco.", detail: env.ENVIRONMENT === "development" ? String(error) : undefined }, 500);
    }
  },
};
