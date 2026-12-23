import test from "node:test";
import assert from "node:assert/strict";
import {
  paraNumero,
  cnpjValido,
  interpretarTexto,
  detectaCategoria,
  pontuaTexto,
  qualidade,
} from "../src/lib/parseNota.js";

test("converte valores brasileiros para número", () => {
  assert.equal(paraNumero("R$ 1.234,56"), 1234.56);
  assert.equal(paraNumero("89,90"), 89.9);
  assert.equal(paraNumero("1.234.567,89"), 1234567.89);
  assert.equal(paraNumero("texto sem valor"), 0);
});

test("valida CNPJ pelos dígitos verificadores", () => {
  assert.equal(cnpjValido("11.222.333/0001-81"), true);
  assert.equal(cnpjValido("11.222.333/0001-80"), false);
  assert.equal(cnpjValido("00.000.000/0000-00"), false);
});

test("interpreta campos básicos de uma NFC-e em português", () => {
  const texto = [
    "MERCADO BOM PRECO LTDA",
    "CNPJ: 11.222.333/0001-81",
    "DANFE NFC-e",
    "DATA: 17/12/2026",
    "TOTAL R$ 25,90",
    "FORMA DE PAGAMENTO",
    "PIX",
  ].join("\n");

  const nota = interpretarTexto(texto);
  assert.equal(nota.cnpj, "11.222.333/0001-81");
  assert.equal(nota.data, "2026-12-17");
  assert.equal(nota.valor_total, 25.9);
  assert.equal(nota.tipo, "cupom_fiscal");
  assert.equal(nota.forma_pagamento, "pix");
  assert.equal(nota.status_pagamento, "pago");
  assert.ok(nota.fornecedor.length > 0);
});

test("classifica categorias com base nos itens", () => {
  assert.equal(
    detectaCategoria({ itens: [{ descricao: "Peito de frango" }] }),
    "carnes",
  );
  assert.equal(
    detectaCategoria({ itens: [{ descricao: "Tomate e cebola" }] }),
    "hortifruti",
  );
});

test("pontuação e qualidade aumentam com campos reconhecidos", () => {
  const textoNota = "CNPJ DATA TOTAL R$ 25,90 NFC-e";
  const notaCompleta = {
    fornecedor: "Mercado Bom Preço",
    data: "2026-12-17",
    cnpj: "11.222.333/0001-81",
    valor_total: 25.9,
  };
  const notaVazia = { fornecedor: "", data: "", cnpj: "", valor_total: 0 };
  assert.ok(pontuaTexto(textoNota) > pontuaTexto("abc xyz"));
  assert.equal(qualidade(notaCompleta), 4);
  assert.equal(qualidade(notaVazia), 0);
});
