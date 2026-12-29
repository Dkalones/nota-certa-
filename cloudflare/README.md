# Nota Certa — preparação Cloudflare D1

Esta pasta contém a fundação da API remota: esquema D1, Worker e autenticação por uma senha compartilhada da equipe.

## Estado atual

- D1: banco existente `nota-certa-banco` vinculado à configuração; tabelas `notas` e `arquivos` e índices iniciais já aplicados no banco remoto.
- Worker: rotas CRUD de notas e arquivos.
- Autenticação: senha compartilhada validada no servidor; sessão assinada HMAC com validade de 7 dias.
- Frontend: **ainda usa IndexedDB** para persistência. A conexão autenticada com o Worker e a migração automática ainda precisam ser integradas antes de habilitar o D1 no aplicativo.
- IA de leitura: endpoint serverless `api/ler-nota.js` usa `GEMINI_API_KEY` no servidor Vercel e o modelo `gemini-3.5-flash-lite` para analisar fotos. O OCR local continua como alternativa quando a IA não consegue extrair fornecedor e valor.
- Anexos: armazenamento temporário no D1 limitado a 1 MiB por arquivo. Para PDFs/fotos maiores, mover binários para R2 e manter metadados no D1.

## 1. Criar o banco

No diretório `cloudflare`:

```bash
npx wrangler d1 create nota-certa
```

Copie o `database_id` retornado para `wrangler.toml`.

## 2. Aplicar a migração

```bash
npx wrangler d1 migrations apply nota-certa --remote
```

## 2. Configurar a leitura Gemini na Vercel\n\nNo projeto Vercel, a variável já existente `chaveapigemini` no ambiente Production (ou `GEMINI_API_KEY`, se preferir padronizar) e faça um novo deploy. A chave é lida apenas por `api/ler-nota.js`; não use prefixo `VITE_` e não a coloque no código do navegador. Opcionalmente, defina `GEMINI_MODEL` para selecionar outro modelo compatível com `generateContent`.\n\n## 3. Configurar a senha compartilhada

Defina uma senha forte, conhecida apenas pela equipe, como secret do Worker:

```bash
npx wrangler secret put APP_PASSWORD
```

Depois gere um segredo aleatório independente para assinar sessões:

```bash
openssl rand -base64 48
npx wrangler secret put SESSION_SECRET
```

Cole o valor gerado quando o Wrangler solicitar. Nunca coloque a senha ou o segredo em arquivos versionados, no frontend, em variáveis `VITE_*` ou em mensagens públicas.

## 4. Configurar a origem permitida

Edite `ALLOWED_ORIGINS` em `wrangler.toml` para a URL exata do projeto na Vercel. Não use `*` em produção.

## 5. Publicar o Worker

```bash
npx wrangler deploy
```

Teste `GET /health`. Depois, o endpoint de login será `POST /api/auth/login` com JSON `{"password":"..." }`. A resposta contém um token de sessão temporário; as demais rotas exigem `Authorization: Bearer <token>`.

## Segurança e limites

- A senha compartilhada nunca é enviada ao D1 nem armazenada no código.
- O Worker emite tokens HMAC SHA-256 com expiração de 7 dias.
- A equipe compartilha o mesmo espaço de dados: todos os usuários autenticados veem as mesmas notas.
- Trocar a senha exige atualizar o secret `APP_PASSWORD`; sessões já emitidas continuam válidas até expirarem. Para invalidá-las imediatamente, troque também `SESSION_SECRET`.
- Antes de produção, adicionar limitação de tentativas de login (ex.: Cloudflare rate limiting), conectar o frontend, implementar migração local com validação e testar todos os fluxos.
- D1 não é armazenamento ideal de imagens/PDFs grandes; use R2 para os binários.
