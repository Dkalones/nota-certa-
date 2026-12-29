const API = import.meta.env.VITE_NOTA_CERTA_API || "https://nota-certa.jaosnts637.workers.dev";
const TOKEN_KEY = "nota-certa-session";

export const obterToken = () => sessionStorage.getItem(TOKEN_KEY) || "";
export const temSessao = () => Boolean(obterToken());
export const encerrarSessao = () => sessionStorage.removeItem(TOKEN_KEY);

async function request(path, options = {}) {
  const token = obterToken();
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (response.status === 401) {
    encerrarSessao();
    window.dispatchEvent(new Event("nota-certa:session-expired"));
  }
  if (!response.ok) throw new Error(body.error || `Falha ao acessar a nuvem (${response.status}).`);
  return body;
}

export async function entrarNotaCerta(password) {
  const response = await fetch(`${API}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.token) throw new Error(body.error || "Não foi possível entrar.");
  sessionStorage.setItem(TOKEN_KEY, body.token);
  return body;
}

export const listarNotasNuvem = async (mes) => {
  const q = mes ? `?mes=${encodeURIComponent(mes)}` : "";
  return (await request(`/api/notas${q}`)).notas || [];
};
export const salvarNotaNuvem = (nota) => request("/api/notas", { method: "POST", body: JSON.stringify(nota) });
export const obterNotaNuvem = async (id) => (await request(`/api/notas/${encodeURIComponent(id)}`)).nota || null;
export const excluirNotaNuvem = (id) => request(`/api/notas/${encodeURIComponent(id)}`, { method: "DELETE" });
export const salvarArquivoNuvem = (arquivo) => request("/api/arquivos", { method: "POST", body: JSON.stringify(arquivo) });
export const obterArquivoNuvem = async (id) => request(`/api/arquivos/${encodeURIComponent(id)}`);
