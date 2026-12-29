// Armazenamento local no navegador (IndexedDB): notas + arquivos escaneados.
// Nada sai do aparelho, e não existe conta nem login.
import { listarNotasNuvem, salvarNotaNuvem, obterNotaNuvem, excluirNotaNuvem, salvarArquivoNuvem, obterArquivoNuvem } from "@/lib/cloud";
import { ehMesmaCompra, naturezaDoTipo } from "@/lib/db-utils";
export { ehMesmaCompra, naturezaDoTipo } from "@/lib/db-utils";

const DB_NAME = "nota-certa";
const DB_VERSION = 1;

let dbPromise;
const open = () =>
  (dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("notas")) {
        const notas = db.createObjectStore("notas", { keyPath: "id" });
        notas.createIndex("mes", "mes");
      }
      if (!db.objectStoreNames.contains("arquivos")) db.createObjectStore("arquivos", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));

const run = async (store, mode, fn) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const result = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(result?.result ?? result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
};

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

export async function listarNotasDoMes(mes) {
  try {
    const remotas = await listarNotasNuvem(mes);
    for (const nota of remotas) await run("notas", "readwrite", (s) => s.put(nota));
    return remotas.sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
  } catch (error) {
    if (error.message?.includes("Sessão")) throw error;
    const locais = await run("notas", "readonly", (s) => s.index("mes").getAll(mes));
    return (locais || []).sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
  }
}

export async function obterNota(id) {
  try {
    const remota = await obterNotaNuvem(id);
    if (remota) { await run("notas", "readwrite", (s) => s.put(remota)); return remota; }
  } catch (error) { if (error.message?.includes("Sessão")) throw error; }
  const nota = await run("notas", "readonly", (s) => s.get(id));
  return nota || null;
}

export async function buscarDuplicada(dados) {
  const notas = await listarNotasNuvem();
  return notas.find((nota) => ehMesmaCompra(nota, dados)) || null;
}

export async function criarNota(dados) {
  const nota = { ...dados, id: uid(), criado_em: new Date().toISOString() };
  await salvarNotaNuvem(nota);
  await run("notas", "readwrite", (s) => s.put(nota));
  return nota;
}

export async function atualizarNota(id, dados) {
  const atual = await obterNota(id);
  if (!atual) throw new Error("Nota não encontrada");
  const nota = { ...atual, ...dados, id };
  await salvarNotaNuvem(nota);
  await run("notas", "readwrite", (s) => s.put(nota));
  return nota;
}

export async function excluirNota(id) {
  const nota = await obterNota(id);
  await excluirNotaNuvem(id);
  await run("notas", "readwrite", (s) => s.delete(id));
  if (nota?.arquivo_id) await run("arquivos", "readwrite", (s) => s.delete(nota.arquivo_id));
}

const LIMITE_NUVEM = 700 * 1024;

