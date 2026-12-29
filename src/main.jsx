import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import Layout from "@/components/Layout";
import Home from "@/pages/Home";
import Escanear from "@/pages/Escanear";
import NotaDetalhe from "@/pages/NotaDetalhe";
import Resumo from "@/pages/Resumo";
import Itens from "@/pages/Itens";
import { sincronizarNotasLocais } from "@/lib/db";
import "./index.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 0, refetchOnWindowFocus: false } } });

function AppRoutes() {
  return (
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
  );
}

import { NotFound } from "@/components/NotFound";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter><AppRoutes /></BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  window.addEventListener("load", () => {
    sincronizarNotasLocais().catch((error) => console.error("Falha ao sincronizar notas:", error));
  });
}
