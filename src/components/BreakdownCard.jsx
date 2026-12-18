import { cn } from "@/lib/utils";
import { brl } from "@/lib/format";

export default function BreakdownCard({ title, items, emptyLabel = "Nada por aqui ainda" }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);

  return (
    <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_0_hsl(var(--border)/0.5)]">
      <h2 className="font-display text-base tracking-tight text-foreground">{title}</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul className="mt-4 space-y-3.5">
          {items.map((item) => {
            const share = total > 0 ? Math.round((item.value / total) * 100) : 0;
            return (
              <li key={item.label}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    {item.dot && <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", item.dot)} />}
                    <span className="truncate text-foreground">{item.label}</span>
                  </span>
                  <span className="tabular shrink-0 text-muted-foreground">{brl(item.value)}</span>
                </div>
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className={cn("h-full rounded-full", item.bar || "bg-primary/70")}
                    style={{ width: `${Math.max(share, 3)}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}