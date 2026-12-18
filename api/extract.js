// Função serverless do Vercel (opcional). Só roda a leitura por IA se ANTHROPIC_API_KEY estiver configurada.
// Sem a chave responde 501 e o app usa o OCR do navegador.
const CATEGORIAS = ["carnes","pescados","hortifruti","laticinios","padaria","mercearia","congelados","bebidas","insumos","embalagens","limpeza","utensilios","uniformes","manutencao","utilidades","aluguel","servicos","transporte","marketing","tecnologia","taxas","outros"];
const TIPOS = ["nota_fiscal", "cupom_fiscal", "recibo", "fatura"];

const PROMPT = `Leia este documento fiscal brasileiro (nota, cupom, recibo ou fatura) e responda SOMENTE com um JSON, sem texto extra, no formato:
{"fornecedor": string, "cnpj": string, "data": "YYYY-MM-DD", "valor_total": number, "tipo": one of ${JSON.stringify(TIPOS)}, "categoria": one of ${JSON.stringify(CATEGORIAS)}, "itens": [{"descricao": string, "quantidade": number, "valor_total": number}]}
Classifique a categoria pelo que foi comprado, não pelo nome da loja. valor_total em reais (número). Use "" ou 0 quando não achar.`;

const num = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = Number.parseFloat(String(v ?? "").replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

export const config = { api: { bodyParser: { sizeLimit: "4.5mb" } } };

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(501).json({ ok: false, erro: "IA não configurada" });

  try {
    const { mediaType, data } = req.body || {};
    if (!data || !mediaType) return res.status(400).json({ ok: false });
    const bloco =
      mediaType === "application/pdf"
        ? { type: "document", source: { type: "base64", media_type: mediaType, data } }
        : { type: "image", source: { type: "base64", media_type: mediaType, data } };

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5",
        max_tokens: 2000,
        messages: [{ role: "user", content: [bloco, { type: "text", text: PROMPT }] }],
      }),
    });
    if (!r.ok) return res.status(502).json({ ok: false, erro: "Falha na IA" });
    const out = await r.json();
    const texto = (out.content || []).map((c) => c.text || "").join("");
    const raw = JSON.parse(texto.replace(/```json|```/g, "").trim());

    const nota = {
      fornecedor: String(raw.fornecedor || "").slice(0, 120),
      cnpj: String(raw.cnpj || "").slice(0, 24),
      data: /^\d{4}-\d{2}-\d{2}/.test(raw.data || "") ? raw.data.slice(0, 10) : "",
      valor_total: num(raw.valor_total),
      tipo: TIPOS.includes(raw.tipo) ? raw.tipo : "nota_fiscal",
      categoria: CATEGORIAS.includes(raw.categoria) ? raw.categoria : "outros",
      itens: (Array.isArray(raw.itens) ? raw.itens : []).slice(0, 80)
        .map((i) => ({ descricao: String(i?.descricao || "").slice(0, 140), quantidade: num(i?.quantidade), valor_total: num(i?.valor_total) }))
        .filter((i) => i.descricao),
    };
    return res.status(200).json({ ok: true, nota });
  } catch {
    return res.status(500).json({ ok: false });
  }
}
