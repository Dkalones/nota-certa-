
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Camera, FileUp, Loader2, PencilLine, RotateCcw, Save } from "lucide-react";

import NotaForm from "@/components/NotaForm";
import NotaImagem from "@/components/NotaImagem";
import { buscarDuplicada, criarNota, naturezaDoTipo, salvarArquivo } from "@/lib/db";
import { lerNota, preaquecer } from "@/lib/extract";

const CAMPOS_VAZIOS = {
  fornecedor: "",
  cnpj: "",
  data: "",
  valor_total: "",
  categoria: "insumos",
  tipo: "nota_fiscal",
  forma_pagamento: "",
  status_pagamento: "nao_pago",
  data_pagamento: "",
  observacoes: "",
  itens: [],
};

const hoje = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export default function Escanear() {
  const [stage, setStage] = useState("escolher");
  const [etapa, setEtapa] = useState("");
  const [progresso, setProgresso] = useState(0);

  useEffect(() => {
    preaquecer(); // baixa o motor de OCR enquanto você escolhe a foto
  }, []);
  const [arquivo, setArquivo] = useState(null);
  const [campos, setCampos] = useState(CAMPOS_VAZIOS);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [arquivoStatus, setArquivoStatus] = useState("");
  const [duplicada, setDuplicada] = useState(null);

  const cameraRef = useRef(null);
  const arquivoRef = useRef(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const ler = async (file) => {
    if (!file) return;
    setErro("");
    setEtapa("Preparando o documento…");
    setProgresso(3);
    setStage("lendo");

    const tipo = (file.type === "application/pdf" || /\.pdf$/i.test(file.name || "")) ? "pdf" : "imagem";
    // A imagem fica apenas em memória durante a conferência. Nada é gravado no D1/IndexedDB nesta etapa.
    setArquivo({ file, tipo, nome: file.name || "documento" });
    setArquivoStatus("Documento temporário para conferência. Ele só será salvo quando você confirmar.");

    try {
      const { nota, origem, aprendeu } = await lerNota(file, {
        onEtapa: (mensagem) => {
          setEtapa(mensagem);
          const percentual = String(mensagem).match(/(\d{1,3})%/);
          if (percentual) setProgresso(Math.min(100, Number(percentual[1])));
          else if (/alternativa|conferir/i.test(mensagem)) setProgresso((atual) => Math.max(atual, 85));
        },
      });
      if (nota) {
        setCampos({ ...CAMPOS_VAZIOS, ...nota, data: nota.data || hoje() });
        if (origem === "ocr") setErro("Leitura automática concluída sem IA. Confira fornecedor, data, CNPJ, valor e itens antes de salvar.");
        else if (origem === "pdf") setErro("Dados lidos do texto do PDF. Confira antes de salvar.");
        else if (aprendeu) setErro("");
      } else {
        setCampos({ ...CAMPOS_VAZIOS, data: hoje() });
        setErro("Não foi possível ler o documento automaticamente. Preencha os dados abaixo.");
      }
    } catch (erroLeitura) {
      console.error("Falha ao ler documento:", erroLeitura);
      setCampos({ ...CAMPOS_VAZIOS, data: hoje() });
      setErro("Ocorreu um problema durante a leitura. O arquivo foi mantido; você pode preencher os dados manualmente ou tentar novamente.");
    } finally {
      setEtapa("");
      setProgresso(0);
      setStage("revisar");
    }
  };

  const salvar = async (forcar = false) => {
    if (!campos.fornecedor.trim() || !Number(campos.valor_total)) {
      setErro("Informe o fornecedor e o valor total para salvar.");
      return;
    }
    setSalvando(true);
    setErro("");
    try {
      const data = campos.data || hoje();
      if (forcar !== true) {
        const igual = await buscarDuplicada({ ...campos, data });
        if (igual) {
          setDuplicada(igual);
          setSalvando(false);
          return;
        }
      }
      // O anexo só é persistido depois da confirmação explícita no botão Salvar.
      const anexo = arquivo?.file ? await salvarArquivo(arquivo.file) : null;
      const criada = await criarNota({
        ...campos,
        valor_total: Number(campos.valor_total) || 0,
        mes: data.slice(0, 7),
        arquivo_id: anexo?.id || "",
        arquivo_tipo: arquivo?.tipo || "imagem",
        arquivo_nome: arquivo?.nome || "",
      });
      await queryClient.invalidateQueries();
      navigate(`/notas/${criada.id}`);
    } catch (erroSalvar) {
      setErro(erroSalvar?.message || "Não conseguimos salvar a nota. Verifique a conexão com o banco e tente novamente.");
      setSalvando(false);
    }
  };

  const reiniciar = () => {
    setArquivo(null);
    setArquivoStatus("");
    setDuplicada(null);
    setCampos(CAMPOS_VAZIOS);
    setErro("");
    setStage("escolher");
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-5 pt-8 md:px-10 md:pt-12">
      <p className="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">Escanear</p>
      <h1 className="mt-2 font-display text-3xl tracking-tight md:text-4xl">Nova nota na base</h1>
      <p className="mt-2 max-w-xl text-sm text-muted-foreground">
        Fotografe a nota fiscal, o cupom ou o recibo. A IA identifica fornecedor, CNPJ, data, valor e itens para você revisar antes de salvar.
      </p>

      {stage === "escolher" && (
        <div className="mt-8 rounded-2xl border border-dashed border-border bg-card/70 p-8 text-center shadow-[0_1px_0_hsl(var(--border)/0.5)]">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-primary">
            <Camera className="h-6 w-6" strokeWidth={1.6} />
          </span>
          <h2 className="mt-4 font-display text-lg tracking-tight">Comece pela imagem</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Enquadre o documento inteiro, com boa luz. Fotos e PDFs são aceitos.
          </p>

          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition-transform hover:-translate-y-0.5 sm:w-auto"
            >
              <Camera className="h-4 w-4" strokeWidth={1.75} />
              Tirar foto
            </button>
            <button
              type="button"
              onClick={() => arquivoRef.current?.click()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-border bg-card px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary sm:w-auto"
            >
              <FileUp className="h-4 w-4" strokeWidth={1.75} />
              Escolher arquivo
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setCampos({ ...CAMPOS_VAZIOS, data: hoje() });
              setStage("revisar");
            }}
            className="mt-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            <PencilLine className="h-4 w-4" strokeWidth={1.75} />
            Lançar sem foto
          </button>

          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(event) => { const f = event.target.files?.[0]; event.target.value = ""; ler(f); }}
          />
          <input
            ref={arquivoRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(event) => { const f = event.target.files?.[0]; event.target.value = ""; ler(f); }}
          />

          {arquivoStatus && <p className="mt-4 text-sm text-emerald-700 dark:text-emerald-400" role="status">{arquivoStatus}</p>}
          {erro && <p className="mt-4 text-sm text-destructive">{erro}</p>}
        </div>
      )}

      {stage === "lendo" && (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-border/70 bg-card p-12 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          <p className="font-display text-lg">Lendo a nota…</p>
          {arquivoStatus && <p className="text-xs text-emerald-700 dark:text-emerald-400" role="status">{arquivoStatus}</p>}
          <p className="min-h-5 text-sm text-muted-foreground" aria-live="polite">{etapa || "Preparando o documento para leitura."}</p>
          <div className="mt-2 h-2 w-full max-w-xs overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label="Leitura do documento em andamento">
            <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.max(3, progresso)}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
            <span className={progresso >= 12 ? "font-medium text-primary" : ""}>Preparação</span>
            <span aria-hidden="true">·</span>
            <span className={progresso >= 38 ? "font-medium text-primary" : ""}>Leitura inteligente</span>
            <span aria-hidden="true">·</span>
            <span className={progresso >= 88 ? "font-medium text-primary" : ""}>Conferência</span>
          </div>
          <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">Estamos priorizando a leitura por IA. Se algum dado importante ou os itens não forem identificados, faremos uma segunda leitura local para tentar completar o resultado.</p>
        </div>
      )}

      {stage === "revisar" && (
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            {arquivo && (
              <div className="rounded-2xl border border-border/70 bg-card p-3">
                {arquivoStatus && <p className="mb-2 text-xs text-muted-foreground" role="status">{arquivoStatus}</p>}
                <p className="mb-2 truncate text-xs font-medium text-foreground" title={arquivo.nome}>{arquivo.nome}</p>
                <NotaImagem file={arquivo.file} arquivoId={arquivo?.id} fileType={arquivo?.tipo} />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => arquivoRef.current?.click()}
                className="inline-flex items-center gap-2 text-sm text-primary underline-offset-4 hover:underline"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
                Enviar outra imagem / tentar novamente
              </button>
              <button
                type="button"
                onClick={reiniciar}
                className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                Escanear outro documento
              </button>
            </div>
            <input
              ref={arquivoRef}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(event) => { const f = event.target.files?.[0]; event.target.value = ""; if (f) ler(f); }}
            />
          </div>

          <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_0_hsl(var(--border)/0.5)]">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-lg tracking-tight">Confira os dados lidos</h2>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Ajuste os dados. Nada será registrado até você clicar em Salvar.
            </p>

            <div className="mt-5">
              <NotaForm value={campos} onChange={setCampos} />
            </div>

            {erro && <p className="mt-4 text-sm text-destructive">{erro}</p>}

            {duplicada && (
              <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm">
                <p className="flex items-center gap-2 font-medium text-foreground">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />{" "}
                  {naturezaDoTipo(duplicada.tipo) !== naturezaDoTipo(campos.tipo) ? "Parece a mesma compra de uma nota já lançada" : "Parece que essa nota já foi lançada"}
                </p>
                <p className="mt-1 text-muted-foreground">
                  {naturezaDoTipo(duplicada.tipo) !== naturezaDoTipo(campos.tipo)
                    ? "Nota fiscal e comprovante do cartão, com mesma data, valor e fornecedor. Lançar os dois conta o gasto em dobro."
                    : "Mesma data, valor e fornecedor de uma nota existente."}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Link to={`/notas/${duplicada.id}`} className="text-primary underline-offset-4 hover:underline">
                    Ver a nota existente
                  </Link>
                  <button type="button" onClick={() => salvar(true)} className="rounded-full border border-border bg-card px-3 py-1.5 text-foreground">
                    Salvar mesmo assim
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => salvar()}
              disabled={salvando}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition-opacity disabled:opacity-60"
            >
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" strokeWidth={1.75} />}
              {salvando ? "Salvando nota e anexo…" : "Salvar"}
            </button>
            {salvando && (
              <div className="mt-3 space-y-2" role="status" aria-live="polite">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div className="h-full w-2/5 animate-pulse rounded-full bg-primary" />
                </div>
                <p className="text-center text-xs text-muted-foreground">Gravando a nota e seu anexo após sua confirmação. Não feche esta tela.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}