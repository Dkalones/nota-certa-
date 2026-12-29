-- Nota Certa — esquema inicial Cloudflare D1
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS notas (
  id TEXT PRIMARY KEY,
  mes TEXT NOT NULL,
  data TEXT NOT NULL,
  fornecedor TEXT NOT NULL DEFAULT '',
  cnpj TEXT NOT NULL DEFAULT '',
  valor_total REAL NOT NULL DEFAULT 0,
  categoria TEXT NOT NULL DEFAULT 'outros',
  tipo TEXT NOT NULL DEFAULT 'nota_fiscal',
  forma_pagamento TEXT NOT NULL DEFAULT '',
  status_pagamento TEXT NOT NULL DEFAULT 'nao_pago',
  data_pagamento TEXT NOT NULL DEFAULT '',
  observacoes TEXT NOT NULL DEFAULT '',
  itens_json TEXT NOT NULL DEFAULT '[]',
  arquivo_id TEXT NOT NULL DEFAULT '',
  arquivo_tipo TEXT NOT NULL DEFAULT 'imagem',
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notas_mes_data ON notas(mes, data DESC);
CREATE INDEX IF NOT EXISTS idx_notas_fornecedor ON notas(fornecedor);
CREATE INDEX IF NOT EXISTS idx_notas_cnpj ON notas(cnpj);

-- D1 guarda anexos pequenos. Limite da API: 1 MiB por arquivo.
-- Para documentos maiores, a evolução correta é Cloudflare R2.
CREATE TABLE IF NOT EXISTS arquivos (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL DEFAULT '',
  tipo TEXT NOT NULL DEFAULT 'application/octet-stream',
  data_url TEXT NOT NULL,
  criado_em TEXT NOT NULL
);
