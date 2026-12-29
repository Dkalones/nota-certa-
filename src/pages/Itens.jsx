import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CalendarClock, CheckCircle2, ChevronDown, CircleDashed, Loader2, Search, ShoppingBasket } from "lucide-react";

import MonthSwitcher from "@/components/MonthSwitcher";
import { atualizarNota, listarNotasDoMes } from "@/lib/db";
import {
  FORMAS_PAGAMENTO,
  STATUS_PAGAMENTO,
  brl,
  currentMonthKey,
  dataBr,
  formaLabel,
  monthLabel,
  shiftMonth,
  shortDate,
  statusDaNota,
  statusEstilo,
  statusLabel,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { LoadingState, SkeletonLine } from "@/components/LoadingState";

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const qtd = (n) => (Number.isInteger(Number(n)) ? Number(n) : Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 3 }));
const ICONE = { pago: CheckCircle2, nao_pago: CircleDashed, agendado: CalendarClock };

function Chip({ ativo, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1.5 text-xs transition-colors",
        ativo ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function StatusBotoes({ nota, onMudar, ocupado }) {
  const atual = statusDaNota(nota);
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Situação do pagamento">
      {STATUS_PAGAMENTO.map((st) => {
        const Icone = ICONE[st.value];
        const ativo = atual === st.value;
        return (
          <button
            key={st.value}
            type="button"
            disabled={ocupado}
            onClick={() => !ativo && onMudar(st.value)}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ring-1 transition-colors disabled:opacity-60",
              ativo ? statusEstilo[st.value] : "text-muted-foreground ring-border hover:bg-secondary",
            )}
          >
            <Icone className="h-3.5 w-3.5" strokeWidth={1.75} />
            {st.label}
          </button>
        );
      })}
    </div>
  );
}

