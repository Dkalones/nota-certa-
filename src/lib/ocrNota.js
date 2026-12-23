import {
  LADO_ORIENTACAO,
  abrirImagem,
  binarizarAdaptativo,
  copiar,
  limparRuido,
  prepararParaLeitura,
} from "@/lib/ocrImagem";

const ROTACOES = [0, 90, 270, 180];
const PSM = { bloco: "6", coluna: "4", esparso: "11" };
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

export async function lerTextoDaImagem(file, aoProgredir) {
  const img = await abrirImagem(file);
  const worker = await carregarWorker();
  aoProgredirAtual = aoProgredir || null;
  try {
    let melhorRotacao = 0, melhorPontos = -1;
    for (let indice = 0; indice < ROTACOES.length; indice += 1) {
      const rotacao = ROTACOES[indice];
      faixa = { base: (indice / ROTACOES.length) * 0.28, tamanho: 0.28 / ROTACOES.length };
      const leitura = await reconhecer(worker, prepararParaLeitura(img, rotacao, LADO_ORIENTACAO), PSM.bloco);
      const pontos = pontuarTexto(leitura.texto, leitura.confianca);
      if (pontos > melhorPontos) { melhorPontos = pontos; melhorRotacao = rotacao; }
      if (pontos > 48) break;
    }

    faixa = { base: 0.3, tamanho: 0.06 };
    const base = prepararParaLeitura(img, melhorRotacao);
    const binarizada = limparRuido(binarizarAdaptativo(copiar(base)));
    const variantes = [
      { nome: "coluna", psm: PSM.coluna, canvas: base },
      { nome: "bloco", psm: PSM.bloco, canvas: binarizada },
    ];
    const leituras = [];
    for (let indice = 0; indice < variantes.length; indice += 1) {
      const variante = variantes[indice];
      faixa = { base: 0.38 + (indice / variantes.length) * 0.55, tamanho: 0.55 / variantes.length };
      const leitura = await reconhecer(worker, variante.canvas, variante.psm);
      leituras.push({ ...leitura, variante: variante.nome, pontos: pontuarTexto(leitura.texto, leitura.confianca) });
    }
    if (Math.max(...leituras.map((item) => item.pontos)) < 60) {
      faixa = { base: 0.86, tamanho: 0.06 };
      const leitura = await reconhecer(worker, binarizada, PSM.coluna);
      leituras.push({ ...leitura, variante: "coluna-limpa", pontos: pontuarTexto(leitura.texto, leitura.confianca) });
    }
    if (Math.max(...leituras.map((item) => item.pontos)) < 42) {
      faixa = { base: 0.9, tamanho: 0.08 };
      const leitura = await reconhecer(worker, binarizada, PSM.esparso);
      leituras.push({ ...leitura, variante: "esparso", pontos: pontuarTexto(leitura.texto, leitura.confianca) });
    }
    leituras.sort((a, b) => b.pontos - a.pontos);
    return { leituras, melhor: leituras[0] };
  } finally {
    aoProgredirAtual = null;
    aoProgredir?.(1);
    img.close?.();
  }
}