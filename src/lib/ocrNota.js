import { cnpjValido, interpretarTexto, qualidade } from "@/lib/parseNota";
import {
  LADO_ORIENTACAO,
  abrirImagem,
  desenhar,
  binarizarAdaptativo,
  copiar,
  limparRuido,
  prepararParaLeitura,
} from "@/lib/ocrImagem";

const ROTACOES = [0, 90, 270, 180];
const PSM = { bloco: "6", coluna: "4", esparso: "11" };

// A pontuação combina sinais do documento com os campos que o parser realmente
// conseguiu identificar. Assim, uma leitura longa e ruidosa não vence uma leitura
// mais curta que encontrou fornecedor, data, CNPJ e total corretamente.
const pontuarLeitura = (texto, confianca = 0) => {
  const nota = interpretarTexto(texto);
  const itens = nota.itens?.length || 0;
  const cnpj = String(nota.cnpj || "").replace(/\\D/g, "");
  const temCnpjValido = cnpj.length === 14 && cnpjValido(cnpj);
  const temDataValida = /^\\d{4}-\\d{2}-\\d{2}$/.test(nota.data || "");
  const temTotal = Number.isFinite(Number(nota.valor_total)) && Number(nota.valor_total) > 0;
  // Dá mais peso a dados estruturados plausíveis do que a volume bruto de texto.
  // Um CNPJ inválido ou um total ausente não deve fazer uma orientação ruim vencer.
  return pontuarTexto(texto, confianca)
    + qualidade(nota) * 18
    + (temCnpjValido ? 12 : cnpj ? -8 : 0)
    + (temDataValida ? 5 : 0)
    + (temTotal ? 4 : 0)
    + Math.min(itens, 10) * 2;
};
let workerPromessa = null;
let aoProgredirAtual = null;
let faixa = { base: 0, tamanho: 1 };

const reportar = (progresso) => aoProgredirAtual?.(Math.min(0.97, faixa.base + progresso * faixa.tamanho));

const carregarWorker = async () => {
  if (!workerPromessa) {
    const { createWorker } = await import("tesseract.js");
    workerPromessa = (async () => {
      const base = `${window.location.origin}/tesseract`;
      const worker = await createWorker("por", 1, {
        workerPath: `${base}/worker.min.js`,
        corePath: base,
        langPath: `${base}/lang`,
        gzip: true,
        logger: (m) => {
          if (m?.status === "recognizing text") reportar(m.progress || 0);
        },
      });
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.coluna,
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      });
      return worker;
    })().catch((erro) => {
      workerPromessa = null;
      throw erro;
    });
  }
  return workerPromessa;
};

export const prepararLeitor = () => carregarWorker();

const reconhecer = async (worker, canvas, psm) => {
  await worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: "1", user_defined_dpi: "300" });
  const { data } = await worker.recognize(canvas);
  return { texto: data?.text || "", confianca: data?.confidence || 0 };
};

const PISTAS = /(CNPJ|CPF|DANFE|NFC-?E|NF-?E|CUPOM|VALOR TOTAL|TOTAL A PAGAR|R\$|CHAVE DE ACESSO|INSCRI|CNPJ\/MF|BENEFICI|PAGADOR|VENCIMENTO|NOSSO NUMERO|LINHA DIGITAVEL|DOCUMENTO|RECIBO|FATURA|EMITENTE|DESTINATARI|PRODUTO|QUANTIDADE|DESCONTO)/g;

