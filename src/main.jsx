import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import Layout from "@/components/Layout";
import { NotFound } from "@/components/NotFound";
import Home from "@/pages/Home";
import Escanear from "@/pages/Escanear";
import NotaDetalhe from "@/pages/NotaDetalhe";
import Resumo from "@/pages/Resumo";
import Itens from "@/pages/Itens";
import "./index.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 0, refetchOnWindowFocus: false } } });

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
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
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  window.addEventListener("load", () => {
    import("@/lib/db").then(({ sincronizarNotasLocais }) =>
      sincronizarNotasLocais().catch((error) => console.error("Falha ao sincronizar notas:", error))
    );
  });
}
