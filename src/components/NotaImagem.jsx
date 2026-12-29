import { useEffect, useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { obterArquivo } from "@/lib/db";

export default function NotaImagem({ arquivoId, fileType = "imagem", file = null }) {
  const [url, setUrl] = useState(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    let alive = true;
    let objeto = null;
    setUrl(null);
    setErro(false);
    if (file) {
      objeto = URL.createObjectURL(file);
      setUrl(objeto);
      return () => { alive = false; URL.revokeObjectURL(objeto); };
    }
    if (!arquivoId) return;
    obterArquivo(arquivoId)
      .then((blob) => {
        if (!alive) return;
        if (!blob) return setErro(true);
        objeto = URL.createObjectURL(blob);
        setUrl(objeto);
      })
      .catch(() => alive && setErro(true));
    return () => {
      alive = false;
      if (objeto) URL.revokeObjectURL(objeto);
    };
  }, [arquivoId, file]);

  if (!arquivoId && !file) {
    return (
      <div className="flex h-full min-h-[280px] items-center justify-center rounded-xl border border-dashed border-border bg-secondary/40 p-6 text-center text-sm text-muted-foreground">
        Nenhum arquivo digitalizado anexado.
      </div>
    );
  }
  if (erro) {
    return (
      <div className="flex h-full min-h-[280px] items-center justify-center rounded-xl border border-border bg-secondary/40 p-6 text-center text-sm text-muted-foreground">
        Não foi possível abrir o arquivo.
      </div>
    );
  }
  if (!url) {
    return (
      <div className="flex h-full min-h-[280px] items-center justify-center rounded-xl border border-border bg-secondary/40">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (fileType === "pdf") {
    return (
      <div className="space-y-2">
        <iframe src={url} title="Documento digitalizado" className="h-[420px] w-full rounded-xl border border-border bg-white" />
        <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
          Abrir PDF em nova aba
        </a>
      </div>
    );
  }
  return <img src={url} alt="Nota digitalizada" className="max-h-[560px] w-full rounded-xl border border-border bg-white object-contain" />;
}
