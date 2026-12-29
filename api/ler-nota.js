export const config = { api: { bodyParser: { sizeLimit: "4mb" } } };

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const schema = {
  type: "OBJECT",
  properties: {
    fornecedor: { type: "STRING" },
    cnpj: { type: "STRING" },
    data: { type: "STRING", description: "Data da emissão em YYYY-MM-DD; vazio se ilegível." },
    valor_total: { type: "NUMBER" },
    categoria: { type: "STRING", enum: ["carnes","pescados","hortifruti","laticinios","padaria","mercearia","congelados","bebidas","insumos","embalagens","limpeza","utensilios","uniformes","manutencao","utilidades","aluguel","servicos","transporte","marketing","tecnologia","taxas","outros"] },
    tipo: { type: "STRING", enum: ["nota_fiscal","cupom_fiscal","recibo","fatura"] },
    forma_pagamento: { type: "STRING", enum: ["credito","debito","pix","dinheiro","boleto","outro"] },
    itens: { type: "ARRAY", items: { type: "OBJECT", properties: {
      descricao: { type: "STRING" }, quantidade: { type: "NUMBER" }, valor_total: { type: "NUMBER" }
    }, required: ["descricao","quantidade","valor_total"] } },
    observacoes: { type: "STRING" }
  },
  required: ["fornecedor","cnpj","data","valor_total","categoria","tipo","forma_pagamento","itens","observacoes"]
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido." });
  }
  const apiKey = process.env.chaveapigemini || process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "A leitura por IA ainda não está configurada no servidor." });

  try {
    const { mimeType, data } = req.body || {};
    if (!mimeType || !["image/jpeg","image/png","image/webp","image/heic","image/heif"].includes(mimeType) || typeof data !== "string") {
      return res.status(400).json({ error: "Envie uma imagem JPEG, PNG, WebP ou HEIC válida." });
    }
    const estimatedBytes = Math.floor(data.length * 3 / 4);
    if (!data || estimatedBytes > MAX_IMAGE_BYTES) {
      return res.status(413).json({ error: "A imagem ficou muito grande após a preparação. Tente uma foto mais leve." });
    }

    const prompt = `Você é um leitor rigoroso de documentos fiscais brasileiros para um restaurante.
Leia a imagem e extraia somente informações realmente visíveis.
- fornecedor: razão social/nome do estabelecimento emissor, sem confundir com cliente.
- cnpj: CNPJ do emissor, apenas números ou formato legível.
- data: data de emissão no formato YYYY-MM-DD. Não use data de vencimento ou pagamento.
- valor_total: total final da compra, como número decimal em reais. Não confunda subtotal, troco, desconto ou valor pago com o total.
- itens: produtos/serviços discriminados, quantidade e valor total da linha. Não invente itens nem complete valores ausentes.
- categoria: escolha a melhor categoria pelo conjunto de itens; use "outros" se não houver evidência.
- tipo: nota_fiscal, cupom_fiscal, recibo ou fatura.
- forma_pagamento: credito, debito, pix, dinheiro, boleto ou outro.
Se um campo não estiver legível, use string vazia ou zero. Não deduza CNPJ, datas, preços ou quantidades. Responda somente no JSON solicitado.`;

    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [
          { text: prompt },
          { inline_data: { mime_type: mimeType, data } }
        ] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 4096,
          responseMimeType: "application/json",
          responseSchema: schema
        }
      })
    });

    const payload = await response.json();
    if (!response.ok) {
      console.error("Gemini API error:", response.status, payload?.error?.message || "unknown");
      return res.status(502).json({ error: "O serviço de leitura por IA não conseguiu processar a foto. Tente novamente." });
    }
    const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
    if (!text) return res.status(502).json({ error: "A IA não retornou dados legíveis para esta imagem." });

    let nota;
    try { nota = JSON.parse(text); }
    catch { return res.status(502).json({ error: "A resposta da IA veio em formato inválido. Tente novamente." }); }

    const dataIso = /^\d{4}-\d{2}-\d{2}$/.test(nota.data || "") ? nota.data : "";
    const allowedCategories = new Set(schema.properties.categoria.enum);
    const allowedTypes = new Set(schema.properties.tipo.enum);
    const allowedPayments = new Set(schema.properties.forma_pagamento.enum);
    return res.status(200).json({ nota: {
      fornecedor: String(nota.fornecedor || "").slice(0,160),
      cnpj: String(nota.cnpj || "").slice(0,24),
      data: dataIso,
      valor_total: Number.isFinite(Number(nota.valor_total)) ? Number(nota.valor_total) : 0,
      categoria: allowedCategories.has(nota.categoria) ? nota.categoria : "outros",
      tipo: allowedTypes.has(nota.tipo) ? nota.tipo : "nota_fiscal",
      forma_pagamento: allowedPayments.has(nota.forma_pagamento) ? nota.forma_pagamento : "outro",
      itens: Array.isArray(nota.itens) ? nota.itens.slice(0,150).map((item) => ({
        descricao: String(item.descricao || "").slice(0,200),
        quantidade: Number(item.quantidade) || 0,
        valor_total: Number(item.valor_total) || 0
      })) : [],
      observacoes: String(nota.observacoes || "").slice(0,1000)
    } });
  } catch (error) {
    console.error("Erro ao processar imagem com Gemini:", error);
    return res.status(500).json({ error: "Não foi possível concluir a leitura da imagem." });
  }
}
