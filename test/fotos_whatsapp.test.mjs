// Fotos reais (test/amostras/whatsapp). Duas camadas:
//  1) "limpo": transcrição do que está impresso na nota (o que o OCR devolve numa foto boa)
//  2) "ruidoso": texto cru que o tesseract devolveu de verdade nas fotos (test/ocr_real), com erros de leitura
import fs from "fs";
import { interpretarTexto } from "../src/lib/parseNota.js";

let falhas = 0;
const confere = (nome, cond, extra = "") => { if (!cond) { falhas++; console.log("FALHOU:", nome, extra); } };
const soma = (r) => Math.round(r.itens.reduce((t, i) => t + i.valor_total, 0) * 100) / 100;

// ---- limpo ----
const armazem = interpretarTexto(`ARMAZEM 212 CAFE
AV EPITACIO PESSOA, 05, CENTRO
ARARUNA - PB
CNPJ: 66.884.717/0001-51 - IE: 165685492
FONE: (84) 98189-5363
NAO E DOCUMENTO FISCAL
COD DESCRICAO QTD UN VL UNIT R$ VL ITEM R$
7891091011623 CAFE SAO BRAZ EXPORT 250G
1 UNI X 29,900 29,90
372 CAFE COADO
2 UNI X 5,000 10,00
7891091011623 CAFE SAO BRAZ EXPORT 250G
1 UNI X 29,900 29,90
SUBTOTAL R$ 69,80
TOTAL R$ 69,80
PIX
PV:0000003045- Cli:3-AO CONSUMIDOR
RG/IE:ISENTO
58233-000-ARARUNA-PB
Operador:MICHELLE
laranjinha itau
ARMAZEM CAFE CNPJ: 66.884.717/0001-51
TOTAL: R$ 69,80
PIX
16/12/2026 - 12H54`);
confere("armazem total", armazem.valor_total === 69.8);
confere("armazem cnpj", armazem.cnpj === "66.884.717/0001-51");
confere("armazem data", armazem.data === "2026-12-16", armazem.data);
confere("armazem 3 itens", armazem.itens.length === 3 && soma(armazem) === 69.8, JSON.stringify(armazem.itens));
confere("armazem qtd café coado = 2", armazem.itens.find((i) => /coado/i.test(i.descricao))?.quantidade === 2);
confere("armazem pix pago", armazem.forma_pagamento === "pix" && armazem.status_pagamento === "pago");
confere("armazem fornecedor", /armazem/i.test(armazem.fornecedor), armazem.fornecedor);

const frig = (data, itens, total) => `FRIGORIFICO SAO JOSE
CNPJ: 12.592.761/0001-69 IE: 161747515
**** NAO E VALIDO COMO DOCUMENTO FISCAL ****
PEDIDO:10178070 CLIENTE:502-VANESSA GURGEL DATA:${data}
ENDERECO:RUA MANOEL MARTINS TEIXEIRA , 175 - CENTRO ARARUNA/PB
OPERADOR:keise/CAIXA-1
CODIGO DESCRICAO QTDE VALOR TOTAL
${itens}
ITENS 4
TOTAL ${total}
TOTAL A PAGAR ${total}
FORMAS DE PAGAMENTO
PRAZO ${total}
ATENCAO
Pedido recebido e enviado para FATURAMENTO, a emissao da NFe deve ser feita obrigatoriamente no modulo RETAGUARDA.
EngePDV 1.0.0.753 | ${data} 14:35:08`;
const f1 = interpretarTexto(frig("10/12/2026", `000479 MARGARINA PRIMOR 500G 1,000 6,99 6,99
000479 MARGARINA PRIMOR 500G 1,000 6,99 6,99
002555 QUEIJO COALHO CAICO 0,450 46,65 20,99
000127 QUEIJO PAI E FILHO MAN 0,518 49,00 25,28`, "60,26"));
confere("frig1 cnpj", f1.cnpj === "12.592.761/0001-69");
confere("frig1 itens e soma", f1.itens.length === 4 && soma(f1) === 60.25, JSON.stringify(f1.itens));
confere("frig1 não é fatura (FATURAMENTO)", f1.tipo !== "fatura", f1.tipo);
confere("frig1 data", f1.data === "2026-12-10");
confere("frig1 queijo coalho 0,45", f1.itens[2]?.quantidade === 0.45);
confere("frig1 fornecedor", /frigorifico sao jose/i.test(f1.fornecedor), f1.fornecedor);

