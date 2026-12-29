
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Loader2, PieChart, ReceiptText, ScanLine, Search, Sparkles } from "lucide-react";

import MonthSwitcher from "@/components/MonthSwitcher";
import NotaRow from "@/components/NotaRow";
import BreakdownCard from "@/components/BreakdownCard";
import { listarNotasDoMes, somarPor } from "@/lib/db";
import { brl, categoriaDot, categoriaLabel, currentMonthKey, monthLabel, shiftMonth, tipoLabel } from "@/lib/format";
import { SkeletonCards } from "@/components/LoadingState";

const PAGE_SIZE = 50;

export default function BaseDoMes() {
  const [month, setMonth] = useState(currentMonthKey);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [busca, setBusca] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["base-mes", month, limit],
    queryFn: async () => {
      const todas = await listarNotasDoMes(month);
      return {
        todas,
        page: { items: todas, has_more: false },
        categorias: somarPor(todas, "categoria"),
        fornecedores: somarPor(todas, "fornecedor"),
      };
    },
  });

  const termo = busca.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const filtradas = (data?.page?.items || []).filter((n) =>
    !termo ||
    `${n.fornecedor} ${categoriaLabel(n.categoria)} ${tipoLabel(n.tipo)} ${n.cnpj || ""} ${n.observacoes || ""}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .includes(termo),
  );
  const notas = filtradas.slice(0, limit);
  const temMais = filtradas.length > limit;
  const total = (data?.categorias || []).reduce((sum, row) => sum + (row.sum_valor_total || 0), 0);
  const quantidade = (data?.categorias || []).reduce((sum, row) => sum + (row.count || 0), 0);
  const media = quantidade ? total / quantidade : 0;

  const porCategoria = (data?.categorias || [])
    .map((row) => ({
      label: categoriaLabel(row.categoria),
      value: row.sum_valor_total || 0,
      dot: categoriaDot[row.categoria] || categoriaDot.outros,
    }))
    .sort((a, b) => b.value - a.value);

  const porFornecedor = (data?.fornecedores || [])
    .map((row) => ({ label: row.fornecedor || "Sem nome", value: row.sum_valor_total || 0 }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  const trocarMes = (delta) => {
    setMonth((key) => shiftMonth(key, delta));
    setLimit(PAGE_SIZE);
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pt-8 md:px-10 md:pt-12">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">Base do mês</p>
          <div className="mt-2">
            <MonthSwitcher month={month} onChange={trocarMes} />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/resumo"
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary"
          >
            <PieChart className="h-4 w-4" strokeWidth={1.75} />
            Resumo do mês
          </Link>
          <Link
            to="/escanear"
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition-transform hover:-translate-y-0.5"
          >
            <ScanLine className="h-4 w-4" strokeWidth={1.75} />
            Escanear nota
          </Link>
        </div>
      </div>

      {isLoading && <div className="mt-8"><SkeletonCards count={3} /></div>}\n      <div className={isLoading ? "hidden" : "mt-8 grid gap-3 sm:grid-cols-3"}>
        <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_0_hsl(var(--border)/0.5)]">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Total do mês</p>
          <p className="tabular mt-2 font-display text-3xl tracking-tight text-foreground">{brl(total)}</p>
          <p className="mt-1 text-xs text-muted-foreground">custos lançados em {monthLabel(month)}</p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_0_hsl(var(--border)/0.5)]">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Notas digitalizadas</p>
          <p className="tabular mt-2 font-display text-3xl tracking-tight text-foreground">{quantidade}</p>
          <p className="mt-1 text-xs text-muted-foreground">documentos arquivados no mês</p>
        </div>
        <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_0_hsl(var(--border)/0.5)]">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Média por nota</p>
          <p className="tabular mt-2 font-display text-3xl tracking-tight text-foreground">{brl(media)}</p>
          <p className="mt-1 text-xs text-muted-foreground">valor médio de cada compra</p>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[0_1px_0_hsl(var(--border)/0.5)]">
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-3.5 md:px-5">
              <h2 className="font-display text-base tracking-tight text-foreground">Notas do mês</h2>
              <span className="text-xs text-muted-foreground">{termo ? `${filtradas.length} de ${quantidade}` : `${quantidade} documentos`}</span>
            </div>
            <div className="relative border-b border-border/70 px-4 py-2.5 md:px-5">
              <Search className="pointer-events-none absolute left-7 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground md:left-8" strokeWidth={1.75} />
              <input
                type="search"
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value);
                  setLimit(PAGE_SIZE);
                }}
                placeholder="Buscar fornecedor, categoria ou CNPJ"
                aria-label="Buscar notas do mês"
                className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>

            {isLoading ? (
              <div className="space-y-3 p-5">
                {[0, 1, 2].map((key) => (
                  <div key={key} className="flex items-center gap-4">
                    <div className="h-12 w-9 animate-pulse rounded bg-secondary" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-1/2 animate-pulse rounded bg-secondary" />
                      <div className="h-2.5 w-1/3 animate-pulse rounded bg-secondary" />
                    </div>
                    <div className="h-3 w-20 animate-pulse rounded bg-secondary" />
                  </div>
                ))}
              </div>
            ) : notas.length === 0 && termo ? (
              <p className="px-6 py-10 text-center text-sm text-muted-foreground">Nenhuma nota encontrada para “{busca}”.</p>
            ) : notas.length === 0 ? (
              <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                  <ReceiptText className="h-5 w-5" strokeWidth={1.6} />
                </span>
                <div>
                  <p className="font-display text-base text-foreground">Nenhuma nota em {monthLabel(month)}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Escaneie a primeira nota, cupom ou recibo para começar a base deste mês.
                  </p>
                </div>
                <Link
                  to="/escanear"
                  className="mt-1 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
                >
                  <ScanLine className="h-4 w-4" strokeWidth={1.75} />
                  Escanear nota
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {notas.map((nota) => (
                  <NotaRow key={nota.id} nota={nota} />
                ))}
              </div>
            )}

            {temMais && (
              <button
                type="button"
                onClick={() => setLimit((value) => value + PAGE_SIZE)}
                className="flex w-full items-center justify-center gap-2 border-t border-border/70 py-3 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Carregar mais notas
              </button>
            )}
          </div>
          <p className="mt-3 flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
            Cada nota guarda a imagem escaneada e os dados lidos automaticamente.
          </p>
        </div>

        <div className="space-y-4">
          <BreakdownCard
            title="Custo por categoria"
            items={porCategoria}
            emptyLabel="Os custos por categoria aparecem aqui."
          />
          <BreakdownCard
            title="Principais fornecedores"
            items={porFornecedor}
            emptyLabel="Os fornecedores do mês aparecem aqui."
          />
        </div>
      </div>
    </div>
  );
}