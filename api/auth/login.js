import { timingSafeEqual } from "node:crypto";
import { cookieSessao, criarSessao } from "../_lib/session.js";

function comparar(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export default function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido." });
  }
  const password = process.env.APP_PASSWORD || "";
  const secret = process.env.SESSION_SECRET || "";
  if (!password || secret.length < 32) {
    return res.status(503).json({ error: "A autenticação ainda não está configurada no servidor." });
  }
  if (!comparar(req.body?.password || "", password)) {
    return res.status(401).json({ error: "Senha incorreta." });
  }
  try {
    const token = criarSessao();
    res.setHeader("Set-Cookie", cookieSessao(token));
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(503).json({ error: "Não foi possível iniciar a sessão." });
  }
}
