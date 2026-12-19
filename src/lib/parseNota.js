// Interpreta o texto cru do OCR de notas/cupons/recibos/faturas brasileiros, sem IA.
// Tudo aqui é função pura (sem DOM), então dá para testar em Node.

const semAcento = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const norm = (s) => semAcento(s).toLowerCase();

// ---------- números ----------
const RE_DINHEIRO = /(?<![\d.,])\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)(?!\s*%)|(?<![\d.,])\d+[.,]\d{2}(?!\d)(?!\s*%)/g;

export const paraNumero = (txt) => {
  let s = String(txt).replace(/[^\d.,]/g, "");
  if (!s) return 0;
  const ultimaVirg = s.lastIndexOf(",");
  const ultimoPonto = s.lastIndexOf(".");
  if (ultimaVirg > ultimoPonto) s = s.replace(/\./g, "").replace(",", ".");
  else if (ultimoPonto > ultimaVirg) s = s.replace(/,/g, "");
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

const valoresDaLinha = (linha) => [...linha.matchAll(RE_DINHEIRO)].map((m) => paraNumero(m[0]));

// OCR troca letras por dígitos em trechos numéricos (O→0, l/I→1, S→5, B→8)
const corrigeDigitos = (s) => s.replace(/[Oo]/g, "0").replace(/[lI|]/g, "1").replace(/S/g, "5").replace(/B/g, "8");

// ---------- CNPJ ----------
export function cnpjValido(cnpj) {
  const d = cnpj.replace(/\D/g, "");
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = (base) => {
    let soma = 0;
    let peso = base.length - 7;
    for (const c of base) {
      soma += Number(c) * peso--;
      if (peso < 2) peso = 9;
    }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(d.slice(0, 12)) === Number(d[12]) && dv(d.slice(0, 13)) === Number(d[13]);
}

export const formataCnpj = (d) => d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

// CNPJ do emitente vem na chave de acesso (posições 6..20), mesmo quando só o começo da chave foi lido
function cnpjDaChave(texto) {
  const ch = achaChave(texto);
  if (ch && cnpjValido(ch.slice(6, 20))) return ch.slice(6, 20);
  for (const m of texto.matchAll(/(?:[\dOolIBS]{4}[ \t.]){5,}[\dOolIBS]{1,4}/g)) {
    const d = corrigeDigitos(m[0]).replace(/\D/g, "");
    if (d.length >= 20 && cnpjValido(d.slice(6, 20))) return d.slice(6, 20);
  }
  return "";
}

// Um caractere (ou dois) lido errado: testa os dígitos e só aceita se sobrar exatamente um CNPJ válido
function cnpjConsertado(bruto) {
  const base = corrigeDigitos(bruto).replace(/[^\dA-Za-z]/g, "");
  if (base.length !== 14) return "";
  const pos = [...base].map((c, i) => (/\d/.test(c) ? -1 : i)).filter((i) => i >= 0);
  if (!pos.length || pos.length > 2) return "";
  const achados = [];
  const tenta = (arr, k) => {
    if (k === pos.length) {
      const c = arr.join("");
      if (cnpjValido(c)) achados.push(c);
      return;
    }
    for (let d = 0; d <= 9; d++) {
      arr[pos[k]] = String(d);
      tenta(arr, k + 1);
    }
  };
  tenta([...base], 0);
  return achados.length === 1 ? achados[0] : "";
}

function achaCnpj(texto, ignorar = []) {
  const cnpjChave = cnpjDaChave(texto);
  if (cnpjChave && !ignorar.includes(cnpjChave)) return cnpjChave;
  // em DANFE, o 1º CNPJ é do emitente; o do destinatário vem depois
  const corte = texto.search(/destinat[aá]rio|remetente/i);
  const regiao = corte > 0 ? texto.slice(0, corte) : texto;
  const D = "[\\dOolIBS]";
  const formatado = new RegExp(`(?<!\\d)${D}{2}\\s?[.,]\\s?${D}{3}\\s?[.,]\\s?${D}{3}\\s?[/\\\\|]\\s?${D}{4}\\s?[-–.]\\s?${D}{2}(?!\\d)`, "g");
  const solto = new RegExp(`(?<!\\d)${D}{2}\\s?[.,]?\\s?${D}{3}\\s?[.,]?\\s?${D}{3}\\s?[/\\\\|]?\\s?${D}{4}\\s?[-–.]?\\s?${D}{2}(?!\\d)`, "g");
  // CNPJ/CPF do cliente (consumidor, pagador, destinatário) não é o do fornecedor
  const doCliente = (m) => /consumidor|cliente|pagador|sacado|destinat|cpf\.{2}/.test(norm(regiao.slice(Math.max(0, regiao.lastIndexOf("\n", m.index)), m.index)));
  const lista = (re) => [...regiao.matchAll(re)].filter((m) => !doCliente(m)).map((m) => corrigeDigitos(m[0]).replace(/\D/g, "")).filter((d) => d.length === 14 && !ignorar.includes(d));
  const comPontuacao = lista(formatado);
  const sem = lista(solto);
  // chave de acesso de 44 dígitos: o CNPJ do emitente está nas posições 6..20
  const chave = achaChave(texto);
  const daChave = chave ? [chave.slice(6, 20)] : [];
  // preferência: com pontuação e dígitos verificadores válidos; depois qualquer válido; por fim o 1º com pontuação (OCR pode ter errado 1 dígito)
  const valido = comPontuacao.find(cnpjValido) || [...sem, ...daChave].find(cnpjValido);
  if (valido) return valido;
  // 1 ou 2 caracteres lidos errados (T2.592.761/0001-E9): tenta consertar pelos dígitos verificadores
  const tolerante = /(?<![\dA-Za-z])[\dA-Za-z]{2}\s?[.,]\s?[\dA-Za-z]{3}\s?[.,]\s?[\dA-Za-z]{3}\s?[/\\|]\s?[\dA-Za-z]{4}\s?[-–.]\s?[\dA-Za-z]{2}(?![\dA-Za-z])/g;
  for (const m of regiao.matchAll(tolerante)) {
    if (doCliente(m)) continue;
    const c = cnpjConsertado(m[0].replace(/\s/g, ""));
    if (c && !ignorar.includes(c)) return c;
  }
  return comPontuacao[0] || "";
}

function achaChave(texto) {
  for (const m of texto.matchAll(/(?:[\dOolIBS]{4}[\s.]?){10}[\dOolIBS]{4}/g)) {
    const d = corrigeDigitos(m[0]).replace(/\D/g, "");
    if (d.length === 44) return d;
  }
  // rótulo "CHAVE" + 44 caracteres onde o OCR errou 1 ou 2 (ex.: 8 virou R): só vale se o trecho do CNPJ e do AAMM estiver íntegro
  for (const m of texto.matchAll(/chave[^\n\d]{0,25}((?:[\dA-Za-z]\s?){44})/gi)) {
    const bruto = m[1].replace(/\s/g, "");
    const d = corrigeDigitos(bruto);
    if (/^\d{20}/.test(d)) return d.replace(/\D/g, "0");
  }
  return "";
}

// ---------- data ----------
const dataValida = (y, m, d) => {
  const dt = new Date(y, m - 1, d);
  const ano = new Date().getFullYear();
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d && y >= ano - 6 && y <= ano + 1;
};

function achaData(texto, linhas) {
  const candidatos = [];
  const empurra = (linha, prioridade) => {
    for (const m of linha.matchAll(/(?<!\d)(\d{2})\s?[/.-]\s?(\d{2})\s?[/.-]\s?(\d{4}|\d{2})(?!\d)/g)) {
      const d = Number(m[1]);
      const mo = Number(m[2]);
      const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      if (dataValida(y, mo, d)) candidatos.push({ iso: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`, prioridade });
    }
    const MESES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
    for (const m of norm(linha).matchAll(/(?<!\d)(\d{1,2})\s*(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s*(?:de\s+|\/|-)?\s*(\d{4}|\d{2})(?!\d)/g)) {
      const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      const mo = MESES[m[2]];
      const d = Number(m[1]);
      if (dataValida(y, mo, d)) candidatos.push({ iso: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`, prioridade });
    }
    for (const m of linha.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) {
      if (dataValida(Number(m[1]), Number(m[2]), Number(m[3]))) candidatos.push({ iso: m[0], prioridade });
    }
  };
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    const n = norm(l);
    if (/emiss|data\s*(de)?\s*(emis|compra|venda|pagamento|transac|operac)|emitid|data\/hora|realizado em/.test(n)) {
      empurra(l, 3);
      if (linhas[i + 1]) empurra(linhas[i + 1], 3); // rótulo em cima, valor embaixo (DANFE)
    }
    else if (/vencimento|venc\./.test(n)) empurra(l, 0); // vencimento não é a data da compra
    else if (/^data\s*:|data\s*:/.test(n)) empurra(l, 2); // "DATA: 17/12/2026" em comprovantes
    else empurra(l, 1);
  }
  const bons = candidatos.filter((c) => c.prioridade > 0).sort((a, b) => b.prioridade - a.prioridade);
  if (bons.length) return bons[0].iso;
  // só mês/ano pela chave de acesso (AAMM)
  const chave = achaChave(texto);
  if (chave) {
    const aa = Number(chave.slice(2, 4));
    const mm = Number(chave.slice(4, 6));
    if (mm >= 1 && mm <= 12) return `${2000 + aa}-${String(mm).padStart(2, "0")}-01`;
  }
  return candidatos[0]?.iso || "";
}

// Vencimento de boleto/duplicata/fatura (o 1º que aparecer com data válida)
function achaVencimento(linhas) {
  for (let i = 0; i < linhas.length; i++) {
    if (!/vencimento|venc\./.test(norm(linhas[i]))) continue;
    for (const l of [linhas[i], linhas[i + 1] || ""]) {
      const m = l.match(/(?<!\d)(\d{2})\s?[/.-]\s?(\d{2})\s?[/.-]\s?(\d{4})(?!\d)/);
      if (m && dataValida(Number(m[3]), Number(m[2]), Number(m[1]))) return `${m[3]}-${m[2]}-${m[1]}`;
    }
  }
  return "";
}

// ---------- total ----------
const LINHA_TOTAL = /(total\s*(do\s*)?(pedido|conta|documento|servicos?|compra)|valor\s*(liquido|cobrado|da\s*nota|do\s*pagamento|pago|da\s*transacao|da\s*compra|da\s*fatura|a\s*recolher|dos\s*servicos)|^valor\b|^pagamento\b|importancia\s*de|quantia\s*de|\(=\)\s*valor|valor\s*total|total\s*(r\$|geral|a\s*pagar|da\s*nota|do\s*cupom|nota|liquido|final|pago)|valor\s*a\s*pagar|a\s*pagar|vl\.?\s*total|total\s*:|valor\s*do\s*documento|valor\s*cobrado|^total\b)/;
const FORTE = /total\s*(do\s*)?(pedido|conta|documento|servicos?|compra)|valor\s*(liquido|cobrado|da\s*nota|da\s*transacao|da\s*compra|da\s*fatura|dos\s*servicos)|importancia\s*de|quantia\s*de|valor\s*total|a\s*pagar|total\s*geral|total\s*r\$|total\s*da\s*nota|total\s*do\s*cupom|total\s*liquido/;
const LINHA_NAO_TOTAL = /(sub\s*total|subtotal|desconto|descont|acrescimo|troco|tribut|imposto|qtd|quant|itens|icms|pis|cofins|frete|seguro|recebido|dinheiro|entrada|unit|aliquota|base\s*de\s*calc)/;

// DANFE: o rótulo "VALOR TOTAL DA NOTA" é a última coluna da linha de rótulos e o valor fica na linha de baixo.
// A linha de rótulos também tem FRETE/SEGURO/DESCONTO, por isso a busca genérica a descartaria.
function totalDanfe(linhas) {
  const ln = linhas.map(norm);
  for (let i = ln.length - 1; i >= 0; i--) {
    if (!/valor\s*total\s*d?a?\s*nota/.test(ln[i])) continue;
    const mesma = valoresDaLinha(linhas[i]);
    if (mesma.length) return mesma[mesma.length - 1];
    for (const prox of [linhas[i + 1], linhas[i + 2]]) {
      const v = prox ? valoresDaLinha(prox) : [];
      if (v.length) return v[v.length - 1];
    }
  }
  return 0;
}

const ehChave = (l) => /(?:\d{4}\s){5,}\d{4}/.test(l.replace(/[^\d\s]/g, " "));

// Conta de água/luz/gás (código de barras de arrecadação, 48 dígitos começando com 8): o valor está dentro do código
function valorConcessionaria(linhas) {
  for (const l of linhas) {
    const d = corrigeDigitos(l).replace(/\D/g, "");
    if (d.length !== 48 || d[0] !== "8" || !"67".includes(d[2])) continue;
    const sem = [0, 12, 24, 36].map((i) => d.slice(i, i + 11)).join("");
    return Number(sem.slice(4, 15)) / 100;
  }
  return 0;
}

// Linha digitável de boleto bancário (47 dígitos): fator de vencimento + valor nos 14 últimos
function valorLinhaDigitavel(linhas) {
  for (const l of linhas) {
    const m = corrigeDigitos(l).match(/(\d{5})[.\s]?(\d{5})\s+(\d{5})[.\s]?(\d{6})\s+(\d{5})[.\s]?(\d{6})\s+(\d)\s+(\d{14})(?!\d)/);
    if (m) {
      const v = Number(m[8].slice(4)) / 100;
      if (v > 0) return v;
    }
  }
  return 0;
}

function achaTotal(linhas, itens) {
  const ln = linhas.map(norm);
  let achado = totalDanfe(linhas);
  if (achado) return achado;
  achado = valorLinhaDigitavel(linhas);
  if (achado) return achado;
  for (let i = ln.length - 1; i >= 0; i--) {
    const l = ln[i];
    if (!LINHA_TOTAL.test(l) || /sub\s*total|tribut|aproximad|desconto|troco|valor\s*pago|forma\s*(de\s*)?pag/.test(l)) continue;
    if (LINHA_NAO_TOTAL.test(l) && !FORTE.test(l)) continue;
    let vals = valoresDaLinha(linhas[i]);
    if (!vals.length && linhas[i + 1]) vals = valoresDaLinha(linhas[i + 1]); // valor na linha de baixo
    if (vals.length) {
      achado = vals[vals.length - 1];
      break;
    }
  }
  // confere com a soma dos itens: se a soma bater com outro valor da nota, confia mais nela
  const soma = Math.round(itens.reduce((s, i) => s + (i.valor_total || 0), 0) * 100) / 100;
  if (!achado) {
    // dinheiro: total = valor pago - troco (útil quando o OCR perde a linha do total)
    const iT = ln.findIndex((l) => /\btroco\b/.test(l));
    const troco = iT >= 0 ? valoresDaLinha(linhas[iT]).pop() || 0 : 0;
    if (troco > 0) {
      const iP = ln.findIndex((l) => /(dinheiro|valor\s*pago)/.test(l));
      const pago = iP >= 0 ? Math.max(0, ...valoresDaLinha(linhas[iP]), ...(valoresDaLinha(linhas[iP + 1] || "").length && iP + 1 !== iT ? valoresDaLinha(linhas[iP + 1]) : [])) : 0;
      if (pago > troco) achado = Math.round((pago - troco) * 100) / 100;
    }
  }
  if (!achado) {
    // formas de pagamento costumam repetir o total
    for (let i = ln.length - 1; i >= 0; i--) {
      if (/(cartao|credito|debito|pix|boleto|dinheiro|forma\s*de\s*pagamento|valor\s*pago)/.test(ln[i]) && !/troco/.test(ln[i])) {
        const v = valoresDaLinha(linhas[i]);
        if (v.length) {
          achado = Math.max(...v);
          break;
        }
      }
    }
  }
  if (!achado) {
    // linha digitável de boleto (47 dígitos): os 10 últimos são o valor em centavos
    const dig = linhas.filter((l) => !ehChave(l) && /\d{5}[.\s]\d{5}/.test(l)).map((l) => l.replace(/\D/g, "")).find((d) => d.length === 47);
    if (dig) achado = Number(dig.slice(-10)) / 100;
  }
  if (!achado) {
    const v = valorConcessionaria(linhas);
    if (v > 0) achado = v;
  }
  if (!achado && soma > 0) achado = soma;
  if (!achado) {
    const todos = linhas.filter((l) => !/tribut|icms|pis|cofins/.test(norm(l)) && !ehChave(l) && !/\d{15,}/.test(l.replace(/\s/g, ""))).flatMap(valoresDaLinha).filter((v) => v < 10_000_000);
    if (todos.length) achado = Math.max(...todos);
  }
  return achado;
}

// ---------- itens ----------
const PARAR_ITENS = /(valor\s*total|total\s*r\$|qtd\.?\s*total|quantidade\s*total|total\s*de\s*itens|subtotal|sub\s*total|forma\s*de\s*pag|valor\s*pago|troco|total\s*a\s*pagar|^\W*\(?[a-z]?o?tal\s*a\s*pagar|^\W*i?tens\s*:?\s*\d{1,3}\W*$|^\W*total\W*\d)/;
const INICIO_ITENS = /(descri[cç][aã]o|codigo|c[oó]d\.?|item\s+.*(descri|produto)|produto)/i;
const NAO_ITEM = /(cnpj|cpf|inscri|insc\.|\bie\b|danfe|nfc|nf-e|consumidor|chave|protocolo|serie|s[eé]rie|tribut|icms|total|troco|dinheiro|cart[aã]o|desconto|pagamento|www\.|http|tel[\s.:]|fone|endere|rua |av\.|avenida|bairro|cep|operador|caixa|cupom|via do|obrigad|volte|consulte|autoriza|emiss|recebi|recebemos|quantia|referente|importancia|reais\b|valor|\biss\b|retid|liquido|vencimento|referencia|consumo|beneficiario|instalacao|classe|servico\s*\d+\s*%|taxa de servico|gorjeta|\bpix\b|fonte|\btrib\b|ibpt|\bfed\b|\best\b)/i;

function acentua(txt) {
  return txt.replace(/\s+/g, " ").trim();
}

const TOKEN_FINAL = /^(\d+(?:[.,]\d+)?|un|uni|und|unid|kg|g|l|lt|pc|pct|cx|x|\*|r\$)$/i;

function parseLinhaQxP(original) {
  const m = original.match(/^(.*?)\s*(\d+(?:[.,]\d+)?)[^\n\dxX]{0,5}[xX]\s*(\d+[.,]\d{2})\s*=?\s*(\d[\d.,]*)?/) || original.match(/^(.*?[A-Za-zÀ-ú])\s+(\d{1,3})[^\n\d]{1,8}(\d+[.,]\d{2})\s*=\s*(\d[\d.,]*)?/);
  if (!m) return null;
  const q = Number.parseFloat(m[2].replace(",", "."));
  const u = paraNumero(m[3]);
  if (!(q > 0 && u > 0)) return null;
  const calc = Math.round(q * u * 100) / 100;
  const lido = m[4] ? paraNumero(m[4]) : 0;
  const desc = acentua(m[1].replace(/[|_~=]+/g, " "));
  if (!/[A-Za-zÀ-ú]{3,}/.test(desc) || /[\][{}|]/.test(desc)) return null;
  return { descricao: desc.slice(0, 140), quantidade: q, valor_total: lido && Math.abs(lido - calc) < 0.06 ? lido : calc, _quebra: true };
}

function parseLinhaItem(linha) {
  let original = linha.trim();
  if (!NAO_ITEM.test(semAcento(original)) && valoresDaLinha(original).length <= 1) {
    const qxp = parseLinhaQxP(original);
    if (qxp) return qxp;
  }
  if (!RE_DINHEIRO.test(original)) original = original.replace(/\s+(\d{1,3})\s(\d{2})\W{0,3}$/, "  $1,$2");
  RE_DINHEIRO.lastIndex = 0;
  const valores = valoresDaLinha(original);
  if (!valores.length) return null;
  if (NAO_ITEM.test(semAcento(original))) return null;

  const total = valores[valores.length - 1];
  const unitario = valores.length >= 2 ? valores[valores.length - 2] : 0;
  const lider = original.match(/^\s*(\d{1,3})\s*[xX]\s+\S/); // "2x Pizza 45,00"

  // quantidade = total / unitário quando bate (aceita fracionado, ex.: 1,250 kg)
  let quantidade = 1;
  const explicita = original.match(/(\d+(?:[.,]\d{1,3})?)\s*(?:un|uni|und|unid|kg|g|l|lt|pc|pct|cx)?\s*[xX*]\s*(\d+[.,]\d{2,3})(?!\d)/i);
  const qExp = explicita ? Number.parseFloat(explicita[1].replace(",", ".")) : 0;
  const uExp = explicita ? Number.parseFloat(explicita[2].replace(",", ".")) : 0; // "1 UNI X 29,900": 3 casas
  if (qExp > 0 && uExp > 0 && Math.abs(qExp * uExp - total) < 0.1) {
    quantidade = qExp;
  } else if (unitario > 0 && qExp > 0 && Math.abs(qExp * unitario - total) < 0.1) {
    quantidade = qExp;
  } else if (unitario > 0) {
    const q = total / unitario;
    if (q >= 0.001 && q < 10000 && Math.abs(q * unitario - total) < 0.06) quantidade = Math.round(q * 1000) / 1000;
  } else if (lider) {
    quantidade = Number(lider[1]);
  } else {
    const qtd = original.match(/(\d+(?:[.,]\d{1,3})?)\s*(un|uni|und|unid|kg|pc|pct|cx)\b/i);
    if (qtd) {
      const q = Number.parseFloat(qtd[1].replace(",", "."));
      if (q > 0 && q < 10000) quantidade = q;
    }
  }

  // descrição: tira os valores em dinheiro e os números/unidades das pontas
  let corpo = original;
  for (const m of [...original.matchAll(RE_DINHEIRO)].reverse()) corpo = corpo.slice(0, m.index) + " " + corpo.slice(m.index + m[0].length);
  const tokens = acentua(corpo.replace(/[|_~]+/g, " ")).split(" ").filter((t) => /[A-Za-zÀ-ú0-9]/.test(t)); // some pontilhados "......"
  while (tokens.length && (/^\d+$/.test(tokens[0]) || /\d{6,}/.test(tokens[0]) || (tokens[0].length <= 4 && /\d/.test(tokens[0])))) tokens.shift(); // nº do item, código de barras e lixo do OCR
  while (tokens.length && TOKEN_FINAL.test(tokens[tokens.length - 1])) tokens.pop();
  const desc = tokens.join(" ");
  if (!/[A-Za-zÀ-ú]{3,}/.test(desc)) return { soloNumeros: true, quantidade, valor_total: total };
  if ((desc.match(/[A-Za-zÀ-ú]/g) || []).length / desc.length < 0.65 || !/[A-Za-zÀ-ú]{4,}/.test(desc) || /[\][{}|]/.test(desc)) return null; // lixo de OCR ("A] ND BITIOSO4")
  return { descricao: desc.slice(0, 140), quantidade, valor_total: total };
}

const NCM = /\d{4}\.\d{2}\.\d{2}/;

// Linha da tabela de produtos da DANFE: "001 DESCRIÇÃO  NCM CST CFOP UN QTD V.UNIT V.TOTAL BC ICMS ..."
function parseLinhaDanfe(linha) {
  const m = linha.match(NCM);
  if (!m) return null;
  const antes = linha.slice(0, m.index).replace(/[|_~—–]+/g, " ");
  const depois = linha.slice(m.index + m[0].length).replace(/[\d.,]+\s*%/g, " ");
  const tokens = acentua(antes).split(" ").filter(Boolean);
  while (tokens.length && (/^\d+$/.test(tokens[0]) || /\d{6,}/.test(tokens[0]) || (tokens[0].length <= 4 && /\d/.test(tokens[0])))) tokens.shift();
  const desc = tokens.join(" ");
  if (!/[A-Za-zÀ-ú]{3,}/.test(desc)) return null;
  const vals = valoresDaLinha(depois);
  let quantidade = 1;
  let total = 0;
  for (let i = 0; i + 1 < vals.length; i++) {
    const unit = vals[i];
    const tot = vals[i + 1];
    if (unit > 0 && tot >= unit) {
      const q = tot / unit;
      if (Math.abs(q * unit - tot) < 0.06 && q < 10000) {
        quantidade = Math.round(q * 1000) / 1000;
        total = tot;
        break;
      }
    }
  }
  // OCR sem vírgulas ("2 4500) 9000"): quantidade pequena + unitário em centavos => total = qtd × unitário
  if (!total) {
    const toks = depois.split(/\s+/).map((x) => x.replace(/^[^\dA-Za-z]+|[^\d]+$/g, "")).filter(Boolean);
    const i0 = toks.findIndex((x, k) => /^\d{1,3}$/.test(x) && /^\d{3,6}$/.test(toks[k + 1] || "") && !/^[0-9]{4}$/.test(x));
    if (i0 >= 0) {
      const q = Number(toks[i0]);
      const u = Number(toks[i0 + 1]) / 100;
      if (q > 0 && u > 0) {
        quantidade = q;
        total = Math.round(q * u * 100) / 100;
      }
    }
  }
  // o OCR às vezes perde a vírgula ("4500)" = 45,00): guarda como pista do unitário
  let pista = 0;
  if (!total) {
    const t = depois.split(/\s+/).find((x) => /^\d{3,6}[)\]|]$/.test(x)); // com lixo no fim; CST/CFOP (0102, 5102) não contam
    if (t) pista = Number(t.replace(/\D/g, "")) / 100;
  }
  return { descricao: desc.slice(0, 140), quantidade, valor_total: total, _unit: pista };
}

