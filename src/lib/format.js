const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export const brl = (value) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value) || 0);

export const currentMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};

export const shiftMonth = (key, delta) => {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

export const monthLabel = (key, { short = false } = {}) => {
  const [year, month] = key.split("-").map(Number);
  const name = MONTHS[month - 1] ?? "";
  if (short) return `${name.slice(0, 3)} ${year}`;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${year}`;
};

export const shortDate = (iso) => {
  if (!iso) return "—";
  const [, month, day] = iso.split("-");
  return `${day}/${month}`;
};

export const GRUPOS_CATEGORIA = ["Alimentos e bebidas", "Operação", "Administrativo"];

export const CATEGORIAS = [
  { value: "carnes", label: "Carnes e aves", grupo: "Alimentos e bebidas" },
  { value: "pescados", label: "Pescados e frutos do mar", grupo: "Alimentos e bebidas" },
  { value: "hortifruti", label: "Hortifruti", grupo: "Alimentos e bebidas" },
  { value: "laticinios", label: "Laticínios e frios", grupo: "Alimentos e bebidas" },
  { value: "padaria", label: "Padaria e confeitaria", grupo: "Alimentos e bebidas" },
  { value: "mercearia", label: "Mercearia e secos", grupo: "Alimentos e bebidas" },
  { value: "congelados", label: "Congelados", grupo: "Alimentos e bebidas" },
  { value: "bebidas", label: "Bebidas", grupo: "Alimentos e bebidas" },
  { value: "insumos", label: "Insumos (geral)", grupo: "Alimentos e bebidas" },
  { value: "embalagens", label: "Embalagens e descartáveis", grupo: "Operação" },
  { value: "limpeza", label: "Limpeza e higiene", grupo: "Operação" },
  { value: "utensilios", label: "Utensílios e equipamentos", grupo: "Operação" },
  { value: "uniformes", label: "Uniformes e EPI", grupo: "Operação" },
  { value: "manutencao", label: "Manutenção", grupo: "Operação" },
  { value: "utilidades", label: "Gás, água e energia", grupo: "Operação" },
  { value: "aluguel", label: "Aluguel e condomínio", grupo: "Administrativo" },
  { value: "servicos", label: "Serviços", grupo: "Administrativo" },
  { value: "transporte", label: "Transporte e frete", grupo: "Administrativo" },
  { value: "marketing", label: "Marketing e delivery", grupo: "Administrativo" },
  { value: "tecnologia", label: "Sistemas e tecnologia", grupo: "Administrativo" },
  { value: "taxas", label: "Taxas e impostos", grupo: "Administrativo" },
  { value: "outros", label: "Outros", grupo: "Administrativo" },
];

export const categoriaLabel = (value) =>
  CATEGORIAS.find((item) => item.value === value)?.label ?? "Outros";

export const categoriaDot = {
  carnes: "bg-[#A8543F]",
  pescados: "bg-[#4F8C86]",
  hortifruti: "bg-[#6E8A6B]",
  laticinios: "bg-[#C2A86B]",
  padaria: "bg-[#C0873F]",
  mercearia: "bg-[#8A7A5C]",
  congelados: "bg-[#7C93A8]",
  bebidas: "bg-[#A06B8A]",
  insumos: "bg-[#8C9A7E]",
  embalagens: "bg-[#9A8FA8]",
  limpeza: "bg-[#6E9AA8]",
  utensilios: "bg-[#8A8F99]",
  uniformes: "bg-[#7A6F9A]",
  manutencao: "bg-[#96705A]",
  utilidades: "bg-[#B99A4E]",
  aluguel: "bg-[#6F7A6A]",
  servicos: "bg-[#7B7F8C]",
  transporte: "bg-[#6B7F94]",
  marketing: "bg-[#A85C7A]",
  tecnologia: "bg-[#5F6B9A]",
  taxas: "bg-[#8C6A5A]",
  outros: "bg-[#9A9385]",
};

export const TIPOS = [
  { value: "nota_fiscal", label: "Nota fiscal" },
  { value: "cupom_fiscal", label: "Cupom fiscal" },
  { value: "recibo", label: "Recibo" },
  { value: "fatura", label: "Fatura / boleto" },
];

export const tipoLabel = (value) => TIPOS.find((item) => item.value === value)?.label ?? "Nota";