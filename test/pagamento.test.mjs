import { interpretarTexto, achaPagamento } from "../src/lib/parseNota.js";
const t = {
 credito: "SUPERMERCADO X\nTOTAL 10,00\nFORMA DE PAGAMENTO VALOR PAGO\nCartão de Crédito 10,00",
 debito: "PADARIA\nCUPOM FISCAL\nTOTAL 20,00\nFORMA PAGAMENTO\nCARTAO DEBITO 20,00",
 debito2: "COMPROVANTE DE VENDA\nVISA ELECTRON\nVALOR 33,00",
 pix: "COMPROVANTE DE PIX\nPix enviado R$ 50,00",
 dinheiro: "TOTAL 67,80\nDINHEIRO 70,00\nTROCO 2,20",
 boleto: "FATURA DE ENERGIA\nVencimento 20/12/2026\nTOTAL A PAGAR R$ 100,00",
 nada: "RECIBO\nRecebi a quantia de R$ 450,00",
 fiscal: "CUPOM FISCAL\nTOTAL 9,00\nCredito fiscal ICMS ref\nDinheiro 9,00",
};
for (const [k,v] of Object.entries(t)) { const r=interpretarTexto(v); console.log(k, "->", r.tipo, r.forma_pagamento||"(vazio)", r.status_pagamento); }