function achaItensDanfe(linhas) {
  const ini = linhas.findIndex((l) => /dados dos produtos/i.test(semAcento(l)));
  if (ini < 0) return null;
  let fim = linhas.findIndex((l, i) => i > ini && /dados adicionais|calculo do issqn|informacoes complementares/i.test(semAcento(l)));
  if (fim < 0) fim = linhas.length;
  const itens = [];
  for (const l of linhas.slice(ini + 1, fim)) {
    const r = parseLinhaDanfe(l);
    if (r) itens.push(r);
  }
  if (!itens.length) return null;
  // um único item sem valor lido: deduz pelo "valor total dos produtos"
  const semValor = itens.filter((i) => !i.valor_total);
  if (semValor.length === 1) {
    const idx = linhas.findIndex((l) => /valor total dos produtos/i.test(semAcento(l)));
    const doc = idx >= 0 ? valoresDaLinha(linhas[idx + 1] || "").pop() || valoresDaLinha(linhas[idx]).pop() : 0;
    const soma = itens.reduce((t, i) => t + i.valor_total, 0);
    if (doc && doc > soma) {
      semValor[0].valor_total = Math.round((doc - soma) * 100) / 100;
      semValor[0].deduzido = true; // quantidade e unitário não foram lidos
      const u = semValor[0]._unit;
      if (u > 0) {
        const q = semValor[0].valor_total / u;
        if (q >= 1 && Math.abs(q - Math.round(q)) < 0.01) semValor[0].quantidade = Math.round(q);
      }
    }
  }
  return itens.filter((i) => i.valor_total > 0).map(({ _unit, ...resto }) => resto);
}

