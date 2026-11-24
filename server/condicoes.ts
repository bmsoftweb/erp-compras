import { Router } from 'express';
import { masterPool as pool } from './db.js';
import { empresaDa } from './empresa.js';
import { falha, rota } from './http.js';
import { FORMAS_PAGAMENTO } from '../lib/parcelas.js';

/**
 * Condições de pagamento de fornecedor (com_condicoes_pagamento), uma lista por filial. Separadas das condições de
 * venda (crm_condicoes_pagamento). Excluir inativa: pedidos já gravados continuam apontando para ela.
 */

/** "28/56, 84" → "28,56,84"; recusa texto que não seja dia inteiro */
function lerPrazos(v: unknown): string {
  const partes = String(v ?? '').split(/[\/,; ]+/).map((s) => s.trim()).filter(Boolean);
  if (!partes.length) return '0';
  if (!partes.every((p) => /^\d{1,3}$/.test(p))) falha('Prazos: dias inteiros separados por vírgula (ex.: 28,56,84).');
  const dias = partes.map(Number);
  if (dias.some((d, i) => i && d < dias[i - 1])) falha('Prazos: em ordem crescente.');
  const texto = dias.join(',');
  if (texto.length > 100) falha('Prazos: no máximo 100 caracteres.');
  return texto;
}

function lerCondicao(b: any) {
  const nome = String(b?.nome ?? '').trim();
  if (!nome) falha('Informe o nome.');
  if (nome.length > 100) falha('Nome com mais de 100 caracteres.');
  const forma = String(b?.forma_pagamento ?? '');
  if (!FORMAS_PAGAMENTO.includes(forma)) falha('Forma de pagamento inválida.');
  return { nome, prazos: lerPrazos(b?.prazos), forma_pagamento: forma, ativo: b?.ativo === false || Number(b?.ativo) === 0 ? 0 : 1 };
}

const nomeRepetido = (e: any) => (e?.code === 'ER_DUP_ENTRY' ? falha('Já existe uma condição com esse nome.') : Promise.reject(e));

export function createCondicoesRouter() {
  const r = Router();

  r.get('/condicoes', rota(async (_req, _res, s) => {
    const [linhas] = await pool.query('SELECT id, nome, prazos, forma_pagamento, ativo FROM com_condicoes_pagamento WHERE empresa_id = ? ORDER BY nome', [empresaDa(s)]);
    return linhas;
  }));

  r.post('/condicoes', rota(async (req, _res, s) => {
    const [res]: any = await pool.query('INSERT INTO com_condicoes_pagamento SET ?', [{ ...lerCondicao(req.body), empresa_id: empresaDa(s) }]).catch(nomeRepetido);
    return { id: res.insertId };
  }));

  r.patch('/condicoes/:id', rota(async (req, _res, s) => {
    const [res]: any = await pool.query('UPDATE com_condicoes_pagamento SET ? WHERE id = ? AND empresa_id = ?', [lerCondicao(req.body), req.params.id, empresaDa(s)]).catch(nomeRepetido);
    if (!res.affectedRows) falha('Condição não encontrada.', 404);
  }));

  r.delete('/condicoes/:id', rota(async (req, _res, s) => {
    const [res]: any = await pool.query('UPDATE com_condicoes_pagamento SET ativo = 0 WHERE id = ? AND empresa_id = ?', [req.params.id, empresaDa(s)]);
    if (!res.affectedRows) falha('Condição não encontrada.', 404);
  }));

  return r;
}
