# ERP-Compras

@../../_claude/web.md

Módulo de Compras do ERP BMsoft: pedido de compra → entrada da nota do fornecedor → estoque com custo médio.
Modelo 1 (Vite + React + Express), copiado do erp-vendas (`D:\projetos\erp-vendas\code`). Mesmo banco do ERP
(`bmerp_000000`, ou o do login: `server/banco.ts`, regras no CLAUDE.md do erp-master), aberto pelo erp-master.

## Estrutura
- `server.ts` sobe o Express local (Vite em dev, `dist/` em produção); `api/index.ts` serve a Vercel. Um router por
  recurso em `server/*.ts`, montado em `server/app.ts` (`createApp()`). Banco `mysql2` em `server/db.ts` (sessão em
  `-03:00`; datas gravadas com `NOW()` do MySQL, nunca `toISOString()`).
- `server/db.ts` também tem `transacao()`, `hojeSql()` e `inserirNumerado()` (número por filial de pedidos e entradas). `server/http.ts`: `rota()` (sessão obrigatória, erro em `{ error }`), `falha()`, `dataIso()`, `idOuNull()`.
- Telas em `app/`, rotas em `App.tsx` (react-router), casca (menu, cabeçalho, rodapé) em `components/LayoutApp.tsx`;
  títulos das telas na tabela `TELAS` de lá. Menu em `components/Sidebar.tsx`.
- Listas e formulários com `ListaCrm`/`FormCrm` (cópias do erp-vendas). Preferências em
  `sys_usuarios.config_listas`, chaves `compras_listas` e `compras_grid`.
- Fornecedores (`app/fornecedores`, `server/pessoas.ts`): cópia da tela Pessoas do erp-vendas (mesma `cad_pessoas` do
  grupo), aberta no filtro Fornecedores e sem os campos comerciais da venda (os valores gravados voltam como vieram).
  O servidor é cópia do `server/pessoas.ts` do erp-vendas: mudou num, copie para o outro.
- Pesquisas de produto e pessoa: `server/pesquisas.ts` + `server/pesquisaCatalogo.ts` (cópia idêntica do erp-vendas e
  do erp-master: mudou num, copie para os outros) e `components/PesquisaCatalogo.tsx`.

## Acesso
- Entrada pelo Master em `/api/entrar?user=…&e=…&g=…&tema=…&volta=…` (`server/auth.ts`), sem tela de login; erro
  volta para o Master com `?erro=`. `volta` só é aceito do `MASTER_URL` do `.env` (sem ele, localhost).
- Aberto pelo Master (`master=1`), Sair fecha a aba do Master (`lib/origemMaster.ts`, `fecharNoMaster`).
- Sessão `iron-session`, cookie `bm_compras_sessao`. `session.role` = `sys_usuarios.nivel` (`super`/`admin`/`user`):
  só `admin`/`super` liberam divergência da entrada fora da tolerância (`com_aprovacoes`, documento `entrada`).
- Ícone e cor iguais ao card do Master (`erp-master/code/src/utils/apps.ts`): `ShoppingBag` em ciano (`cyan-600`).
- Porta local 3005 (`.claude/launch.json`): 3000 estoque, 3001 master, 3002 pdv, 3004 vendas, 3008 nfe.

## Banco
- O app **nunca** cria nem altera tabela: todo DDL é script datado em `../extras/` com o par `_reversao.sql`.
  Aplicados: `2026-11-23_compras_tabelas.sql`, `2026-11-23_estoque_custo_medio.sql`,
  `2026-11-23_compras_ajustes_fk.sql`, `2026-11-23_produtos_controla_lote.sql`, `2026-11-24_compras_baixar_xmls.sql`,
  `2026-11-24_cotacoes_nome.sql`, `2026-11-24_produtos_pre_cadastro.sql`, `2026-11-24_entradas_finalidade.sql` e
  `2026-11-24_entradas_nfse.sql`.