function achaItensConta(linhas) {
  const ini = linhas.findIndex((l) => /^descri[cç][aã]o\W+valor/i.test(l.trim()));
  if (ini < 0) return null;
  const itens = [];
  for (const l of linhas.slice(ini + 1)) {
    if (/valor\s*aproximado|reten[cç]|tribut|^\W*total/i.test(semAcento(l))) break;
    const m = l.trim().match(/^([A-ZÀ-Ú][A-ZÀ-Ú ]{2,30}?)\s*[/|:]?\s+(\d{1,3}(?:\.\d{3})*,\d{2})(?!\d)/);
    if (!m || /^(consumo|comercial|residencial|industrial|publica)/i.test(semAcento(m[1]).trim())) continue;
    itens.push({ descricao: tituloCase(m[1].trim()), quantidade: 1, valor_total: paraNumero(m[2]) });
  }
  return itens.length ? itens : null;
}

function achaItens(linhas) {
  const danfe = achaItensDanfe(linhas);
  if (danfe) return danfe.slice(0, 80);
  const conta = achaItensConta(linhas);
  if (conta) return conta;
  if (/\b(nosso\s*n[uú]mero|linha\s*digit[aá]vel|ag[eê]ncia\s*\/\s*c[oó]digo)/i.test(semAcento(linhas.join(" "))) && /pagador|sacado/i.test(linhas.join(" "))) return []; // boleto bancário
  // delimita a região dos itens: depois do cabeçalho de colunas e antes do total
  let ini = linhas.findIndex((l) => INICIO_ITENS.test(l) && /(desc|prod)/i.test(semAcento(l)) && !/cnpj/i.test(l));
  ini = ini >= 0 ? ini + 1 : 0;
  let fim = linhas.length;
  for (let i = ini; i < linhas.length; i++) {
    if (PARAR_ITENS.test(norm(linhas[i]))) {
      fim = i;
      break;
    }
  }
  const regiao = linhas.slice(ini, fim);
  const itens = [];
  let anterior = null; // descrição sem valor, esperando a linha "2 UN x 5,00 10,00"
  for (const l of regiao) {
    const r = parseLinhaItem(l);
    if (!r && itens.length && itens[itens.length - 1]._quebra && !RE_DINHEIRO.test(l) && l.length < 40 && /^[A-Za-z0-9À-ú/,.\- ]{2,}$/.test(l) && !NAO_ITEM.test(semAcento(l)) && itens[itens.length - 1].descricao.split(" ").length < 8) {
      RE_DINHEIRO.lastIndex = 0;
      itens[itens.length - 1].descricao += " " + acentua(l); // descrição que quebrou em duas linhas
      continue;
    }
    RE_DINHEIRO.lastIndex = 0;
    if (!r) {
      anterior = /[A-Za-zÀ-ú]{4,}/.test(l) && !NAO_ITEM.test(semAcento(l)) && l.length < 60 ? acentua(l) : null;
      continue;
    }
    if (r.soloNumeros) {
      if (anterior) {
        const toks = anterior.split(" ");
        while (toks.length > 1 && (/^\d+$/.test(toks[0]) || /\d{6,}/.test(toks[0]) || (toks[0].length <= 4 && /\d/.test(toks[0])))) toks.shift();
        itens.push({ descricao: toks.join(" ").slice(0, 140), quantidade: r.quantidade, valor_total: r.valor_total });
      }
      anterior = null;
      continue;
    }
    itens.push(r);
    anterior = null;
  }
  return itens.filter((i) => i.valor_total > 0 && i.valor_total < 1_000_000).map(({ _quebra, ...resto }) => resto).slice(0, 80);
}

