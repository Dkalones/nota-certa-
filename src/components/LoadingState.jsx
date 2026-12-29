import { LoaderCircle, ReceiptText } from "lucide-react";

export function LoadingState({ label = "Carregando informações…", compact = false }) {
  return (
    <div className={compact ? "flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground" : "flex min-h-[48vh] flex-col items-center justify-center gap-4 px-6 text-center"} role="status" aria-live="polite">
      <span className={compact ? "flex h-9 w-9 items-center justify-center rounded-xl bg-secondary text-primary" : "flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-primary"}>
        {compact ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <ReceiptText className="h-6 w-6" />}
      </span>
      <span className="flex flex-col items-center gap-1">
        <span className="font-medium text-foreground">{label}</span>
        {!compact && <span className="text-xs text-muted-foreground">Só um instante. Estamos buscando seus dados com segurança.</span>}
      </span>
    </div>
  );
}

export function SkeletonLine({ className = "" }) {
  return <span aria-hidden="true" className={`block animate-pulse rounded-full bg-secondary/90 ${className}`} />;
}

export function SkeletonCards({ count = 3 }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3" aria-label="Carregando indicadores">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-2xl border border-border/70 bg-card p-5">
          <SkeletonLine className="h-2.5 w-24" />
          <SkeletonLine className="mt-4 h-8 w-32 rounded-lg" />
          <SkeletonLine className="mt-3 h-2.5 w-28" />
        </div>
      ))}
    </div>
  );
}
