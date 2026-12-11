# Histórico de versões

Mais recente primeiro. PATCH a cada envio ao GitHub; MAJOR/MINOR só quando pedido.

## 0.1.11 — 2026-12-10

- Login: "Manter Conectado" (sessão de 30 dias, até Sair), o último usuário já preenchido e a senha lembrada cifrada pelo servidor (o campo mostra só pontinhos; senha trocada pede de novo). Campos que o navegador reconhece para salvar a senha.
- Saiu o "Lembrar neste dispositivo" (guardava a senha só em base64).

## 0.1.10 — 2026-12-10

- Menu e acesso pelo perfil do BM-Master (perfis por grupo): o operador só vê e abre as opções do menu que o perfil libera; sem o módulo no perfil, não entra.

## 0.1.9 — 2026-12-10

- Entrada automática (`/api/entrar`): aceita `ir=/<tela>` e abre o módulo direto nela (cards de tela do organograma do Master).

## 0.1.8 — 2026-12-10

- Login: o desenho de fundo passa a ser a sacola de compras com o pedido marcado, na frente da caixa do fornecedor, no lugar das barras empilhadas.

## 0.1.7 — 2026-12-09

- Banco do ERP por login (`server/banco.ts`, igual ao BM-Master): quem está em `bmsoft.login_banco` abre o banco dele; os demais, o banco padrão.
- Regiões passam a ser do grupo de empresas (`cad_regioes.grupo_id`): o cadastro de pessoas lista só as regiões do grupo e recusa região de outro grupo.
- Pré-cadastro de produto na entrada: recusado em grupo com alguma filial com PAF-NFC-e (mercadoria só com o cadastro completo, no BM-Estoque).

## 0.1.6 — 2026-12-08

- Acesso por módulo: o login, a entrada pelo BM-Master e a sessão já aberta conferem se o módulo está liberado para a empresa (`sys_empresas_modulos`, no BM-Master) e, para o operador, também para o usuário (`sys_usuarios_modulos`). Nada marcado = liberado; o super sempre entra.
- Destino das entradas: a localização do tipo `terceiros` (material em poder de terceiros, do erp-producao) não aparece na lista.
- Pesquisa de produtos: a coluna Disponível não soma mais as localizações virtuais (avarias) nem as de terceiros.

## 0.1.5 — 2026-12-07

- Login: usuário de grupo com a edição Lite (marcada no BM-Master em Grupos, `sys_grupos.config.edicao`) não entra mais neste módulo e é avisado para usar o BM-ERP Lite. Grupo sem a marca entra como antes.

## 0.1.4 — 2026-11-25

- Integração com o erp-financ (FINANC_URL e FINANC_CHAVE_API): entrada lançada vira conta a pagar; o estorno é recusado
  se alguma parcela já foi paga no financeiro e, se não, cancela o título.
- Cotações: itens × fornecedores convidados, link de resposta sem login (60 dias), envio por e-mail pelo SMTP da filial,
  WhatsApp ou cópia do link; mapa com vencedor por item e pedido rascunho por fornecedor ao fechar.
- Baixar XMLs: NF-e e CT-e pela distribuição DF-e da SEFAZ e NFS-e pelo ADN, com "Dar entrada" na nota completa.
- Entrada de NFS-e (sempre uso e consumo) com retenções; parcelas fecham com o valor a pagar.
- Finalidade da entrada: revenda (movimenta o estoque) ou uso e consumo (só fecha a nota).
- Pré-cadastro de produto na entrada, marcado para revisão.
- Tela de Fornecedores (a mesma de Pessoas do erp-vendas, já no filtro de fornecedores).
- Coluna Ações com ações desativadas no lugar e modo botões.
- Conferência do destinatário da nota ("A nota não é para esta filial") continua desligada para testes.

## 0.1.3 — 2026-11-24

- Entrada digitada: botão "Digitar nota" inclui a compra sem XML (NF-e, nota modelo 1/1A ou de produtor), com fornecedor, número, série, emissão e chave opcional (dígito e CNPJ conferidos). Os itens são digitados na tela (produto, unidade, quantidade, preço, desconto, frete, IPI, ICMS ST e outras) e seguem a mesma conferência, lançamento e estorno da nota importada.
- Nota lançada ou estornada: os campos da grade de itens ficam bloqueados.
- Barras de rolagem no tom do tema (no escuro a nativa ficava branca); o campo de produto da grade segue o visual dos outros campos.

## 0.1.2 — 2026-11-23

- Marca BM: textos citam o "BM-Master"; o log do servidor diz "erp-compras".

## 0.1.1 — 2026-11-23

Primeiro envio: Fase 1 (pedido de compra → entrada da nota do fornecedor → estoque com custo médio).

- Esqueleto copiado do erp-vendas: entrada pelo Master (`/api/entrar`), login próprio, menu com Pedidos de compra,
  Entradas de nota, Produtos × fornecedores, Condições de pagamento e Configurações.