// ---------- fornecedor ----------
const SUFIXO_EMPRESA = /\b(ltda|eireli|s\/?a|epp|me|mei|cia|comercio|comercial|distribuidora|atacad|supermerc|mercado|mercadinho|padaria|restaurante|acougue|hortifruti|loja|casa|center|empresa|industria|servicos|posto|farmacia|drogaria|panificadora|pescados|bebidas|frios|embalagens)\b/i;
const NAO_NOME = /(anterior|\batual\b|leitura|medido|matricula|inscricao|avisos|vencimento|cnpj|cpf|inscri|\bie\b|danfe|nfc-?e|nf-?e|documento\s*auxiliar|cupom|extrato|consumidor|fiscal|chave|\brua(?:\b|d[aeo]s?\b)|av\.|avenida|rodovia|bairro|cep\b|tel[\s.:]|fone|www\.|http|@|via\s*do|serie|n[º°o]\s*\d|data|emiss|recibo|fatura|boleto|recebi|recebemos|quantia|referente|importancia|reais\b|r\$|obrigad|volte|agradec|sempre|bem-?vindo|comanda|mesa\b)/i;

const SIGLAS = new Set(["S/S", "S.A", "LTDA", "ME", "MEI", "EPP", "SA", "S/A", "EIRELI", "CIA", "II", "III", "IV", "BR", "CD"]);
const MINUSCULAS = new Set(["de", "da", "do", "das", "dos", "e", "em"]);

