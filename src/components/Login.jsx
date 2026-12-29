import { useState } from "react";
import { Loader2, LockKeyhole, ReceiptText } from "lucide-react";
import { entrarNotaCerta } from "@/lib/cloud";

export default function Login({ onSuccess }) {
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    if (!password || loading) return;
    setLoading(true); setError("");
    try { await entrarNotaCerta(password); onSuccess(); }
    catch (e) { setError(e.message || "Não foi possível entrar. Verifique a conexão e tente novamente."); }
    finally { setLoading(false); }
  };

  return <main className="flex min-h-screen items-center justify-center bg-background px-5 py-10">
    <form onSubmit={submit} className="w-full max-w-sm rounded-3xl border border-border bg-card p-7 shadow-xl">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground"><ReceiptText className="h-7 w-7" /></span>
      <h1 className="mt-5 text-center font-display text-3xl">Nota Certa</h1>
      <p className="mt-2 text-center text-sm text-muted-foreground">Entre para acessar as notas compartilhadas.</p>
      <label htmlFor="senha-app" className="mt-7 block text-sm font-medium">Senha de acesso</label>
      <div className="relative mt-2">
        <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input id="senha-app" autoComplete="current-password" type="password" value={password} onChange={e=>setPassword(e.target.value)} className="h-11 w-full rounded-xl border border-input bg-background pl-10 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="Digite a senha compartilhada" required />
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <button disabled={loading || !password} className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
        {loading ? <><Loader2 className="h-4 w-4 animate-spin" /> Verificando acesso…</> : "Entrar"}
      </button>
      <p className="mt-4 text-center text-xs text-muted-foreground">Acesso protegido e dados sincronizados na nuvem.</p>
    </form>
  </main>;
}