const f2 = interpretarTexto(frig("09/12/2026", `000063 BACON FATIADO KG 0,412 40,99 16,89
002761 POLPA DE GOIABA 1,000 7,00 7,00
000759 POLPA DE CAJA 1,000 7,00 7,00
000760 POLPA DE MARACUJA 1,000 14,65 14,65
000040 ASA DE FRANGO TEMPERADA KG 1,218 19,99 24,35`, "69,89"));
confere("frig2 itens e soma", f2.itens.length === 5 && soma(f2) === 69.89, JSON.stringify(f2.itens));
confere("frig2 total", f2.valor_total === 69.89);

const nfce = interpretarTexto(`EVR COMERCIO VAREJISTA DE ALIMENTOS LTDA
CNPJ 46.926.821/0001-54 IE 164373713
CENTRO - ARARUNA PB
DOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR ELETRONICA
#|COD|DESCRICAO|QTD|UN|VL UNIT|VL TOTAL
001 7891091011913 CAFE SAO BRAZ ALMOFADA
3,000UN x 14,99 T18 44,97
QTDE. TOTAL DE ITENS 001
VALOR TOTAL R$ 44,97
VALOR A PAGAR R$ 44,97
FORMA PAGAMENTO VALOR PAGO R$
Dinheiro 100,00
TROCO R$ 55,03
Numero: 192669 Serie: 501
Emissao: 18/12/2026 08:51:59 - Via Consumidor
CHAVE DE ACESSO
2526 1246 9268 2100 0154 6550
1000 1926 6915 0199 5404
TRIB. FED. 6,05 (13,45%) FONTE: IBPT
TRIB. TOTAL APROX.. 14,14 (31,45%) FONTE: IBPT`);
confere("nfce total", nfce.valor_total === 44.97, nfce.valor_total);
confere("nfce cnpj", nfce.cnpj === "46.926.821/0001-54");
confere("nfce item", nfce.itens.length === 1 && nfce.itens[0].quantidade === 3, JSON.stringify(nfce.itens));
confere("nfce dinheiro pago", nfce.forma_pagamento === "dinheiro" && nfce.status_pagamento === "pago");

// total deduzido por valor pago - troco quando a linha do total não foi lida (foto 5 de verdade)
const semTotal = interpretarTexto(`CAFE SAO BRAZ ALMOFADA
FORMA PAGAMENTO VALOR PAGO R$
Dinheiro 100,00
TROCO R$ 55,03
Emissao: 18/12/2026 08:51:59 - Via Consumidor
CHAVE DE ACESSO
2526 1246 9268 2100 0154 6550
1000 1926 6915 0199 5404
TRIB. TOTAL APROX.. 14,14 (31,45%) FONTE: IBPT`);
confere("total = pago - troco", semTotal.valor_total === 44.97, semTotal.valor_total);
confere("cnpj pela chave", semTotal.cnpj === "46.926.821/0001-54", semTotal.cnpj);

