import { brl, categoriaDot, categoriaLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function CategoriaTabela({ rows }) {
  if (!rows.length) {
    return (
      <p className="px-5 py-10 text-center text-sm text-muted-foreground">
        Nenhum gasto lançado neste mês ainda.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border/60">
      {rows.map((row) => (
        <li key={row.value} className="px-4 py-3.5 md:px-5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2">
              <span className={cn("h-2 w-2 shrink-0 rounded-full", categoriaDot[row.value] || categoriaDot.outros)} />
              <span className="truncate text-[15px] text-foreground">{categoriaLabel(row.value)}</span>
            </span>
            <span className="tabular shrink-0 font-display text-base text-foreground">{brl(row.valor)}</span>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.max(row.pct, 2)}%` }} />
            </div>
            <span className="tabular w-28 shrink-0 text-right text-xs text-muted-foreground">
              {row.pct}% · {row.count} {row.count === 1 ? "nota" : "notas"}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}