export function tituloCase(txt) {
  const letras = txt.replace(/[^A-Za-zÀ-ú]/g, "");
  const maiusc = letras.replace(/[^A-ZÀ-Ú]/g, "").length;
  if (!letras.length || maiusc / letras.length < 0.7) return txt; // já está em caixa mista
  return txt
    .toLowerCase()
    .split(/\s+/)
    .map((p, i) => {
      if (SIGLAS.has(p.toUpperCase())) return p.toUpperCase();
      if (i > 0 && MINUSCULAS.has(p)) return p;
      return p.charAt(0).toUpperCase() + p.slice(1);
    })
    .join(" ");
}

const limpaNome = (s) =>
  acentua(
    s
      .replace(/^\s*(?:[^A-Za-zÀ-ú0-9]+|[a-zéÉ](?=\s+[A-ZÀ-Ú]{2,}))\s*/, "") // "o SOLUCOES..." / "= LOJA" / "É MERCADO"
      .replace(/^\s*(nome(\s*fantasia)?|raz[aã]o\s*social|benefici[aá]rio|favorecido|recebedor|prestador|emitente)\s*[:\-]\s*/i, "")
      .replace(/(cnpj|cpf)[:\s]*[\d./\-\sOo]+/gi, "")
      .replace(/[^A-Za-zÀ-ú0-9&'.\-/ ]/g, " ")
      .replace(/\s[-–.]\s*$/, "")
      .replace(/\.+$/, ""),
  );

const ROTULO_FORNECEDOR = /^(?:nome\s*\/?\s*)?(razao\s*social|nome\s*fantasia|beneficiario|cedente|prestador(?:\s*de\s*servicos?)?|emitente|estabelecimento|favorecido|recebedor|empresa|loja)\b\s*[:\-]?\s*(.*)$/i;

function fornecedorPorRotulo(base) {
  for (let i = 0; i < base.length; i++) {
    const m = semAcento(base[i]).match(ROTULO_FORNECEDOR);
    if (!m) continue;
    // pega o texto original (com acentos) depois do rótulo
    const resto = base[i].slice(base[i].length - m[2].length).trim();
    for (const cand of [resto, base[i + 1] || ""]) {
      const limpa = limpaNome(cand.split(/\s*\|\s*|\s{3,}/)[0]);
      if ((limpa.match(/[A-Za-zÀ-ú]/g) || []).length >= 4 && !/\d{6,}/.test(limpa) && !NAO_NOME.test(semAcento(limpa))) return tituloCase(limpa).slice(0, 120);
    }
  }
  return "";
}

function fornecedorPorBloco(linhas) {
  for (let i = 0; i < linhas.length - 1; i++) {
    if (!/identifica[cç][aã]o\s*do\s*estabelecimento/i.test(semAcento(linhas[i]))) continue;
    const limpa = limpaNome(linhas[i + 1].replace(/^[\s\d./-]+/, ""));
    if ((limpa.match(/[A-Za-zÀ-ú]/g) || []).length >= 4) return tituloCase(limpa).slice(0, 120);
  }
  return "";
}

function fornecedorAntesDoCnpj(linhas) {
  for (const l of linhas) {
    const m = l.match(/(?:^|\s)([A-ZÀ-Ú]{3,}(?:\s[A-ZÀ-Ú]{2,}){0,3})\s*[-–—:]\s*CNPJ\b/);
    if (m && !/\b(rua|av|avenida|pagador|sacado|cliente)\b/i.test(m[1]) && /[A-Za-zÀ-ú]{3,}/.test(m[1])) return tituloCase(limpaNome(m[1])).slice(0, 120);
  }
  return "";
}

const CONCESSIONARIAS = ["cagepa", "energisa", "neoenergia", "compesa", "sabesp", "copasa", "embasa", "caern", "cemig", "enel", "equatorial", "copel", "celpe", "coelba", "cpfl", "ultragaz", "liquigas", "supergasbras"];

function achaFornecedor(linhas, tipo = "") {
  const achado = achaFornecedorBase(linhas, tipo);
  const nTudo = linhas.map(norm).join("\n");
  const conc = CONCESSIONARIAS.find((c) => new RegExp(`\\b${c}\\b`).test(nTudo));
  if (conc && !norm(achado).includes(conc)) return conc.charAt(0).toUpperCase() + conc.slice(1);
  return achado;
}

function achaFornecedorBase(linhas, tipo = "") {
  // DANFE: tudo depois de "DESTINATÁRIO" é o cliente (você), não o fornecedor
  const corte = linhas.findIndex((l, i) => i >= 3 && /^\s*(destinat[aá]rio|remetente|tomador|pagador|sacado)/i.test(semAcento(l)));
  const base = corte > 0 ? linhas.slice(0, corte) : linhas;
  const rotulado = fornecedorPorBloco(base) || fornecedorPorRotulo(base) || fornecedorAntesDoCnpj(linhas);
  if (rotulado) return rotulado;
  const rodape = tipo === "recibo" || tipo === "fatura" ? linhas.slice(-4) : [];
  const topo = [...base.slice(0, 12), ...rodape];
  // textos de colunas diferentes vêm na mesma linha do OCR: avalia cada pedaço
  const candidatos = topo.flatMap((l, i) => l.split(/\s*\|\s*|\s{3,}/).map((seg) => ({ seg: seg.trim().replace(/\s+(?:documento\s+auxiliar|nota\s+fiscal\s+eletr[oô]nica|danfe)\b.*$/i, ""), i })));
  const pontuado = candidatos
    .map(({ seg, i }) => {
      const limpa = limpaNome(seg);
      const letras = (limpa.match(/[A-Za-zÀ-ú]/g) || []).length;
      const vizinhas = norm(base.slice(i + 1, i + 4).join(" "));
      if (/inscri[a-z]*\s*:|matricula|unidade consumidora|instalacao/.test(vizinhas) && /agua|energia|esgoto|saneamento|kwh|consumo|leitura/.test(norm(base.join(" ")))) return { limpa, pontos: -99 };
      if (letras < 4 || NAO_NOME.test(semAcento(seg).replace(/cnpj[:\s\d./-]*/i, ""))) return { limpa, pontos: -99 };
      if (/\d{5,}/.test(limpa)) return { limpa, pontos: -50 };
      if (!/[A-ZÀ-Ú]/.test(limpa)) return { limpa, pontos: -99 }; // tudo minúsculo: lixo do OCR
      const palavras = limpa.split(" ");
      if (palavras.length >= 4 && palavras.filter((w) => w.length <= 2).length / palavras.length > 0.4 && !palavras.some((w) => w.length >= 6)) return { limpa, pontos: -99 };
      let pontos = i < 12 ? 10 - i : 8; // mais perto do topo, melhor (rodapé de recibo vale 8)
      if (SUFIXO_EMPRESA.test(semAcento(limpa))) pontos += 6;
      if (limpa === limpa.toUpperCase()) pontos += 2;
      if (letras / limpa.length > 0.75) pontos += 1;
      return { limpa, pontos };
    })
    .filter((x) => x.pontos > -10)
    .sort((a, b) => b.pontos - a.pontos);
  return pontuado[0] ? tituloCase(pontuado[0].limpa).slice(0, 120) : "";
}

// ---------- tipo ----------
function achaTipo(texto) {
  const n = norm(texto).replace(/\s+/g, " ");
  if (/nfc-?e|documento auxiliar da nota fiscal (de )?consumidor|cupom fiscal|sat-?cf-?e|\bsat\b.*cupom|extrato n/.test(n)) return "cupom_fiscal";
  if (/boleto|linha digitavel|vencimento|\bfatura\b|conta de (luz|agua|energia|gas|telefone)|saneamento|consumo de (agua|energia)|leitura anterior|pague com pix|qualidade da agua|historico de consumo|nota de debito|codigo de barras.*\d{5}\.\d{5}/.test(n)) return "fatura";
  if (/cupom nao fiscal|comanda|pedido n|mesa \d|comprovante de (pix|transferencia|deposito)|\bpix\b.*(enviado|realizado)|transferencia (realizada|enviada)/.test(n)) return "recibo";
  if (/comprovante de (pagamento|venda|transacao)|via do cliente|transacao autorizada|venda aprovada/.test(n)) return "recibo";
  if (/danfe|nf-?e\b|nota fiscal (eletronica|de servico)|nfs-?e/.test(n)) return "nota_fiscal";
  if (/recibo|recebi\b|recebemos/.test(n)) return "recibo";
  return "nota_fiscal";
}


// ---------- forma de pagamento ----------
/** "credito" | "debito" | "pix" | "dinheiro" | "boleto" | "" (não achou). */
export function achaPagamento(textoBruto, tipo = "") {
  const linhas = String(textoBruto || "")
    .split("\n")
    .map((l) => norm(l).replace(/\s+/g, " ").trim())
    // ignora trechos que citam "crédito/débito" sem ser forma de pagamento
    .filter((l) => l && !/credito fiscal|credito de icms|nota de debito|debito automatico|imposto|tribut|icms|legislacao/.test(l));
  const todo = linhas.join("\n");

  if (tipo === "fatura" || /boleto|linha digitavel|codigo de barras/.test(todo)) {
    if (!/cartao|credito|debito/.test(todo)) return "boleto";
  }
  // começa a olhar a partir do bloco "forma de pagamento", quando existe
  const ini = linhas.findIndex((l) => /forma\s*(de)?\s*pag|pagamento|valor pago/.test(l));
  const regiao = (ini >= 0 ? linhas.slice(ini) : linhas).join("\n");
  const acha = (re) => regiao.search(re);

  const pos = {
    credito: acha(/\b(cartao\s*(de)?\s*credito|credito(\s*(a vista|parcelado|visa|master\w*|elo))?|cred|mastercard credito|visa credito)\b/),
    debito: acha(/\b(cartao\s*(de)?\s*debito|debito(\s*(a vista|visa|master\w*|elo))?|deb|maestro|visa electron)\b/),
    pix: acha(/\bpix\b/),
    dinheiro: acha(/\bdinheiro\b/),
  };
  const achados = Object.entries(pos).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]);
  if (achados.length) return achados[0][0];
  if (/\bcartao\b/.test(regiao)) return "credito"; // "cartão" sem dizer qual: o mais comum; o app deixa corrigir
  if (/boleto/.test(todo)) return "boleto";
  return "";
}

