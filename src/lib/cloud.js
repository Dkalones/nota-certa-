const API = import.meta.env.VITE_NOTA_CERTA_API || "https://nota-certa.jaosnts637.workers.dev";

async function request(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Falha ao acessar a nuvem (${response.status}).`);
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
