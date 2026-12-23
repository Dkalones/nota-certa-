// Preparo da foto para o Tesseract, só com processamento clássico (sem IA).
export const LADO_ORIENTACAO = 1300;
const LADO_LEITURA = 2600;

const novo = (w, h) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
const ctx2d = (c) => c.getContext("2d", { willReadFrequently: true });

export async function abrirImagem(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      return await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Não foi possível abrir a imagem."));
        img.src = url;
      });
    } finally {
      // A imagem já foi decodificada quando a Promise resolve.
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
  }
}

/** Desenha a imagem com o lado maior em `lado`, girada em graus. */
export function desenhar(img, { lado, rotacao = 0 }) {
  const escala = Math.min(2, lado / Math.max(img.width || img.naturalWidth, img.height || img.naturalHeight));
  const w = (img.width || img.naturalWidth) * escala;
  const h = (img.height || img.naturalHeight) * escala;
  const rad = (rotacao * Math.PI) / 180;
  const s = Math.abs(Math.sin(rad));
  const co = Math.abs(Math.cos(rad));
  const c = novo(w * co + h * s, w * s + h * co);
  const x = ctx2d(c);
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = "high";
  x.translate(c.width / 2, c.height / 2);
  x.rotate(rad);
  x.drawImage(img, -w / 2, -h / 2, w, h);
  return c;
}

export function copiar(c) {
  const d = novo(c.width, c.height);
  ctx2d(d).drawImage(c, 0, 0);
  return d;
}

