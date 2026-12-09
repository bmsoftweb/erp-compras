import express from 'express';
import { createAuthRouter } from './auth.js';
import { bancoDaSessao } from './session.js';
import { conferirModulo } from './moduloLiberado.js';
import { createPesquisasRouter } from './pesquisas.js';
import { createCondicoesRouter } from './condicoes.js';
import { createConfigRouter } from './config.js';
import { createProdutosFornecedoresRouter } from './produtosFornecedores.js';
import { createPedidosRouter } from './pedidos.js';
import { createEntradasRouter } from './entradas.js';
import { createEstoqueRouter } from './estoque.js';
import { createXmlsRouter } from './xmls.js';
import { createCotacoesRouter } from './cotacoes.js';
import { createPessoasRouter } from './pessoas.js';

/**
 * App Express só com a API (/api/*). Usado pelo servidor local (server.ts), que põe o front-end por cima,
 * e pela função da Vercel (api/index.ts).
 */
export function createApp() {
  const app = express();
  // XML de NF-e no upload da entrada: 5 MB folgam para notas grandes
  app.use(express.json({ limit: '5mb' }));

  app.use('/api', bancoDaSessao);
  app.use('/api', conferirModulo); // módulo liberado para a empresa e o usuário (BM-Master)
  app.use('/api', createAuthRouter());
  app.use('/api', createPesquisasRouter());
  app.use('/api', createCondicoesRouter());
  app.use('/api', createConfigRouter());
  app.use('/api', createProdutosFornecedoresRouter());
  app.use('/api', createPedidosRouter());
  app.use('/api', createEntradasRouter());
  app.use('/api', createEstoqueRouter());
  app.use('/api', createXmlsRouter());
  app.use('/api', createCotacoesRouter());
  app.use('/api', createPessoasRouter());

  // API desconhecida: 404 em JSON em vez de cair no index.html
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada' }));
  return app;
}
