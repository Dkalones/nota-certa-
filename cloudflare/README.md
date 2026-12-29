# API D1 do Nota Certa — preparação

Esta pasta adiciona uma API Cloudflare Worker protegida por token e o esquema D1. A interface atual ainda usa IndexedDB; a troca do adaptador do frontend e a migração automática dos dados locais devem ser feitas numa etapa seguinte, depois de criar o D1 e configurar o Worker.

## 1. Criar o banco

No diretório `cloudflare`:

```bash
npx wrangler d1 create nota-certa
```

Copie o `database_id` retornado para `wrangler.toml`, substituindo `PREENCHER_COM_O_ID_DO_D1`.

## 2. Aplicar o esquema

```bash
npx wrangler d1 migrations apply nota-certa --remote
```

## 3. Configurar o token

Gere um token aleatório forte e configure-o como secret (não o coloque no Git):

```bash
npx wrangler secret put API_TOKEN
```

Configure `ALLOWED_ORIGINS` em `wrangler.toml` com a URL real de produção e, se necessário, a URL de preview. Não use `*` em produção.

## 4. Publicar

```bash
npx wrangler deploy
```

A URL publicada será usada como endpoint da aplicação. A interface ainda não está apontada para ela nesta etapa.

## Rotas

- `GET /health` — verificação simples.
- `GET /api/notas?mes=AAAA-MM` — lista notas.
- `GET /api/notas/:id` — consulta nota.
- `POST /api/notas` — cria/atualiza nota por ID (idempotente).
- `DELETE /api/notas/:id` — remove nota e anexo associado.
- `POST /api/arquivos`, `GET /api/arquivos/:id`, `DELETE /api/arquivos/:id` — anexos.

Todas as rotas `/api/*` exigem `Authorization: Bearer <API_TOKEN>`. O token deve ser fornecido em tempo de execução por um mecanismo seguro; não grave um segredo permanente em variáveis `VITE_*`, pois elas são incorporadas ao JavaScript público.

## Limite de anexos

Por enquanto, anexos são aceitos até 1 MiB e armazenados como Data URL em D1. Para fotos/PDFs maiores, a solução de produção é R2 para binários e D1 para metadados. Não aumente o limite sem avaliar limites de linha e tamanho de resposta do D1.

## Próxima etapa obrigatória antes de produção

1. Definir como o app autentica os usuários (contas individuais ou uma senha compartilhada do espaço).
2. Implementar no frontend a autenticação e o cliente HTTP.
3. Migrar notas e anexos do IndexedDB para D1 sem apagar a cópia local; validar contagens e amostras.
4. Testar CRUD, concorrência, CORS, anexos e build.
5. Só então habilitar o banco remoto como fonte principal.
