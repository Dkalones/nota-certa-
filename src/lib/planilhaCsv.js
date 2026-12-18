import { categoriaLabel, formaLabel, monthLabel, statusDaNota, statusLabel, tipoLabel } from "@/lib/format";

const numero = (valor) => (Number(valor) || 0).toFixed(2).replace(".", ",");

const dataBr = (iso) => {
  if (!iso) return "";
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
};

const celula = (valor) => {
  const texto = String(valor ?? "");
  return /[";\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
};

const linha = (...campos) => campos.map(celula).join(";");

export function baixarPlanilhaCsv({ mes, porCategoria, notas, total, quantidade, media }) {
  const linhas = [];

  linhas.push(linha("Resumo de gastos", monthLabel(mes)));
  linhas.push(linha("Total do mês", numero(total)));
  linhas.push(linha("Notas", quantidade));
  linhas.push(linha("Média por nota", numero(media)));
  linhas.push("");

  linhas.push(linha("Gastos por categoria"));
  linhas.push(linha("Categoria", "Notas", "Valor", "%"));
  porCategoria.forEach((row) => {
    linhas.push(linha(categoriaLabel(row.value), row.count, numero(row.valor), `${row.pct}%`));
  });
  linhas.push("");

  linhas.push(linha("Notas do mês"));
  linhas.push(linha("Data", "Fornecedor", "CNPJ", "Categoria", "Tipo", "Pagamento", "Situação", "Valor", "Observações"));
  notas.forEach((nota) => {
    linhas.push(
      linha(
        dataBr(nota.data),
        nota.fornecedor,
        nota.cnpj,
        categoriaLabel(nota.categoria),
        tipoLabel(nota.tipo),
        formaLabel(nota.forma_pagamento),
        statusLabel(statusDaNota(nota)),
        numero(nota.valor_total),
        nota.observacoes,
      ),
    );
  });

  const conteudo = `\uFEFF${linhas.join("\r\n")}`;
  const blob = new Blob([conteudo], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `gastos-${mes}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}