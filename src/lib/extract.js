import { buscarHistorico } from "@/lib/db";
import { cnpjValido, detectaCategoria, interpretarTexto, pontuaTexto, qualidade, tituloCase } from "@/lib/parseNota";
import { lerNotaLocal } from "@/lib/lerNotaLocal";
import { prepararLeitor } from "@/lib/ocrNota";

// ---------------------------------------------------------------------------
// Leitura de notas SEM IA:
//  1. PDF com texto (DANFE, fatura enviada por e-mail): lê o texto direto, sem OCR.
//  2. Foto ou PDF escaneado: OCR no navegador (tesseract, arquivos embutidos no app),
//     com a imagem tratada antes (escala, contraste, binarização).
//  3. Depois: aprende com notas já salvas e consulta o nome da empresa pelo CNPJ.
// ---------------------------------------------------------------------------

// ---------- imagem ----------
// Carrega a foto de forma compatível com iPhone/Safari e Android: tenta createImageBitmap (com e sem opção,
// pois Safari antigo rejeita o objeto de opções) e cai para <img>, que respeita a orientação EXIF.
// Devolve um canvas limitado a 2800 px: fotos de 12-48 MP estouram a memória/limite de canvas do iOS.
async function carregaBitmap(file) {
  let fonte = null;
  let liberar = () => {};
  try {
    fonte = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    try {
      fonte = await createImageBitmap(file);
    } catch {
      const url = URL.createObjectURL(file);
      liberar = () => URL.revokeObjectURL(url);
      fonte = await new Promise((ok, falha) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = () => falha(new Error("Não foi possível abrir a imagem (formato não suportado)."));
        img.src = url;
      });
    }
  }
  try {
    const w = fonte.naturalWidth || fonte.width;
    const h = fonte.naturalHeight || fonte.height;
    // Fotos atuais de iPhone podem ter 24–48 MP. Mantém resolução suficiente
    // para letras pequenas, mas reduz o pico de memória em Safari/iOS.
    const k = Math.min(1, 3800 / Math.max(w, h), Math.sqrt(8_000_000 / (w * h)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("O navegador não conseguiu preparar a imagem.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(fonte, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    fonte.close?.();
    liberar();
  }
}

function desenha(bmp, alvoCurto) {
  // A escala sai do lado CURTO: um recibo fotografado em pé tem ~1/3 da foto de largura, e reduzir pelo lado maior
  // (como antes) deixava o texto com poucos pixels de altura. Fotos pequenas (WhatsApp, 648×1152) sobem até 3×.
  const maior = Math.max(bmp.width, bmp.height);
  const menor = Math.min(bmp.width, bmp.height);
  let escala = Math.min(3, Math.max(0.25, alvoCurto / menor));
  escala = Math.min(escala, 4200 / maior, Math.sqrt(6_500_000 / (bmp.width * bmp.height)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * escala);
  canvas.height = Math.round(bmp.height * escala);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function paraCinza(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  const cinza = new Uint8ClampedArray(canvas.width * canvas.height);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) cinza[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
  return { ctx, img, cinza };
}

function aplica({ ctx, img, cinza }, canvas) {
  const d = img.data;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) d[i] = d[i + 1] = d[i + 2] = cinza[j];
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// Variante A: tons de cinza com contraste esticado (percentis 2%–98%)
function varianteContraste(bmp) {
  const canvas = desenha(bmp, 2000);
  const g = paraCinza(canvas);
  const hist = new Uint32Array(256);
  for (const v of g.cinza) hist[v]++;
  const total = g.cinza.length;
  let acc = 0;
  let lo = 0;
  let hi = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= total * 0.02) {
      lo = v;
      break;
    }
  }
  acc = 0;
  for (let v = 255; v >= 0; v--) {
    acc += hist[v];
    if (acc >= total * 0.02) {
      hi = v;
      break;
    }
  }
  const faixa = Math.max(1, hi - lo);
  for (let i = 0; i < g.cinza.length; i++) g.cinza[i] = Math.max(0, Math.min(255, ((g.cinza[i] - lo) * 255) / faixa));
  return aplica(g, canvas);
}

// Variante B: binarização adaptativa (resolve sombra e papel térmico desigual)
function varianteBinaria(bmp) {
  const canvas = desenha(bmp, 2200);
  const g = paraCinza(canvas);
  const { width: w, height: h } = canvas;
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 1; y <= h; y++) {
    let linha = 0;
    for (let x = 1; x <= w; x++) {
      linha += g.cinza[(y - 1) * w + (x - 1)];
      integral[y * (w + 1) + x] = integral[(y - 1) * (w + 1) + x] + linha;
    }
  }
  const r = Math.max(12, Math.round(w / 24));
  const saida = new Uint8ClampedArray(g.cinza.length);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const soma = integral[(y1 + 1) * (w + 1) + (x1 + 1)] - integral[y0 * (w + 1) + (x1 + 1)] - integral[(y1 + 1) * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
      saida[y * w + x] = g.cinza[y * w + x] < (soma / area) * 0.82 ? 0 : 255;
    }
  }
  removeLinhas(saida, w, h);
  g.cinza.set(saida);
  return aplica(g, canvas);
}

