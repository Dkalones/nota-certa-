import { useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpen, DatabaseBackup, PieChart, ReceiptText, ScanLine, ShoppingBasket, Upload } from "lucide-react";
import { exportarBackup, importarBackup } from "@/lib/db";
import { verificarConexaoD1 } from "@/lib/cloud";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "Base do mês", icon: BookOpen },
  { to: "/itens", label: "Itens comprados", icon: ShoppingBasket },
  { to: "/resumo", label: "Resumo do mês", icon: PieChart },
  { to: "/escanear", label: "Escanear nota", icon: ScanLine },
];

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
        <ReceiptText className="h-4.5 w-4.5" strokeWidth={1.75} />
      </span>
      <span className="leading-tight">
        <span className="block font-display text-lg tracking-tight">Nota Certa</span>
        <span className="block text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          Restaurante &amp; bistrô
        </span>
      </span>
    </Link>
  );
}

export default function Layout({ onLogout }) {
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const inputRef = useRef(null);
  const [conexaoD1, setConexaoD1] = useState("verificando");

  useEffect(() => {
    let ativo = true;
    const verificar = () => verificarConexaoD1()
      .then(() => { if (ativo) setConexaoD1("conectado"); })
      .catch(() => { if (ativo) setConexaoD1("offline"); });
    const receberStatus = (event) => {
      if (ativo) setConexaoD1(event.detail?.connected ? "conectado" : "offline");
    };
    window.addEventListener("nota-certa:d1-status", receberStatus);
    verificar();
    return () => {
      ativo = false;
      window.removeEventListener("nota-certa:d1-status", receberStatus);
    };
  }, []);

  const indicadorD1 = (
    <div className="flex items-center gap-2 px-3 py-2 text-xs" role="status" aria-live="polite">
      <span className={cn("h-2 w-2 shrink-0 rounded-full", conexaoD1 === "conectado" ? "bg-emerald-500" : conexaoD1 === "offline" ? "bg-destructive" : "animate-pulse bg-amber-500")} />
      <span className={conexaoD1 === "conectado" ? "hidden text-emerald-700 dark:text-emerald-400 sm:inline" : conexaoD1 === "offline" ? "hidden text-destructive sm:inline" : "hidden text-muted-foreground sm:inline"}>
        {conexaoD1 === "conectado" ? "Banco de dados conectado" : conexaoD1 === "offline" ? "Sem conexão com o banco" : "Verificando banco de dados…"}
      </span>
      <span className={cn("sm:hidden", conexaoD1 === "conectado" ? "text-emerald-700 dark:text-emerald-400" : conexaoD1 === "offline" ? "text-destructive" : "text-muted-foreground")}>
        {conexaoD1 === "conectado" ? "D1 ok" : conexaoD1 === "offline" ? "D1 offline" : "D1…"}
      </span>
    </div>
  );
  const active = (to) => (to === "/" ? pathname === "/" : pathname.startsWith(to));

  const baixarBackup = async () => {
    const dados = await exportarBackup();
    const url = URL.createObjectURL(new Blob([JSON.stringify(dados)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `nota-certa-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const restaurar = async (file) => {
    if (!file) return;
    try {
      const qtd = await importarBackup(JSON.parse(await file.text()));
      await queryClient.invalidateQueries();
      alert(`${qtd} nota(s) restaurada(s).`);
    } catch {
      alert("Não foi possível ler esse arquivo de backup.");
    }
  };

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-border/70 bg-sidebar/80 px-5 py-7 backdrop-blur lg:flex">
        <Brand />
        <nav className="mt-10 flex flex-1 flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className={cn(
                "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                active(to)
                  ? "bg-card text-foreground shadow-sm ring-1 ring-border/60"
                  : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" strokeWidth={1.75} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="mb-3 rounded-xl bg-card/70 py-1 ring-1 ring-border/60">{indicadorD1}</div>
        <div className="space-y-1 border-t border-border/70 pt-4">
          <p className="px-3 pb-1 text-[11px] leading-snug text-muted-foreground">Notas sincronizadas na nuvem. Faça backups periódicos.</p>
          <button type="button" onClick={baixarBackup} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-card/60 hover:text-foreground">
            <DatabaseBackup className="h-4 w-4" strokeWidth={1.75} /> Baixar backup
          </button>
          <button type="button" onClick={() => inputRef.current?.click()} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-card/60 hover:text-foreground">
            <Upload className="h-4 w-4" strokeWidth={1.75} /> Restaurar backup
          </button>
          <button type="button" onClick={onLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-card/60 hover:text-foreground">
            Sair da conta
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border/70 bg-background/85 px-5 py-3 backdrop-blur lg:hidden">
        <Brand />
        <div className="flex items-center gap-1">{indicadorD1}
          <button type="button" onClick={baixarBackup} title="Baixar backup" className="rounded-lg p-2 text-muted-foreground hover:bg-card hover:text-foreground">
            <DatabaseBackup className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button type="button" onClick={() => inputRef.current?.click()} title="Restaurar backup" className="rounded-lg p-2 text-muted-foreground hover:bg-card hover:text-foreground">
            <Upload className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button type="button" onClick={onLogout} title="Sair" className="rounded-lg px-2 py-2 text-xs text-muted-foreground hover:bg-card hover:text-foreground">
            Sair
          </button>
        </div>
      </header>
      <input ref={inputRef} type="file" accept="application/json" className="hidden" onChange={(e) => { restaurar(e.target.files?.[0]); e.target.value = ""; }} />

      <div className="lg:pl-64">
        <main className="pb-28 lg:pb-12"><Outlet /></main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-border/70 bg-card/95 backdrop-blur lg:hidden">
        {NAV.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className={cn(
              "flex flex-col items-center gap-1 py-3 text-[10px] tracking-wide transition-colors",
              active(to) ? "text-primary" : "text-muted-foreground",
            )}
          >
            <Icon className="h-5 w-5" strokeWidth={1.75} />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}