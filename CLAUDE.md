# ERP-Compras

@../../_claude/web.md

Módulo de Compras do ERP BMsoft: pedido de compra → entrada da nota do fornecedor → estoque com custo médio.
Modelo 1 (Vite + React + Express), copiado do erp-vendas (`D:\projetos\erp-vendas\code`). Mesmo banco do ERP
(`bmerp_000000`), aberto pelo erp-master.

## Estrutura
- `server.ts` sobe o Express local (Vite em dev, `dist/` em produção); `api/index.ts` serve a Vercel. Um router por
  recurso em `server/*.ts`, montado em `server/app.ts` (`createApp()`). Banco `mysql2` em `server/db.ts` (sessão em
  `-03:00`; datas gravadas com `NOW()` do MySQL, nunca `toISOString()`).
- `server/db.ts` também tem `transacao()`, `hojeSql()` e `inserirNumerado()` (número por filial de pedidos e entradas). `server/http.ts`: `rota()` (sessão obrigatória, erro em `{ error }`), `falha()`, `dataIso()`, `idOuNull()`.
- Telas em `app/`, rotas em `App.tsx` (react-router), casca (menu, cabeçalho, rodapé) em `components/LayoutApp.tsx`;
  títulos das telas na tabela `TELAS` de lá. Menu em `components/Sidebar.tsx`.
- Listas e formulários com `ListaCrm`/`FormCrm` (cópias do erp-vendas). Preferências em
  `sys_usuarios.config_listas`, chaves `compras_listas` e `compras_grid`.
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
  `2026-11-23_compras_ajustes_fk.sql` e `2026-11-23_produtos_controla_lote.sql`.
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
- Lançamento/estorno em `server/estoque.ts` (`referencia_tipo = 'com_entrada'`). O `preco_custo` do lote recebe o
  custo médio novo. ST do custo = ICMS-ST + FCP-ST (colunas `valor_icms_st`). Erro que pede confirmação na tela vai
  com `codigo` (`falha(msg, status, codigo)`: `liberacao`, `saldo_negativo`).
- Manifestação do destinatário é do erp-nfe; o compras só lê `nfe_distribuicao` (coluna `manifestado`).

## Fora do escopo (Fase 1)
Contas a pagar (é do financeiro: compras só grava `com_entrada_parcelas`), solicitação, cotação, alçadas, sugestão de
compra, devolução ao fornecedor e CT-e. As tabelas de solicitação/cotação/alçada já existem, sem tela.
Não usar nada de `D:\projetos\comprasWeb` (sistema "PULL", separado).
