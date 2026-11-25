import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, CheckCircle2, Eye, Lock, Pencil, Plus, Printer, Save, Send, Trash2, Undo2 } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { TelaCheia, SecaoCrm, GradeCampos, Campo, INPUT_CLASS } from '@/components/FormCrm';
import { BotaoAcao, SeparadorAcoes, Vazio } from '@/components/MenuAcoes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { PesquisaCatalogo } from '@/components/PesquisaCatalogo';
import { CampoPesquisa } from '@/components/CampoPesquisa';
import { NumberField } from '@/components/NumberField';
import { DateField } from '@/components/DateField';
import { api, dataBr, docBr, hojeIso, moeda, qtd } from '@/lib/api';
import { totais, totalItem } from '@/lib/totais';
import { FORMAS_PAGAMENTO, gerarParcelas, somaParcelas, somarDias } from '@/lib/parcelas';
import { saldoItem } from '@/lib/pedido';

interface Embalagem { id: number; sigla: string; fator: string | number }
interface Item {
  produto_id: number; produto_nome: string; unidade_produto: string;
  variante_id: number | ''; embalagem_id: number | ''; codigo_fornecedor: string;
  quantidade: string | number; preco_unitario: string | number; valor_desconto: string | number;
  recebido?: string | number;
  variantes: { id: number; nome_adicional: string | null }[]; embalagens: Embalagem[];
}
interface Parcela { vencimento: string; forma_pagamento: string; valor: string | number }
interface Pedido {
  id?: number; numero?: number; status?: string; motivo_encerramento?: string | null;
  pessoa_id: number | null; fornecedor?: string; cpf_cnpj?: string;
  comprador_id: number | ''; condicao_pagamento_id: number | '';
  data_emissao: string; previsao_entrega: string;
  modalidade_frete: number; transportadora_id: number | null; transportadora?: string;
  valor_frete: string | number; valor_outras: string | number;
  observacoes: string; observacoes_fornecedor: string;
  itens: Item[]; parcelas: Parcela[];
}
interface Apoio {
  condicoes: { id: number; nome: string; prazos: string; forma_pagamento: string }[];
  compradores: { id: number; nome: string }[];
  condicaoPadrao: number | null; usuarioId: number | null;
}

