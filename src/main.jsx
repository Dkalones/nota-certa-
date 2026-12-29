import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import Layout from "@/components/Layout";
import Login from "@/components/Login";
import { LoadingState } from "@/components/LoadingState";
import Home from "@/pages/Home";
import Escanear from "@/pages/Escanear";
import NotaDetalhe from "@/pages/NotaDetalhe";
import Resumo from "@/pages/Resumo";
import Itens from "@/pages/Itens";
import { sincronizarNotasLocais } from "@/lib/db";
import { sairNotaCerta, verificarSessao } from "@/lib/cloud";
import { NotFound } from "@/components/NotFound";
import "./index.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 0, refetchOnWindowFocus: false } } });

function AppRoutes({ onLogout }) {
  return (
    <Routes>
      <Route element={<Layout onLogout={onLogout} />}>
        <Route path="/" element={<Home />} />
        <Route path="/itens" element={<Itens />} />
        <Route path="/resumo" element={<Resumo />} />
        <Route path="/escanear" element={<Escanear />} />
        <Route path="/notas/:notaId" element={<NotaDetalhe />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

function App() {
  const [auth, setAuth] = useState({ loading: true, authenticated: false });

  useEffect(() => {
    let ativo = true;
    verificarSessao()
      .then((authenticated) => { if (ativo) setAuth({ loading: false, authenticated }); })
      .catch(() => { if (ativo) setAuth({ loading: false, authenticated: false }); });
    return () => { ativo = false; };
  }, []);

  const entrar = () => setAuth({ loading: false, authenticated: true });
  const sair = async () => {
    await sairNotaCerta();
    queryClient.clear();
    setAuth({ loading: false, authenticated: false });
  };

  useEffect(() => {
    if (auth.authenticated && import.meta.env.PROD) {
      sincronizarNotasLocais().catch((error) => console.error("Falha ao sincronizar notas locais:", error));
    }
  }, [auth.authenticated]);

  if (auth.loading) {
    return <main className="min-h-screen bg-background"><LoadingState label="Verificando acesso seguro…" /></main>;
  }
  if (!auth.authenticated) return <Login onSuccess={entrar} />;

  return <BrowserRouter><AppRoutes onLogout={sair} /></BrowserRouter>;
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