// Apaga bordas de tabela (traços pretos longos na horizontal ou vertical): atrapalham o OCR da DANFE
function removeLinhas(px, w, h) {
  const minV = Math.max(70, Math.round(h * 0.02));
  const minH = Math.max(140, Math.round(w * 0.08));
  const marca = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    let ini = -1;
    for (let y = 0; y <= h; y++) {
      const preto = y < h && px[y * w + x] === 0;
      if (preto && ini < 0) ini = y;
      if (!preto && ini >= 0) {
        if (y - ini >= minV) for (let k = ini; k < y; k++) marca[k * w + x] = 1;
        ini = -1;
      }
    }
  }
  for (let y = 0; y < h; y++) {
    let ini = -1;
    for (let x = 0; x <= w; x++) {
      const preto = x < w && px[y * w + x] === 0;
      if (preto && ini < 0) ini = x;
      if (!preto && ini >= 0) {
        if (x - ini >= minH) for (let k = ini; k < x; k++) marca[y * w + k] = 1;
        ini = -1;
      }
    }
  }
  for (let i = 0; i < marca.length; i++) if (marca[i]) px[i] = 255;
}

// ---------- progresso ----------
let aoMudarEtapa = () => {};
const etapa = (texto) => {
  try {
    aoMudarEtapa(texto);
  } catch {
    /* só visual */
  }
};

// ---------- OCR (arquivos locais em /tesseract) ----------
let workerPromise;
function obterWorker() {
  workerPromise ??= (async () => {
    const { createWorker } = await import("tesseract.js");
    const base = `${window.location.origin}/tesseract`;
    return createWorker("por", 1, {
      workerPath: `${base}/worker.min.js`,
      corePath: base,
      langPath: `${base}/lang`,
      gzip: true,
    });
  })().catch((e) => {
    workerPromise = undefined;
    throw e;
  });
  return workerPromise;
}

/** Carrega motor + idioma em segundo plano (chame ao abrir a tela de escanear): a 1ª leitura deixa de esperar o download. */
export function preaquecer() {
  if (typeof window === "undefined") return;
  // Safari no iPhone/iPad tem limites de memória mais apertados. Evita iniciar
  // o motor pesado antes da foto; ele será carregado somente se a IA precisar.
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent || "")
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios) return;
  prepararLeitor().catch(() => {});
}

async function reconhece(canvas, psm) {
  const worker = await obterWorker();
  await worker.setParameters({ tessedit_pageseg_mode: String(psm), preserve_interword_spaces: "1", user_defined_dpi: "300" });
  const { data } = await worker.recognize(canvas);
  return { texto: data.text || "", confianca: data.confidence || 0 };
}

function giraCanvas(origem, graus) {
  const lado = graus === 180 ? [origem.width, origem.height] : [origem.height, origem.width];
  const c = document.createElement("canvas");
  [c.width, c.height] = lado;
  const ctx = c.getContext("2d");
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((graus * Math.PI) / 180);
  ctx.drawImage(origem, -origem.width / 2, -origem.height / 2);
  return c;
}

