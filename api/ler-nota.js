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

function apenasDigitos(v) { return String(v || "").replace(/\D/g, ""); }
function cnpjValido(v) {
  const n = apenasDigitos(v);
  if (n.length !== 14 || /^([0-9])\1{13}$/.test(n)) return false;
  const dv = (base, pesos) => { const soma = base.split("").reduce((s, d, i) => s + Number(d) * pesos[i], 0); const r = soma % 11; return r < 2 ? 0 : 11 - r; };
  const a = dv(n.slice(0, 12), [5,4,3,2,9,8,7,6,5,4,3,2]);
  const b = dv(n.slice(0, 13), [6,5,4,3,2,9,8,7,6,5,4,3,2]);
  return n[12] === String(a) && n[13] === String(b);
}
function separarFornecedorCnpj(fornecedor, cnpj) {
  let nome = String(fornecedor || "").trim();
  let numero = apenasDigitos(cnpj);
  const achado = nome.match(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/);
  if (!numero && achado) numero = apenasDigitos(achado[0]);
  if (achado) nome = nome.replace(achado[0], " ");
  nome = nome.replace(/\bCNPJ\b\s*:?\s*[\d./-]+/gi, " ").replace(/[|•·]+/g, " ").replace(/\s{2,}/g, " ").trim();
  if (!cnpjValido(numero)) numero = "";
  return { fornecedor: nome.slice(0,160), cnpj: numero };
}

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

    const prompt = `Você é um extrator de dados fiscais brasileiros. Analise a imagem como um documento contábil, não como texto livre. Extraia apenas os campos do JSON e não escreva explicações.

REGRAS DE IDENTIFICAÇÃO:
1) FORNECEDOR: copie somente a razão social/nome do EMITENTE/fornecedor. Não inclua CNPJ, CPF, endereço, IE, nome do cliente ou texto vizinho. Se nome e CNPJ estiverem na mesma linha, separe-os: nome vai em fornecedor e os 14 dígitos vão em cnpj.
2) CNPJ: capture exclusivamente o CNPJ do emitente (14 dígitos). Remova pontuação. Nunca junte os dígitos ao nome. Valide quantidade de dígitos e dígitos verificadores; se houver dúvida, devolva vazio.
3) DATA: use emissão/saída da nota, não vencimento, pagamento ou data de consulta. Formato YYYY-MM-DD.
4) VALOR_TOTAL: use o valor final da operação/nota (por exemplo, VALOR TOTAL DA NOTA, TOTAL R$ ou total do cupom). Não use subtotal, total de itens, troco, valor recebido ou parcela. Leia os centavos com atenção.
5) ITENS: percorra a tabela linha por linha. Para cada produto real, copie a descrição impressa sem completar palavras apagadas; quantidade numérica; valor_total da linha (total do item, não preço unitário). Não transforme código, NCM, CFOP, impostos, descontos, parcelas ou formas de pagamento em produtos. Não omita linhas legíveis. Se descrição/quantidade/total não puder ser lido com segurança, não invente: use texto parcial legível e zero no campo numérico incerto.
6) CATEGORIA: escolha pela natureza predominante dos produtos comprados. Se houver itens de grupos diferentes, use a categoria predominante; se não for possível determinar, outros.
7) TIPO: identifique nota_fiscal, cupom_fiscal, recibo ou fatura pela estrutura do documento.
8) PAGAMENTO: só informe forma se estiver explicitamente indicada. Não deduza pela aparência.
9) OBSERVAÇÕES: deixe vazio salvo informação operacional realmente útil que não caiba nos outros campos.

LEITURA VISUAL:
- Amplie mentalmente linhas pequenas e áreas de itens; use alinhamento das colunas para distinguir descrição, quantidade e valores.
- Papel térmico apagado: preserve apenas caracteres identificáveis. Não complete por plausibilidade.
- Valores brasileiros usam vírgula decimal e ponto de milhar; converta corretamente para número decimal.
- Ignore dados do destinatário/comprador ao preencher fornecedor e CNPJ.
- Se houver mais de um CNPJ, escolha o do emitente identificado no cabeçalho.

CONTROLE DE QUALIDADE:
- Não confunda CNPJ com nome empresarial, nem junte campos que aparecem lado a lado.
- Não crie itens, quantidades, datas, preços ou CNPJ.
- Campo não visível/ilegível: string vazia, zero ou lista vazia conforme o tipo.
- Faça uma conferência final: fornecedor sem dígitos de CNPJ; CNPJ com 14 dígitos; total da nota coerente com o documento; itens com valores de linha.
`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    let response;
    try { response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`, {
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
    }); } finally { clearTimeout(timeout); }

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

    const dataIso = /^\d{4}-\d{2}-\d{2}$/.test(nota.data || "") && !Number.isNaN(Date.parse(nota.data)) ? nota.data : "";
    const identificacao = separarFornecedorCnpj(nota.fornecedor, nota.cnpj);
    const allowedCategories = new Set(schema.properties.categoria.enum);
    const allowedTypes = new Set(schema.properties.tipo.enum);
    const allowedPayments = new Set(schema.properties.forma_pagamento.enum);
    return res.status(200).json({ nota: {
      fornecedor: identificacao.fornecedor,
      cnpj: identificacao.cnpj,
      data: dataIso,
      valor_total: Number.isFinite(Number(nota.valor_total)) ? Number(nota.valor_total) : 0,
      categoria: allowedCategories.has(nota.categoria) ? nota.categoria : "outros",
      tipo: allowedTypes.has(nota.tipo) ? nota.tipo : "nota_fiscal",
      forma_pagamento: allowedPayments.has(nota.forma_pagamento) ? nota.forma_pagamento : "outro",
      itens: Array.isArray(nota.itens) ? nota.itens.slice(0,150).map((item) => ({
        descricao: String(item.descricao || "").trim().slice(0,200),
        quantidade: Number.isFinite(Number(item.quantidade)) ? Number(item.quantidade) : 0,
        valor_total: Number.isFinite(Number(item.valor_total)) ? Number(item.valor_total) : 0
      })) : [],
      observacoes: String(nota.observacoes || "").slice(0,1000)
    } });
  } catch (error) {
    console.error("Erro ao processar imagem com Gemini:", error);
    return res.status(500).json({ error: "Não foi possível concluir a leitura da imagem." });
  }
}
