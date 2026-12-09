import { refBanco } from './banco.js';
import { falha } from './http.js';

/**
 * Integração com o erp-financ (FINANC_URL + FINANC_CHAVE_API, a mesma chave do .env do financeiro). Sem FINANC_URL,
 * nada é conferido nem enviado.
 *  - entrada lançada: gerarTitulo, o financeiro monta o título a pagar lendo a nota e as duplicatas (com_entrada_parcelas);
 *  - estorno: antes, podeCancelarTitulo (recusa se alguma parcela já foi paga); depois, cancelarTitulo.
 * Se o financeiro estava fora ao gerar/cancelar, a rodada agendada dele acerta sozinha.
 */

async function financ(empresa: number, caminho: string, corpo: unknown) {
  const r = await fetch(`${process.env.FINANC_URL!.replace(/\/+$/, '')}/api/financ${caminho}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.FINANC_CHAVE_API ?? ''}`, 'X-Empresa-Id': String(refBanco(empresa)), 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(10_000),
  });
  return { status: r.status, dados: (await r.json().catch(() => ({}))) as any };
}

/** Entrada lançada: título a pagar. Não falha o lançamento. */
export async function gerarTitulo(empresa: number, entradaId: number) {
  if (!process.env.FINANC_URL) return;
  try {
    const r = await financ(empresa, '/pagar/titulos', { entrada_id: entradaId });
    if (r.status >= 400) console.error(`Entrada ${entradaId}: o financeiro recusou o título (${r.dados.error ?? r.status}); a rodada do financeiro tenta de novo.`);
  } catch (e: any) {
    console.error(`Entrada ${entradaId}: financeiro fora do ar (${e?.message ?? e}); a rodada do financeiro cria o título depois.`);
  }
}

/** Antes do estorno: parcela já paga (ou renegociada) no financeiro impede, com a lista na mensagem */
export async function podeCancelarTitulo(empresa: number, entradaId: number) {
  if (!process.env.FINANC_URL) return;
  const r = await financ(empresa, `/pagar/titulos/compra/${entradaId}/cancelar`, { simular: true })
    .catch(() => falha('Financeiro fora do ar: não deu para conferir se a nota já tem parcela paga. Tente de novo.', 503));
  if (r.status === 404) return; // entrada sem título (sem duplicatas ou de antes do financeiro)
  if (r.status >= 400) falha(`Financeiro: ${r.dados.error ?? `erro ${r.status}`}`, r.status === 409 ? 409 : 502);
}

/** Depois do estorno: cancela as parcelas no financeiro. Não falha (a rodada do financeiro acerta). */
export async function cancelarTitulo(empresa: number, entradaId: number, motivo: string) {
  if (!process.env.FINANC_URL) return;
  try {
    const r = await financ(empresa, `/pagar/titulos/compra/${entradaId}/cancelar`, { motivo: motivo.slice(0, 255) });
    if (r.status >= 400 && r.status !== 404) console.error(`Entrada ${entradaId} estornada, mas o financeiro recusou cancelar o título: ${r.dados.error ?? r.status}`);
  } catch (e: any) {
    console.error(`Entrada ${entradaId} estornada com o financeiro fora do ar (${e?.message ?? e}); a rodada do financeiro cancela o título.`);
  }
}
