// node test/duplicada.test.mjs
import assert from "node:assert/strict";
import { ehMesmaCompra, naturezaDoTipo } from "../src/lib/db-utils.js";
const danfe = { cnpj: "12.345.678/0001-99", fornecedor: "Soluções em Tecnologia LTDA", data: "2026-12-17", valor_total: 225, tipo: "nota_fiscal" };
const comp = { cnpj: "12.345.678/0001-99", fornecedor: "Solucoes em Tecnologia LTDA", data: "2026-12-17", valor_total: 225, tipo: "recibo" };
assert.ok(ehMesmaCompra(danfe, comp));
assert.notEqual(naturezaDoTipo(danfe.tipo), naturezaDoTipo(comp.tipo));
assert.ok(!ehMesmaCompra(danfe, { ...comp, valor_total: 225.5 }));
assert.ok(!ehMesmaCompra(danfe, { ...comp, data: "2026-12-18" }));
assert.ok(ehMesmaCompra(danfe, { ...comp, cnpj: "" })); // sem CNPJ: cai no nome sem acento
assert.ok(!ehMesmaCompra(danfe, { ...comp, cnpj: "98.765.432/0001-00" }));
console.log("ok");
