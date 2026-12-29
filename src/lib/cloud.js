async function request(path, options = {}) {
  try {
    const response = await fetch(`/api/d1${path}`, {
      ...options,
      credentials: "same-origin",
      headers: {
        "content-type": "application/json",
        ...(options.headers || {}),
      },
    });
    const body = await response.json().catch(() => null);
    if (response.status === 401) throw new Error("Sessão expirada. Entre novamente para continuar.");
    if (!response.ok || !body) throw new Error(body?.error || `Falha ao acessar a nuvem (${response.status}).`);
    window.dispatchEvent(new CustomEvent("nota-certa:d1-status", { detail: { connected: true, checkedAt: Date.now() } }));
    return body;
  } catch (error) {
    window.dispatchEvent(new CustomEvent("nota-certa:d1-status", { detail: { connected: false, checkedAt: Date.now(), message: error.message } }));
    throw error;
  }
}

export async function entrarNotaCerta(password) {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Não foi possível entrar.");
  return body;
}

export async function verificarSessao() {
  const response = await fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  return response.ok && body.authenticated === true;
}

export async function sairNotaCerta() {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
}

export const verificarConexaoD1 = async () => {
  await request("/notas?mes=0000-00");
  return true;
};

export const listarNotasNuvem = async (mes) => {
  const q = mes ? `?mes=${encodeURIComponent(mes)}` : "";
  return (await request(`/notas${q}`)).notas || [];
};
export const salvarNotaNuvem = (nota) => request("/notas", { method: "POST", body: JSON.stringify(nota) });
export const obterNotaNuvem = async (id) => (await request(`/notas/${encodeURIComponent(id)}`)).nota || null;
export const excluirNotaNuvem = (id) => request(`/notas/${encodeURIComponent(id)}`, { method: "DELETE" });
export const salvarArquivoNuvem = (arquivo) => request("/arquivos", { method: "POST", body: JSON.stringify(arquivo) });
export const obterArquivoNuvem = async (id) => request(`/arquivos/${encodeURIComponent(id)}`);
