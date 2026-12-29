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
  const w = fonte.naturalWidth || fonte.width;
  const h = fonte.naturalHeight || fonte.height;
  // limite por lado e por total de pixels (iOS estoura canvas acima de ~16 MP); recibo é alto e estreito, então não dá para encolher demais
  const k = Math.min(1, 4200 / Math.max(w, h), Math.sqrt(12_000_000 / (w * h)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  canvas.getContext("2d").drawImage(fonte, 0, 0, canvas.width, canvas.height);
  fonte.close?.();
  liberar();
  return canvas;
}

function desenha(bmp, alvoCurto) {
  // A escala sai do lado CURTO: um recibo fotografado em pé tem ~1/3 da foto de largura, e reduzir pelo lado maior
  // (como antes) deixava o texto com poucos pixels de altura. Fotos pequenas (WhatsApp, 648×1152) sobem até 3×.
  const maior = Math.max(bmp.width, bmp.height);
  const menor = Math.min(bmp.width, bmp.height);
  let escala = Math.min(3, Math.max(0.25, alvoCurto / menor));
  escala = Math.min(escala, 4200 / maior, Math.sqrt(9_000_000 / (bmp.width * bmp.height)));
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
  const canvas = desenha(bmp, 2400);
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
  // Aquece o mesmo worker usado na leitura principal, sem criar um segundo
  // motor Tesseract desnecessário antes de cada escaneamento.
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
  // PDF escaneado (só imagem): desenha a primeira página e passa no OCR
  const pagina = await pdf.getPage(1);
  const vista = pagina.getViewport({ scale: 2.5 });
  const canvas = document.createElement("canvas");
  canvas.width = vista.width;
  canvas.height = vista.height;
  await pagina.render({ canvasContext: canvas.getContext("2d"), viewport: vista }).promise;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  // PDFs escaneados seguem o mesmo caminho avançado das fotos; a leitura
  // clássica fica como contingência se o parser avançado não encontrar dados.
  try {
    const avancada = await lerNotaLocal(blob, () => {});
    if (avancada?.nota && qualidade(avancada.nota) >= 1) {
      return { nota: avancada.nota, origem: "ocr" };
    }
  } catch (erroAvancado) {
    console.warn("OCR avançado do PDF não disponível:", erroAvancado);
  }
  const r = await ocrImagem(blob);
  return { nota: r.nota, origem: "ocr" };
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


async function lerImagemComGemini(file) {
  let imagem = file;
  try {
    const bitmap = await createImageBitmap(file);
    const escala = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * escala));
    canvas.height = Math.max(1, Math.round(bitmap.height * escala));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const comprimida = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.84));
    if (comprimida && comprimida.size > 0) imagem = comprimida;
  } catch {}
  if (imagem.size > 3 * 1024 * 1024) throw new Error("Imagem acima de 3 MiB. Reduza a foto e tente novamente.");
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
 * origem: "pdf" | "ocr" | null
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
      etapa("Enviando a foto para a leitura inteligente do Gemini…");
      let notaIA = null;
      try {
        notaIA = await lerImagemComGemini(file);
      } catch (erroIA) {
        console.warn("Leitura Gemini indisponível; usando OCR local:", erroIA);
      }

      const iaSuficiente = notaIA?.fornecedor && Number(notaIA.valor_total) > 0;
      if (iaSuficiente) {
        nota = notaIA;
        origem = "gemini";
      } else {
        // A leitura avançada passa a ser a principal: avalia orientação, corrige
        // inclinação/iluminação e compara várias versões da mesma imagem.
        etapa("Analisando a orientação e a qualidade da imagem…");
        let avancada = null;
        try {
          avancada = await lerNotaLocal(file, (progresso) => {
            const p = Math.max(0, Math.min(1, Number(progresso) || 0));
            const percentual = Math.round(p * 100);
            const mensagem = p < 0.34
              ? "Avaliando a orientação do documento…"
              : p < 0.4
                ? "Corrigindo inclinação e iluminação…"
                : "Reconhecendo e conferindo os dados…";
            etapa(`${mensagem} ${percentual}%`);
          });
        } catch (erroAvancado) {
          console.warn("A leitura avançada não ficou disponível:", erroAvancado);
        }
  
        nota = avancada?.nota || null;
        origem = "ocr";
        const precisaConferir =
          !nota ||
          qualidade(nota) < 3 ||
          !nota.fornecedor ||
          !nota.valor_total ||
          (nota.itens?.length === 0 && /produto|descri[cç]/i.test(avancada?.texto || ""));
  
        // O caminho clássico permanece como segunda opinião para imagens difíceis.
        if (precisaConferir) {
          try {
            etapa("Executando uma leitura alternativa para conferir os campos…");
            const alternativa = await ocrImagem(file);
            if (alternativa?.nota) {
              if (!nota || placar(alternativa.nota) > placar(nota)) {
                nota = alternativa.nota;
              } else {
                // Completa apenas lacunas; nunca troca um dado já reconhecido por
                // outro valor sem evidência superior.
                nota = {
                  ...nota,
                  fornecedor: nota.fornecedor || alternativa.nota.fornecedor,
                  cnpj: nota.cnpj || alternativa.nota.cnpj,
                  data: nota.data || alternativa.nota.data,
                  valor_total: nota.valor_total || alternativa.nota.valor_total,
                  categoria: !nota.categoria || nota.categoria === "outros" ? alternativa.nota.categoria : nota.categoria,
                  tipo: nota.tipo || alternativa.nota.tipo,
                  itens: nota.itens?.length ? nota.itens : alternativa.nota.itens || [],
                };
              }
            }
          } catch (erroAlternativo) {
            console.warn("A leitura alternativa não ficou disponível:", erroAlternativo);
          }
        }
        if (notaIA) {
          nota = {
            ...nota,
            fornecedor: nota?.fornecedor || notaIA.fornecedor,
            cnpj: nota?.cnpj || notaIA.cnpj,
            data: nota?.data || notaIA.data,
            valor_total: nota?.valor_total || notaIA.valor_total,
            categoria: !nota?.categoria || nota.categoria === "outros" ? notaIA.categoria : nota.categoria,
            tipo: nota?.tipo || notaIA.tipo,
            forma_pagamento: nota?.forma_pagamento || notaIA.forma_pagamento,
            itens: nota?.itens?.length ? nota.itens : notaIA.itens || [],
            observacoes: nota?.observacoes || notaIA.observacoes,
          };
          origem = "gemini+ocr";
        }
      }
    }
  } catch (e) {
    console.warn("Leitura automática falhou:", e);
  }

  if (!nota || (!nota.fornecedor && !nota.valor_total && !nota.cnpj)) return { nota: null, origem: null, aprendeu: false };
  nota.itens = (nota.itens || []).map(({ descricao, quantidade, valor_total }) => ({ descricao, quantidade, valor_total }));
  etapa("Conferindo fornecedor e categoria…");
  const { nota: refinada, aprendeu } = await refina(nota);
  return { nota: refinada, origem, aprendeu };
}
