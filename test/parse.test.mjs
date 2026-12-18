import { interpretarTexto, cnpjValido } from "../src/lib/parseNota.js";
const mk = (base12) => { const dv=(b)=>{let s=0,p=b.length-7;for(const c of b){s+=+c*p--;if(p<2)p=9}const r=s%11;return r<2?0:11-r};const d1=dv(base12);return base12+d1+dv(base12+d1)};
const C1 = mk("123456780001"), C2 = mk("987654320001");
const f = (c)=>c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,"$1.$2.$3/$4-$5");
const hoje = new Date(); const yy = hoje.getFullYear();

const casos = {
 "NFC-e supermercado": `SUPERMERCADO BOM PREÇO LTDA
CNPJ: ${f(C1)}  IE 0012345
RUA DAS FLORES 120 - CENTRO
DOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR ELETRONICA
CODIGO DESCRICAO QTD UN VL UNIT VL TOTAL
001 7891000100103 TOMATE KG 2,500 KG X 6,99 17,48
002 7891000100110 CEBOLA BRANCA 1,200 KG X 4,50 5,40
003 7891000100127 FILE DE FRANGO 3 KG X 18,90 56,70
004 7891000100134 LEITE INTEGRAL 12 UN X 4,99 59,88
QTD. TOTAL DE ITENS 4
VALOR TOTAL R$ 139,46
FORMA DE PAGAMENTO VALOR PAGO
Cartão de Crédito 139,46
Tributos Totais Incluídos R$ 23,10
Emissão: 12/${String(hoje.getMonth()+1).padStart(2,"0")}/${yy} 14:32:10`,
 "Distribuidora bebidas": `DISTRIBUIDORA DE BEBIDAS SOL LTDA
CNPJ ${f(C2)}
NOTA FISCAL ELETRONICA - DANFE
Data de emissão 05/${String(hoje.getMonth()+1).padStart(2,"0")}/${yy}
DESCRIÇÃO DO PRODUTO QTD VL UNIT VL TOTAL
CERVEJA HEINEKEN LATA 350ML 24 3,80 91,20
REFRIGERANTE COCA COLA 2L 12 7,50 90,00
AGUA MINERAL 500ML 48 1,20 57,60
SUBTOTAL 238,80
DESCONTO 8,80
VALOR TOTAL DA NOTA R$ 230,00`,
 "Recibo": `RECIBO
Recebi de Restaurante Sabor da Casa a quantia de R$ 450,00
referente a serviços de dedetização realizados.
Araruna, ${String(hoje.getDate()).padStart(2,"0")}/${String(hoje.getMonth()+1).padStart(2,"0")}/${yy}
JOSE DA SILVA DEDETIZADORA ME`,
 "Fatura de energia": `ENERGISA PARAIBA DISTRIBUIDORA DE ENERGIA
CNPJ ${f(C2)}
FATURA DE ENERGIA ELETRICA
Consumo kWh 1.250
Vencimento 20/${String(hoje.getMonth()+1).padStart(2,"0")}/${yy}
Data de emissão 08/${String(hoje.getMonth()+1).padStart(2,"0")}/${yy}
TOTAL A PAGAR R$ 1.834,57`,
 "Ruído OCR": `PADARIA PAO DOURADO
CNPJ: ${f(C1).replace(/0/g,(m,i)=>i===5?"O":m)}
CUPOM FISCAL
PAO FRANCES 30 UN X 0,80 24,00
FARINHA DE TRIGO 5KG 2 UN X 21,90 43,80
TOTAL 67,80
DINHEIRO 70,00
TROCO 2,20`,
};
console.log("cnpj válidos:", cnpjValido(C1), cnpjValido(C2));
for (const [nome, txt] of Object.entries(casos)) {
  const r = interpretarTexto(txt);
  console.log("\n==", nome); console.log(JSON.stringify({...r, itens: r.itens.map(i=>`${i.descricao} | ${i.quantidade} | ${i.valor_total}`)}, null, 1));
}