const lerCinza = (c) => {
  const { data } = ctx2d(c).getImageData(0, 0, c.width, c.height);
  const g = new Uint8ClampedArray(c.width * c.height);
  for (let i = 0; i < g.length; i += 1) g[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return g;
};

const gravarCinza = (c, g) => {
  const x = ctx2d(c);
  const img = x.createImageData(c.width, c.height);
  for (let i = 0; i < g.length; i += 1) {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = g[i];
    img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c;
};

const otsu = (g) => {
  const h = new Array(256).fill(0);
  let soma = 0;
  for (const v of g) { h[v] += 1; soma += v; }
  let n = 0, parcial = 0, melhor = -1, limiar = 127;
  for (let t = 0; t < 256; t += 1) {
    n += h[t]; parcial += t * h[t];
    if (!n || n === g.length) continue;
    const dif = parcial / n - (soma - parcial) / (g.length - n);
    const v = n * (g.length - n) * dif * dif;
    if (v > melhor) { melhor = v; limiar = t; }
  }
  return limiar;
};

function acharPapel(c) {
  const e = 300 / Math.max(c.width, c.height);
  const p = novo(c.width * e, c.height * e);
  ctx2d(p).drawImage(c, 0, 0, p.width, p.height);
  const g = lerCinza(p), t = otsu(g), w = p.width, h = p.height;
  const visto = new Uint8Array(g.length);
  let maior = null;
  for (let i = 0; i < g.length; i += 1) {
    if (visto[i] || g[i] <= t) continue;
    const pilha = [i]; visto[i] = 1;
    const r = { n: 0, x0: w, y0: h, x1: 0, y1: 0 };
    while (pilha.length) {
      const k = pilha.pop(), x = k % w, y = (k - x) / w;
      r.n += 1; r.x0 = Math.min(r.x0, x); r.x1 = Math.max(r.x1, x); r.y0 = Math.min(r.y0, y); r.y1 = Math.max(r.y1, y);
      for (const v of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) {
        if (v >= 0 && v < g.length && !visto[v] && g[v] > t) { visto[v] = 1; pilha.push(v); }
      }
    }
    if (!maior || r.n > maior.n) maior = r;
  }
  if (!maior || maior.n < g.length * 0.15) return null;
  const m = 6, x0 = Math.max(0, maior.x0 - m) / e, y0 = Math.max(0, maior.y0 - m) / e;
  const x1 = Math.min(w, maior.x1 + 1 + m) / e, y1 = Math.min(h, maior.y1 + 1 + m) / e;
  return { x: x0, y: y0, w: Math.min(c.width, x1) - x0, h: Math.min(c.height, y1) - y0 };
}

function medirInclinacao(c) {
  const e = Math.min(1, 700 / Math.max(c.width, c.height));
  const p = novo(c.width * e, c.height * e);
  ctx2d(p).drawImage(c, 0, 0, p.width, p.height);
  const bin = lerCinza(binarizarAdaptativo(p)), claro = lerCinza(p), limiar = otsu(claro);
  const pts = [];
  for (let y = Math.floor(p.height * 0.12); y < p.height * 0.88; y += 1) {
    for (let x = Math.floor(p.width * 0.12); x < p.width * 0.88; x += 1) {
      const k = y * p.width + x;
      if ((claro[k - 5] > limiar || claro[k + 5] > limiar) && !bin[k]) pts.push(x, y);
    }
  }
  let melhor = 0, nota = -1;
  for (let a = -10; a <= 10; a += 0.5) {
    const t = Math.tan((a * Math.PI) / 180), linhas = new Float64Array(p.height * 2);
    for (let i = 0; i < pts.length; i += 2) {
      const y = Math.round(pts[i + 1] - pts[i] * t + p.height / 2);
      if (y >= 0 && y < linhas.length) linhas[y] += 1;
    }
    let s = 0;
    for (let i = 1; i < linhas.length; i += 1) s += (linhas[i] - linhas[i - 1]) ** 2;
    if (s > nota) { nota = s; melhor = a; }
  }
  return melhor;
}

function aplainarLuz(c) {
  const g = lerCinza(c), w = c.width, h = c.height, b = 24;
  const bw = Math.ceil(w / b), bh = Math.ceil(h / b), fundo = new Float32Array(bw * bh);
  for (let j = 0; j < bh; j += 1) for (let i = 0; i < bw; i += 1) {
    const hist = new Array(256).fill(0); let n = 0;
    for (let y = j * b; y < Math.min(h, (j + 1) * b); y += 1) for (let x = i * b; x < Math.min(w, (i + 1) * b); x += 1) { hist[g[y * w + x]] += 1; n += 1; }
    let v = 255, soma = 0;
    for (; v > 0; v -= 1) { soma += hist[v]; if (soma >= n * 0.1) break; }
    fundo[j * bw + i] = v;
  }
  const suave = fundo.map((_, k) => {
    const x = k % bw, y = (k - x) / bw; let s = 0, n = 0;
    for (let j = Math.max(0, y - 2); j <= Math.min(bh - 1, y + 2); j += 1) for (let i = Math.max(0, x - 2); i <= Math.min(bw - 1, x + 2); i += 1) { s += fundo[j * bw + i]; n += 1; }
    return s / n;
  });
  const saida = new Uint8ClampedArray(g.length);
  for (let y = 0; y < h; y += 1) {
    const fy = Math.min(bh - 1, Math.max(0, y / b - 0.5)), j = Math.floor(fy), j2 = Math.min(bh - 1, j + 1);
    for (let x = 0; x < w; x += 1) {
      const fx = Math.min(bw - 1, Math.max(0, x / b - 0.5)), i = Math.floor(fx), i2 = Math.min(bw - 1, i + 1);
      const cima = suave[j * bw + i] + (suave[j * bw + i2] - suave[j * bw + i]) * (fx - i);
      const baixo = suave[j2 * bw + i] + (suave[j2 * bw + i2] - suave[j2 * bw + i]) * (fx - i);
      const f = Math.max(40, cima + (baixo - cima) * (fy - j));
      saida[y * w + x] = 255 * Math.min(1, Math.max(0, (g[y * w + x] / f - 0.35) / 0.63)) ** 1.8;
    }
  }
  return gravarCinza(c, saida);
}

export function prepararParaLeitura(img, rotacao = 0, lado = LADO_LEITURA) {
  const inteira = desenhar(img, { lado: Math.max(img.width || img.naturalWidth, img.height || img.naturalHeight), rotacao });
  const r = acharPapel(inteira) || { x: 0, y: 0, w: inteira.width, h: inteira.height };
  const e = Math.min(2, lado / Math.max(r.w, r.h)), corte = novo(r.w * e, r.h * e), x = ctx2d(corte);
  x.imageSmoothingQuality = "high";
  x.drawImage(inteira, r.x, r.y, r.w, r.h, 0, 0, corte.width, corte.height);
  const angulo = medirInclinacao(corte);
  const reta = angulo ? desenhar(corte, { lado: Math.max(corte.width, corte.height), rotacao: -angulo }) : corte;
  return aplainarLuz(reta);
}

export function binarizarAdaptativo(c, k = 0.2) {
  const g = lerCinza(c), w = c.width, h = c.height, W = w + 1;
  const s = new Float64Array(W * (h + 1)), q = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let a = 0, b = 0;
    for (let x = 0; x < w; x += 1) {
      const v = g[y * w + x]; a += v; b += v * v;
      s[(y + 1) * W + x + 1] = s[y * W + x + 1] + a;
      q[(y + 1) * W + x + 1] = q[y * W + x + 1] + b;
    }
  }
  const r = Math.max(8, Math.round(Math.max(w, h) / 120)), saida = new Uint8ClampedArray(g.length);
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), n = (x1 - x0) * (y1 - y0);
      const area = (t) => t[y1 * W + x1] - t[y0 * W + x1] - t[y1 * W + x0] + t[y0 * W + x0];
      const media = area(s) / n, desvio = Math.sqrt(Math.max(0, area(q) / n - media * media));
      saida[y * w + x] = g[y * w + x] > media * (1 + k * (desvio / 128 - 1)) ? 255 : 0;
    }
  }
  return gravarCinza(c, saida);
}

export function limparRuido(c) {
  const g = lerCinza(c), w = c.width, h = c.height, saida = g.slice();
  for (let y = 1; y < h - 1; y += 1) for (let x = 1; x < w - 1; x += 1) {
    const k = y * w + x; if (g[k]) continue;
    let n = 0;
    for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) if (!g[k + d]) n += 1;
    if (n <= 1) saida[k] = 255;
  }
  return gravarCinza(c, saida);
}