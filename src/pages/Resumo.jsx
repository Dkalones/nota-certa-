
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowUpRight, Download, FileSpreadsheet, Loader2, ScanLine } from "lucide-react";

import MonthSwitcher from "@/components/MonthSwitcher";
import CategoriaTabela from "@/components/CategoriaTabela";
import BreakdownCard from "@/components/BreakdownCard";
import { listarNotasDoMes, somarPor } from "@/lib/db";
import { brl, currentMonthKey, monthLabel, shiftMonth } from "@/lib/format";
import { baixarResumoPdf } from "@/lib/pdfResumo";
import { baixarPlanilhaCsv } from "@/lib/planilhaCsv";
import { cn } from "@/lib/utils";
import { SkeletonCards } from "@/components/LoadingState";

export default function ResumoDoMes() {
  const [month, setMonth] = useState(currentMonthKey);
  const [gerando, setGerando] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["resumo", month],
    queryFn: async () => {
      const [todas, anteriores] = await Promise.all([listarNotasDoMes(month), listarNotasDoMes(shiftMonth(month, -1))]);
      return { notas: todas, categorias: somarPor(todas, "categoria"), anteriores: somarPor(anteriores, "categoria") };
    },
  });

  const notas = data?.notas || [];
  const total = (data?.categorias || []).reduce((soma, row) => soma + (row.sum_valor_total || 0), 0);
  const quantidade = (data?.categorias || []).reduce((soma, row) => soma + (row.count || 0), 0);
  const media = quantidade ? total / quantidade : 0;
  const totalAnterior = (data?.anteriores || []).reduce((soma, row) => soma + (row.sum_valor_total || 0), 0);
  const variacao = totalAnterior > 0 ? ((total - totalAnterior) / totalAnterior) * 100 : null;

  const porCategoria = (data?.categorias || [])
    .map((row) => ({
      value: row.categoria,
      valor: row.sum_valor_total || 0,
      count: row.count || 0,
      pct: total ? Math.round(((row.sum_valor_total || 0) / total) * 100) : 0,
    }))
    .sort((a, b) => b.valor - a.valor);

  const mapaFornecedor = new Map();
  notas.forEach((nota) => {
    mapaFornecedor.set(nota.fornecedor || "Sem nome", (mapaFornecedor.get(nota.fornecedor || "Sem nome") || 0) + (nota.valor_total || 0));
  });
  const porFornecedor = [...mapaFornecedor.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  const baixarPdf = async () => {
    setGerando(true);
    try {
      await baixarResumoPdf({ mes: month, porCategoria, notas, total, quantidade, media });
    } finally {
      setGerando(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pt-8 md:px-10 md:pt-12">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">Resumo do mês</p>
          <div className="mt-2">
            <MonthSwitcher month={month} onChange={(delta) => setMonth((key) => shiftMonth(key, delta))} />
          </div>
        </div>
        <Link
          to="/escanear"
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition-transform hover:-translate-y-0.5"
        >
          <ScanLine className="h-4 w-4" strokeWidth={1.75} />
          Escanear nota
        </Link>
      </div>

      {isLoading && <div className="mt-8"><SkeletonCards count={4} /></div>}\n      <div className={isLoading ? "hidden" : "mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"}>
        <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_0_hsl(var(--border)/0.5)]">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Total do mês</p>
          <p className="tabular mt-2 font-display text-3xl tracking-tight text-foreground">{brl(total)}</p>
          <p className="mt-1 text-xs text-muted-foreground">gastos lançados em {monthLabel(month)}</p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_0_hsl(var(--border)/0.5)]">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Notas</p>
          <p className="tabular mt-2 font-display text-3xl tracking-tight text-foreground">{quantidade}</p>
          <p className="mt-1 text-xs text-muted-foreground">documentos no mês</p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_0_hsl(var(--border)/0.5)]">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Média por nota</p>
          <p className="tabular mt-2 font-display text-3xl tracking-tight text-foreground">{brl(media)}</p>
          <p className="mt-1 text-xs text-muted-foreground">valor médio de cada compra</p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_0_hsl(var(--border)/0.5)]">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            vs {monthLabel(shiftMonth(month, -1), { short: true })}
          </p>
          {variacao === null ? (
            <p className="mt-2 font-display text-3xl tracking-tight text-muted-foreground">—</p>
          ) : (
            <p
              className={cn(
                "tabular mt-2 flex items-center gap-1 font-display text-3xl tracking-tight",
                variacao > 0 ? "text-primary" : "text-[#5C7A5A]",
              )}
            >
              {variacao > 0 ? (
                <ArrowUpRight className="h-5 w-5" strokeWidth={1.75} />
              ) : (
                <ArrowDownRight className="h-5 w-5" strokeWidth={1.75} />
              )}
              {`${variacao > 0 ? "+" : ""}${variacao.toFixed(0)}%`}
            </p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">comparado ao mês anterior</p>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[0_1px_0_hsl(var(--border)/0.5)]">
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-3.5 md:px-5">
              <h2 className="font-display text-base tracking-tight text-foreground">Gastos por categoria</h2>
              <span className="tabular text-xs text-muted-foreground">{brl(total)}</span>
            </div>
            {isLoading ? (
              <div className="space-y-4 p-5">
                {[0, 1, 2, 3].map((key) => (
                  <div key={key} className="space-y-2">
                    <div className="h-3 w-1/3 animate-pulse rounded bg-secondary" />
                    <div className="h-1.5 w-full animate-pulse rounded bg-secondary" />
                  </div>
                ))}
              </div>
            ) : (
              <CategoriaTabela rows={porCategoria} />
            )}
          </div>

          {!isLoading && notas.length === 0 && (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-card/60 p-6 text-center">
              <p className="font-display text-base text-foreground">Ainda não há notas em {monthLabel(month)}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Escaneie a primeira nota para ver o resumo por categoria deste mês.
              </p>
              <Link
                to="/escanear"
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
              >
                <ScanLine className="h-4 w-4" strokeWidth={1.75} />
                Escanear nota
              </Link>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_0_hsl(var(--border)/0.5)]">
            <h2 className="font-display text-base tracking-tight text-foreground">Levar os números</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Baixe o resumo de {monthLabel(month)}: PDF para arquivar e planilha para abrir no Google Sheets ou no
              Excel.
            </p>
            <button
              type="button"
              onClick={baixarPdf}
              disabled={gerando || notas.length === 0}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition-opacity disabled:opacity-50"
            >
              {gerando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" strokeWidth={1.75} />}
              Baixar PDF do mês
            </button>
            <button
              type="button"
              onClick={() => baixarPlanilhaCsv({ mes: month, porCategoria, notas, total, quantidade, media })}
              disabled={notas.length === 0}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4" strokeWidth={1.75} />
              Baixar planilha (CSV)
            </button>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              No Google Sheets: Arquivo → Importar → Enviar e escolha o arquivo. No Excel, basta abrir.
            </p>
          </section>

          <BreakdownCard
            title="Maiores fornecedores"
            items={porFornecedor}
            emptyLabel="Os fornecedores do mês aparecem aqui."
          />
        </div>
      </div>
    </div>
  );
}