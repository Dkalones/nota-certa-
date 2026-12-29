import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE = "nota_certa_session";
const MAX_AGE = 60 * 60 * 24 * 7;

function secret() {
  const value = process.env.SESSION_SECRET || "";
  if (value.length < 32) throw new Error("SESSION_SECRET não configurado corretamente.");
  return value;
}

function sign(value) {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

export function criarSessao() {
  const payload = Buffer.from(JSON.stringify({ sub: "nota-certa-shared", exp: Math.floor(Date.now() / 1000) + MAX_AGE })).toString("base64url");
  const body = "v1." + payload;
  return body + "." + sign(body);
}

function lerCookie(req) {
  const raw = req.headers.cookie || "";
  const item = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(COOKIE + "="));
  return item ? decodeURIComponent(item.slice(COOKIE.length + 1)) : "";
}

export function sessaoValida(req) {
  try {
    const token = lerCookie(req);
    const [version, payload, signature, extra] = token.split(".");
    if (version !== "v1" || !payload || !signature || extra) return false;
    const body = version + "." + payload;
    const expected = Buffer.from(sign(body));
    const received = Buffer.from(signature);
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) return false;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data.sub === "nota-certa-shared" && Number(data.exp) > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function cookieSessao(token) {
  return `${COOKIE}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${MAX_AGE}`;
}

export function limparCookie() {
  return `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export function respostaNaoAutorizada(res) {
  return res.status(401).json({ error: "Sessão expirada. Entre novamente para continuar." });
}