// ---------- categoria (palavras-chave) ----------
const PALAVRAS = {
  carnes: ["carne", "bife", "frango", "picanha", "linguica", "costela", "bovin", "suin", "coxa", "sobrecoxa", "alcatra", "patinho", "acem", "contrafile", "file mignon", "fraldinha", "maminha", "cupim", "bacon", "hamburguer", "salsicha", "calabresa", "acougue", "peito de", "moida", "peru", "pernil", "lombo", "carne seca", "charque"],
  pescados: ["peixe", "tilapia", "salmao", "camarao", "bacalhau", "atum", "sardinha", "lula", "polvo", "pescado", "marisco", "caranguejo", "siri", "merluza", "pescada", "filet de peixe"],
  hortifruti: ["tomate", "cebola", "alface", "batata", "cenoura", "banana", "laranja", "limao", "abacate", "melancia", "couve", "pimentao", "alho", "hortifruti", "verdura", "legume", "fruta", "manga", "mamao", "abobrinha", "coentro", "cheiro verde", "salsa", "cebolinha", "rucula", "repolho", "pepino", "beterraba", "abobora", "mandioca", "macaxeira", "uva", "morango", "abacaxi", "maracuja", "goiaba", "inhame", "chuchu", "quiabo", "jilo", "feira"],
  laticinios: ["leite", "queijo", "mussarela", "muss", "manteiga", "requeijao", "iogurte", "creme de leite", "presunto", "mortadela", "nata", "ricota", "parmesao", "frios", "coalho", "cream cheese", "margarina", "laticinio", "lactea", "catupiry"],
  padaria: ["pao", "paes", "farinha", "fermento", "bolo", "confeit", "chocolate", "trigo", "biscoito", "padaria", "panificadora", "massa de pastel", "croissant", "brioche", "granulado", "leite condensado", "cacau", "doce de leite", "recheio"],
  mercearia: ["arroz", "feijao", "macarrao", "oleo", "azeite", "sal ", "molho", "extrato de tomate", "milho", "ervilha", "tempero", "vinagre", "farofa", "cafe", "acucar", "lentilha", "grao", "mercearia", "enlatad", "maionese", "ketchup", "mostarda", "colorau", "pimenta", "fuba", "tapioca", "cuscuz", "aveia", "sardinha em lata", "atacadista", "atacado", "sachê"],
  congelados: ["congelad", "sorvete", "polpa", "nuggets", "empanado", "pizza", "lasanha", "pao de queijo", "hamburguer congelado", "gelo"],
  bebidas: ["cerveja", "vinho", "refrigerante", "coca", "guarana", "suco", "agua mineral", "vodka", "whisky", "cachaca", "energetico", "heineken", "skol", "brahma", "antarctica", "amstel", "budweiser", "espumante", "gin", "tonica", "h2o", "fanta", "sprite", "pepsi", "bebida", "distribuidora de bebidas", "chopp", "barril", "licor", "agua com gas", "agua sem gas", "kuat", "schweppes"],
  insumos: ["insumo", "ingrediente"],
  embalagens: ["descartavel", "embalagem", "sacola", "saco ", "pote", "marmita", "marmitex", "copo descart", "guardanapo", "filme pvc", "papel aluminio", "bobina", "tampa", "canudo", "quentinha", "isopor", "etiqueta", "papel manteiga", "bandeja", "talher descart", "papelaria"],
  limpeza: ["detergente", "sabao", "desinfetante", "agua sanitaria", "alvejante", "esponja", "limpador", "sanitiz", "papel higienico", "papel toalha", "multiuso", "cloro", "luva", "limpeza", "vassoura", "rodo", "pano de chao", "saneante", "lava", "amaciante", "higiene", "alcool"],
  utensilios: ["panela", "frigideira", "faca", "prato", "talher", "tabua", "utensilio", "assadeira", "travessa", "colher", "garfo", "peneira", "caneca", "taca", "jarra", "forma ", "espatula", "concha", "pegador", "fogao", "liquidificador", "batedeira", "geladeira", "freezer", "micro-ondas", "equipamento", "inox"],
  uniformes: ["uniforme", "avental", "touca", "bota", "epi", "camisa", "dolma", "calca", "jaleco", "bone", "sapato de seguranca", "luva termica"],
  manutencao: ["manutencao", "reparo", "conserto", "assistencia tecnica", "eletrica", "hidraulica", "ferragem", "tinta", "parafuso", "lampada", "tubo", "cabo", "material de construcao", "refrigeracao", "ar condicionado", "encanador", "eletricista", "pintura", "pecas", "madeireira"],
  utilidades: ["energia", "cemig", "enel", "neoenergia", "energisa", "equatorial", "copel", "celpe", "coelba", "cpfl", "light", "saneamento", "cagepa", "compesa", "sabesp", "copasa", "embasa", "caern", "gas ", "botijao", "ultragaz", "liquigas", "supergasbras", "nacional gas", "internet", "vivo", "claro", "tim ", "telefone", "agua e esgoto", "consumo de agua", "kwh", "fornecimento de"],
  aluguel: ["aluguel", "locacao", "condominio", "iptu", "imobiliaria", "locador"],
  servicos: ["servico", "dedetiz", "contabil", "contador", "seguranca", "prestacao", "dedetizadora", "consultoria", "honorario", "lavanderia", "monitoramento", "controle de pragas"],
  transporte: ["frete", "combustivel", "gasolina", "diesel", "etanol", "posto", "entrega", "motoboy", "pedagio", "transportadora", "uber", "logistica", "estacionamento"],
  marketing: ["anuncio", "impresso", "grafica", "banner", "panfleto", "ifood", "delivery", "meta ads", "google ads", "publicidade", "propaganda", "cardapio", "adesivo", "midia", "instagram", "agencia"],
  tecnologia: ["mouse", "teclado", "hdmi", "monitor", "pendrive", "roteador", "webcam", "usb", "software", "sistema", "maquininha", "licenca", "hospedagem", "computador", "notebook", "impressora", "toner", "cielo", "stone", "pagseguro", "getnet", "rede ", "tablet", "informatica", "celular", "tecnologia", "pos "],
  taxas: ["imposto", "taxa", "alvara", "darf", "tributo", "multa", "licenca sanitaria", "inss", "fgts", "simples nacional", "gps", "iss ", "das ", "prefeitura", "receita federal", "vigilancia sanitaria"],
};