const SITUACAO: Record<string, [string, string]> = {
  rascunho: ['Rascunho', 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'],
  aguardando_aprovacao: ['Aguardando aprovação', 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'],
  aprovado: ['Aprovado', 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300'],
  enviado: ['Enviado', 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'],
  parcial: ['Parcial', 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'],
  recebido: ['Recebido', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'],
  encerrado: ['Encerrado', 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'],
  cancelado: ['Cancelado', 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'],
};
/** Fase 1 não usa "aguardando aprovação" (sem alçada) */
const FILTRO_STATUS = Object.keys(SITUACAO).filter((s) => s !== 'aguardando_aprovacao');
const FRETE: Record<number, string> = { 9: 'Sem frete', 0: 'Por conta do remetente (CIF)', 1: 'Por conta do destinatário (FOB)', 2: 'Por conta de terceiros', 3: 'Próprio do remetente', 4: 'Próprio do destinatário' };
const SEM_NOTA = ['rascunho', 'aprovado', 'enviado'];

const Situacao = ({ s, motivo }: { s: string; motivo?: string | null }) => (
  <span title={motivo ? `Motivo do encerramento: ${motivo}` : undefined} className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${SITUACAO[s]?.[1] ?? ''}`}>{SITUACAO[s]?.[0] ?? s}</span>
);

const fatorDe = (it: Item, emb: unknown) => Number(it.embalagens.find((e) => e.id === Number(emb))?.fator ?? 1);

export default function PedidosPage() {
  const [linhas, setLinhas] = useState<any[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [filtro, setFiltro] = useState({ de: somarDias(hojeIso(), -90), ate: '', status: '' });
  const [apoio, setApoio] = useState<Apoio | null>(null);
  const [form, setForm] = useState<Pedido | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ok, setOk] = useState('');
  const [confirma, setConfirma] = useState<{ titulo: string; mensagem: string; rotulo: string; perigo?: boolean; acao: () => Promise<void> } | null>(null);
  const [encerra, setEncerra] = useState<{ r: any; motivo: string } | null>(null);
  const [pesquisa, setPesquisa] = useState<'fornecedor' | 'transportadora' | 'produto' | null>(null);

  const carregar = useCallback(async () => {
    try {
      setLinhas(await api(`/api/pedidos?${new URLSearchParams(Object.entries(filtro).filter(([, v]) => v))}`));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [filtro]);
  useEffect(() => void carregar(), [carregar]);
  useEffect(() => void api<Apoio>('/api/pedidos/apoio').then(setApoio).catch((e) => setErro(e.message)), []);
  useRefreshDaTela(carregar);

  const editavel = !form?.id || form.status === 'rascunho';
  const t = useMemo(() => {
    const x = totais(form?.itens ?? [], form?.valor_frete);
    return { ...x, valor_total: Math.round((x.valor_total + Number(form?.valor_outras || 0)) * 100) / 100 };
  }, [form?.itens, form?.valor_frete, form?.valor_outras]);
  const somaParc = somaParcelas((form?.parcelas ?? []).map((p) => p.valor));

  const novo = () => {
    if (!apoio) return;
    const padrao = apoio.condicoes.some((c) => c.id === apoio.condicaoPadrao) ? apoio.condicaoPadrao! : '';
    setForm({
      pessoa_id: null, comprador_id: apoio.compradores.some((c) => c.id === apoio.usuarioId) ? apoio.usuarioId! : '',
      condicao_pagamento_id: padrao, data_emissao: hojeIso(), previsao_entrega: '', modalidade_frete: 9, transportadora_id: null,
      valor_frete: 0, valor_outras: 0, observacoes: '', observacoes_fornecedor: '', itens: [], parcelas: [],
    });
  };

  const abrir = async (id: number) => {
    try {
      const d = await api(`/api/pedidos/${id}`);
      setForm({
        ...d, comprador_id: d.comprador_id ?? '', condicao_pagamento_id: d.condicao_pagamento_id ?? '', previsao_entrega: d.previsao_entrega ?? '',
        observacoes: d.observacoes ?? '', observacoes_fornecedor: d.observacoes_fornecedor ?? '',
        itens: d.itens.map((i: any) => ({ ...i, variante_id: i.variante_id ?? '', embalagem_id: i.embalagem_id ?? '', codigo_fornecedor: i.codigo_fornecedor ?? '' })),
      });
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const muda = <K extends keyof Pedido>(campo: K, valor: Pedido[K]) => setForm((f) => (f ? { ...f, [campo]: valor } : f));
  const mudaItem = (i: number, campos: Partial<Item>) => setForm((f) => (f ? { ...f, itens: f.itens.map((it, k) => (k === i ? { ...it, ...campos } : it)) } : f));
  // Trocar a embalagem converte o preço (CX de 12 a 60,00 → UN a 5,00); a quantidade fica para o usuário
  const mudaEmbalagem = (i: number, id: number | '') => {
    const it = form!.itens[i];
    mudaItem(i, { embalagem_id: id, preco_unitario: Math.round((Number(it.preco_unitario) / fatorDe(it, it.embalagem_id)) * fatorDe(it, id) * 10000) / 10000 });
  };
  const mudaParcela = (i: number, campo: keyof Parcela, valor: string) =>
    setForm((f) => (f ? { ...f, parcelas: f.parcelas.map((p, k) => (k === i ? { ...p, [campo]: valor } : p)) } : f));

  /** Produto escolhido: embalagem, código e último preço do vínculo com o fornecedor; sem vínculo, custo × fator */
  const adicionar = async (p: any) => {
    setPesquisa(null);
    try {
      const d = await api(`/api/produtos/${p.id}/compra?pessoa_id=${form?.pessoa_id ?? ''}`);
      const v = d.vinculos[0];
      const emb = d.embalagens.find((e: Embalagem) => e.id === v?.embalagem_id);
      const preco = v?.ultimo_preco != null ? Number(v.ultimo_preco) : Math.round(Number(d.preco_custo || 0) * Number(emb?.fator ?? 1) * 10000) / 10000;
      setForm((f) => f && {
        ...f,
        itens: [...f.itens, {
          produto_id: d.id, produto_nome: d.nome, unidade_produto: d.unidade,
          variante_id: v?.variante_id ?? (d.variantes.length === 1 ? d.variantes[0].id : ''), embalagem_id: emb?.id ?? '',
          codigo_fornecedor: v?.codigo_fornecedor ?? '', quantidade: 1, preco_unitario: preco, valor_desconto: 0,
          variantes: d.variantes, embalagens: d.embalagens,
        }],
      });
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const gerar = () => {
    const c = apoio?.condicoes.find((x) => x.id === Number(form?.condicao_pagamento_id));
    if (!form) return;
    if (!t.valor_total) return setAviso('Inclua os itens antes de gerar as parcelas.');
    muda('parcelas', gerarParcelas(c?.prazos ?? '0', t.valor_total, form.data_emissao || hojeIso(), c?.forma_pagamento || 'Boleto'));
  };

  const salvar = async () => {
    if (!form) return;
    setSalvando(true);
    try {
      const r = form.id ? await api(`/api/pedidos/${form.id}`, 'PUT', form) : await api('/api/pedidos', 'POST', form);
      setForm(null);
      await carregar();
      setOk(form.id ? `Pedido ${form.numero} gravado.` : `Pedido ${r.numero} incluído como rascunho.`);
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };

  const executar = (titulo: string, mensagem: string, rotulo: string, url: string, sucesso: string, perigo = false) =>
    setConfirma({
      titulo, mensagem, rotulo, perigo,
      acao: async () => {
        setConfirma(null);
        try {
          await api(url, 'POST');
          setForm(null);
          await carregar();
          setOk(sucesso);
        } catch (e: any) {
          setErro(e.message);
        }
      },
    });

  const imprimir = (id: number) => {
    if (!window.open(`/imprimir-pedido/${id}`, '_blank')) setAviso('O navegador bloqueou a aba da impressão: libere as janelas pop-up deste endereço.');
  };

  const sel = (e: React.FocusEvent<HTMLInputElement>) => e.target.select();

  if (form) {
    const titulo = form.id ? `Pedido ${form.numero}` : 'Novo pedido de compra';
    const difParcelas = form.parcelas.length ? Math.round((t.valor_total - somaParc) * 100) / 100 : 0;
    const comSaldo = !!form.id && !SEM_NOTA.includes(form.status!);
    return (
      <>
        <TelaCheia
          larga
          rodape={form.id ? `${titulo} • ${SITUACAO[form.status!]?.[0] ?? form.status}` : 'Inclusão'}
          onVoltar={() => setForm(null)}
          rotuloVoltar={editavel ? 'Cancelar' : 'Voltar para a Lista'}
          onSubmit={editavel ? () => void salvar() : undefined}
          rotuloPrincipal="Salvar"
          iconePrincipal={<Save className="w-4 h-4" />}
          salvando={salvando}
          acoes={form.id && (
            <button type="button" onClick={() => imprimir(form.id!)} title="Abre o pedido para imprimir ou salvar em PDF numa aba nova" className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold text-stone-600 dark:text-stone-300 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer">
              <Printer className="w-3.5 h-3.5" /> <span>Imprimir</span>
            </button>
          )}
        >
          {!editavel && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              {titulo} está <b>{SITUACAO[form.status!]?.[0].toLowerCase()}</b>: só consulta.{SEM_NOTA.includes(form.status!) && ' Para alterar, use “Reabrir” na lista.'}
              {form.motivo_encerramento && <> Motivo do encerramento: {form.motivo_encerramento}</>}
            </div>
          )}
          <fieldset disabled={!editavel} className="space-y-5 min-w-0">
            <SecaoCrm titulo={titulo}>
              <GradeCampos>
                <Campo rotulo="Fornecedor" span={2}>
                  <CampoPesquisa
                    obrigatorio
                    autoFocus={!form.pessoa_id}
                    texto={form.fornecedor ? `${form.fornecedor}${form.cpf_cnpj ? ` • ${docBr(form.cpf_cnpj)}` : ''}` : ''}
                    vazio="Pesquisar fornecedor…"
                    onAbrir={() => setPesquisa('fornecedor')}
                    onLimpar={editavel ? () => setForm({ ...form, pessoa_id: null, fornecedor: '', cpf_cnpj: '' }) : undefined}
                  />
                </Campo>
                <Campo rotulo="Comprador">
                  <select value={form.comprador_id} onChange={(e) => muda('comprador_id', Number(e.target.value) || '')} className={INPUT_CLASS}>
                    <option value="">—</option>
                    {apoio?.compradores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                </Campo>
                <Campo rotulo="Data">
                  <input disabled value={dataBr(form.data_emissao)} title="Data do servidor na inclusão; não muda depois" className={INPUT_CLASS} />
                </Campo>
                <Campo rotulo="Previsão de entrega">
                  <DateField value={form.previsao_entrega} onChange={(v) => muda('previsao_entrega', v)} />
                </Campo>
                <Campo rotulo="Condição de pagamento">
                  <select value={form.condicao_pagamento_id} onChange={(e) => muda('condicao_pagamento_id', Number(e.target.value) || '')} className={INPUT_CLASS}>
                    <option value="">—</option>
                    {apoio?.condicoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                </Campo>
              </GradeCampos>
            </SecaoCrm>

            <SecaoCrm
              titulo="Itens"
              direita={editavel && (
                <button type="button" onClick={() => (form.pessoa_id ? setPesquisa('produto') : setAviso('Escolha o fornecedor antes dos itens: a embalagem, o código e o preço vêm dele.'))} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> Adicionar item
                </button>
              )}
            >
              <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800 min-w-0">
                <table className="planilha w-full text-xs border-collapse min-w-[60rem]">
                  <thead className="bg-stone-50 dark:bg-stone-950 text-stone-600 dark:text-stone-300">
                    <tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:font-semibold [&>th]:border-b [&>th]:border-r [&>th]:border-stone-200 dark:[&>th]:border-stone-800">
                      <th className="w-10 text-center" title="Número do item: vai no nItemPed da nota">#</th>
                      <th className="text-left">Produto</th>
                      <th className="w-40 text-left">Variante</th>
                      <th className="w-32 text-left">Cód. fornecedor</th>
                      <th className="w-28 text-left">Embalagem</th>
                      <th className="w-28 text-right">Quantidade</th>
                      <th className="w-28 text-right">Preço</th>
                      <th className="w-24 text-right">Desconto</th>
                      <th className="w-28 text-right">Total</th>
                      {comSaldo && <><th className="w-24 text-right">Recebido</th><th className="w-24 text-right">Saldo</th></>}
                      {editavel && <th className="w-10" />}
                    </tr>
                  </thead>
                  <tbody>
                    {form.itens.map((it, i) => (
                      <tr key={i} className="[&>td]:px-2 [&>td]:py-1 [&>td]:border-b [&>td]:border-r [&>td]:border-stone-200 dark:[&>td]:border-stone-800">
                        <td className="text-center !align-middle text-stone-500">{i + 1}</td>
                        <td><input value={it.produto_nome} disabled title="Descrição do cadastro do produto" className={INPUT_CLASS} /></td>
                        <td>
                          {it.variantes.length > 0 && (
                            <select required value={it.variante_id} onChange={(e) => mudaItem(i, { variante_id: Number(e.target.value) || '' })} className={INPUT_CLASS}>
                              <option value="">Escolha…</option>
                              {it.variantes.map((v) => <option key={v.id} value={v.id}>{v.nome_adicional || `#${v.id}`}</option>)}
                            </select>
                          )}
                        </td>
                        <td><input value={it.codigo_fornecedor} maxLength={60} onFocus={sel} onChange={(e) => mudaItem(i, { codigo_fornecedor: e.target.value })} className={INPUT_CLASS} /></td>
                        <td>
                          <select value={it.embalagem_id} onChange={(e) => mudaEmbalagem(i, Number(e.target.value) || '')} className={INPUT_CLASS} title="Unidade de compra; o fator converte para a unidade de estoque na entrada">
                            <option value="">{it.unidade_produto}</option>
                            {it.embalagens.map((e) => <option key={e.id} value={e.id}>{e.sigla} ×{qtd(e.fator)}</option>)}
                          </select>
                        </td>
                        <td><NumberField value={it.quantidade} scale={4} onChange={(v) => mudaItem(i, { quantidade: v })} className={INPUT_CLASS} /></td>
                        <td><NumberField value={it.preco_unitario} scale={2} onChange={(v) => mudaItem(i, { preco_unitario: v })} className={INPUT_CLASS} /></td>
                        <td><NumberField value={it.valor_desconto} scale={2} onChange={(v) => mudaItem(i, { valor_desconto: v })} className={INPUT_CLASS} /></td>
                        <td className="text-right font-semibold tabular-nums">{moeda(totalItem(it))}</td>
                        {comSaldo && (
                          <>
                            <td className="text-right tabular-nums">{qtd(it.recebido)}</td>
                            <td className="text-right tabular-nums">{qtd(saldoItem({ quantidade: it.quantidade, recebido: it.recebido ?? 0 }))}</td>
                          </>
                        )}
                        {editavel && (
                          <td className="text-center">
                            <button type="button" title="Remover item" onClick={() => setConfirma({ titulo: 'Remover item', mensagem: `Remover “${it.produto_nome}” do pedido?`, rotulo: 'Remover', perigo: true, acao: async () => (setConfirma(null), muda('itens', form.itens.filter((_, k) => k !== i))) })} className="p-1 rounded text-stone-400 hover:text-rose-600 cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {!form.itens.length && (
                      <tr><td colSpan={12} className="px-3 py-6 text-center text-stone-500">Nenhum item. Use “Adicionar item”.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 flex flex-wrap justify-end gap-x-6 gap-y-2 text-xs items-center">
                <span>Produtos <b className="tabular-nums">{moeda(t.valor_produtos)}</b></span>
                <span>Descontos <b className="tabular-nums">{moeda(t.valor_desconto)}</b></span>
                <span className="flex items-center gap-2">Frete <span className="w-28"><NumberField value={form.valor_frete} scale={2} onChange={(v) => muda('valor_frete', v)} className={INPUT_CLASS} /></span></span>
                <span className="flex items-center gap-2" title="IPI, ST e despesas previstas">Outras <span className="w-28"><NumberField value={form.valor_outras} scale={2} onChange={(v) => muda('valor_outras', v)} className={INPUT_CLASS} /></span></span>
                <span className="text-sm">Total <b className="tabular-nums">{moeda(t.valor_total)}</b></span>
              </div>
            </SecaoCrm>

            <SecaoCrm
              titulo="Pagamento"
              direita={editavel && (
                <div className="flex gap-1">
                  <button type="button" onClick={gerar} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer">Gerar pela condição</button>
                  <button type="button" onClick={() => muda('parcelas', [...form.parcelas, { vencimento: form.data_emissao, forma_pagamento: 'Boleto', valor: Math.max(t.valor_total - somaParc, 0) }])} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer">
                    <Plus className="w-3.5 h-3.5" /> Parcela
                  </button>
                </div>
              )}
            >
              {form.parcelas.length ? (
                <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800 max-w-2xl">
                  <table className="planilha w-full text-xs border-collapse">
                    <thead className="bg-stone-50 dark:bg-stone-950 text-stone-600 dark:text-stone-300">
                      <tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:font-semibold [&>th]:border-b [&>th]:border-r [&>th]:border-stone-200 dark:[&>th]:border-stone-800">
                        <th className="w-10 text-center">#</th><th className="w-40 text-center">Vencimento</th><th className="min-w-40 text-left">Forma</th><th className="w-32 text-right">Valor</th>
                        {editavel && <th className="w-10" />}
                      </tr>
                    </thead>
                    <tbody>
                      {form.parcelas.map((p, i) => (
                        <tr key={i} className="[&>td]:px-2 [&>td]:py-1 [&>td]:border-b [&>td]:border-r [&>td]:border-stone-200 dark:[&>td]:border-stone-800">
                          <td className="text-center !align-middle text-stone-500">{i + 1}</td>
                          <td><DateField required value={p.vencimento} onChange={(v) => mudaParcela(i, 'vencimento', v)} /></td>
                          <td>
                            <select value={p.forma_pagamento} onChange={(e) => mudaParcela(i, 'forma_pagamento', e.target.value)} className={INPUT_CLASS}>
                              {FORMAS_PAGAMENTO.map((f) => <option key={f}>{f}</option>)}
                            </select>
                          </td>
                          <td><NumberField value={p.valor} scale={2} onChange={(v) => mudaParcela(i, 'valor', v)} className={INPUT_CLASS} /></td>
                          {editavel && (
                            <td className="text-center">
                              <button type="button" title="Remover parcela" onClick={() => setConfirma({ titulo: 'Remover parcela', mensagem: `Remover a parcela ${i + 1}?`, rotulo: 'Remover', perigo: true, acao: async () => (setConfirma(null), muda('parcelas', form.parcelas.filter((_, k) => k !== i))) })} className="p-1 rounded text-stone-400 hover:text-rose-600 cursor-pointer">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-stone-500">Sem parcelas. Escolha a condição e use “Gerar pela condição”; a entrada da nota usa as duplicatas do XML.</p>
              )}
              {difParcelas !== 0 && (
                <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                  As parcelas somam {moeda(somaParc)}; {difParcelas > 0 ? `faltam ${moeda(difParcelas)}` : `passam ${moeda(-difParcelas)}`} do total de {moeda(t.valor_total)}.
                </p>
              )}
            </SecaoCrm>

            <SecaoCrm titulo="Transporte">
              <GradeCampos>
                <Campo rotulo="Frete" span={2}>
                  <select value={form.modalidade_frete} onChange={(e) => muda('modalidade_frete', Number(e.target.value))} className={INPUT_CLASS}>
                    {Object.entries(FRETE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </Campo>
                {form.modalidade_frete !== 9 && (
                  <Campo rotulo="Transportadora" span={2}>
                    <CampoPesquisa texto={form.transportadora} vazio="Pesquisar transportadora…" onAbrir={() => setPesquisa('transportadora')} onLimpar={editavel ? () => setForm({ ...form, transportadora_id: null, transportadora: '' }) : undefined} />
                  </Campo>
                )}
              </GradeCampos>
            </SecaoCrm>

            <SecaoCrm titulo="Observações">
              <GradeCampos>
                <Campo rotulo="Para o fornecedor" span={2} dica="Saem impressas no pedido">
                  <textarea rows={3} value={form.observacoes_fornecedor} onChange={(e) => muda('observacoes_fornecedor', e.target.value)} className={INPUT_CLASS} />
                </Campo>
                <Campo rotulo="Internas" span={2} dica="Não saem no pedido">
                  <textarea rows={3} value={form.observacoes} onChange={(e) => muda('observacoes', e.target.value)} className={INPUT_CLASS} />
                </Campo>
              </GradeCampos>
            </SecaoCrm>
          </fieldset>
        </TelaCheia>

        {pesquisa === 'produto' && <PesquisaCatalogo tipo="produtos" titulo="Adicionar produto" onEscolher={adicionar} onFechar={() => setPesquisa(null)} />}
        {(pesquisa === 'fornecedor' || pesquisa === 'transportadora') && (
          <PesquisaCatalogo
            key={pesquisa}
            tipo={pesquisa === 'fornecedor' ? 'fornecedores' : 'transportadoras'}
            titulo={pesquisa === 'fornecedor' ? 'Escolher fornecedor' : 'Escolher transportadora'}
            onEscolher={(p) => {
              setPesquisa(null);
              setForm(pesquisa === 'fornecedor' ? { ...form, pessoa_id: p.id, fornecedor: p.nome, cpf_cnpj: p.cpf_cnpj } : { ...form, transportadora_id: p.id, transportadora: p.nome });
            }}
            onFechar={() => setPesquisa(null)}
          />
        )}
        {confirma && <ConfirmDialog titulo={confirma.titulo} mensagem={confirma.mensagem} confirmar={confirma.rotulo} tom={confirma.perigo ? 'perigo' : 'normal'} onConfirmar={confirma.acao} onCancelar={() => setConfirma(null)} />}
        {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
        {aviso && <AvisoErro tom="alerta" mensagem={aviso} onFechar={() => setAviso('')} />}
      </>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      <ListaCrm
        className="flex-1"
        id="pedidos"
        linhas={linhas}
        carregando={carregando}
        chave={(r) => r.id}
        onNovo={novo}
        rotuloNovo="Novo pedido"
        onEditar={(r) => abrir(r.id)}
        acoesEmMenu
        vazio="Nenhum pedido no período."
        barraExtra={
          <div className="flex items-center gap-2 text-xs">
            <span className="w-36 shrink-0"><DateField value={filtro.de} onChange={(v) => setFiltro({ ...filtro, de: v })} placeholder="De" /></span>
            <span className="w-36 shrink-0"><DateField value={filtro.ate} onChange={(v) => setFiltro({ ...filtro, ate: v })} placeholder="Até" /></span>
            <select value={filtro.status} onChange={(e) => setFiltro({ ...filtro, status: e.target.value })} className={INPUT_CLASS + ' !w-36 shrink-0'}>
              <option value="">Todos</option>
              {FILTRO_STATUS.map((s) => <option key={s} value={s}>{SITUACAO[s][0]}</option>)}
            </select>
          </div>
        }
        colunas={[
          { key: 'numero', label: 'Número', alinhar: 'numero', largura: 90 },
          { key: 'data_emissao', label: 'Data', alinhar: 'centro', largura: 100, render: (r) => dataBr(r.data_emissao) },
          { key: 'previsao_entrega', label: 'Previsão', alinhar: 'centro', largura: 100, render: (r) => dataBr(r.previsao_entrega) },
          { key: 'fornecedor', label: 'Fornecedor', largura: 260 },
          { key: 'comprador', label: 'Comprador', largura: 140 },
          { key: 'condicao', label: 'Condição', largura: 140 },
          { key: 'valor_total', label: 'Total', alinhar: 'numero', largura: 110, render: (r) => moeda(r.valor_total) },
          { key: 'status', label: 'Situação', alinhar: 'centro', largura: 110, render: (r) => <Situacao s={r.status} motivo={r.motivo_encerramento} /> },
        ]}
        rodape={(k) => (k === 'valor_total' ? <b>{moeda(linhas.filter((r) => r.status !== 'cancelado').reduce((s, r) => s + Number(r.valor_total), 0))}</b> : null)}
        acoes={(r) => (
          // Posições fixas: Aprovar ou Reabrir, Enviado ou Encerrar (nunca juntos), Imprimir | Editar/Consultar, Cancelar
          <>
            {r.status === 'rascunho' ? <BotaoAcao icone={CheckCircle2} titulo="Aprovar" descricao="Libera o pedido para enviar ao fornecedor; aprovado não se altera" tom="verde" onClick={() => executar('Aprovar pedido', `Aprovar o pedido ${r.numero} de ${r.fornecedor} (${moeda(r.valor_total)})? Depois de aprovado ele não se altera (só reabrindo).`, 'Aprovar', `/api/pedidos/${r.id}/aprovar`, `Pedido ${r.numero} aprovado.`)} />
              : ['aprovado', 'enviado'].includes(r.status) ? <BotaoAcao icone={Undo2} titulo="Reabrir" descricao="Volta a rascunho para alterar (só sem nota ligada)" onClick={() => executar('Reabrir pedido', `Reabrir o pedido ${r.numero}? Ele volta a rascunho e precisa ser aprovado de novo.`, 'Reabrir', `/api/pedidos/${r.id}/reabrir`, `Pedido ${r.numero} reaberto.`)} />
              : <Vazio icone={CheckCircle2} titulo="Aprovar" />}
            {r.status === 'aprovado' ? <BotaoAcao icone={Send} titulo="Marcar como enviado" rotulo="Enviado" descricao="Registra que o pedido foi mandado ao fornecedor (o envio é pelo PDF da impressão)" onClick={() => executar('Marcar como enviado', `Marcar o pedido ${r.numero} como enviado a ${r.fornecedor}?`, 'Marcar como enviado', `/api/pedidos/${r.id}/enviar`, `Pedido ${r.numero} marcado como enviado.`)} />
              : r.status === 'parcial' ? <BotaoAcao icone={Lock} titulo="Encerrar" descricao="Abandona o saldo que falta receber (pede o motivo)" tom="perigo" onClick={() => setEncerra({ r, motivo: '' })} />
              : <Vazio icone={Send} titulo="Marcar como enviado" rotulo="Enviado" />}
            <BotaoAcao icone={Printer} titulo="Imprimir" descricao="Abre o pedido para imprimir ou salvar em PDF numa aba nova" onClick={() => imprimir(r.id)} />
            <SeparadorAcoes />
            <BotaoAcao icone={r.status === 'rascunho' ? Pencil : Eye} titulo={r.status === 'rascunho' ? 'Editar' : 'Consultar'} descricao="Abre o pedido" onClick={() => abrir(r.id)} />
            {SEM_NOTA.includes(r.status) ? <BotaoAcao icone={Ban} titulo="Cancelar" descricao="Cancela o pedido (só sem nota ligada); ele fica na lista" tom="perigo" onClick={() => executar('Cancelar pedido', `Cancelar o pedido ${r.numero} de ${r.fornecedor}? Não tem volta: ele fica na lista como cancelado.`, 'Cancelar pedido', `/api/pedidos/${r.id}/cancelar`, `Pedido ${r.numero} cancelado.`, true)} /> : <Vazio icone={Ban} titulo="Cancelar" />}
          </>
        )}
      />
      {confirma && <ConfirmDialog titulo={confirma.titulo} mensagem={confirma.mensagem} confirmar={confirma.rotulo} tom={confirma.perigo ? 'perigo' : 'normal'} onConfirmar={confirma.acao} onCancelar={() => setConfirma(null)} />}
      {encerra && (
        <ConfirmDialog
          titulo="Encerrar pedido"
          mensagem={`Encerrar o pedido ${encerra.r.numero}? O saldo que falta receber é abandonado e o pedido não recebe mais notas.`}
          confirmar="Encerrar"
          tom="perigo"
          onConfirmar={async () => {
            if (!encerra.motivo.trim()) throw new Error('Informe o motivo do encerramento.');
            await api(`/api/pedidos/${encerra.r.id}/encerrar`, 'POST', { motivo: encerra.motivo.trim() });
            setEncerra(null);
            setOk(`Pedido ${encerra.r.numero} encerrado.`);
            await carregar();
          }}
          onCancelar={() => setEncerra(null)}
        >
          <Campo rotulo="Motivo do encerramento">
            <input autoFocus required maxLength={255} value={encerra.motivo} onFocus={sel} onChange={(e) => setEncerra({ ...encerra, motivo: e.target.value })} className={INPUT_CLASS} />
          </Campo>
        </ConfirmDialog>
      )}
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
      {aviso && <AvisoErro tom="alerta" mensagem={aviso} onFechar={() => setAviso('')} />}
      {ok && <AvisoErro tom="sucesso" mensagem={ok} onFechar={() => setOk('')} />}
    </div>
  );
}