- Cadastros por `grupo_id` (`cad_pessoas`, `cad_produtos`, `com_produtos_fornecedores`); documentos e estoque por
  `empresa_id` (`com_pedidos`, `com_entradas`, `com_condicoes_pagamento`, `com_config`, movimentações). `cad_pessoas`
  tem `grupo_id` INT; `est_estoque_saldo` não tem `empresa_id` (filial pela `cad_produtos_localizacoes.empresa_id`).
- Fornecedor = `cad_pessoas.is_fornecedor = 1` do grupo. Condições de pagamento próprias (`com_condicoes_pagamento`,
  não `crm_condicoes_pagamento`).
- Lote: `cad_produtos.controla_lote = 0` entra no lote `"0"` do produto (cria se não existir); `1` exige o lote do XML
  (`rastro`) ou digitado. A chave única de `cad_produtos_lotes` não pega `variante_id` NULL: travar a busca/criação
  do lote na transação.
- Custo médio em `est_estoque_movimentacoes.custo_medio`/`estoque_valor`, por produto + variante + filial (lotes e
  localizações não virtuais somados). O valor anterior é sempre `qtd_antes × medio_antes` (erp-vendas e erp-pdv gravam
  saídas sem as duas colunas).
- Entrada: XML lido em `server/xmlNfe.ts` (`fast-xml-parser`); conta de custo e divergências em `lib/entrada.ts`. Campos
  `*_xml` dos itens nunca mudam depois da importação.
- Pré-cadastro de produto na entrada (`POST /api/produtos/pre-cadastro`, `server/produtosFornecedores.ts`): produto
  simples e **ativo** com SKU (em branco vira `SKU-` + id com 6 dígitos, como no erp-estoque), nome, unidade, GTIN, NCM, CEST, lote e custo, e `cad_produtos.pre_cadastro = 1` para
  quem cuida do cadastro revisar (grupo tributário, preço de venda). Categoria/marca vazias vão NULL (o padrão 0 quebra
  a FK). A revisão/liberação e um eventual bloqueio de venda são dos outros apps (estoque, vendas, PDV). Grupo com
  alguma filial com PAF-NFC-e (`sys_empresas.paf_uf`) recusa o pré-cadastro: mercadoria só com o cadastro completo
  (Req. VII § 4º), e produto sem tributação trava o Arquivo I do Menu Fiscal do erp-pdv.
- `com_entradas.finalidade`: `revenda` (revenda/industrialização, movimenta o estoque) ou `uso_consumo` (o lançamento só
  fecha a nota: sem localização, lote, saldo nem custo médio; produto opcional, item sem produto não diverge; pedido e
  vínculo do fornecedor seguem). O estorno do uso e consumo só devolve o saldo ao pedido.
- NFS-e (modelo interno `SE`, `MODELO_NFSE`): sempre `uso_consumo`, um item (o serviço; produto opcional), chave de 50
  posições (CNPJ alfanumérico em `slice(9, 23)`). Retenções em `com_entradas.valor_{iss,inss,ir,pis,cofins,csll}_retido`;
  parcelas fecham com o **a pagar** (`aPagarDe` = total − retenções, `lib/entrada.ts`). XML do Padrão Nacional lido em
  `server/xmlNfse.ts` (só o que a nota traz: ISS se `tpRetISSQN` 2/3, PIS/COFINS pelo `tpRetPisCofins`, INSS/IR/CSLL como
  vieram); na digitada o usuário informa as retenções. Captura no ADN (`server/adn.ts`, aba NFS-e do Baixar XMLs):
  `GET /contribuintes/DFe/{NSU}?lote=true&cnpjConsulta=`, TLS mútuo com o A1 + cadeia e a raiz ICP-Brasil
  (`server/icpBrasil.ts`), grava em `nfse_distribuicao` (NFS-e e eventos em que a filial aparece) e a posição em
  `com_dfe_controle` tipo `nfse`, sem a espera de 1 h. "Dar entrada" só na recebida (prestador ≠ filial).
