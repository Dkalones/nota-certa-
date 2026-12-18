import { brl, categoriaLabel, monthLabel, shortDate } from "@/lib/format";

const INK = [51, 46, 40];
const MUTED = [108, 98, 88];
const ACCENT = [196, 83, 58];
const LINE = [240, 223, 207];

const corta = (texto, limite) => {
  const valor = String(texto || "");
  return valor.length > limite ? `${valor.slice(0, limite - 3)}...` : valor;
};

export async function baixarResumoPdf({ mes, porCategoria, notas, total, quantidade, media }) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const largura = doc.internal.pageSize.getWidth();
  const altura = doc.internal.pageSize.getHeight();
  const margem = 48;
  const direita = largura - margem;
  let y = 62;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...ACCENT);
  doc.text("NOTA CERTA", margem, y);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...MUTED);
  doc.text("restaurante e bistrô", margem + 76, y);
  doc.text(new Date().toLocaleDateString("pt-BR"), direita, y, { align: "right" });

  y += 30;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(21);
  doc.setTextColor(...INK);
  doc.text(`Resumo de gastos - ${monthLabel(mes)}`, margem, y);

  y += 14;
  doc.setDrawColor(...LINE);
  doc.setLineWidth(1);
  doc.line(margem, y, direita, y);

  y += 28;
  const estatisticas = [
    ["TOTAL DO MÊS", brl(total)],
    ["NOTAS", String(quantidade)],
    ["MÉDIA POR NOTA", brl(media)],
  ];
  const colunaLargura = (direita - margem) / 3;
  estatisticas.forEach(([rotulo, valor], indice) => {
    const x = margem + indice * colunaLargura;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(rotulo, x, y);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(...INK);
    doc.text(valor, x, y + 19);
  });

  y += 52;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(...INK);
  doc.text("Gastos por categoria", margem, y);
  y += 10;
  doc.setDrawColor(...LINE);
  doc.line(margem, y, direita, y);

  const colunaNotas = direita - 110;
  const colunaPct = direita - 40;

  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text("CATEGORIA", margem, y);
  doc.text("NOTAS", colunaNotas, y, { align: "right" });
  doc.text("%", colunaPct, y, { align: "right" });
  doc.text("VALOR", direita, y, { align: "right" });
  y += 6;
  doc.line(margem, y, direita, y);

  porCategoria.forEach((linha) => {
    y += 18;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(corta(categoriaLabel(linha.value), 44), margem, y);
    doc.setTextColor(...MUTED);
    doc.text(String(linha.count), colunaNotas, y, { align: "right" });
    doc.text(`${linha.pct}%`, colunaPct, y, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...INK);
    doc.text(brl(linha.valor), direita, y, { align: "right" });
  });

  y += 36;
  if (y > altura - 150) {
    doc.addPage();
    y = 64;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(...INK);
  doc.text("Notas do mês", margem, y);
  y += 10;
  doc.setDrawColor(...LINE);
  doc.line(margem, y, direita, y);

  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text("DATA", margem, y);
  doc.text("FORNECEDOR", margem + 46, y);
  doc.text("CATEGORIA", direita - 150, y);
  doc.text("VALOR", direita, y, { align: "right" });
  y += 6;
  doc.line(margem, y, direita, y);

  notas.forEach((nota) => {
    if (y > altura - 70) {
      doc.addPage();
      y = 64;
    }
    y += 17;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...MUTED);
    doc.text(shortDate(nota.data), margem, y);
    doc.setTextColor(...INK);
    doc.text(corta(nota.fornecedor, 38), margem + 46, y);
    doc.setTextColor(...MUTED);
    doc.text(corta(categoriaLabel(nota.categoria), 24), direita - 150, y);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...INK);
    doc.text(brl(nota.valor_total), direita, y, { align: "right" });
  });

  const paginas = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= paginas; pagina += 1) {
    doc.setPage(pagina);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`Nota Certa - página ${pagina} de ${paginas}`, margem, altura - 30);
    doc.text(monthLabel(mes), direita, altura - 30, { align: "right" });
  }

  doc.save(`resumo-${mes}.pdf`);
}