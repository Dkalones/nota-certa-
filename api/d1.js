import { respostaNaoAutorizada, sessaoValida } from "./_lib/session.js";

export default async function handler(req, res) {
  if (!sessaoValida(req)) return respostaNaoAutorizada(res);

  const base = (process.env.D1_API_URL || "").replace(/\/+$/, "");
  const token = process.env.D1_API_TOKEN || "";
  if (!base || !token) {
    return res.status(503).json({ error: "A conexão segura com o banco ainda não está configurada." });
  }

  // O rewrite do vercel.json entrega o restante da URL em ?path= (ex.: "notas/abc").
  const segments = [req.query.path].flat().filter(Boolean).join("/").split("/").filter(Boolean);
  const path = "/" + segments.map((part) => encodeURIComponent(String(part))).join("/");
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(req.query || {})) {
    if (key === "path") continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined) query.append(key, String(item));
    }
  }

  try {
    const url = `${base}/api${path}${query.size ? `?${query.toString()}` : ""}`;
    const headers = { authorization: `Bearer ${token}`, accept: "application/json" };
    let body;
    if (req.method !== "GET" && req.method !== "HEAD") {
      headers["content-type"] = "application/json";
      body = typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {});
    }
    const upstream = await fetch(url, { method: req.method, headers, body, redirect: "error" });
    const contentType = upstream.headers.get("content-type") || "application/json; charset=utf-8";
    const payload = await upstream.text();
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "no-store");
    return res.status(upstream.status).send(payload);
  } catch (error) {
    console.error("Falha no proxy D1:", error);
    return res.status(502).json({ error: "Não foi possível acessar o banco de dados. Tente novamente." });
  }
}