const somaItens = (nota) => Math.round(nota.itens.reduce((t, i) => t + (i.valor_total || 0), 0) * 100) / 100;
const itensBatem = (nota) => nota.itens.length > 0 && Math.abs(somaItens(nota) - nota.valor_total) < 0.06;

const placar = (nota) => qualidade(nota) * 10 + Math.min(nota.itens.length, 5) - 3 * nota.itens.filter((i) => i.deduzido).length;

async function ocrImagem(blob) {
  const bmp = await carregaBitmap(blob);
  const geradores = [varianteContraste, varianteBinaria];
  let melhor = null;
  for (const gera of geradores) {
    etapa(melhor ? "Conferindo a leitura…" : "Lendo o texto da nota…");
    const { texto, confianca } = await reconhece(gera(bmp), 6);
    const nota = interpretarTexto(texto);
    const q = placar(nota);
    if (!melhor || q > melhor.q || (q === melhor.q && confianca > melhor.confianca)) melhor = { nota, q, confianca, texto };
    // bom o bastante: campos principais achados, confiança alta e, se parece tabela de produtos, com itens
    const temTabela = /produto|descri[cç]/i.test(texto);
    if (qualidade(nota) >= 3 && confianca >= 70 && (!temTabela || nota.itens.length > 0) && (!nota.itens.some((i) => i.deduzido) || itensBatem(nota))) break;
  }
  // foto deitada ou de cabeça para baixo: o OCR devolve lixo que ainda "acha" um nome e um valor qualquer, então não
  // dá para decidir só pelos campos. Mede se o texto parece nota (palavras como TOTAL, CNPJ, VALOR + valores em R$).
  if (!melhor || pontuaTexto(melhor.texto) < 20 || qualidade(melhor.nota) < 2) {
    etapa("Girando a foto…");
    let melhorGiro = null;
    for (const graus of [270, 90, 180]) {
      const girada = giraCanvas(bmp, graus);
      const { texto, confianca } = await reconhece(varianteContraste(girada), 6);
      const pt = pontuaTexto(texto);
      if (!melhorGiro || pt > melhorGiro.pt) melhorGiro = { graus, texto, confianca, pt, girada };
      if (pt >= 60) break; // orientação certa é óbvia
    }
    if (melhorGiro && melhorGiro.pt > (melhor ? pontuaTexto(melhor.texto) : 0) + 5) {
      let cand = { nota: interpretarTexto(melhorGiro.texto), texto: melhorGiro.texto, confianca: melhorGiro.confianca };
      cand.q = placar(cand.nota);
      // na orientação certa vale também a variante binária (papel térmico desbotado), se ainda faltar campo
      if (qualidade(cand.nota) < 3 || !itensBatem(cand.nota)) {
        const r2 = await reconhece(varianteBinaria(melhorGiro.girada), 6);
        const n2 = interpretarTexto(r2.texto);
        const q2 = placar(n2);
        if (q2 > cand.q) cand = { nota: n2, texto: r2.texto, confianca: r2.confianca, q: q2 };
      }
      melhor = cand;
    }
  }
  globalThis.__ultimoOcr = melhor?.texto; // útil para diagnóstico no console
  return melhor;
}

// ---------- PDF ----------
async function abrePdf(file) {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  return pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
}

// Reconstrói linhas a partir do texto do PDF: agrupa por posição vertical e ordena pela horizontal
async function textoDoPdf(pdf) {
  const linhas = [];
  const paginas = Math.min(pdf.numPages, 3);
  for (let n = 1; n <= paginas; n++) {
    const pagina = await pdf.getPage(n);
    const conteudo = await pagina.getTextContent();
    const grupos = [];
    for (const item of conteudo.items) {
      if (!item.str?.trim()) continue;
      const y = Math.round(item.transform[5]);
      const x = item.transform[4];
      const grupo = grupos.find((g) => Math.abs(g.y - y) <= 3);
      if (grupo) grupo.itens.push({ x, str: item.str });
      else grupos.push({ y, itens: [{ x, str: item.str }] });
    }
    grupos.sort((a, b) => b.y - a.y);
    for (const g of grupos) linhas.push(g.itens.sort((a, b) => a.x - b.x).map((i) => i.str).join("  "));
  }
  return linhas.join("\n");
}

