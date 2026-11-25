import crypto from 'node:crypto';
import { Router } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import { hojeSql, inserirNumerado, masterPool as pool, transacao } from './db.js';
import { empresaDa, grupoDa } from './empresa.js';
import { dataIso, falha, idOuNull, rota, rotaPublica } from './http.js';
import { gravarFilhos, lerPedido } from './pedidos.js';
import { enviarEmail, smtpDa } from './email.js';
import { foneBr } from '../lib/api.js';

/**
 * Cotação (com_cotacoes) da filial: itens × fornecedores convidados.
 * - aberta: monta itens e fornecedores; o primeiro link gerado passa a em_resposta.
 * - em_resposta: cada fornecedor responde pelo link público (/cotacao/:token); o comprador também pode abrir o link e
 *   responder por ele (resposta por telefone). Itens só mudam enquanto ninguém respondeu.
 * - fechada: vencedor por item; gera um pedido (rascunho) por fornecedor vencedor. cancelada: sem volta.
 * O token do link só aparece na geração; no banco fica o SHA-256 (gerar de novo invalida o anterior).
 */

const FORNECEDOR = "COALESCE(NULLIF(f.nome_fantasia, ''), f.nome)";
const hash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const texto = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max) || null;

/** Cotação da filial, travada até o fim da transação */
async function cotacaoEm(c: PoolConnection, id: unknown, empresa: number, aceitos: string[], acao: string) {
  const [[q]]: any = await c.query('SELECT * FROM com_cotacoes WHERE id = ? AND empresa_id = ? FOR UPDATE', [id, empresa]);
  if (!q) falha('Cotação não encontrada.', 404);
  if (!aceitos.includes(q.status)) falha(`Cotação ${q.numero} está ${q.status.replace('_', ' ')}: não pode ${acao}.`, 409);
  return q;
}

/** Itens da tela conferidos contra o grupo: descrição e unidade vêm do cadastro (unidade do produto, fator 1) */
async function lerItens(c: PoolConnection, itens: any[], grupo: number) {
  if (!itens.length) falha('Inclua pelo menos um item.');
  if (itens.length > 990) falha('No máximo 990 itens por cotação.');
  const ids = [...new Set(itens.map((i) => idOuNull(i.produto_id) ?? falha('Item sem produto.')))];
  const [prods]: any = await c.query(
    `SELECT p.id, p.nome, p.ativo, COALESCE(um.sigla, 'UN') AS unidade FROM cad_produtos p
       LEFT JOIN cad_produtos_unidades_medida um ON um.id = p.unidade_id WHERE p.id IN (?) AND p.grupo_id = ?`,
    [ids, grupo],
  );
  if (prods.length !== ids.length) falha('Produto não encontrado neste grupo.');
  const [vars]: any = await c.query('SELECT id, produto_id, nome_adicional, ativo FROM cad_produtos_variantes WHERE produto_id IN (?)', [ids]);
  return itens.map((i, n) => {
    const rot = `Item ${n + 1}`;
    const prod = prods.find((p: any) => p.id === Number(i.produto_id));
    if (prod.ativo !== null && !Number(prod.ativo)) falha(`${rot}: ${prod.nome} está inativo.`);
    const variante_id = idOuNull(i.variante_id);
    const v = variante_id ? vars.find((x: any) => x.id === variante_id && x.produto_id === prod.id) ?? falha(`${rot}: a variante não é deste produto.`) : null;
    if (!v && vars.some((x: any) => x.produto_id === prod.id && Number(x.ativo))) falha(`${rot}: escolha a variante de ${prod.nome}.`);
    const quantidade = Number(i.quantidade);
    if (!(quantidade > 0) || quantidade >= 1e11) falha(`${rot}: quantidade deve ser maior que zero.`);
    return {
      item: n + 1, produto_id: prod.id, variante_id, quantidade,
      descricao: `${prod.nome}${v?.nome_adicional ? ` ${v.nome_adicional}` : ''}`.trim().slice(0, 120),
      unidade: String(prod.unidade).trim().slice(0, 6) || 'UN',
    };
  });
}