- Lançamento/estorno em `server/estoque.ts` (`referencia_tipo = 'com_entrada'`). O `preco_custo` do lote recebe o
  custo médio novo. ST do custo = ICMS-ST + FCP-ST (colunas `valor_icms_st`). Erro que pede confirmação na tela vai
  com `codigo` (`falha(msg, status, codigo)`: `liberacao`, `saldo_negativo`).
- Manifestação do destinatário é do erp-nfe (coluna `manifestado` de `nfe_distribuicao`).
- Baixar XMLs (`app/xmls`, `server/xmls.ts` + `server/dfe.ts`, cópia do `lib/sefaz.ts` do freteMicar): distribuição
  DF-e da SEFAZ em **produção** (só consulta), certificado de `sys_empresas_certificados`. NF-e grava em
  `nfe_distribuicao` (a mesma do erp-nfe: continua do maior NSU e respeita o 137/656 do `nfe_log` dele); CT-e em
  `cte_distribuicao` (todos em que o CNPJ aparece). Posição e espera de 1 h (137, 656 ou ultNSU = maxNSU) em
  `com_dfe_controle`. A busca para em ~35 s e a tela chama de novo (`pendente`). .zip em `server/zip.ts`.
  Na NF-e completa sem entrada, "Dar entrada" importa pelo `distribuicao_id` (`POST /api/entradas/importar`); com
  entrada, "Abrir entrada". As duas vão para `/entradas?abrir=<id>`, que abre a entrada e limpa o parâmetro.

- Cotações (`app/cotacoes`, `server/cotacoes.ts`): itens na unidade do produto × fornecedores convidados. O link do
  fornecedor (`/cotacao/:token`, `ResponderCotacao.tsx`, API `/api/publico/cotacao/:token` com `rotaPublica`, sem sessão)
  guarda só o SHA-256 do token, vale 60 dias e gerar outro invalida o anterior; o primeiro link passa a cotação a
  `em_resposta`. E-mail pelo SMTP da filial gravado no BM-Master (`server/email.ts`: `sys_empresas_smtp`, conta
  `compras` ou, sem ela, a `padrao`; o compras só lê); a tela devolve o link e o servidor confere o hash antes de enviar. Sem SMTP
  (`codigo: 'sem_smtp'`) a tela abre o `mailto:`. Também copiar e WhatsApp. Resposta por telefone = o comprador
  abre o link. Itens só mudam sem resposta. `nome` livre (lista, mapa, link, e-mail e observação do pedido; script
  `2026-11-24_cotacoes_nome.sql`). A seta da linha (indicador) abre os produtos cotados e os fornecedores. Vencedor por
  item (`vencedor`; no mapa, clicar de novo no marcado desmarca e o item fica fora dos pedidos); fechar gera um pedido rascunho por
  fornecedor via `lerPedido` (condição do fornecedor vai nas observações, `cotacao_resposta_id` no item).

## Fora do escopo (Fase 1)
Contas a pagar (é do financeiro: compras só grava `com_entrada_parcelas`), solicitação, alçadas, sugestão de
compra, devolução ao fornecedor e CT-e. As tabelas de solicitação/alçada já existem, sem tela.
Não usar nada de `D:\projetos\comprasWeb` (sistema "PULL", separado).
- Perfil do Master (`sys_perfis.acessos`, só para `nivel = user`): libera módulos e opções do menu. `server/moduloLiberado.ts` confere o módulo (`perfilLibera`) e `opcoesDoPerfil` vai em `/api/user` (`opcoes`); `Sidebar` esconde e `LayoutApp` redireciona as opções não liberadas.
- Login (`app/page.tsx`, `lib/lembrete.ts`): "Manter Conectado" (toggle; cookie iron-session de 30 dias só quando ligado, `abrirSessao(..., manter)`), campo usuário com o último login (`compras_ultimo_login`) e senha lembrada: `/api/login` devolve `lembrete` (senha cifrada AES-GCM com chave derivada do `SESSION_SECRET`, presa ao login: `cifrarLembrete`/`abrirLembrete` em `acessoErp.ts`), guardado em `compras_lembrete`; o front manda `lembrete` no lugar da `senha`. Sair não apaga o último usuário nem o lembrete.