const cnpjConfere = (digitos) => {
  if (digitos.length !== 14 || /^(\d)\1{13}$/.test(digitos)) return false;
  const dv = (base) => {
    let peso = base.length - 7, soma = 0;
    for (let i = 0; i < base.length; i += 1) {
      soma += Number(base[i]) * peso--;
      if (peso < 2) peso = 9;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digitos === `${digitos.slice(0, 12)}${dv(digitos.slice(0, 12))}${dv(digitos.slice(0, 13))}`;
};

export const pontuarTexto = (texto, confianca = 0) => {
  const pistas = (texto.match(PISTAS) || []).length;
  const linhas = texto.split("\n").filter((linha) => linha.trim().length > 3).length;
  const valores = (texto.match(/\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}/g) || []).length;
  const datas = (texto.match(/\d{1,2}[/.]\d{1,2}[/.]\d{2,4}/g) || []).length;
  let fortes = 0;
  (texto.match(/\d{2}\.?\s?\d{3}\.?\s?\d{3}\/?\s?\d{4}-?\s?\d{2}/g) || []).forEach((bruto) => {
    if (cnpjConfere(bruto.replace(/\D/g, ""))) fortes += 14;
  });
  if (/(?:\d[\s.]*){44}/.test(texto)) fortes += 10;
  if (/(?:\d[\s.]*){40,48}/.test(texto) && !/(?:\d[\s.]*){44}/.test(texto)) fortes += 4;
  return pistas * 5 + fortes + Math.min(linhas, 80) * 0.35 + Math.min(valores, 40) * 1.2 + Math.min(datas, 8) * 2 + confianca * 0.3;
};

async function executarLeituraDaImagem(file, aoProgredir) {
  aoProgredirAtual = aoProgredir || null;
  let img = null;
  try {
    aoProgredir?.(0);
    img = await abrirImagem(file);
    const worker = await carregarWorker();
    // Primeiro identifica a orientação com imagens pequenas. Isso evita executar
    // correção de sombras e inclinação quatro vezes em fotos grandes.
    let melhorRotacao = 0;
    let melhorPontos = -1;
    for (let indice = 0; indice < ROTACOES.length; indice += 1) {
      const rotacao = ROTACOES[indice];
      faixa = { base: (indice / ROTACOES.length) * 0.32, tamanho: 0.32 / ROTACOES.length };
      const miniatura = desenhar(img, { lado: LADO_ORIENTACAO, rotacao });
      const leitura = await reconhecer(worker, miniatura, PSM.bloco);
      const pontos = pontuarLeitura(leitura.texto, leitura.confianca);
      if (pontos > melhorPontos) {
        melhorPontos = pontos;
        melhorRotacao = rotacao;
      }
      // Não encerra com um acerto fraco: fotos giradas podem gerar palavras
      // e números plausíveis na orientação errada. Só aceita parada antecipada
      // quando o parser encontrou vários campos com boa confiança.
      const notaOrientacao = interpretarTexto(leitura.texto);
      const camposFortes = [
        notaOrientacao.fornecedor,
        notaOrientacao.data,
        notaOrientacao.cnpj,
        notaOrientacao.valor_total,
      ].filter(Boolean).length;
      if (pontos >= 108 && leitura.confianca >= 62 && camposFortes >= 3) break;
    }

    // Faz o tratamento pesado apenas uma vez, na orientação escolhida.
    faixa = { base: 0.34, tamanho: 0.12 };
    const base = prepararParaLeitura(img, melhorRotacao);
    const binarizada = limparRuido(binarizarAdaptativo(copiar(base), 0.2));
    const binarizadaForte = limparRuido(binarizarAdaptativo(copiar(base), 0.35));
    const variantes = [
      { nome: "contraste", psm: PSM.bloco, canvas: base },
      { nome: "sombras-corrigidas", psm: PSM.coluna, canvas: base },
      { nome: "preto-e-branco", psm: PSM.bloco, canvas: binarizada },
      // Limiar mais forte pode recuperar letras em papel térmico muito claro
      // ou fotografias com iluminação irregular.
      { nome: "preto-e-branco-reforcado", psm: PSM.coluna, canvas: binarizadaForte },
    ];
    const leituras = [];
    for (let indice = 0; indice < variantes.length; indice += 1) {
      const variante = variantes[indice];
      faixa = { base: 0.40 + (indice / variantes.length) * 0.55, tamanho: 0.55 / variantes.length };
      const leitura = await reconhecer(worker, variante.canvas, variante.psm);
      leituras.push({
        ...leitura,
        variante: variante.nome,
        rotacao: melhorRotacao,
        pontos: pontuarLeitura(leitura.texto, leitura.confianca),
      });
    }

    // Para documentos com campos espalhados (especialmente boletos), tenta
    // leitura esparsa somente se as três primeiras passadas forem fracas.
    if (Math.max(...leituras.map((item) => item.pontos)) < 72) {
      faixa = { base: 0.96, tamanho: 0.03 };
      const leitura = await reconhecer(worker, base, PSM.esparso);
      leituras.push({
        ...leitura,
        variante: "texto-esparso",
        rotacao: melhorRotacao,
        pontos: pontuarTexto(leitura.texto, leitura.confianca),
      });
    }
    leituras.sort((a, b) => b.pontos - a.pontos);
    return { leituras, melhor: leituras[0], rotacao: melhorRotacao };
  } finally {
    aoProgredirAtual = null;
    img?.close?.();
    try { aoProgredir?.(1); } catch { /* o callback visual não deve impedir a limpeza */ }
  }
}
let filaOCR = Promise.resolve();

// O worker Tesseract é compartilhado. A fila evita que duas notas alterem
// simultaneamente o PSM, o progresso e a imagem em processamento.
export function lerTextoDaImagem(file, aoProgredir) {
  const leitura = filaOCR.then(() => executarLeituraDaImagem(file, aoProgredir));
  filaOCR = leitura.catch(() => {});
  return leitura;
}