const PALAVRAS_NORM = Object.fromEntries(Object.entries(PALAVRAS).map(([c, ps]) => [c, ps.map((p) => norm(p))]));

const contaOcorrencias = (texto, palavra) => {
  // palavra no início de uma palavra do texto (tolera plural/derivados), sem pegar o meio de outra
  const esc = palavra.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^|[^a-z])${esc}`, "g");
  return (texto.match(re) || []).length;
};

export function detectaCategoria({ fornecedor = "", itens = [], texto = "", tipo = "" }) {
  const nForn = norm(fornecedor);
  const nItens = itens.map((i) => norm(i.descricao)).join(" | ");
  const nTexto = norm(texto);
  const pontos = {};
  for (const [cat, palavras] of Object.entries(PALAVRAS_NORM)) {
    let p = 0;
    for (const palavra of palavras) {
      p += contaOcorrencias(nItens, palavra) * 3;
      p += contaOcorrencias(nForn, palavra) * 4;
      // no texto inteiro só conta 1x por palavra, para não inflar com cabeçalhos
      if (contaOcorrencias(nTexto, palavra) > 0) p += 1;
    }
    pontos[cat] = p;
  }
  const ranque = Object.entries(pontos).filter(([, p]) => p > 0).sort((a, b) => b[1] - a[1]);
  const ehMercado = /(supermerc|mercado|mercadinho|atacad|atacarejo|assai|atacadao|makro|carrefour|big bompreco|extra|hiper|sams club|frutaria|mercearia)/.test(nForn);
  if (!ranque.length) return ehMercado ? "insumos" : tipo === "fatura" ? "utilidades" : "outros";
  const [melhor, p1] = ranque[0];
  const total = ranque.reduce((s, [, p]) => s + p, 0);
  // supermercado com itens de vários grupos: não dá para cravar uma categoria
  if (ehMercado && p1 / total < 0.5) return "insumos";
  return melhor;
}

// ---------- principal ----------
export function interpretarTexto(textoBruto, { ignorarCnpjs = [] } = {}) {
  const texto = String(textoBruto || "")
    .replace(/\r/g, "")
    .replace(/(\d)[ \t]+([.,])(\d{2})(?!\d)/g, "$1$2$3")
    .replace(/(\d)([.,])[ \t]+(\d{2})(?!\d)/g, "$1$2$3");
  const linhas = texto.split("\n").map((l) => l.trim()).filter((l) => l.length > 1);

  const cnpj = achaCnpj(texto, ignorarCnpjs);
  const itens = achaItens(linhas);
  const valor_total = achaTotal(linhas, itens);
  const data = achaData(texto, linhas);
  const tipo = achaTipo(texto);
  const fornecedor = achaFornecedor(linhas, tipo);
  const semBoilerplate = linhas.filter((l) => !/imposto|tribut|icms|\bipi\b|simples nacional|credito fiscal|legislacao|natureza da|fonte:/i.test(semAcento(l))).join("\n");
  const categoria = detectaCategoria({ fornecedor, itens, texto: semBoilerplate, tipo });
  const forma_pagamento = achaPagamento(texto, tipo);
  // comprovante/cupom pago na hora (cartão, Pix, dinheiro) já nasce como "pago"; boleto/fatura nasce "não pago"
  const status_pagamento = ["credito", "debito", "pix", "dinheiro"].includes(forma_pagamento) && tipo !== "fatura" ? "pago" : "nao_pago";

  const venc = achaVencimento(linhas);
  return {
    ...(venc ? { observacoes: `Vencimento: ${venc.slice(8)}/${venc.slice(5, 7)}/${venc.slice(0, 4)}` } : {}),
    fornecedor,
    cnpj: cnpj ? formataCnpj(cnpj) : "",
    data,
    valor_total,
    tipo,
    categoria,
    forma_pagamento,
    status_pagamento,
    itens,
  };
}

const PALAVRAS_NOTA = /\b(total|valor|cnpj|descricao|quantidade|qtd|qtde|data|emissao|consumidor|nota|fiscal|pagamento|pagar|itens|codigo|unit|produto|cliente|operador|documento|troco|dinheiro|pix|cartao|credito|debito|vencimento|fatura|subtotal|desconto|endereco|pedido|chave|acesso|protocolo)\b/g;
/** Quanto o texto do OCR parece uma nota de verdade (palavras de nota + valores). Foto girada gera texto sem sentido e nota baixa. */
export const pontuaTexto = (texto) => 5 * (norm(texto).match(PALAVRAS_NOTA) || []).length + (String(texto).match(/\d+,\d{2}(?!\d)/g) || []).length;

// quantos campos importantes foram achados (0 a 4): decide se vale tentar outra variante da imagem
export const qualidade = (nota) => (nota.fornecedor ? 1 : 0) + (nota.valor_total > 0 ? 1 : 0) + (nota.data ? 1 : 0) + (nota.cnpj ? 1 : 0);