- Cadastros:
  - Condições de pagamento de fornecedor (`com_condicoes_pagamento`): prazos em dias separados por vírgula, forma de
    pagamento; excluir inativa.
  - Produtos × fornecedores (`com_produtos_fornecedores`): lista filtrada por fornecedor e/ou produto; código e
    descrição do fornecedor, embalagem de compra (o fator vem dela) ou fator digitado, prazo, lote mínimo e
    preferencial (um por produto). Último preço e última compra só leitura.
  - Configurações da filial (`com_config`): tolerâncias de preço e quantidade, entrada sem pedido, localização e
    condição padrão, e-mail de cópia.
  - Pesquisa de fornecedores (`cad_pessoas.is_fornecedor = 1`), registrada em `server/pesquisas.ts` para o
    `pesquisaCatalogo.ts` continuar igual ao do erp-vendas.
- Pedido de compra (`com_pedidos`, itens e parcelas):
  - Cabeçalho com fornecedor, comprador, previsão de entrega, condição, frete/transportadora e observações (para o
    fornecedor e internas); itens com variante, código do fornecedor e embalagem de compra (o fator vem dela).
  - Ao incluir o produto, embalagem, código e último preço vêm do vínculo com o fornecedor (sem vínculo: custo do
    produto × fator); trocar a embalagem converte o preço. Parcelas geradas pela condição.
  - Número por filial (MAX+1 na transação, nova tentativa se colidir). Situações: rascunho → aprovado → enviado,
    reabrir (sem nota ligada), cancelar (sem nota ligada) e encerrar o parcial com motivo. Só o rascunho se altera.
  - Recebido e saldo por item calculados das entradas lançadas (`lib/pedido.ts`, teste em `lib/pedido.test.ts`).
  - Impressão/PDF (`/imprimir-pedido/:id`) com o número em destaque e o pedido de informá-lo no xPed da NF-e. Sem
    e-mail: o erp-vendas não tem mecanismo de envio.
- Entrada de nota (`com_entradas`, itens e parcelas), sem lançar no estoque ainda:
  - Origem: notas da SEFAZ (`nfe_distribuicao` da filial ainda sem entrada, botão "Dar entrada") ou upload do XML.
    Só NF-e modelo 55 autorizada (com `protNFe`), destinada ao CNPJ da filial e com chave ainda não importada. O XML
    inteiro fica em `com_entradas.xml`.
  - Leitor `server/xmlNfe.ts` (dependência nova `fast-xml-parser`, a mesma do erp-nfe): emitente, totais, itens
    (com o grupo `imposto` inteiro em `tributos`), xPed/nItemPed, rastro e duplicatas. Teste em
    `server/xmlNfe.test.ts`.
  - Fornecedor pelo CNPJ do emitente; sem cadastro, botão para cadastrar pelo XML (ou marcar como fornecedor).
  - De-para: vínculo fornecedor + código, GTIN do produto/variante, GTIN da embalagem; sem achar, associação na linha
    (pesquisa de produto + embalagem ou fator digitado), gravada em `com_produtos_fornecedores`.
  - Quantidade em estoque = quantidade da nota × fator; custo = (produto − desconto + frete + seguro + outras + IPI +
    ST) ÷ quantidade (`lib/entrada.ts`, teste em `lib/entrada.test.ts`).
  - Vínculo com o pedido por xPed/nItemPed ou sugestão de item em aberto do mesmo fornecedor e produto.
    Divergências `produto`, `sem_pedido`, `quantidade` e `preco` pelas tolerâncias da filial (dentro = aviso).
  - Parcelas das duplicatas do XML ou geradas pela condição do pedido, editáveis; lote digitado para produto com
    controle de lote sem rastro no XML.
- Lançamento e estorno da entrada (`server/estoque.ts`), cada um numa transação:
  - Lançar (botão na tela e na lista): grava a conferência, exige produto, variante, lote (produto com lote) e
    localização física (a da entrada ou a padrão da filial). Divergência fora da tolerância só com liberação de
    admin/super com motivo, registrada em `com_aprovacoes`; usuário comum fica bloqueado. Já lançada não faz nada.
  - Estoque no formato do erp-estoque: `est_estoque_movimentacoes` (`referencia_tipo = 'com_entrada'`) e
    `est_estoque_saldo`. Sem controle de lote entra no lote "0" (criado se não existir); com lote, o digitado ou o do XML.
  - Custo médio por produto + variante + filial: `(qtd_antes × médio_antes + q × custo) ÷ (qtd_antes + q)`; saldo
    zerado ou negativo recomeça do custo da nota. Gravado em `custo_medio`/`estoque_valor` e no `preco_custo` do lote.
  - Vínculo do fornecedor com último preço e data da compra; pedido vira parcial/recebido.
  - Estorno com motivo: saída contrária com a mesma referência, desfaz o médio, devolve o saldo ao pedido; se o saldo
    do lote ficar negativo, pede confirmação. Nada é apagado.
  - Conta do médio em `lib/entrada.ts` (`medioEntrada`, `medioEstorno`), com teste.
- ST no custo da entrada passa a somar o FCP retido por ST (`vFCPST`) ao ICMS-ST.
- `inserirNumerado()` em `server/db.ts`: numeração por filial de pedidos e entradas.
- Banco: tabelas `com_*` e custo médio em `est_estoque_movimentacoes` (scripts de 23/11 em `../extras/`), tipos e FKs
  acertados (`2026-11-23_compras_ajustes_fk.sql`) e `cad_produtos.controla_lote` (`2026-11-23_produtos_controla_lote.sql`).
