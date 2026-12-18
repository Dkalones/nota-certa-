import { interpretarTexto } from "../src/lib/parseNota.js";
import { F } from "./fixtures.mjs";
for (const [n, t] of Object.entries(F)) {
  const r = interpretarTexto(t);
  console.log("\n==", n, JSON.stringify({ ...r, itens: r.itens.map((i) => `${i.quantidade}x ${i.descricao} = ${i.valor_total}`) }, null, 1));
}