/** Fornecedores da tela: entra o novo, sai o que não veio (só se não respondeu), e-mail atualizado */
async function gravarFornecedores(c: PoolConnection, cotacaoId: number, lista: any[], grupo: number) {
  const pessoas = lista.map((f) => idOuNull(f.pessoa_id) ?? falha('Fornecedor sem cadastro.'));
  if (new Set(pessoas).size !== pessoas.length) falha('Fornecedor repetido na cotação.');
  if (pessoas.length) {
    const [ok]: any = await c.query('SELECT id FROM cad_pessoas WHERE id IN (?) AND grupo_id = ? AND is_fornecedor = 1 AND date_delete IS NULL', [pessoas, grupo]);
    if (ok.length !== pessoas.length) falha('Fornecedor não encontrado neste grupo (ou não marcado como fornecedor).');
  }
  const [atuais]: any = await c.query(
    `SELECT cf.id, cf.pessoa_id, ${FORNECEDOR} AS nome, (SELECT COUNT(*) FROM com_cotacao_respostas r WHERE r.cotacao_fornecedor_id = cf.id) AS respostas
       FROM com_cotacao_fornecedores cf JOIN cad_pessoas f ON f.id = cf.pessoa_id WHERE cf.cotacao_id = ?`,
    [cotacaoId],
  );
  for (const a of atuais) {
    if (pessoas.includes(a.pessoa_id)) continue;
    if (Number(a.respostas)) falha(`${a.nome} já respondeu: não pode sair da cotação.`, 409);
    await c.query('DELETE FROM com_cotacao_fornecedores WHERE id = ?', [a.id]);
  }
  for (const f of lista) {
    const email = texto(f.email, 160);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) falha(`E-mail inválido: ${email}`);
    await c.query(
      // Sem e-mail na tela, vale o do cadastro
      `INSERT INTO com_cotacao_fornecedores (cotacao_id, pessoa_id, email)
       SELECT ?, id, COALESCE(?, NULLIF(email_principal, ''), NULLIF(email_nfe, '')) FROM cad_pessoas WHERE id = ?
       ON DUPLICATE KEY UPDATE email = VALUES(email)`,
      [cotacaoId, email, Number(f.pessoa_id)],
    );
  }
}

/** Cabeçalho, itens e fornecedores; itens trocados só enquanto não há resposta */
async function gravar(c: PoolConnection, q: { id: number; status: string }, b: any, s: any) {
  const comprador_id = idOuNull(b?.comprador_id);
  if (comprador_id) {
    const [[u]]: any = await c.query('SELECT 1 FROM sys_usuarios WHERE id = ? AND grupo_id = ?', [comprador_id, grupoDa(s)]);
    if (!u) falha('Comprador não encontrado neste grupo.');
  }
  await c.query('UPDATE com_cotacoes SET ? WHERE id = ?', [{
    comprador_id,
    nome: String(b?.nome ?? '').trim().slice(0, 120) || null,
    prazo_resposta: b?.prazo_resposta ? dataIso(b.prazo_resposta, 'Prazo de resposta') : null,
    mensagem: String(b?.mensagem ?? '').trim() || null,
    observacoes: String(b?.observacoes ?? '').trim() || null,
  }, q.id]);

  const itens: any[] = Array.isArray(b?.itens) ? b.itens : [];
  const [[{ n }]]: any = await c.query(
    'SELECT COUNT(*) AS n FROM com_cotacao_respostas r JOIN com_cotacao_itens i ON i.id = r.cotacao_item_id WHERE i.cotacao_id = ?',
    [q.id],
  );
  if (Number(n)) {
    // Com resposta, os itens ficam como estão (a tela manda os mesmos)
    const [atuais]: any = await c.query('SELECT produto_id, variante_id, quantidade FROM com_cotacao_itens WHERE cotacao_id = ? ORDER BY item', [q.id]);
    const igual = atuais.length === itens.length && atuais.every((a: any, k: number) =>
      a.produto_id === Number(itens[k].produto_id) && (a.variante_id ?? null) === idOuNull(itens[k].variante_id) && Number(a.quantidade) === Number(itens[k].quantidade));
    if (!igual) falha('Algum fornecedor já respondeu: os itens não mudam mais. Cancele e abra outra cotação se precisar.', 409);
  } else {
    const linhas = await lerItens(c, itens, grupoDa(s));
    await c.query('DELETE FROM com_cotacao_itens WHERE cotacao_id = ?', [q.id]);
    for (const l of linhas) await c.query('INSERT INTO com_cotacao_itens SET ?', [{ ...l, cotacao_id: q.id }]);
  }
  await gravarFornecedores(c, q.id, Array.isArray(b?.fornecedores) ? b.fornecedores : [], grupoDa(s));
}