async function lerPdf(file) {
  const pdf = await abrePdf(file);
  const texto = await textoDoPdf(pdf);
  if (texto.replace(/\s/g, "").length > 80) {
    const nota = interpretarTexto(texto);
    if (qualidade(nota) >= 2) return { nota, origem: "pdf" };
  }
  // PDF escaneado: renderiza a página e envia a imagem diretamente ao Gemini.
  const pagina = await pdf.getPage(1);
  const vista = pagina.getViewport({ scale: 2 });
  const canvas = document.createElement("canvas");
  canvas.width = vista.width;
  canvas.height = vista.height;
  await pagina.render({ canvasContext: canvas.getContext("2d"), viewport: vista }).promise;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.84));
  try {
    const nota = await lerImagemComGemini(blob);
    if (!nota) throw new Error("A IA não retornou dados para este PDF escaneado.");
    return { nota, origem: "gemini" };
  } catch (erroIA) {
    if (!iaIndisponivel(erroIA)) throw erroIA;
    console.warn("Gemini indisponível; usando OCR local como contingência:", erroIA);
    try {
      const avancada = await lerNotaLocal(blob, () => {});
      if (avancada?.nota && qualidade(avancada.nota) >= 1) return { nota: avancada.nota, origem: "ocr" };
    } catch (erroOCR) {
      console.warn("OCR local do PDF não disponível:", erroOCR);
    }
    const r = await ocrImagem(blob);
    return { nota: r.nota, origem: "ocr" };
  }
}