export default function Itens() {
  const [month, setMonth] = useState(currentMonthKey);
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("todos");
  const [forma, setForma] = useState("todas");
  const [visao, setVisao] = useState("notas"); // "notas" | "itens"
  const [abertas, setAbertas] = useState({});
  const [salvandoId, setSalvandoId] = useState("");
  const queryClient = useQueryClient();

  const { data: notas = [], isLoading } = useQuery({
    queryKey: ["itens-mes", month],
    queryFn: () => listarNotasDoMes(month),
  });

  const mudarStatus = async (nota, novo) => {
    setSalvandoId(nota.id);
    try {
      await atualizarNota(nota.id, {
        status_pagamento: novo,
        // pago sem data: assume hoje; voltou para não pago: limpa a data
        data_pagamento: novo === "nao_pago" ? "" : nota.data_pagamento || (novo === "pago" ? new Date().toISOString().slice(0, 10) : ""),
      });
      await queryClient.invalidateQueries();
    } finally {
      setSalvandoId("");
    }
  };

  const mudarDataAgendada = async (nota, data) => {
    await atualizarNota(nota.id, { data_pagamento: data });
    await queryClient.invalidateQueries();
  };

  const termo = semAcento(busca.trim());

  // notas que passam nos filtros de situação, forma e busca (a busca olha fornecedor e itens)
  const filtradas = useMemo(
    () =>
      notas
        .filter((n) => status === "todos" || statusDaNota(n) === status)
        .filter((n) => forma === "todas" || (n.forma_pagamento || "outro") === forma)
        .map((n) => {
          if (!termo) return { nota: n, itens: n.itens || [] };
          const doFornecedor = semAcento(n.fornecedor).includes(termo);
          const itens = doFornecedor ? n.itens || [] : (n.itens || []).filter((i) => semAcento(i.descricao).includes(termo));
          return { nota: n, itens, bate: doFornecedor || itens.length > 0 };
        })
        .filter((x) => !termo || x.bate),
    [notas, status, forma, termo],
  );

  const linhasItens = useMemo(
    () =>
      filtradas
        .flatMap(({ nota, itens }) => itens.map((item, idx) => ({ nota, item, key: `${nota.id}-${idx}` })))
        .sort((a, b) => String(a.item.descricao || "").localeCompare(String(b.item.descricao || ""), "pt-BR")),
    [filtradas],
  );

  const totais = useMemo(() => {
    const soma = { pago: 0, nao_pago: 0, agendado: 0 };
    for (const n of notas) soma[statusDaNota(n)] += Number(n.valor_total) || 0;
    return soma;
  }, [notas]);

  const totalItens = filtradas.reduce((t, x) => t + x.itens.length, 0);

  return (
    <div className="mx-auto w-full max-w-5xl px-5 pt-8 md:px-10 md:pt-12">
      <p className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">Itens comprados</p>
      <div className="mt-2">
        <MonthSwitcher month={month} onChange={(d) => setMonth((k) => shiftMonth(k, d))} />
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {STATUS_PAGAMENTO.map((st) => (
          <button
            key={st.value}
            type="button"
            onClick={() => setStatus((atual) => (atual === st.value ? "todos" : st.value))}
            className={cn(
              "rounded-2xl border bg-card p-4 text-left transition-colors",
              status === st.value ? "border-primary" : "border-border/70 hover:border-border",
            )}
          >
            <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{st.label}</p>
            <p className="tabular mt-1.5 font-display text-2xl tracking-tight">{brl(totais[st.value])}</p>
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar item ou fornecedor (ex.: tomate, Heineken)"
            aria-label="Buscar itens comprados"
            className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Chip ativo={status === "todos"} onClick={() => setStatus("todos")}>Todas as situações</Chip>
          {STATUS_PAGAMENTO.map((st) => (
            <Chip key={st.value} ativo={status === st.value} onClick={() => setStatus(st.value)}>{st.label}</Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip ativo={forma === "todas"} onClick={() => setForma("todas")}>Todas as formas</Chip>
          {FORMAS_PAGAMENTO.filter((f) => f.value !== "outro").map((f) => (
            <Chip key={f.value} ativo={forma === f.value} onClick={() => setForma(f.value)}>{f.label}</Chip>
          ))}
        </div>

        <div className="flex items-center justify-between pt-1">
          <p className="text-xs text-muted-foreground">
            {filtradas.length} nota(s) · {totalItens} item(ns)
          </p>
          <div className="inline-flex rounded-full border border-border bg-card p-0.5 text-xs">
            {[["notas", "Por nota"], ["itens", "Todos os itens"]].map(([v, l]) => (
              <button key={v} type="button" onClick={() => setVisao(v)} className={cn("rounded-full px-3 py-1.5 transition-colors", visao === v ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4">
        {isLoading ? (
          <div className="space-y-3 rounded-2xl border border-border/70 bg-card p-5" role="status" aria-label="Carregando notas e itens">{[0, 1, 2, 3].map((key) => <div key={key} className="flex items-center gap-3 py-2"><SkeletonLine className="h-10 w-10 rounded-xl" /><div className="flex-1 space-y-2"><SkeletonLine className="h-3 w-1/2" /><SkeletonLine className="h-2.5 w-1/3" /></div><SkeletonLine className="h-4 w-20 rounded-md" /></div>)}</div>
        ) : filtradas.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-border/70 bg-card px-6 py-14 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-muted-foreground"><ShoppingBasket className="h-5 w-5" strokeWidth={1.6} /></span>
            <p className="font-display text-base">{notas.length === 0 ? `Nenhuma nota em ${monthLabel(month)}` : "Nada encontrado com esses filtros"}</p>
            {notas.length === 0 && <Link to="/escanear" className="text-sm text-primary underline-offset-4 hover:underline">Escanear a primeira nota</Link>}
          </div>
        ) : visao === "notas" ? (
          <ul className="space-y-3">
            {filtradas.map(({ nota, itens }) => {
              const st = statusDaNota(nota);
              const aberta = abertas[nota.id] ?? Boolean(termo);
              const ocupado = salvandoId === nota.id;
              return (
                <li key={nota.id} className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-[0_1px_0_hsl(var(--border)/0.5)]">
                  <button
                    type="button"
                    onClick={() => setAbertas((a) => ({ ...a, [nota.id]: !aberta }))}
                    aria-expanded={aberta}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium">{nota.fornecedor || "Nota sem nome"}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="tabular">{shortDate(nota.data)}</span>
                        <span className="text-border">·</span>
                        <span>{(nota.itens || []).length} item(ns)</span>
                        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium ring-1", statusEstilo[st])}>{statusLabel(st)}</span>
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px]">{formaLabel(nota.forma_pagamento)}</span>
                      </div>
                    </div>
                    <p className="tabular shrink-0 font-display text-lg">{brl(nota.valor_total)}</p>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", aberta && "rotate-180")} />
                  </button>

                  {aberta && (
                    <div className="space-y-3 border-t border-border/60 bg-secondary/20 px-4 py-3.5">
                      {itens.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Esta nota não tem itens lidos. <Link to={`/notas/${nota.id}`} className="text-primary underline-offset-4 hover:underline">Adicionar na nota</Link></p>
                      ) : (
                        <ul className="divide-y divide-border/50">
                          {itens.map((item, idx) => (
                            <li key={idx} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                              <span className="min-w-0 flex-1"><span className="tabular text-muted-foreground">{qtd(item.quantidade ?? 1)}×</span> {item.descricao}</span>
                              <span className="tabular shrink-0">{brl(item.valor_total)}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <StatusBotoes nota={nota} ocupado={ocupado} onMudar={(novo) => mudarStatus(nota, novo)} />
                        <Link to={`/notas/${nota.id}`} className="text-xs text-primary underline-offset-4 hover:underline">Abrir nota completa</Link>
                      </div>

                      {st === "agendado" && (
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          Data agendada
                          <input type="date" value={nota.data_pagamento || ""} onChange={(e) => mudarDataAgendada(nota, e.target.value)} className="h-8 rounded-lg border border-border bg-background px-2 text-foreground" />
                        </label>
                      )}
                      {st !== "agendado" && nota.data_pagamento && st === "pago" && (
                        <p className="text-xs text-muted-foreground">Pago em {dataBr(nota.data_pagamento)}</p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
            <ul className="divide-y divide-border/60">
              {linhasItens.map(({ nota, item, key }) => {
                const st = statusDaNota(nota);
                return (
                  <li key={key}>
                    <Link to={`/notas/${nota.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/40">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium"><span className="tabular text-muted-foreground">{qtd(item.quantidade ?? 1)}×</span> {item.descricao}</p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">{nota.fornecedor} · {shortDate(nota.data)} · {formaLabel(nota.forma_pagamento)}</p>
                      </div>
                      <span className={cn("hidden rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 sm:inline", statusEstilo[st])}>{statusLabel(st)}</span>
                      <span className="tabular shrink-0 text-sm">{brl(item.valor_total)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
