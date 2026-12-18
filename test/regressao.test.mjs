// Regressões de leitura: node test/regressao.test.mjs
import assert from "node:assert/strict";
import { interpretarTexto } from "../src/lib/parseNota.js";
import { F } from "./fixtures.mjs";

const d = interpretarTexto(F.danfe_ocr_cru);
// o OCR perdeu o rótulo "VALOR TOTAL DA NOTA" e a chave de acesso virava R$ 10.987.654,32
assert.equal(d.valor_total, 225);
assert.equal(d.cnpj, "12.345.678/0001-99");
assert.equal(d.data, "2026-12-17");

const c = interpretarTexto(F.comprovante_ocr_cru);
assert.equal(c.valor_total, 225);
assert.equal(c.fornecedor, "Solucoes em Tecnologia LTDA"); // sem o "O" solto da margem
assert.equal(c.tipo, "recibo");
console.log("ok");
