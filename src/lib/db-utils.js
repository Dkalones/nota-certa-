// Funções puras de comparação/classificação de notas.
// Separadas do IndexedDB e da API para execução dos testes no Node.
const semAcentoLower = (s) =>
  String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function ehMesmaCompra(n, { cnpj, fornecedor, data, valor_total }) {
  if (String(n.data || "").slice(0, 10) !== String(data || "").slice(0, 10)) return false;
  if (Math.abs((Number(n.valor_total) || 0) - Number(valor_total)) > 0.005) return false;
  const digitos = String(cnpj || "").replace(/\D/g, "");
  const d = String(n.cnpj || "").replace(/\D/g, "");
  if (digitos && d) return digitos === d;
  const nome = semAcentoLower(fornecedor);
  return nome.length >= 3 && semAcentoLower(n.fornecedor) === nome;
}

export const naturezaDoTipo = (tipo) => (tipo === "recibo" ? "comprovante" : "documento");