const cagepa = interpretarTexto(`CAGEPA
GILDEMAR DA SILVA
AV PRES EPITACIO PESSOA, SN CENTRO
INSCRICAO: 167.001.055.0230.000
TOTAL A PAGAR 185,84
VENCIMENTO 23/12/2026
MATRICULA 89940504 MES DEZ/2026 DATA DE EMISSAO 17/12/2026 | 12:33:41
DADOS DA NOTA FISCAL
CHAVE: 25261209123654000187750000092002082085390950
Descricao Valor IBS M(%) IBS E(%) CBS(%)
AGUA 97,81 0,00 0,00 0,00
COMERCIAL 1 UNIDADE(S)
CONSUMO DE AGUA 97,81
ESGOTO 88,03 0,00 0,00 0,00
COMERCIAL 1 UNIDADE(S)
CONSUMO DE ESGOTO 88,03
VALOR APROXIMADO DE TRIBUTOS: R$ 6,78 PIS E COFINS LEI 12.741/12`);
confere("cagepa total", cagepa.valor_total === 185.84, cagepa.valor_total);
confere("cagepa 2 itens", cagepa.itens.length === 2 && soma(cagepa) === 185.84, JSON.stringify(cagepa.itens));
confere("cagepa fatura/boleto/não pago", cagepa.tipo === "fatura" && cagepa.forma_pagamento === "boleto" && cagepa.status_pagamento === "nao_pago");
confere("cagepa fornecedor", /cagepa/i.test(cagepa.fornecedor), cagepa.fornecedor);
confere("cagepa data emissão", cagepa.data === "2026-12-17", cagepa.data);

// ---- ruidoso (OCR real) ----
const lido = (n) => interpretarTexto(fs.readFileSync(new URL(`./ocr_real/foto${n}.txt`, import.meta.url), "utf8"));
const r2 = lido(2), r4 = lido(4), r3 = lido(3), r1 = lido(1);
confere("ruído foto2 total/data", r2.valor_total === 60.25 && r2.data === "2026-12-10");
confere("ruído foto2 sem 'total' como item", !r2.itens.some((i) => /total|desconto|pagar/i.test(i.descricao)), JSON.stringify(r2.itens));
confere("ruído foto4 total/data", r4.valor_total === 69.89 && r4.data === "2026-12-09");
confere("ruído foto4 sem 'total' como item", !r4.itens.some((i) => /total|desconto|pagar/i.test(i.descricao)), JSON.stringify(r4.itens));
confere("ruído foto3 cagepa", r3.valor_total === 185.84 && r3.cnpj === "09.123.654/0001-87" && r3.tipo === "fatura" && r3.itens.length === 2, JSON.stringify(r3));
confere("ruído foto3 não usa nome do cliente", !/gu?demar|silva/i.test(r3.fornecedor), r3.fornecedor);
confere("ruído foto1 total", r1.valor_total === 69.8);

console.log(falhas ? `\n${falhas} falha(s)` : "fotos_whatsapp: tudo ok");
process.exitCode = falhas ? 1 : 0;

// ================= segunda leva de fotos (originais da câmera) =================
const boleto = interpretarTexto(`BANCO DO BRASIL 001-9 00190.00009 01445.231002 00645.892175 3 16660000130921
Local de Pagamento Vencimento
Pagavel em qualquer 20/12/2026
Beneficiario AGROFRIOS - CNPJ: 03.080.161/0001-20
BR 104 KM 143 SN SN QUEIMADAS PB 58101400
Data do Documento Numero do Documento Especie Doc. Aceite Data do Processamento Nosso Numero
02/12/2026 NF.850125/1 DM N 02/12/2026 14452310000645892
Valor 1.309,21
Instrucoes JUROS DE 5% ao MES ( R$2,18 ao dia ) ENCAMINHAR PARA PROTESTO APOS 5 DIAS
Pagador VANESSA GURGEL SERVICOS LTDA
R RIO BRANCO 4 - CENTRO, ARARUNA / PB - 58233000 CPF / CNPJ 61371056000147`);
confere("boleto total pela linha digitável", boleto.valor_total === 1309.21, boleto.valor_total);
confere("boleto sem itens (juros não é item)", boleto.itens.length === 0, JSON.stringify(boleto.itens));
confere("boleto fornecedor/cnpj do beneficiário", /agrofrios/i.test(boleto.fornecedor) && boleto.cnpj === "03.080.161/0001-20", boleto.fornecedor + boleto.cnpj);
confere("boleto vencimento em observações", boleto.observacoes === "Vencimento: 20/12/2026", boleto.observacoes);
confere("boleto não pago/fatura", boleto.tipo === "fatura" && boleto.status_pagamento === "nao_pago");

