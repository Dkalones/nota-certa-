import { Link } from "react-router-dom";
import { categoriaDot, categoriaLabel, brl, formaLabel, shortDate, statusDaNota, statusEstilo, statusLabel, tipoLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

function MiniReceipt() {
  return (
    <span className="flex h-12 w-9 shrink-0 flex-col justify-center gap-1 rounded-[3px] border border-border/80 bg-[hsl(40_60%_97%)] px-1.5 shadow-sm">
      <span className="h-px w-full bg-foreground/15" />
      <span className="h-px w-2/3 bg-foreground/15" />
      <span className="h-px w-full bg-foreground/15" />
      <span className="h-px w-1/2 bg-foreground/15" />
    </span>
  );
}

export default function NotaRow({ nota }) {
  return (
    <Link
      to={`/notas/${nota.id}`}
      className="group flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-secondary/40 md:px-5"
    >
      <MiniReceipt />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium text-foreground">{nota.fornecedor}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className={cn("h-1.5 w-1.5 rounded-full", categoriaDot[nota.categoria] || categoriaDot.outros)} />
            {categoriaLabel(nota.categoria)}
          </span>
          <span className="text-border">·</span>
          <span>{tipoLabel(nota.tipo)}</span>
          <span className="text-border">·</span>
          <span className="tabular">{shortDate(nota.data)}</span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium ring-1", statusEstilo[statusDaNota(nota)])}>{statusLabel(statusDaNota(nota))}</span>
          {nota.forma_pagamento && nota.forma_pagamento !== "outro" && (
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">{formaLabel(nota.forma_pagamento)}</span>
          )}
        </div>
      </div>
      <p className="tabular shrink-0 font-display text-lg text-foreground">{brl(nota.valor_total)}</p>
    </Link>
  );
}