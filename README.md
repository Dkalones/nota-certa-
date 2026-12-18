# Nota Certa

App de custos de restaurante: escaneia notas/cupons/recibos, organiza por mês e gera resumo (PDF e CSV).
Sem conta, sem login. Os dados ficam no navegador (IndexedDB). Use "Baixar backup" de vez em quando.

## Rodar local
    npm install
    npm run dev

## Publicar no Vercel
Suba para o GitHub, importe o repositório no Vercel e faça o deploy (vercel.json já está pronto).

## Uso no dia a dia
- Itens da nota editáveis (descrição, quantidade, valor), com aviso quando a soma não bate com o total.
- "Lançar sem foto" para digitar uma nota na mão.
- Aviso de nota duplicada (mesma data, valor e fornecedor).
- Busca na base do mês.
- Instalável no celular (PWA) e abre offline depois da primeira visita; o OCR também funciona offline depois do primeiro uso.

- Menu **Itens comprados**: todos os itens das notas do mês, por nota (abre e fecha) ou numa lista só com todos os itens, com busca por item/fornecedor e filtros por situação e forma de pagamento.
- **Forma de pagamento** detectada na leitura (crédito, débito, Pix, dinheiro, boleto) e editável.
- **Situação do pagamento**: Pago, Não pago ou Agendado (com data), marcada na nota ou direto no menu Itens comprados. Cupom/comprovante pago na hora já entra como "Pago"; boleto/fatura entra como "Não pago". Notas antigas contam como "Não pago" até você marcar.
- O CSV do resumo inclui as colunas Pagamento e Situação.

## Como as notas são lidas (100% sem IA, sem chave, sem custo)
1. PDF com texto (DANFE, fatura): lê o texto direto, sem OCR (mais preciso).
2. Foto ou PDF escaneado: OCR no navegador. O motor e o idioma português ficam em public/tesseract (não dependem de CDN). A imagem é tratada antes (escala ~1400 px, contraste, binarização) e a segunda variante só roda se a primeira não fechar (campos principais + soma dos itens batendo com o total). O motor de OCR é carregado em segundo plano ao abrir a tela de escanear.
3. Interpretação por regras: CNPJ validado pelos dígitos verificadores (também lido da chave de acesso de 44 dígitos), data de emissão, valor total (ignora subtotal, desconto, troco, tributos), itens com quantidade, tipo do documento e categoria por palavras-chave.
4. Aprende com você: se o CNPJ ou fornecedor já foi salvo antes, reaproveita nome, categoria e tipo que você corrigiu.
5. Com internet, busca o nome da empresa pelo CNPJ na BrasilAPI (gratuita, sem chave) e usa a atividade (CNAE) para ajudar na categoria.

## Layouts testados
DANFE, NFC-e/cupom (inclusive item em duas linhas), nota de serviço (NFS-e), fatura/boleto (com linha digitável), comprovante de cartão, comprovante de Pix, comanda sem valor fiscal, e foto deitada (o app gira a imagem sozinho quando a leitura sai vazia). Imagens de exemplo em test/amostras.

## Testes do interpretador
    node test/parse.test.mjs
    node test/fix.test.mjs   # textos reais de OCR em test/fixtures.mjs