// ---------- refinamentos depois da leitura ----------
async function consultaCnpj(digitos) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digitos}`, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = await r.json();
    return {
      nome: tituloCase(String(j.nome_fantasia || j.razao_social || "").trim()),
      atividade: [j.cnae_fiscal_descricao, j.razao_social].filter(Boolean).join(" "),
    };
  } catch {
    return null;
  }
}

async function refina(nota) {
  const resultado = { ...nota };
  const digitos = (nota.cnpj || "").replace(/\D/g, "");

  // 1) o que você já corrigiu antes vale mais que qualquer chute
  try {
    const hist = await buscarHistorico({ cnpj: nota.cnpj, fornecedor: nota.fornecedor });
    if (hist) {
      resultado.fornecedor = hist.fornecedor || resultado.fornecedor;
      resultado.categoria = hist.categoria || resultado.categoria;
      resultado.tipo = hist.tipo || resultado.tipo;
      if (!resultado.cnpj && hist.cnpj) resultado.cnpj = hist.cnpj;
      return { nota: resultado, aprendeu: true };
    }
  } catch {
    /* sem histórico */
  }

  // 2) CNPJ válido: busca o nome e a atividade da empresa (gratuito, sem conta)
  if (digitos.length === 14 && cnpjValido(digitos) ) {
    const info = await consultaCnpj(digitos);
    if (info?.nome) {
      resultado.fornecedor = info.nome;
      const cat = detectaCategoria({ fornecedor: `${info.nome} ${info.atividade}`, itens: resultado.itens, texto: "", tipo: resultado.tipo });
      if (cat !== "outros") resultado.categoria = cat;
    }
  }
  return { nota: resultado, aprendeu: false };
}


function iaIndisponivel(erro) {
  // Só aciona OCR em falhas de disponibilidade/conectividade; resposta válida
  // da IA, mesmo sem campos suficientes, não deve provocar OCR automático.
  const mensagem = String(erro?.message || "").toLowerCase();
  return erro?.iaIndisponivel === true || /falha na leitura por ia|serviço de leitura por ia|não conseguiu processar a foto|não foi possível concluir a leitura|failed to fetch|networkerror|load failed|timeout|timed out|429|502|503|504/.test(mensagem);
}

async function fallbackOCR(file) {
  let avancada = null;
  try {
    avancada = await lerNotaLocal(file, () => {});
  } catch (erroAvancado) {
    console.warn("OCR avançado não disponível:", erroAvancado);
  }
  let nota = avancada?.nota || null;
  if (!nota || qualidade(nota) < 3 || !nota.fornecedor || !nota.valor_total) {
    try {
      const alternativa = await ocrImagem(file);
      if (alternativa?.nota && (!nota || placar(alternativa.nota) > placar(nota))) nota = alternativa.nota;
    } catch (erroAlternativo) {
      console.warn("OCR alternativo não disponível:", erroAlternativo);
    }
  }
  return nota;
}

async function gerarImagemAlternativa(file) {
  try {
    const origem = await carregaBitmap(file);
    const escala = Math.min(1, 2600 / Math.max(origem.width, origem.height), Math.sqrt(6_000_000 / (origem.width * origem.height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(origem.width * escala));
    canvas.height = Math.max(1, Math.round(origem.height * escala));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(origem, 0, 0, canvas.width, canvas.height);

    // Segunda versão: escala de cinza com contraste moderado. Não usa limiar
    // agressivo para não apagar letras finas de impressoras térmicas.
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const hist = new Uint32Array(256);
    const cinza = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0, p = 0; i < frame.data.length; i += 4, p += 1) {
      const v = Math.round(frame.data[i] * 0.299 + frame.data[i + 1] * 0.587 + frame.data[i + 2] * 0.114);
      cinza[p] = v;
      hist[v] += 1;
    }
    const total = cinza.length;
    let acumulado = 0, baixo = 0, alto = 255;
    for (let i = 0; i < 256; i += 1) { acumulado += hist[i]; if (acumulado >= total * 0.025) { baixo = i; break; } }
    acumulado = 0;
    for (let i = 255; i >= 0; i -= 1) { acumulado += hist[i]; if (acumulado >= total * 0.02) { alto = i; break; } }
    const faixa = Math.max(48, alto - baixo);
    for (let p = 0, i = 0; p < cinza.length; p += 1, i += 4) {
      const v = Math.max(0, Math.min(255, ((cinza[p] - baixo) * 255) / faixa));
      frame.data[i] = frame.data[i + 1] = frame.data[i + 2] = Math.round(v);
      frame.data[i + 3] = 255;
    }
    ctx.putImageData(frame, 0, 0);
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  } catch (erro) {
    console.warn("Não foi possível gerar uma versão alternativa da foto:", erro);
    return null;
  }
}

async function lerImagemComGemini(file) {
  let imagem = file;
  try {
    const bitmap = await carregaBitmap(file);
    // iPhones podem produzir HEIC/JPEG de alta resolução. Normaliza sempre para
    // JPEG e comprime em etapas para não exceder o limite do endpoint/base64.
    let largura = bitmap.width;
    let altura = bitmap.height;
    let comprimida = null;
    for (let tentativa = 0; tentativa < 5; tentativa += 1) {
      const escala = Math.min(1, 2600 / Math.max(largura, altura), Math.sqrt(8_000_000 / (largura * altura)));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(largura * escala));
      canvas.height = Math.max(1, Math.round(altura * escala));
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) throw new Error("Este navegador não conseguiu preparar a foto.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const qualidadeJpeg = [0.88, 0.82, 0.76, 0.70, 0.64][tentativa];
      comprimida = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", qualidadeJpeg));
      if (comprimida && comprimida.size > 0 && comprimida.size <= 2.4 * 1024 * 1024) break;
      largura *= 0.82;
      altura *= 0.82;
    }
    bitmap.close?.();
    if (comprimida && comprimida.size > 0) imagem = comprimida;
  } catch (erro) {
    console.warn("Não foi possível converter a foto para JPEG antes da leitura:", erro);
    // Se o iOS não conseguir decodificar HEIC, o OCR local ainda tentará abrir
    // o arquivo original e devolverá uma mensagem de falha legível se não conseguir.
  }
  if (imagem.size > 3 * 1024 * 1024) throw new Error("Imagem acima de 3 MiB. Tente fotografar o documento novamente.");
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Falha ao preparar imagem."));
    reader.readAsDataURL(imagem);
  });
  const [prefixo, data] = dataUrl.split(",");
  const mimeType = prefixo.match(/^data:([^;]+)/)?.[1] || imagem.type || file.type || "image/jpeg";
  const response = await fetch("/api/ler-nota", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mimeType, data }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Falha na leitura por IA.");
  return payload.nota || null;
}

/**
 * Devolve { nota, origem, aprendeu }. Nunca lança: sempre dá para preencher à mão.
 * origem: "pdf" | "gemini" | null
 */
export async function lerNota(file, { onEtapa } = {}) {
  if (onEtapa) aoMudarEtapa = onEtapa;
  etapa("Preparando a imagem…");
  let nota = null;
  let origem = null;

  try {
    const nome = (file.name || "").toLowerCase();
    const ehPdf = file.type === "application/pdf" || nome.endsWith(".pdf");
    const ehImagem = file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(nome) || (!file.type && !ehPdf);
    if (ehPdf) {
      const r = await lerPdf(file);
      nota = r.nota;
      origem = r.origem;
    } else if (ehImagem) {
      etapa("Analisando a imagem com Gemini — identificando dados e itens…");
      try {
        nota = await lerImagemComGemini(file);
        if (!nota) throw new Error("A IA não retornou dados para esta imagem.");
        origem = "gemini";

        // Em fotos de iPhone, o arquivo pode estar muito comprimido, com reflexo
        // ou perspectiva. Se a IA não identificar os campos essenciais (ou nenhum
        // item), faz uma segunda leitura local e conserva o resultado mais completo.
        const leituraIncompleta = qualidade(nota) < 3 || !nota.fornecedor || !(Number(nota.valor_total) > 0) || !(nota.itens || []).length;
        if (leituraIncompleta) {
          // Antes do OCR clássico, tenta novamente com contraste melhorado.
          // Isso costuma recuperar letras fracas, sombras e papel térmico no iPhone.
          etapa("Melhorando contraste e tentando outra leitura…");
          const imagemAlternativa = await gerarImagemAlternativa(file);
          if (imagemAlternativa?.size) {
            try {
              const notaAlternativa = await lerImagemComGemini(imagemAlternativa);
              if (notaAlternativa && placar(notaAlternativa) > placar(nota)) nota = notaAlternativa;
            } catch (erroAlternativa) {
              console.warn("Segunda leitura por imagem alternativa falhou:", erroAlternativa);
            }
          }
          if (qualidade(nota) < 3 || !nota.fornecedor || !(Number(nota.valor_total) > 0) || !(nota.itens || []).length) {
            etapa("Conferindo os dados com o leitor local…");
            const alternativa = await fallbackOCR(file);
            if (alternativa && placar(alternativa) > placar(nota)) {
              nota = alternativa;
              origem = "ocr";
            }
          }
        }
      } catch (erroIA) {
        if (!iaIndisponivel(erroIA)) throw erroIA;
        console.warn("Gemini indisponível; usando OCR local como contingência:", erroIA);
        etapa("Gemini indisponível. Ativando OCR local de contingência…");
        nota = await fallbackOCR(file);
        origem = nota ? "ocr" : null;
      }
    }
  } catch (e) {
    console.warn("Leitura automática falhou:", e);
  }

  if (!nota || (!nota.fornecedor && !nota.valor_total && !nota.cnpj)) return { nota: null, origem: null, aprendeu: false };
  nota.itens = (nota.itens || []).map(({ descricao, quantidade, valor_total }) => ({ descricao, quantidade, valor_total }));
  etapa("Conferindo fornecedor, CNPJ, valores e categoria…");
  const { nota: refinada, aprendeu } = await refina(nota);
  return { nota: refinada, origem, aprendeu };
}
