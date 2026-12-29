
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Loader2, Save, Trash2 } from "lucide-react";

import NotaForm from "@/components/NotaForm";
import NotaImagem from "@/components/NotaImagem";
import { atualizarNota, excluirNota, obterNota } from "@/lib/db";
import { brl, categoriaLabel, monthLabel, tipoLabel } from "@/lib/format";
import { LoadingState } from "@/components/LoadingState";

const paraCampos = (nota) => ({
  fornecedor: nota.fornecedor || "",
  cnpj: nota.cnpj || "",
  data: (nota.data || "").slice(0, 10),
  valor_total: nota.valor_total ?? "",
  categoria: nota.categoria || "outros",
  tipo: nota.tipo || "nota_fiscal",
  forma_pagamento: nota.forma_pagamento || "",
  status_pagamento: nota.status_pagamento || "nao_pago",
  data_pagamento: nota.data_pagamento || "",
  observacoes: nota.observacoes || "",
  itens: nota.itens || [],
});

export default function NotaDetalhe() {
  const { notaId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [campos, setCampos] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState("");

  const { data: nota, isLoading } = useQuery({
    queryKey: ["nota", notaId],
    queryFn: () => obterNota(notaId),
  });

  useEffect(() => {
    if (nota) setCampos(paraCampos(nota));
  }, [nota]);

  const salvar = async () => {
    if (!campos) return;
    setSalvando(true);
    setErro("");
    try {
      const data = (campos.data || "").slice(0, 10);
      await atualizarNota(notaId, {
        ...campos,
        valor_total: Number(campos.valor_total) || 0,
        mes: data ? data.slice(0, 7) : nota?.mes,
      });
      await queryClient.invalidateQueries();
          } catch (erroSalvar) {
      setErro(erroSalvar?.message || "Não conseguimos salvar as alterações. Verifique a conexão com o banco.");
    }
    setSalvando(false);
  };

  const excluir = async () => {
    setExcluindo(true);
    setErro("");
    try {
      await excluirNota(notaId);
      await queryClient.invalidateQueries();
      navigate("/");
    } catch {
      setErro("Não conseguimos excluir a nota. Tente novamente.");
      setExcluindo(false);
      setConfirmando(false);
    }
  };

  if (isLoading || !campos) return <LoadingState label="Abrindo os dados da nota…" />;

  return (
    <div className="mx-auto w-full max-w-5xl px-5 pt-8 md:px-10 md:pt-12">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        Base do mês
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl tracking-tight md:text-4xl">{campos.fornecedor || "Nota sem nome"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {tipoLabel(campos.tipo)} · {categoriaLabel(campos.categoria)} ·{" "}
            {nota?.mes ? monthLabel(nota.mes) : "sem mês"}
          </p>
        </div>
        <p className="tabular font-display text-3xl tracking-tight text-primary">{brl(campos.valor_total)}</p>
      </div>

      <div className="mt-7 grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="rounded-2xl border border-border/70 bg-card p-3">
            <NotaImagem arquivoId={nota?.arquivo_id} fileType={nota?.arquivo_tipo} />
          </div>
        </div>

        <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_0_hsl(var(--border)/0.5)]">
          <h2 className="font-display text-lg tracking-tight">Dados da nota</h2>
          <p className="mt-1 text-xs text-muted-foreground">Corrija qualquer informação lida errado.</p>

          <div className="mt-5">
            <NotaForm value={campos} onChange={setCampos} />
          </div>

          {erro && <p className="mt-4 text-sm text-destructive">{erro}</p>}

          {confirmando && (
            <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5">
              <p className="text-sm text-foreground">
                Excluir esta nota da base? O documento e os dados lidos serão removidos.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmando(false)}
                  className="rounded-full border border-border bg-card px-4 py-2 text-sm text-foreground"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={excluir}
                  disabled={excluindo}
                  className="inline-flex items-center gap-2 rounded-full bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground disabled:opacity-60"
                >
                  {excluindo && <Loader2 className="h-4 w-4 animate-spin" />}
                  Excluir definitivamente
                </button>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={salvar}
              disabled={salvando}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition-opacity disabled:opacity-60"
            >
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" strokeWidth={1.75} />}
              {salvando ? "Salvando no banco de dados…" : "Salvar alterações"}
            </button>
            {salvando && (
              <div className="mt-3 basis-full space-y-2" role="status" aria-live="polite">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div className="h-full w-2/5 animate-pulse rounded-full bg-primary" />
                </div>
                <p className="text-center text-xs text-muted-foreground">Enviando alterações e aguardando a confirmação do D1…</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setConfirmando(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive"
              title="Excluir nota"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}