// DANFE com o cabeçalho ilegível: CNPJ do emitente vem da chave, nunca o do destinatário (você)
const danfe = interpretarTexto(`DANFE Documento Auxiliar da Nota Fiscal Eletronica
CHAVE DE ACESSO 2526 1203 0801 6100 0120 5500 1000 8501 2518 5 5   9
PROTOCOLO DE AUTORIZACAO DE USO 225260059873468 02/12/2026 15:12:56
DESTINATARIO / REMETENTE
VANESSA GURGEL SERVICOS LTDA 61.371.056/0001-47 02/12/2026
DUPLICATAS Numero 001 Vencimento 20/12/2026 Valor R$ 1.309,21
VALOR TOTAL DOS PRODUTOS
2.615,91
VALOR TOTAL DA NOTA
2.618,41`);
confere("danfe cnpj do emitente pela chave", danfe.cnpj === "03.080.161/0001-20", danfe.cnpj);
confere("danfe total", danfe.valor_total === 2618.41);

const mizael = interpretarTexto(`IDENTIFICACAO DO ESTABELECIMENTO
57.498.836 MIZAEL SOUSA MELO SILVA
DISTRITO DE MATA VELHA
IDENTIFICACAO DO DOCUMENTO
N Pedido 0085070
Data 18/12/2026 17:12
IDENTIFICACAO DO CLIENTE
Cliente: o beco bistro
Vendedor: MIZAEL
Produtos
Descricao Qtd Preco Total
CERVEJA HEINEKEN LN 4 x 39,00 = 156,00
330ML PCT C/6
CERVEJA STELLA LN 4 x 44,00 = 176,00
330ML PURO GOLD PCT
C/6
CERVEJA SPARTEN LN 4 x 36,00 = 144,00
330ML PCT C/6
COCA COLA LATA SEM 4 x 21,50 = 86,00
ACUCAR 350ML PCT C/6
GUARANA ANTARCTICA 1,5 x 36,00 = 54,00
ZERO LATA 350ML SH
C/12 NPAL MULTIPACK
CERVEJA BUDWEISER LN 4 x 33,00 = 132,00
330ML PCT C/6
AGUA MINERAL DO 2 x 12,00 = 24,00
SERTAO S/GAS 500ML
Volumes: 24
SubTotal 772,00
Desconto 0,00
Total (R$) 772,00
Pagamento: Valor: Vencimento:
DUPLICATA EM CARTEIRA 772,00 17/01/2027
COMPROVANTE NAO FISCAL`);
confere("mizael fornecedor (não o cliente)", /mizael sousa melo silva/i.test(mizael.fornecedor), mizael.fornecedor);
confere("mizael 7 itens somando 772", mizael.itens.length === 7 && soma(mizael) === 772, JSON.stringify(mizael.itens));
confere("mizael total", mizael.valor_total === 772, mizael.valor_total);
confere("mizael data e vencimento", mizael.data === "2026-12-18" && mizael.observacoes === "Vencimento: 17/01/2027", mizael.data + mizael.observacoes);
confere("mizael categoria bebidas", mizael.categoria === "bebidas", mizael.categoria);
confere("mizael guaraná 1,5 × 36 = 54", mizael.itens.find((i) => /guarana/i.test(i.descricao))?.quantidade === 1.5);

// CNPJ com um caractere lido errado (foto 15 do Frigorífico: "T2.592.761/0001-E9")
const frigRuim = interpretarTexto(`FRIGORIFICO SAO JOSE
CNPJ: T2.592.761/0001-E9
DATA:19/11/2026
TOTAL A PAGAR 104,50`);
confere("cnpj consertado pelos dígitos verificadores", frigRuim.cnpj === "12.592.761/0001-69", frigRuim.cnpj);

console.log(falhas ? `\n${falhas} falha(s) no total` : "segunda leva: tudo ok");
process.exitCode = falhas ? 1 : 0;
