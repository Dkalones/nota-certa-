import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2 } from "lucide-react";
import { CATEGORIAS, FORMAS_PAGAMENTO, GRUPOS_CATEGORIA, STATUS_PAGAMENTO, TIPOS, brl } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function NotaForm({ value, onChange }) {
  const set = (patch) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="fornecedor">Fornecedor</Label>
        <Input
          id="fornecedor"
          value={value.fornecedor || ""}
          onChange={(event) => set({ fornecedor: event.target.value })}
          placeholder="Ex.: Distribuidora Vale Verde"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="cnpj">CNPJ</Label>
          <Input
            id="cnpj"
            value={value.cnpj || ""}
            onChange={(event) => set({ cnpj: event.target.value })}
            placeholder="00.000.000/0000-00"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="valor">Valor total (R$)</Label>
          <Input
            id="valor"
            type="number"
            step="0.01"
            min="0"
            inputMode="decimal"
            value={value.valor_total ?? ""}
            onChange={(event) => set({ valor_total: event.target.value === "" ? "" : Number(event.target.value) })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="data">Data</Label>
          <Input
            id="data"
            type="date"
            value={value.data || ""}
            onChange={(event) => set({ data: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Tipo de documento</Label>
          <Select value={value.tipo || "nota_fiscal"} onValueChange={(tipo) => set({ tipo })}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TIPOS.map((tipo) => (
                <SelectItem key={tipo.value} value={tipo.value}>
                  {tipo.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Categoria do gasto</Label>
        <Select value={value.categoria || "outros"} onValueChange={(categoria) => set({ categoria })}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-80">
            {GRUPOS_CATEGORIA.map((grupo) => (
              <SelectGroup key={grupo}>
                <SelectLabel>{grupo}</SelectLabel>
                {CATEGORIAS.filter((categoria) => categoria.grupo === grupo).map((categoria) => (
                  <SelectItem key={categoria.value} value={categoria.value}>
                    {categoria.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-3 rounded-2xl border border-border/70 bg-secondary/30 p-3.5">
        <div className="space-y-1.5">
          <Label>Forma de pagamento</Label>
          <Select value={value.forma_pagamento || "outro"} onValueChange={(forma_pagamento) => set({ forma_pagamento })}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FORMAS_PAGAMENTO.map((forma) => (
                <SelectItem key={forma.value} value={forma.value}>
                  {forma.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Situação do pagamento</Label>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Situação do pagamento">
            {STATUS_PAGAMENTO.map((st) => {
              const ativo = (value.status_pagamento || "nao_pago") === st.value;
              return (
                <button
                  key={st.value}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  onClick={() => set({ status_pagamento: st.value })}
                  className={cn(
                    "rounded-xl border px-2 py-2 text-sm transition-colors",
                    ativo ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>

        {(value.status_pagamento === "agendado" || value.status_pagamento === "pago") && (
          <div className="space-y-1.5">
            <Label htmlFor="data_pagamento">{value.status_pagamento === "agendado" ? "Data agendada" : "Pago em"}</Label>
            <Input id="data_pagamento" type="date" value={value.data_pagamento || ""} onChange={(event) => set({ data_pagamento: event.target.value })} />
          </div>
        )}
      </div>

      <ItensEditor itens={value.itens || []} total={Number(value.valor_total) || 0} onChange={(itens) => set({ itens })} onUsarSoma={(soma) => set({ valor_total: soma })} />

      <div className="space-y-1.5">
        <Label htmlFor="observacoes">Observações</Label>
        <Textarea
          id="observacoes"
          rows={2}
          value={value.observacoes || ""}
          onChange={(event) => set({ observacoes: event.target.value })}
          placeholder="Pagamento no boleto, entrega na terça..."
        />
      </div>
    </div>
  );
}

function ItensEditor({ itens, total, onChange, onUsarSoma }) {
  const soma = Math.round(itens.reduce((t, i) => t + (Number(i.valor_total) || 0), 0) * 100) / 100;
  const atualiza = (idx, patch) => onChange(itens.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  const num = (v) => (v === "" ? "" : Number(v));
  const diferente = itens.length > 0 && total > 0 && Math.abs(soma - total) > 0.05;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label>Itens da nota {itens.length ? `(${itens.length})` : ""}</Label>
        <button
          type="button"
          onClick={() => onChange([...itens, { descricao: "", quantidade: 1, valor_total: "" }])}
          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <Plus className="h-3.5 w-3.5" /> Adicionar item
        </button>
      </div>

      {itens.length > 0 && (
        <ul className="space-y-2">
          {itens.map((item, idx) => (
            <li key={idx} className="grid grid-cols-[1fr_auto] gap-2 rounded-xl border border-border/70 bg-secondary/30 p-2 sm:grid-cols-[1fr_4.5rem_6.5rem_auto]">
              <Input aria-label="Descrição do item" className="col-span-2 h-9 sm:col-span-1" value={item.descricao || ""} onChange={(e) => atualiza(idx, { descricao: e.target.value })} placeholder="Descrição" />
              <Input aria-label="Quantidade" className="h-9" type="number" step="0.001" min="0" inputMode="decimal" value={item.quantidade ?? ""} onChange={(e) => atualiza(idx, { quantidade: num(e.target.value) })} placeholder="Qtd" />
              <Input aria-label="Valor do item" className="h-9" type="number" step="0.01" min="0" inputMode="decimal" value={item.valor_total ?? ""} onChange={(e) => atualiza(idx, { valor_total: num(e.target.value) })} placeholder="R$" />
              <button type="button" aria-label="Remover item" onClick={() => onChange(itens.filter((_, i) => i !== idx))} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-destructive">
                <Trash2 className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {diferente && (
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          A soma dos itens ({brl(soma)}) é diferente do total ({brl(total)}).
          <button type="button" onClick={() => onUsarSoma(soma)} className="text-primary underline-offset-4 hover:underline">
            Usar a soma como total
          </button>
        </p>
      )}
    </div>
  );
}
