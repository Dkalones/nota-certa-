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

## Fotos de WhatsApp (recibos pequenos, deitados, desbotados)
- A imagem agora é escalada pelo **lado curto** (recibo é alto e estreito), com até 3× de aumento em fotos pequenas e limite de pixels para não estourar no iPhone. A variante binária roda em resolução maior.
- Foto deitada: o app mede se o texto lido *parece nota* (palavras como TOTAL, CNPJ, VALOR + valores) e gira sozinho quando não parece, em vez de confiar nos campos lidos.
- Quando o OCR perde a linha do total: total = valor pago − troco; ou valor dentro do código de barras de conta de água/luz (48 dígitos).
- CNPJ e mês também saem da chave de acesso de 44 dígitos, mesmo com 1-2 caracteres errados fora do CNPJ.
- Conta de água/energia: itens (Água, Esgoto…) e total pela soma; o nome do cliente (acima de Inscrição/Matrícula) não vira fornecedor.
- "Faturamento" não é mais confundido com fatura; "UNI X 29,900" (3 casas) lê quantidade certa; "ITENS 4 / TOTAL / TOTAL A PAGAR" não viram itens.
- Fotos tiradas com a câmera (12 MP, recibo ocupando 1/3 do quadro): a variante de contraste roda com 2000 px no lado curto e a binária com 2400 px (limite de 9 MP). Para a melhor leitura: papel enchendo o quadro, de frente, sem borrão e na orientação certa.
- CNPJ do emitente vem da chave de acesso (mesmo cortada); CNPJ de "consumidor/cliente/pagador" nunca é usado como fornecedor; CNPJ com 1-2 caracteres lidos errados é consertado pelos dígitos verificadores.
- Boleto bancário: total pela linha digitável, fornecedor = beneficiário, sem itens (juros não viram item); vencimento vai para as observações.
- Comprovante/pedido com itens "4 x 39,00 = 156,00" (descrição quebrada em 2 linhas) e bloco "Identificação do estabelecimento".
- Fotos de exemplo em test/amostras/whatsapp e textos reais de OCR em test/ocr_real.

## Testes do interpretador
    node test/fotos_whatsapp.test.mjs   # as 7 fotos de WhatsApp
    node test/parse.test.mjs
    node test/fix.test.mjs   # textos reais de OCR em test/fixtures.mjs