/** Cotação pelo token do link; null = link inválido, expirado ou substituído */
async function porToken(c: Pick<PoolConnection, 'query'>, token: string, travar = false) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const [[f]]: any = await c.query(
    `SELECT cf.*, q.numero, q.nome AS nome_cotacao, q.status AS status_cotacao, q.prazo_resposta, q.mensagem, q.empresa_id, ${FORNECEDOR} AS fornecedor
       FROM com_cotacao_fornecedores cf JOIN com_cotacoes q ON q.id = cf.cotacao_id JOIN cad_pessoas f ON f.id = cf.pessoa_id
      WHERE cf.token_hash = ? AND cf.token_expira_em > NOW() ${travar ? 'FOR UPDATE' : ''}`,
    [hash(token)],
  );
  return f ?? null;
}

export function createCotacoesRouter() {
  const r = Router();

  r.get('/cotacoes', rota(async (req, _res, s) => {
    const filtros: string[] = [];
    const args: unknown[] = [empresaDa(s)];
    if (req.query.de) (filtros.push('q.data_abertura >= ?'), args.push(dataIso(req.query.de, 'De')));
    if (req.query.ate) (filtros.push('q.data_abertura <= ?'), args.push(dataIso(req.query.ate, 'Até')));
    if (req.query.status) (filtros.push('q.status = ?'), args.push(String(req.query.status)));
    const [linhas] = await pool.query(
      `SELECT q.id, q.numero, q.nome, q.data_abertura, q.prazo_resposta, q.status, COALESCE(NULLIF(u.nome, ''), u.login) AS comprador,
              (SELECT COUNT(*) FROM com_cotacao_itens i WHERE i.cotacao_id = q.id) AS itens,
              (SELECT COUNT(*) FROM com_cotacao_fornecedores cf WHERE cf.cotacao_id = q.id) AS fornecedores,
              (SELECT COUNT(*) FROM com_cotacao_fornecedores cf WHERE cf.cotacao_id = q.id AND cf.status = 'respondida') AS respondidas,
              (SELECT GROUP_CONCAT(p.numero ORDER BY p.numero SEPARATOR ', ') FROM com_pedidos p WHERE p.cotacao_id = q.id) AS pedidos
         FROM com_cotacoes q LEFT JOIN sys_usuarios u ON u.id = q.comprador_id
        WHERE q.empresa_id = ? ${filtros.map((f) => `AND ${f}`).join(' ')}
        ORDER BY q.numero DESC LIMIT 1000`,
      args,
    );
    return linhas;
  }));

  /** Cotação inteira: itens (com variantes para o select), fornecedores e respostas (o mapa sai daqui) */
  r.get('/cotacoes/:id', rota(async (req, _res, s) => {
    const [[q]]: any = await pool.query('SELECT * FROM com_cotacoes WHERE id = ? AND empresa_id = ?', [req.params.id, empresaDa(s)]);
    if (!q) falha('Cotação não encontrada.', 404);
    const [itens]: any = await pool.query(
      'SELECT i.*, pr.nome AS produto_nome FROM com_cotacao_itens i JOIN cad_produtos pr ON pr.id = i.produto_id WHERE i.cotacao_id = ? ORDER BY i.item',
      [q.id],
    );
    const ids = [...new Set(itens.map((i: any) => i.produto_id))];
    const [vars]: any = ids.length ? await pool.query('SELECT id, produto_id, nome_adicional FROM cad_produtos_variantes WHERE produto_id IN (?) ORDER BY nome_adicional', [ids]) : [[]];
    const [fornecedores] = await pool.query(
      `SELECT cf.id, cf.pessoa_id, ${FORNECEDOR} AS nome, f.cpf_cnpj, f.whatsapp, cf.email, cf.status, cf.condicao_pagamento, cf.prazo_entrega_dias,
              cf.modalidade_frete, cf.valor_frete, cf.observacoes, cf.token_hash IS NOT NULL AS tem_link,
              DATE_FORMAT(cf.enviado_em, '%Y-%m-%d %H:%i') AS enviado_em, DATE_FORMAT(cf.respondida_em, '%Y-%m-%d %H:%i') AS respondida_em,
              (SELECT GROUP_CONCAT(p.numero) FROM com_pedidos p WHERE p.cotacao_id = cf.cotacao_id AND p.pessoa_id = cf.pessoa_id) AS pedido
         FROM com_cotacao_fornecedores cf JOIN cad_pessoas f ON f.id = cf.pessoa_id WHERE cf.cotacao_id = ? ORDER BY cf.id`,
      [q.id],
    );
    const [respostas] = await pool.query(
      `SELECT r.* FROM com_cotacao_respostas r JOIN com_cotacao_itens i ON i.id = r.cotacao_item_id WHERE i.cotacao_id = ?`,
      [q.id],
    );
    return { ...q, itens: itens.map((i: any) => ({ ...i, variantes: vars.filter((v: any) => v.produto_id === i.produto_id) })), fornecedores, respostas };
  }));

  r.post('/cotacoes', rota(async (req, _res, s) => {
    const empresa = empresaDa(s);
    return transacao(async (c) => {
      const q = await inserirNumerado(c, 'com_cotacoes', { data_abertura: await hojeSql(c), status: 'aberta', comprador_id: s.userId ?? null }, empresa);
      await gravar(c, { id: q.id, status: 'aberta' }, { comprador_id: s.userId, ...req.body }, s);
      return q;
    });
  }));

  r.put('/cotacoes/:id', rota(async (req, _res, s) => {
    await transacao(async (c) => {
      const q = await cotacaoEm(c, req.params.id, empresaDa(s), ['aberta', 'em_resposta'], 'ser alterada');
      await gravar(c, q, req.body, s);
    });
  }));

  /** Link do fornecedor: token novo (o anterior deixa de valer), válido por 60 dias; a cotação passa a em_resposta */
  r.post('/cotacoes/:id/fornecedores/:fid/link', rota(async (req, _res, s) => {
    return transacao(async (c) => {
      const q = await cotacaoEm(c, req.params.id, empresaDa(s), ['aberta', 'em_resposta'], 'receber respostas');
      const [[{ n }]]: any = await c.query('SELECT COUNT(*) AS n FROM com_cotacao_itens WHERE cotacao_id = ?', [q.id]);
      if (!Number(n)) falha('Inclua os itens e grave a cotação antes de gerar o link.');
      const token = crypto.randomBytes(24).toString('base64url');
      const [res]: any = await c.query(
        'UPDATE com_cotacao_fornecedores SET token_hash = ?, token_expira_em = NOW() + INTERVAL 60 DAY, enviado_em = NOW() WHERE id = ? AND cotacao_id = ?',
        [hash(token), req.params.fid, q.id],
      );
      if (!res.affectedRows) falha('Fornecedor não está nesta cotação (grave a cotação antes).', 404);
      if (q.status === 'aberta') await c.query("UPDATE com_cotacoes SET status = 'em_resposta' WHERE id = ?", [q.id]);
      return { token };
    });
  }));

  /**
   * Manda o link recém-gerado ao e-mail do fornecedor pelo SMTP da empresa (BM-Master). O servidor não guarda o token: a tela
   * devolve o link e ele só vale se for o atual do fornecedor (não serve para mandar outro endereço).
   */
  r.post('/cotacoes/:id/fornecedores/:fid/email', rota(async (req, _res, s) => {
    const empresa = empresaDa(s);
    const url = String(req.body?.url ?? '');
    const token = /\/cotacao\/([A-Za-z0-9_-]{20,100})$/.exec(url)?.[1];
    const [[f]]: any = await pool.query(
      `SELECT cf.email, cf.token_hash, ${FORNECEDOR} AS fornecedor, q.numero, q.nome, q.status, q.prazo_resposta, q.mensagem,
              COALESCE(NULLIF(se.nome_fantasia, ''), se.razao_social) AS empresa, se.telefone,
              COALESCE(NULLIF(u.nome, ''), u.login) AS comprador, u.email AS comprador_email
         FROM com_cotacao_fornecedores cf JOIN com_cotacoes q ON q.id = cf.cotacao_id JOIN cad_pessoas f ON f.id = cf.pessoa_id
         JOIN sys_empresas se ON se.id = q.empresa_id LEFT JOIN sys_usuarios u ON u.id = q.comprador_id
        WHERE cf.id = ? AND q.id = ? AND q.empresa_id = ?`,
      [req.params.fid, req.params.id, empresa],
    );
    if (!f) falha('Fornecedor não está nesta cotação.', 404);
    if (!['aberta', 'em_resposta'].includes(f.status)) falha(`Cotação ${f.numero} não está aberta.`, 409);
    if (!token || f.token_hash !== hash(token)) falha('Link desatualizado: gere o link de novo.', 409);
    if (!f.email) falha(`${f.fornecedor} está sem e-mail: informe na cotação ou no cadastro.`);
    const smtp = await smtpDa(empresa);
    const prazo = f.prazo_resposta ? ` até ${f.prazo_resposta.split('-').reverse().join('/')}` : '';
    await enviarEmail(smtp, {
      para: f.email,
      responderPara: f.comprador_email,
      assunto: `Cotação nº ${f.numero}${f.nome ? ` - ${f.nome}` : ''} - ${f.empresa}`,
      texto: [
        `Olá, ${f.fornecedor}!`,
        '',
        `A ${f.empresa} pede a sua cotação de preços nº ${f.numero}${f.nome ? ` (${f.nome})` : ''}. Por favor, responda${prazo} pelo link abaixo:`,
        url,
        ...(f.mensagem ? ['', f.mensagem] : []),
        '',
        'Obrigado,',
        [f.comprador, f.empresa].filter(Boolean).join(' - '),
        ...(f.telefone ? [foneBr(f.telefone)] : []),
      ].join('\n'),
    });
    return { para: f.email };
  }));

  /** Vencedor por item: { [cotacao_item_id]: cotacao_fornecedor_id | null } */
  r.put('/cotacoes/:id/vencedores', rota(async (req, _res, s) => {
    await transacao(async (c) => {
      const q = await cotacaoEm(c, req.params.id, empresaDa(s), ['em_resposta'], 'escolher vencedores');
      await gravarVencedores(c, q.id, req.body?.vencedores ?? {});
    });
  }));

  /** Grava os vencedores e gera um pedido rascunho por fornecedor vencedor */
  r.post('/cotacoes/:id/fechar', rota(async (req, _res, s) => {
    const empresa = empresaDa(s);
    return transacao(async (c) => {
      const q = await cotacaoEm(c, req.params.id, empresa, ['em_resposta'], 'ser fechada');
      if (req.body?.vencedores) await gravarVencedores(c, q.id, req.body.vencedores);
      const [venc]: any = await c.query(
        `SELECT r.id AS resposta_id, r.preco_unitario, COALESCE(r.quantidade, i.quantidade) AS quantidade, r.prazo_entrega_dias AS prazo_item,
                i.produto_id, i.variante_id, cf.pessoa_id, cf.condicao_pagamento, cf.prazo_entrega_dias, cf.modalidade_frete, cf.valor_frete
           FROM com_cotacao_respostas r JOIN com_cotacao_itens i ON i.id = r.cotacao_item_id JOIN com_cotacao_fornecedores cf ON cf.id = r.cotacao_fornecedor_id
          WHERE i.cotacao_id = ? AND r.vencedor = 1 ORDER BY cf.id, i.item`,
        [q.id],
      );
      if (!venc.length) falha('Escolha o vencedor de pelo menos um item.');
      const pedidos: number[] = [];
      for (const pessoa of [...new Set<number>(venc.map((v: any) => v.pessoa_id))]) {
        const meus = venc.filter((v: any) => v.pessoa_id === pessoa);
        const f = meus[0];
        const dias = f.prazo_entrega_dias ?? Math.max(...meus.map((v: any) => v.prazo_item ?? -1));
        const body = {
          pessoa_id: pessoa, comprador_id: q.comprador_id, modalidade_frete: f.modalidade_frete, valor_frete: f.valor_frete,
          observacoes: `Gerado da cotação ${q.numero}${q.nome ? ` (${q.nome})` : ''}.${f.condicao_pagamento ? ` Condição proposta pelo fornecedor: ${f.condicao_pagamento}.` : ''}`,
          itens: meus.map((v: any) => ({ produto_id: v.produto_id, variante_id: v.variante_id, quantidade: v.quantidade, preco_unitario: v.preco_unitario })),
        };
        const { cabecalho, linhas } = await lerPedido(c, body, empresa, grupoDa(s));
        const [[{ previsao }]]: any = dias >= 0 ? await c.query("SELECT DATE_FORMAT(CURDATE() + INTERVAL ? DAY, '%Y-%m-%d') AS previsao", [dias]) : [[{ previsao: null }]];
        const p = await inserirNumerado(c, 'com_pedidos', {
          ...cabecalho, previsao_entrega: previsao, cotacao_id: q.id, data_emissao: await hojeSql(c), status: 'rascunho', usuario_id: s.userId ?? null,
        }, empresa);
        await gravarFilhos(c, p.id, linhas.map((l, k) => ({ ...l, cotacao_resposta_id: meus[k].resposta_id })), []);
        pedidos.push(p.numero);
      }
      await c.query("UPDATE com_cotacoes SET status = 'fechada', fechada_em = NOW() WHERE id = ?", [q.id]);
      return { pedidos };
    });
  }));

  r.post('/cotacoes/:id/cancelar', rota(async (req, _res, s) => {
    await transacao(async (c) => {
      const q = await cotacaoEm(c, req.params.id, empresaDa(s), ['aberta', 'em_resposta'], 'ser cancelada');
      // O link deixa de valer na hora
      await c.query('UPDATE com_cotacao_fornecedores SET token_hash = NULL, token_expira_em = NULL WHERE cotacao_id = ?', [q.id]);
      await c.query("UPDATE com_cotacoes SET status = 'cancelada', cancelado_em = NOW() WHERE id = ?", [q.id]);
    });
  }));

  // ---- Link público do fornecedor (sem sessão: o token é a autorização) ----

  r.get('/publico/cotacao/:token', rotaPublica(async (req) => {
    const f = await porToken(pool, req.params.token);
    if (!f) falha('Link inválido ou expirado. Peça um novo ao comprador.', 404);
    const [[empresa]]: any = await pool.query('SELECT razao_social, nome_fantasia, cnpj, cidade, uf, telefone, email FROM sys_empresas WHERE id = ?', [f.empresa_id]);
    const [itens] = await pool.query(
      `SELECT i.id, i.item, i.descricao, i.unidade, i.quantidade, r.preco_unitario, r.quantidade AS quantidade_atendida, r.prazo_entrega_dias, r.observacao
         FROM com_cotacao_itens i LEFT JOIN com_cotacao_respostas r ON r.cotacao_item_id = i.id AND r.cotacao_fornecedor_id = ?
        WHERE i.cotacao_id = ? ORDER BY i.item`,
      [f.id, f.cotacao_id],
    );
    return {
      empresa, numero: f.numero, nome: f.nome_cotacao, prazo_resposta: f.prazo_resposta, mensagem: f.mensagem, fornecedor: f.fornecedor,
      aberta: ['aberta', 'em_resposta'].includes(f.status_cotacao), status: f.status,
      condicao_pagamento: f.condicao_pagamento, prazo_entrega_dias: f.prazo_entrega_dias, modalidade_frete: f.modalidade_frete,
      valor_frete: f.valor_frete, observacoes: f.observacoes, itens,
    };
  }));

  /** Resposta (ou nova resposta) do fornecedor; preço vazio/zero = item não cotado. declinou = não vai cotar */
  r.post('/publico/cotacao/:token', rotaPublica(async (req) => {
    const b = req.body ?? {};
    await transacao(async (c) => {
      const f = await porToken(c, req.params.token, true);
      if (!f) falha('Link inválido ou expirado. Peça um novo ao comprador.', 404);
      if (!['aberta', 'em_resposta'].includes(f.status_cotacao)) falha('Esta cotação já foi encerrada pelo comprador.', 409);
      const mod = Number(b.modalidade_frete ?? 9);
      if (![0, 1, 2, 9].includes(mod)) falha('Frete inválido.');
      const frete = Number(b.valor_frete || 0);
      if (!(frete >= 0) || frete >= 1e11) falha('Valor do frete inválido.');
      const prazo = b.prazo_entrega_dias === '' || b.prazo_entrega_dias == null ? null : Number(b.prazo_entrega_dias);
      if (prazo !== null && !(Number.isInteger(prazo) && prazo >= 0 && prazo < 1000)) falha('Prazo de entrega inválido (em dias).');

      const [itens]: any = await c.query('SELECT id, item, quantidade FROM com_cotacao_itens WHERE cotacao_id = ?', [f.cotacao_id]);
      const enviados: any[] = b.declinou ? [] : Array.isArray(b.itens) ? b.itens : [];
      let cotados = 0;
      for (const it of itens) {
        const e = enviados.find((x) => Number(x.id) === it.id);
        const preco = Math.round(Number(e?.preco_unitario || 0) * 10000) / 10000;
        if (!(preco > 0)) {
          await c.query('DELETE FROM com_cotacao_respostas WHERE cotacao_item_id = ? AND cotacao_fornecedor_id = ?', [it.id, f.id]);
          continue;
        }
        if (preco >= 1e11) falha(`Item ${it.item}: preço inválido.`);
        const qtd = e.quantidade_atendida === '' || e.quantidade_atendida == null ? null : Number(e.quantidade_atendida);
        if (qtd !== null && !(qtd > 0 && qtd < 1e11)) falha(`Item ${it.item}: quantidade atendida inválida.`);
        const dias = e.prazo_entrega_dias === '' || e.prazo_entrega_dias == null ? null : Number(e.prazo_entrega_dias);
        if (dias !== null && !(Number.isInteger(dias) && dias >= 0 && dias < 1000)) falha(`Item ${it.item}: prazo inválido (em dias).`);
        await c.query(
          `INSERT INTO com_cotacao_respostas (cotacao_item_id, cotacao_fornecedor_id, preco_unitario, quantidade, prazo_entrega_dias, observacao)
           VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE preco_unitario = VALUES(preco_unitario), quantidade = VALUES(quantidade),
           prazo_entrega_dias = VALUES(prazo_entrega_dias), observacao = VALUES(observacao)`,
          [it.id, f.id, preco, qtd !== null && qtd >= Number(it.quantidade) ? null : qtd, dias, texto(e.observacao, 255)],
        );
        cotados++;
      }
      if (!b.declinou && !cotados) falha('Informe o preço de pelo menos um item (ou use “Não vou cotar”).');
      await c.query('UPDATE com_cotacao_fornecedores SET ?, respondida_em = NOW() WHERE id = ?', [{
        status: b.declinou ? 'declinou' : 'respondida', condicao_pagamento: texto(b.condicao_pagamento, 100),
        prazo_entrega_dias: prazo, modalidade_frete: mod, valor_frete: Math.round(frete * 100) / 100, observacoes: String(b.observacoes ?? '').trim() || null,
      }, f.id]);
      if (f.status_cotacao === 'aberta') await c.query("UPDATE com_cotacoes SET status = 'em_resposta' WHERE id = ?", [f.cotacao_id]);
    });
  }));

  return r;
}

/** Zera os vencedores da cotação e marca os escolhidos (o fornecedor precisa ter cotado o item) */
async function gravarVencedores(c: PoolConnection, cotacaoId: number, vencedores: Record<string, unknown>) {
  await c.query('UPDATE com_cotacao_respostas r JOIN com_cotacao_itens i ON i.id = r.cotacao_item_id SET r.vencedor = 0 WHERE i.cotacao_id = ?', [cotacaoId]);
  for (const [item, forn] of Object.entries(vencedores)) {
    if (forn == null || forn === '') continue;
    const [res]: any = await c.query(
      `UPDATE com_cotacao_respostas r JOIN com_cotacao_itens i ON i.id = r.cotacao_item_id SET r.vencedor = 1
        WHERE i.cotacao_id = ? AND r.cotacao_item_id = ? AND r.cotacao_fornecedor_id = ?`,
      [cotacaoId, idOuNull(item), idOuNull(forn)],
    );
    if (!res.affectedRows) falha('Vencedor escolhido sem preço cotado para o item.');
  }
}