// Fotos de celular costumam passar do limite do D1: envia uma cópia JPEG reduzida.
// Devolve null quando não há como caber (ex.: PDF grande).
async function prepararParaNuvem(blob) {
  if (blob.size <= LIMITE_NUVEM) return blob;
  if (!blob.type?.startsWith("image/")) return null;
  try {
    const img = await createImageBitmap(blob);
    for (const [lado, qualidade] of [[2200, 0.85], [1800, 0.8], [1500, 0.75], [1200, 0.7], [900, 0.65]]) {
      const escala = Math.min(1, lado / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const menor = await new Promise((ok) => canvas.toBlob(ok, "image/jpeg", qualidade));
      if (menor && menor.size <= LIMITE_NUVEM) return menor;
    }
  } catch (error) {
    console.warn("Não foi possível reduzir a imagem.", error);
  }
  return null;
}

export async function salvarArquivo(file) {
  const id = uid();
  const copia = await prepararParaNuvem(file);
  const pequeno = Boolean(copia);
  let erroNuvem = null;

  // Prioriza o D1 para que uma quota cheia no IndexedDB do aparelho não
  // impeça o envio de anexos pequenos nem a sincronização entre dispositivos.
  if (pequeno) {
    try {
      await salvarArquivoNuvem({
        id,
        nome: file.name || "documento",
        tipo: copia.type || "application/octet-stream",
        dataUrl: await blobParaDataUrl(copia),
      });
    } catch (error) {
      erroNuvem = error;
    }
  }

  // O cache local é apenas uma otimização. Se o aparelho estiver sem espaço,
  // o arquivo pequeno continua disponível pelo D1.
  try {
    await run("arquivos", "readwrite", (s) =>
      s.put({ id, blob: file, nome: file.name || "documento", tipo: file.type })
    );
  } catch (error) {
    if (!pequeno || erroNuvem) {
      console.error("Falha ao guardar anexo localmente e no D1:", { local: error, nuvem: erroNuvem });
      throw new Error(
        pequeno
          ? "Não foi possível guardar o arquivo. Verifique a conexão e tente novamente."
          : "Este arquivo é grande demais para o armazenamento compartilhado atual e o aparelho está sem espaço. Use um PDF menor ou uma imagem reduzida."
      );
    }
    console.warn("Cache local indisponível; o anexo pequeno foi salvo no D1.", error);
  }

  if (!pequeno) {
    console.warn("Anexo acima de 700 KiB: será necessário armazenamento de arquivos (R2) para compartilhá-lo entre dispositivos.");
  } else if (erroNuvem) {
    // Não deixa o usuário acreditar que o anexo está compartilhado quando
    // ele foi guardado somente no cache local.
    console.error("Anexo salvo localmente, mas não foi sincronizado com o D1.", erroNuvem);
    throw new Error("O arquivo ficou guardado apenas neste aparelho porque não foi possível sincronizá-lo com o banco. Verifique a conexão e tente novamente.");
  }

  return { id, sincronizado: pequeno };
}

export async function obterArquivo(id) {
  const reg = await run("arquivos", "readonly", (s) => s.get(id));
  if (reg?.blob) return reg.blob;
  try {
    const remoto = await obterArquivoNuvem(id);
    if (remoto?.data_url) {
      const blob = await (await fetch(remoto.data_url)).blob();
      await run("arquivos", "readwrite", (s) => s.put({ id, blob, nome: remoto.nome, tipo: remoto.tipo }));
      return blob;
    }
  } catch {}
  return null;
}

// Soma de valor_total por campo (categoria, fornecedor...), como o antigo "aggregate".
export const somarPor = (notas, campo) => {
  const mapa = new Map();
  for (const n of notas) {
    const chave = n[campo] || "";
    const atual = mapa.get(chave) || { [campo]: chave, sum_valor_total: 0, count: 0 };
    atual.sum_valor_total += Number(n.valor_total) || 0;
    atual.count += 1;
    mapa.set(chave, atual);
  }
  return [...mapa.values()];
};

// ---------- backup ----------
const blobParaDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

export async function exportarBackup() {
  const notas = await run("notas", "readonly", (s) => s.getAll());
  const arquivos = await run("arquivos", "readonly", (s) => s.getAll());
  const arqs = [];
  for (const a of arquivos) arqs.push({ id: a.id, nome: a.nome, tipo: a.tipo, dataUrl: await blobParaDataUrl(a.blob) });
  return { app: "nota-certa", versao: 1, exportado_em: new Date().toISOString(), notas, arquivos: arqs };
}

export async function importarBackup(json) {
  if (json?.app !== "nota-certa") throw new Error("Arquivo de backup inválido");
  for (const a of json.arquivos || []) {
    const blob = await (await fetch(a.dataUrl)).blob();
    await run("arquivos", "readwrite", (s) => s.put({ id: a.id, blob, nome: a.nome, tipo: a.tipo }));
    const reduzido = await prepararParaNuvem(blob);
    if (reduzido) {
      await salvarArquivoNuvem({ id: a.id, nome: a.nome, tipo: reduzido.type || "application/octet-stream", dataUrl: await blobParaDataUrl(reduzido) });
    }
  }
  for (const n of json.notas || []) {
    await salvarNotaNuvem(n);
    await run("notas", "readwrite", (s) => s.put(n));
  }
  return (json.notas || []).length;
}


// Migra a base já existente do aparelho para o D1 sem apagar o IndexedDB.
// Arquivos grandes permanecem locais; notas e seus campos são sincronizados.
export async function sincronizarNotasLocais() {
  const jaMigrado = localStorage.getItem("nota-certa-migrado-d1-v1") === "1";
  const locais = jaMigrado ? [] : await run("notas", "readonly", (s) => s.getAll());
  const remotasAntes = await listarNotasNuvem();
  const idsRemotos = new Set(remotasAntes.map((nota) => nota.id));
  for (const nota of locais || []) {
    if (idsRemotos.has(nota.id)) continue;
    const copia = { ...nota };
    if (nota.arquivo_id) {
      const arq = await run("arquivos", "readonly", (s) => s.get(nota.arquivo_id));
      const reduzido = arq?.blob ? await prepararParaNuvem(arq.blob) : null;
      if (reduzido) {
        await salvarArquivoNuvem({ id: arq.id, nome: arq.nome, tipo: reduzido.type, dataUrl: await blobParaDataUrl(reduzido) });
      }
    }
    await salvarNotaNuvem(copia);
  }
  const remotas = await listarNotasNuvem();
  for (const nota of remotas) await run("notas", "readwrite", (s) => s.put(nota));
  localStorage.setItem("nota-certa-migrado-d1-v1", "1");
  return { migradas: (locais || []).length, total: remotas.length };
}

// ---------- histórico: aprende com o que você já corrigiu ----------
const semAcentoLower = (s) =>
  String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Última nota do mesmo CNPJ (ou mesmo nome de fornecedor): reaproveita nome, categoria e tipo já ajustados por você. */
export async function buscarHistorico({ cnpj, fornecedor }) {
  let todas;
  try { todas = await listarNotasNuvem(); }
  catch { todas = await run("notas", "readonly", (s) => s.getAll()); }
  const recentes = (todas || []).sort((a, b) => String(b.criado_em || "").localeCompare(String(a.criado_em || "")));
  const digitos = String(cnpj || "").replace(/\D/g, "");
  const nome = semAcentoLower(fornecedor);
  const achada =
    (digitos && recentes.find((n) => String(n.cnpj || "").replace(/\D/g, "") === digitos)) ||
    (nome.length >= 4 && recentes.find((n) => semAcentoLower(n.fornecedor) === nome));
  return achada ? { fornecedor: achada.fornecedor, categoria: achada.categoria, tipo: achada.tipo, cnpj: achada.cnpj } : null;
}

