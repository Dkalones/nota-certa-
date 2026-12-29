import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import Layout from "@/components/Layout";
import Login from "@/components/Login";
import { NotFound } from "@/components/NotFound";
import Home from "@/pages/Home";
import Escanear from "@/pages/Escanear";
import NotaDetalhe from "@/pages/NotaDetalhe";
import Resumo from "@/pages/Resumo";
import Itens from "@/pages/Itens";
import { temSessao, encerrarSessao } from "@/lib/cloud";
import { sincronizarNotasLocais } from "@/lib/db";
import "./index.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 0, refetchOnWindowFocus: false } } });

function AppRoutes() {
  const [autenticado, setAutenticado] = useState(temSessao);
  const [sincronizando, setSincronizando] = useState(false);
  const [erroSync, setErroSync] = useState("");

  const concluirLogin = useCallback(() => setAutenticado(true), []);
  useEffect(() => {
    const expirada = () => { encerrarSessao(); setAutenticado(false); };
    window.addEventListener("nota-certa:session-expired", expirada);
    return () => window.removeEventListener("nota-certa:session-expired", expirada);
  }, []);

  useEffect(() => {
    if (!autenticado) return;
    let ativo = true;
    setSincronizando(true);
    sincronizarNotasLocais()
      .then(() => { if (ativo) setErroSync(""); })
      .catch((e) => { if (ativo) setErroSync(e.message || "Não foi possível sincronizar os dados."); })
      .finally(() => { if (ativo) setSincronizando(false); });
    return () => { ativo = false; };
  }, [autenticado]);

  if (!autenticado) return <Login onSuccess={concluirLogin} />;
  return <>
    {erroSync && <div role="alert" className="fixed inset-x-0 top-0 z-50 bg-destructive px-4 py-2 text-center text-xs text-destructive-foreground">{erroSync}</div>}
    {sincronizando && <div className="fixed inset-x-0 top-0 z-40 flex items-center justify-center gap-2 bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"><span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-r-transparent" /> Sincronizando suas notas com segurança…</div>}
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/itens" element={<Itens />} />
        <Route path="/resumo" element={<Resumo />} />
        <Route path="/escanear" element={<Escanear />} />
        <Route path="/notas/:notaId" element={<NotaDetalhe />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </>;
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter><AppRoutes /></BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
