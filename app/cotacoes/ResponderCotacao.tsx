import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Loader2, Send, XCircle } from 'lucide-react';
import { Campo, INPUT_CLASS } from '@/components/FormCrm';
import { NumberField } from '@/components/NumberField';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { dataBr, docBr, foneBr, moeda, qtd } from '@/lib/api';

/**
 * Página pública da cotação (/cotacao/:token), fora da casca e sem sessão: o fornecedor informa preço, quantidade que
 * atende e prazo por item, mais condição, frete e prazo geral. Pode responder de novo enquanto a cotação estiver aberta.
 * O comprador usa a mesma página para digitar uma resposta recebida por telefone.
 */
const FRETE: [number, string][] = [[9, 'Sem frete'], [0, 'CIF: por nossa conta (fornecedor)'], [1, 'FOB: por conta do comprador'], [2, 'Por conta de terceiros']];

async function chamar(url: string, corpo?: unknown) {
  const r = await fetch(url, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : undefined);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Erro ${r.status}`);
  return d;
}

export default function ResponderCotacao() {
  const { token } = useParams();
  const url = `/api/publico/cotacao/${token}`;
  const [d, setD] = useState<any>(null);
  const [falhaCarga, setFalhaCarga] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState<'' | 'respondida' | 'declinou'>('');
  const [declinar, setDeclinar] = useState(false);

  useEffect(() => {
    chamar(url).then((x) => setD({ ...x, prazo_entrega_dias: x.prazo_entrega_dias ?? '', condicao_pagamento: x.condicao_pagamento ?? '', observacoes: x.observacoes ?? '' }), (e) => setFalhaCarga(e.message));
  }, [url]);
  useEffect(() => {
    if (d) document.title = `Cotação ${d.numero} • ${d.empresa?.nome_fantasia || d.empresa?.razao_social || ''}`;
  }, [d?.numero]);

  if (falhaCarga) return <Moldura><p className="text-sm text-rose-700">{falhaCarga}</p></Moldura>;
  if (!d) return <Moldura><p className="text-sm text-stone-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p></Moldura>;

  const muda = (campo: string, valor: unknown) => setD({ ...d, [campo]: valor });
  const mudaItem = (i: number, campo: string, valor: unknown) => setD({ ...d, itens: d.itens.map((it: any, k: number) => (k === i ? { ...it, [campo]: valor } : it)) });
  const total = d.itens.reduce((s: number, it: any) => s + Math.round(Number(it.quantidade_atendida || it.quantidade) * Number(it.preco_unitario || 0) * 100) / 100, 0);

  const enviar = async (declinou = false) => {
    setEnviando(true);
    try {
      await chamar(url, { ...d, declinou });
      setEnviado(declinou ? 'declinou' : 'respondida');
    } catch (e: any) {
      if (declinou) throw e;
      setErro(e.message);
    } finally {
      setEnviando(false);
    }
  };

  const e = d.empresa ?? {};
  const cabecalho = (
    <div className="flex flex-wrap justify-between gap-4 pb-4 border-b border-stone-200 dark:border-stone-800">
      <div>
        <p className="text-base font-bold">{e.nome_fantasia || e.razao_social}</p>
        <p className="text-xs text-stone-500">{[e.razao_social !== e.nome_fantasia && e.razao_social, e.cnpj && `CNPJ ${docBr(e.cnpj)}`, e.cidade && `${e.cidade}/${e.uf}`].filter(Boolean).join(' • ')}</p>
        <p className="text-xs text-stone-500">{[e.telefone && foneBr(e.telefone), e.email].filter(Boolean).join(' • ')}</p>
      </div>
      <div className="text-right">
        <p className="text-xs text-stone-500">Cotação de compra</p>
        <p className="text-3xl font-bold font-mono leading-none">{d.numero}</p>
        {d.nome && <p className="mt-1 text-sm font-semibold">{d.nome}</p>}
        {d.prazo_resposta && <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-400">Responder até {dataBr(d.prazo_resposta)}</p>}
      </div>
    </div>
  );

  if (enviado || !d.aberta) {
    return (
      <Moldura>
        {cabecalho}
        <div className="py-10 text-center">
          {!d.aberta ? (
            <p className="text-sm text-stone-600 dark:text-stone-300">Esta cotação já foi encerrada pelo comprador. Obrigado pela atenção!</p>
          ) : enviado === 'respondida' ? (
            <>
              <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-600" />
              <p className="mt-3 text-sm font-semibold">Resposta enviada. Obrigado, {d.fornecedor}!</p>
              <p className="mt-1 text-xs text-stone-500">Enquanto a cotação estiver aberta, este mesmo link permite corrigir a resposta.</p>
              <button type="button" onClick={() => setEnviado('')} className="mt-4 text-xs font-semibold text-blue-600 hover:underline cursor-pointer">Rever a resposta</button>
            </>
          ) : (
            <>
              <XCircle className="w-10 h-10 mx-auto text-stone-400" />
              <p className="mt-3 text-sm font-semibold">Registramos que você não vai cotar desta vez. Obrigado!</p>
            </>
          )}
        </div>
      </Moldura>
    );
  }

  return (
    <Moldura>
      {cabecalho}
      <p className="mt-4 text-sm">Olá, <b>{d.fornecedor}</b>. Informe o preço unitário dos itens que puder atender; deixe em branco os que não tiver.</p>
      {d.mensagem && <p className="mt-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 px-3 py-2 text-xs text-blue-900 dark:text-blue-200 whitespace-pre-line">{d.mensagem}</p>}
      {d.status === 'respondida' && <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">Você já respondeu; ao enviar de novo, a resposta anterior é substituída.</p>}

      <div className="mt-4 overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800">
        <table className="planilha w-full text-xs border-collapse min-w-[48rem]">
          <thead className="bg-stone-50 dark:bg-stone-950 text-stone-600 dark:text-stone-300">
            <tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:font-semibold [&>th]:border-b [&>th]:border-r [&>th]:border-stone-200 dark:[&>th]:border-stone-800">
              <th className="w-10 text-right">#</th>
              <th className="text-left">Descrição</th>
              <th className="w-28 text-right">Quantidade</th>
              <th className="w-32 text-right">Preço unitário</th>
              <th className="w-28 text-right" title="Deixe em branco se atende tudo">Atende só</th>
              <th className="w-24 text-right">Prazo (dias)</th>
              <th className="w-48 text-left">Observação</th>
              <th className="w-28 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {d.itens.map((it: any, i: number) => (
              <tr key={it.id} className="[&>td]:px-2 [&>td]:py-1 [&>td]:border-b [&>td]:border-r [&>td]:border-stone-200 dark:[&>td]:border-stone-800">
                <td className="text-right text-stone-500 align-middle">{it.item}</td>
                <td className="align-middle">{it.descricao}</td>
                <td className="text-right tabular-nums align-middle whitespace-nowrap">{qtd(it.quantidade)} {it.unidade}</td>
                <td><NumberField value={it.preco_unitario ?? ''} scale={2} onChange={(v) => mudaItem(i, 'preco_unitario', v)} className={INPUT_CLASS} /></td>
                <td><NumberField value={it.quantidade_atendida ?? ''} scale={4} onChange={(v) => mudaItem(i, 'quantidade_atendida', v)} className={INPUT_CLASS} /></td>
                <td><NumberField value={it.prazo_entrega_dias ?? ''} scale={0} onChange={(v) => mudaItem(i, 'prazo_entrega_dias', v)} className={INPUT_CLASS} /></td>
                <td><input value={it.observacao ?? ''} maxLength={255} onFocus={(ev) => ev.target.select()} onChange={(ev) => mudaItem(i, 'observacao', ev.target.value)} className={INPUT_CLASS} /></td>
                <td className="text-right tabular-nums align-middle">{Number(it.preco_unitario) ? moeda(Number(it.quantidade_atendida || it.quantidade) * Number(it.preco_unitario)) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-right text-sm">Total dos itens <b className="tabular-nums">{moeda(total)}</b></p>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Campo rotulo="Condição de pagamento">
          <input value={d.condicao_pagamento} maxLength={100} placeholder="Ex.: 28/56 dias, boleto" onFocus={(ev) => ev.target.select()} onChange={(ev) => muda('condicao_pagamento', ev.target.value)} className={INPUT_CLASS} />
        </Campo>
        <Campo rotulo="Prazo de entrega (dias)">
          <NumberField value={d.prazo_entrega_dias} scale={0} onChange={(v) => muda('prazo_entrega_dias', v)} className={INPUT_CLASS} />
        </Campo>
        <Campo rotulo="Frete">
          <select value={d.modalidade_frete} onChange={(ev) => muda('modalidade_frete', Number(ev.target.value))} className={INPUT_CLASS}>
            {FRETE.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Valor do frete">
          <NumberField value={d.valor_frete} scale={2} onChange={(v) => muda('valor_frete', v)} className={INPUT_CLASS} />
        </Campo>
        <div className="sm:col-span-2">
          <Campo rotulo="Observações">
            <textarea rows={3} value={d.observacoes} onChange={(ev) => muda('observacoes', ev.target.value)} className={INPUT_CLASS} />
          </Campo>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => setDeclinar(true)} className="h-10 px-4 rounded-lg text-xs font-semibold text-stone-600 dark:text-stone-300 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer">
          Não vou cotar
        </button>
        <button type="button" disabled={enviando} onClick={() => enviar()} className="h-10 px-5 flex items-center gap-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 cursor-pointer">
          {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Enviar resposta
        </button>
      </div>

      {declinar && (
        <ConfirmDialog titulo="Não vou cotar" mensagem="Avisar o comprador que você não vai cotar esta cotação? Os preços já informados são descartados." confirmar="Não vou cotar" tom="perigo"
          onConfirmar={async () => (await enviar(true), setDeclinar(false))} onCancelar={() => setDeclinar(false)} />
      )}
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
    </Moldura>
  );
}

const Moldura: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-screen bg-stone-100 dark:bg-stone-950 text-stone-800 dark:text-stone-100 py-6 px-4">
    <div className="mx-auto max-w-5xl rounded-xl bg-white dark:bg-stone-900 shadow p-6">{children}</div>
  </div>
);
