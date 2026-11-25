import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Copy, ExternalLink, Eye, Link2, Loader2, Mail, MessageCircle, Pencil, Plus, Save, Scale, Trash2, Trophy } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { TelaCheia, SecaoCrm, GradeCampos, Campo, INPUT_CLASS } from '@/components/FormCrm';
import { BotaoAcao, SeparadorAcoes, Vazio } from '@/components/MenuAcoes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { PesquisaCatalogo } from '@/components/PesquisaCatalogo';
import { NumberField } from '@/components/NumberField';
import { DateField } from '@/components/DateField';
import { api, dataBr, docBr, hojeIso, moeda, qtd } from '@/lib/api';
import { somarDias } from '@/lib/parcelas';

interface Item { id?: number; item?: number; produto_id: number; produto_nome: string; unidade: string; variante_id: number | ''; quantidade: string | number; variantes: { id: number; nome_adicional: string | null }[] }
interface Fornecedor {
  id?: number; pessoa_id: number; nome: string; cpf_cnpj?: string; whatsapp?: string | null; email: string; status?: string;
  tem_link?: number; enviado_em?: string | null; respondida_em?: string | null; pedido?: string | null;
  condicao_pagamento?: string | null; prazo_entrega_dias?: number | null; modalidade_frete?: number; valor_frete?: string | number; observacoes?: string | null;
}
interface Resposta { id: number; cotacao_item_id: number; cotacao_fornecedor_id: number; preco_unitario: string; quantidade: string | null; prazo_entrega_dias: number | null; observacao: string | null; vencedor: number }
interface Cotacao {
  id?: number; numero?: number; nome: string; status?: string; data_abertura: string; comprador_id: number | ''; prazo_resposta: string;
  mensagem: string; observacoes: string; itens: Item[]; fornecedores: Fornecedor[]; respostas: Resposta[];
}

const SITUACAO: Record<string, [string, string]> = {
  aberta: ['Aberta', 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'],
  em_resposta: ['Em resposta', 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'],
  fechada: ['Fechada', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'],
  cancelada: ['Cancelada', 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'],
};
const CONVITE: Record<string, [string, string]> = {
  convidado: ['Aguardando', 'text-stone-500'],
  respondida: ['Respondeu', 'text-emerald-700 dark:text-emerald-400'],
  declinou: ['Não vai cotar', 'text-rose-700 dark:text-rose-400'],
};
const FRETE: Record<number, string> = { 9: 'Sem frete', 0: 'CIF (fornecedor paga)', 1: 'FOB (nós pagamos)', 2: 'Terceiros' };
const ABERTAS = ['aberta', 'em_resposta'];

const Pilula = ({ s }: { s: string }) => <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${SITUACAO[s]?.[1] ?? ''}`}>{SITUACAO[s]?.[0] ?? s}</span>;
const dataHoraBr = (v?: string | null) => (v ? `${dataBr(v)} ${v.slice(11, 16)}` : '');
const BOTAO = 'flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default';
const BOTAO_CLARO = `${BOTAO} text-stone-600 dark:text-stone-300 border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800`;

/** Vencedor por item a partir das respostas gravadas */
const vencedoresDe = (respostas: Resposta[]) => Object.fromEntries(respostas.filter((r) => Number(r.vencedor)).map((r) => [r.cotacao_item_id, r.cotacao_fornecedor_id]));

export default function CotacoesPage() {
  const [linhas, setLinhas] = useState<any[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [filtro, setFiltro] = useState({ de: somarDias(hojeIso(), -90), ate: '', status: '' });
  const [compradores, setCompradores] = useState<{ id: number; nome: string }[]>([]);
  const [form, setForm] = useState<Cotacao | null>(null);
  const [mapa, setMapa] = useState(false);
  const [vencedores, setVencedores] = useState<Record<number, number>>({});
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ok, setOk] = useState('');
  const [confirma, setConfirma] = useState<{ titulo: string; mensagem: React.ReactNode; rotulo: string; perigo?: boolean; acao: () => Promise<void> } | null>(null);
  const [pesquisa, setPesquisa] = useState<'fornecedor' | 'produto' | null>(null);
  const [link, setLink] = useState<{ f: Fornecedor; url: string } | null>(null);
  /** Cotação completa da linha aberta pela seta (detalhe da lista), por id */
  const [detalhes, setDetalhes] = useState<Record<number, Cotacao>>({});
  const [expandida, setExpandida] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    setDetalhes({});
    setExpandida(null);
    try {
      setLinhas(await api(`/api/cotacoes?${new URLSearchParams(Object.entries(filtro).filter(([, v]) => v))}`));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [filtro]);
  useEffect(() => void carregar(), [carregar]);
  useEffect(() => void api('/api/pedidos/apoio').then((a) => setCompradores(a.compradores)).catch((e) => setErro(e.message)), []);
  useRefreshDaTela(carregar);

  const aberta = !form?.id || ABERTAS.includes(form.status!);
  const itensEditaveis = aberta && !form?.respostas.length;

  const novo = () => setForm({ nome: '', data_abertura: hojeIso(), comprador_id: '', prazo_resposta: somarDias(hojeIso(), 3), mensagem: '', observacoes: '', itens: [], fornecedores: [], respostas: [] });

  const abrir = async (id: number, comMapa = false) => {
    try {
      const d = await api(`/api/cotacoes/${id}`);
      setForm({
        ...d, nome: d.nome ?? '', comprador_id: d.comprador_id ?? '', prazo_resposta: d.prazo_resposta ?? '', mensagem: d.mensagem ?? '', observacoes: d.observacoes ?? '',
        itens: d.itens.map((i: any) => ({ ...i, variante_id: i.variante_id ?? '' })),
        fornecedores: d.fornecedores.map((f: any) => ({ ...f, email: f.email ?? '' })),
      });
      setVencedores(vencedoresDe(d.respostas));
      setMapa(comMapa);
    } catch (e: any) {
      setErro(e.message);
    }
  };
  const fechar = () => (setForm(null), setMapa(false));

  const muda = <K extends keyof Cotacao>(campo: K, valor: Cotacao[K]) => setForm((f) => (f ? { ...f, [campo]: valor } : f));
  const mudaItem = (i: number, campos: Partial<Item>) => setForm((f) => (f ? { ...f, itens: f.itens.map((it, k) => (k === i ? { ...it, ...campos } : it)) } : f));
  const mudaForn = (i: number, campos: Partial<Fornecedor>) => setForm((f) => (f ? { ...f, fornecedores: f.fornecedores.map((x, k) => (k === i ? { ...x, ...campos } : x)) } : f));

  const adicionarProduto = async (p: any) => {
    setPesquisa(null);
    try {
      const d = await api(`/api/produtos/${p.id}/compra`);
      setForm((f) => f && {
        ...f,
        itens: [...f.itens, { produto_id: d.id, produto_nome: d.nome, unidade: d.unidade, variante_id: d.variantes.length === 1 ? d.variantes[0].id : '', quantidade: 1, variantes: d.variantes }],
      });
    } catch (e: any) {
      setErro(e.message);
    }
  };
  const adicionarFornecedor = (p: any) => {
    setPesquisa(null);
    if (form?.fornecedores.some((f) => f.pessoa_id === p.id)) return setAviso(`${p.nome} já está na cotação.`);
    setForm((f) => f && { ...f, fornecedores: [...f.fornecedores, { pessoa_id: p.id, nome: p.nome, cpf_cnpj: p.cpf_cnpj, email: p.email ?? '', status: 'convidado' }] });
  };

  const gravar = (f: Cotacao) => (f.id ? api(`/api/cotacoes/${f.id}`, 'PUT', f) : api('/api/cotacoes', 'POST', f));

  const salvar = async () => {
    if (!form) return;
    setSalvando(true);
    try {
      const r = await gravar(form);
      fechar();
      await carregar();
      setOk(form.id ? `Cotação ${form.numero} gravada.` : `Cotação ${r.numero} incluída. Abra-a para gerar o link de cada fornecedor.`);
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };

  /** Grava a tela, gera o token do fornecedor e mostra o link (ele só aparece agora) */
  const gerarLink = (f: Fornecedor) =>
    setConfirma({
      titulo: 'Gerar link de resposta',
      mensagem: f.tem_link
        ? `${f.nome} já tem um link. Gerar outro faz o anterior parar de funcionar. Continuar?`
        : `Gravar a cotação e gerar o link para ${f.nome} responder?`,
      rotulo: 'Gerar link',
      acao: async () => {
        await gravar(form!);
        const { token } = await api(`/api/cotacoes/${form!.id}/fornecedores/${f.id}/link`, 'POST');
        setConfirma(null);
        await abrir(form!.id!);
        setLink({ f, url: `${window.location.origin}/cotacao/${token}` });
        void carregar();
      },
    });

  const cancelar = (r: any) =>
    setConfirma({
      titulo: 'Cancelar cotação', rotulo: 'Cancelar cotação', perigo: true,
      mensagem: `Cancelar a cotação ${r.numero}? Os links dos fornecedores param de funcionar e não tem volta.`,
      acao: async () => {
        await api(`/api/cotacoes/${r.id}/cancelar`, 'POST');
        setConfirma(null);
        fechar();
        await carregar();
        setOk(`Cotação ${r.numero} cancelada.`);
      },
    });

  // ---- Mapa comparativo ----
  const respostaDe = (itemId?: number, fornId?: number) => form?.respostas.find((r) => r.cotacao_item_id === itemId && r.cotacao_fornecedor_id === fornId);
  const qtdAtendida = (it: Item, r: Resposta) => Number(r.quantidade ?? it.quantidade);
  const menorDe = (it: Item) => Math.min(...(form?.respostas.filter((r) => r.cotacao_item_id === it.id).map((r) => Number(r.preco_unitario)) ?? []));
  const resumo = useMemo(() => {
    if (!form) return { porForn: {} as Record<number, number>, total: 0, semVencedor: 0 };
    const porForn: Record<number, number> = {};
    for (const it of form.itens) {
      const fid = vencedores[it.id!];
      const r = fid && respostaDe(it.id, fid);
      if (r) porForn[fid] = (porForn[fid] ?? 0) + Math.round(qtdAtendida(it, r) * Number(r.preco_unitario) * 100) / 100;
    }
    const frete = form.fornecedores.filter((f) => porForn[f.id!]).reduce((s, f) => s + Number(f.valor_frete || 0), 0);
    return { porForn, total: Object.values(porForn).reduce((s, v) => s + v, 0) + frete, semVencedor: form.itens.filter((it) => !vencedores[it.id!]).length };
  }, [form, vencedores]);

  const menorPreco = () => {
    const v: Record<number, number> = {};
    for (const it of form!.itens) {
      const rs = form!.respostas.filter((r) => r.cotacao_item_id === it.id).sort((a, b) => Number(a.preco_unitario) - Number(b.preco_unitario));
      if (rs[0]) v[it.id!] = rs[0].cotacao_fornecedor_id;
    }
    setVencedores(v);
  };

  const salvarVencedores = async () => {
    try {
      await api(`/api/cotacoes/${form!.id}/vencedores`, 'PUT', { vencedores });
      setOk('Escolha dos vencedores gravada.');
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const fecharCotacao = () => {
    const n = new Set(Object.values(vencedores)).size;
    if (!n) return setAviso('Escolha o vencedor de pelo menos um item (ou use “Menor preço”).');
    setConfirma({
      titulo: 'Fechar cotação', rotulo: 'Fechar e gerar pedidos',
      mensagem: (
        <>
          Fechar a cotação {form!.numero} e gerar {n === 1 ? '1 pedido' : `${n} pedidos`} em rascunho, um por fornecedor vencedor, no total de <b>{moeda(resumo.total)}</b>?
          {resumo.semVencedor > 0 && <> {resumo.semVencedor === 1 ? '1 item fica' : `${resumo.semVencedor} itens ficam`} sem vencedor e não entra em pedido.</>} A cotação não muda depois de fechada.
        </>
      ),
      acao: async () => {
        const r = await api(`/api/cotacoes/${form!.id}/fechar`, 'POST', { vencedores });
        setConfirma(null);
        fechar();
        await carregar();
        setOk(`Cotação ${form!.numero} fechada. ${r.pedidos.length === 1 ? 'Pedido gerado' : 'Pedidos gerados'}: ${r.pedidos.join(', ')} (rascunho, em Pedidos de compra).`);
      },
    });
  };

  const sel = (e: React.FocusEvent<HTMLInputElement>) => e.target.select();
  const avisos = (
    <>
      {confirma && <ConfirmDialog titulo={confirma.titulo} mensagem={confirma.mensagem} confirmar={confirma.rotulo} tom={confirma.perigo ? 'perigo' : 'normal'} onConfirmar={confirma.acao} onCancelar={() => setConfirma(null)} />}
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
      {aviso && <AvisoErro tom="alerta" mensagem={aviso} onFechar={() => setAviso('')} />}
      {ok && <AvisoErro tom="sucesso" mensagem={ok} onFechar={() => setOk('')} />}
    </>
  );

  if (form && mapa) {
    const respondentes = form.fornecedores.filter((f) => form.respostas.some((r) => r.cotacao_fornecedor_id === f.id));
    const pode = form.status === 'em_resposta';
    const TH = 'px-2 py-2 font-semibold border-b border-r border-stone-200 dark:border-stone-800';
    const TD = 'px-2 py-1.5 border-b border-r border-stone-200 dark:border-stone-800';
    return (
      <>
        <TelaCheia
          larga
          rodape={`Mapa da cotação ${form.numero} • ${SITUACAO[form.status!]?.[0]}`}
          onVoltar={() => setMapa(false)}
          rotuloVoltar="Voltar à cotação"
          onSubmit={pode ? fecharCotacao : undefined}
          rotuloPrincipal="Fechar e gerar pedidos"
          iconePrincipal={<Trophy className="w-4 h-4" />}
          acoes={pode && (
            <>
              <button type="button" onClick={menorPreco} title="Marca em cada item o fornecedor de menor preço unitário" className={BOTAO_CLARO}><Scale className="w-3.5 h-3.5" /> Menor preço</button>
              <button type="button" onClick={salvarVencedores} title="Grava a escolha sem fechar a cotação" className={BOTAO_CLARO}><Save className="w-3.5 h-3.5" /> Gravar escolha</button>
            </>
          )}
        >
          <SecaoCrm titulo={`Mapa comparativo • cotação ${form.numero}${form.nome ? ` • ${form.nome}` : ''}`} direita={<span className="text-xs">Total escolhido (com frete) <b className="tabular-nums">{moeda(resumo.total)}</b></span>}>
            {pode && respondentes.length > 0 && <p className="mb-2 text-[11px] text-stone-500">Marque o fornecedor de cada item; clique de novo no marcado para desmarcar (item sem vencedor não entra em pedido).</p>}
            {!respondentes.length ? (
              <p className="text-xs text-stone-500">Nenhum fornecedor respondeu ainda. Gere o link de cada um na cotação; quem respondeu por telefone pode ter a resposta digitada abrindo o link dele.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800">
                <table className="w-full text-xs border-collapse" style={{ minWidth: `${32 + respondentes.length * 12}rem` }}>
                  <thead className="bg-stone-50 dark:bg-stone-950 text-stone-600 dark:text-stone-300">
                    <tr>
                      <th className={`${TH} w-10 text-right`}>#</th>
                      <th className={`${TH} text-left`}>Produto</th>
                      <th className={`${TH} w-24 text-right`}>Quantidade</th>
                      {respondentes.map((f) => <th key={f.id} className={`${TH} w-48 text-center`}>{f.nome}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {form.itens.map((it) => {
                      const menor = menorDe(it);
                      return (
                        <tr key={it.id}>
                          <td className={`${TD} text-right text-stone-500 align-middle`}>{it.item ?? ''}</td>
                          <td className={TD}>{it.produto_nome}{it.variantes.find((v) => v.id === it.variante_id)?.nome_adicional ? ` ${it.variantes.find((v) => v.id === it.variante_id)!.nome_adicional}` : ''}</td>
                          <td className={`${TD} text-right tabular-nums`}>{qtd(it.quantidade)} {it.unidade}</td>
                          {respondentes.map((f) => {
                            const r = respostaDe(it.id, f.id);
                            if (!r) return <td key={f.id} className={`${TD} text-center text-stone-400`}>—</td>;
                            const venceu = vencedores[it.id!] === f.id;
                            return (
                              <td key={f.id} className={`${TD} p-0`}>
                                <label className={`flex items-center gap-2 px-2 py-1.5 ${pode ? 'cursor-pointer' : ''} ${venceu ? 'bg-emerald-50 dark:bg-emerald-950/40' : ''}`}>
                                  {/* clicar no vencedor marcado desmarca: o item fica sem vencedor e não entra em pedido */}
                                  <input type="radio" disabled={!pode} name={`v${it.id}`} checked={venceu} onChange={() => {}}
                                    onClick={() => setVencedores((v) => { const n = { ...v }; if (venceu) delete n[it.id!]; else n[it.id!] = f.id!; return n; })}
                                    title={venceu ? 'Clique de novo para desmarcar (o item não entra em pedido)' : 'Escolher este fornecedor para o item'} className="accent-emerald-600" />
                                  <span className="flex-1 text-right tabular-nums" title={[r.prazo_entrega_dias != null && `Prazo ${r.prazo_entrega_dias} dias`, r.observacao].filter(Boolean).join(' • ') || undefined}>
                                    <b className={Number(r.preco_unitario) === menor ? 'text-emerald-700 dark:text-emerald-400' : ''}>{moeda(r.preco_unitario)}</b>
                                    <span className="block text-[11px] text-stone-500">
                                      {r.quantidade != null && `atende ${qtd(r.quantidade)} • `}{moeda(qtdAtendida(it, r) * Number(r.preco_unitario))}
                                    </span>
                                  </span>
                                </label>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-stone-50 dark:bg-stone-950">
                    {([
                      ['Escolhido', (f: Fornecedor) => <b className="tabular-nums">{moeda(resumo.porForn[f.id!] ?? 0)}</b>],
                      ['Frete', (f: Fornecedor) => `${FRETE[f.modalidade_frete ?? 9] ?? ''}${Number(f.valor_frete) ? ` • ${moeda(f.valor_frete)}` : ''}`],
                      ['Condição', (f: Fornecedor) => f.condicao_pagamento ?? ''],
                      ['Prazo de entrega', (f: Fornecedor) => (f.prazo_entrega_dias != null ? `${f.prazo_entrega_dias} dias` : '')],
                      ['Observações', (f: Fornecedor) => f.observacoes ?? ''],
                      ['Pedido', (f: Fornecedor) => f.pedido ?? ''],
                    ] as [string, (f: Fornecedor) => React.ReactNode][]).filter(([rot]) => rot !== 'Pedido' || form.status === 'fechada').map(([rot, valor]) => (
                      <tr key={rot}>
                        <td colSpan={3} className={`${TD} text-right font-semibold text-stone-600 dark:text-stone-300`}>{rot}</td>
                        {respondentes.map((f) => <td key={f.id} className={`${TD} text-center`}>{valor(f)}</td>)}
                      </tr>
                    ))}
                  </tfoot>
                </table>
              </div>
            )}
          </SecaoCrm>
        </TelaCheia>
        {avisos}
      </>
    );
  }

  if (form) {
    const titulo = form.id ? `Cotação ${form.numero}` : 'Nova cotação';
    return (
      <>
        <TelaCheia
          larga
          rodape={form.id ? `${titulo} • ${SITUACAO[form.status!]?.[0]}` : 'Inclusão'}
          onVoltar={fechar}
          rotuloVoltar={aberta ? 'Cancelar' : 'Voltar para a Lista'}
          onSubmit={aberta ? () => void salvar() : undefined}
          rotuloPrincipal="Salvar"
          iconePrincipal={<Save className="w-4 h-4" />}
          salvando={salvando}
          acoes={form.id && form.status !== 'aberta' && (
            <button type="button" onClick={() => setMapa(true)} title="Compara os preços respondidos e escolhe o vencedor de cada item" className={BOTAO_CLARO}>
              <Scale className="w-3.5 h-3.5" /> Mapa comparativo
            </button>
          )}
        >
          {!aberta && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              {titulo} está <b>{SITUACAO[form.status!]?.[0].toLowerCase()}</b>: só consulta.
            </div>
          )}
          <fieldset disabled={!aberta} className="space-y-5 min-w-0">
            <SecaoCrm titulo={titulo}>
              <GradeCampos>
                <Campo rotulo="Nome" span={4} dica="Para achar a cotação depois; o fornecedor também vê">
                  <input value={form.nome} maxLength={120} autoFocus={!form.id} placeholder="Ex.: Panetones para final do ano 2026" onFocus={sel} onChange={(e) => muda('nome', e.target.value)} className={INPUT_CLASS} />
                </Campo>
                <Campo rotulo="Comprador">
                  <select value={form.comprador_id} onChange={(e) => muda('comprador_id', Number(e.target.value) || '')} className={INPUT_CLASS}>
                    <option value="">—</option>
                    {compradores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                </Campo>
                <Campo rotulo="Abertura">
                  <input disabled value={dataBr(form.data_abertura)} title="Data do servidor na inclusão" className={INPUT_CLASS} />
                </Campo>
                <Campo rotulo="Responder até" dica="Informativo para o fornecedor; o link vale até a cotação ser fechada">
                  <DateField value={form.prazo_resposta} onChange={(v) => muda('prazo_resposta', v)} />
                </Campo>
                <Campo rotulo="Mensagem ao fornecedor" span={2} dica="Aparece no topo da página de resposta">
                  <textarea rows={2} value={form.mensagem} onChange={(e) => muda('mensagem', e.target.value)} className={INPUT_CLASS} />
                </Campo>
                <Campo rotulo="Observações internas" span={2}>
                  <textarea rows={2} value={form.observacoes} onChange={(e) => muda('observacoes', e.target.value)} className={INPUT_CLASS} />
                </Campo>
              </GradeCampos>
            </SecaoCrm>

            <SecaoCrm
              titulo="Itens"
              direita={itensEditaveis && (
                <button type="button" onClick={() => setPesquisa('produto')} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> Adicionar item
                </button>
              )}
            >
              {aberta && !itensEditaveis && <p className="mb-2 text-xs text-stone-500">Algum fornecedor já respondeu: os itens não mudam mais.</p>}
              <fieldset disabled={!itensEditaveis} className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800 min-w-0">
                <table className="planilha w-full text-xs border-collapse min-w-[44rem]">
                  <thead className="bg-stone-50 dark:bg-stone-950 text-stone-600 dark:text-stone-300">
                    <tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:font-semibold [&>th]:border-b [&>th]:border-r [&>th]:border-stone-200 dark:[&>th]:border-stone-800">
                      <th className="w-10 text-center">#</th>
                      <th className="text-left">Produto</th>
                      <th className="w-48 text-left">Variante</th>
                      <th className="w-16 text-left">Unid.</th>
                      <th className="w-32 text-right">Quantidade</th>
                      {itensEditaveis && <th className="w-10" />}
                    </tr>
                  </thead>
                  <tbody>
                    {form.itens.map((it, i) => (
                      <tr key={i} className="[&>td]:px-2 [&>td]:py-1 [&>td]:border-b [&>td]:border-r [&>td]:border-stone-200 dark:[&>td]:border-stone-800">
                        <td className="text-center !align-middle text-stone-500">{i + 1}</td>
                        <td><input value={it.produto_nome} disabled className={INPUT_CLASS} /></td>
                        <td>
                          {it.variantes.length > 0 && (
                            <select required value={it.variante_id} onChange={(e) => mudaItem(i, { variante_id: Number(e.target.value) || '' })} className={INPUT_CLASS}>
                              <option value="">Escolha…</option>
                              {it.variantes.map((v) => <option key={v.id} value={v.id}>{v.nome_adicional || `#${v.id}`}</option>)}
                            </select>
                          )}
                        </td>
                        <td className="text-stone-500 align-middle">{it.unidade}</td>
                        <td><NumberField value={it.quantidade} scale={4} onChange={(v) => mudaItem(i, { quantidade: v })} className={INPUT_CLASS} /></td>
                        {itensEditaveis && (
                          <td className="text-center">
                            <button type="button" title="Remover item" onClick={() => setConfirma({ titulo: 'Remover item', mensagem: `Remover “${it.produto_nome}” da cotação?`, rotulo: 'Remover', perigo: true, acao: async () => (setConfirma(null), muda('itens', form.itens.filter((_, k) => k !== i))) })} className="p-1 rounded text-stone-400 hover:text-rose-600 cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {!form.itens.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-stone-500">Nenhum item. Use “Adicionar item”.</td></tr>}
                  </tbody>
                </table>
              </fieldset>
            </SecaoCrm>

            <SecaoCrm
              titulo="Fornecedores convidados"
              direita={aberta && (
                <button type="button" onClick={() => setPesquisa('fornecedor')} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> Adicionar fornecedor
                </button>
              )}
            >
              <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800 min-w-0">
                <table className="planilha w-full text-xs border-collapse min-w-[52rem]">
                  <thead className="bg-stone-50 dark:bg-stone-950 text-stone-600 dark:text-stone-300">
                    <tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:font-semibold [&>th]:border-b [&>th]:border-r [&>th]:border-stone-200 dark:[&>th]:border-stone-800">
                      <th className="text-left">Fornecedor</th>
                      <th className="w-36 text-left">CNPJ/CPF</th>
                      <th className="w-60 text-left">E-mail</th>
                      <th className="w-40 text-left">Situação</th>
                      <th className="w-20" />
                    </tr>
                  </thead>
                  <tbody>
                    {form.fornecedores.map((f, i) => (
                      <tr key={f.pessoa_id} className="[&>td]:px-2 [&>td]:py-1 [&>td]:border-b [&>td]:border-r [&>td]:border-stone-200 dark:[&>td]:border-stone-800">
                        <td className="align-middle">{f.nome}</td>
                        <td className="align-middle">{docBr(f.cpf_cnpj)}</td>
                        <td><input type="email" value={f.email} maxLength={160} onFocus={sel} placeholder="o do cadastro" onChange={(e) => mudaForn(i, { email: e.target.value })} className={INPUT_CLASS} /></td>
                        <td className="align-middle">
                          {!f.id ? <span className="text-stone-500">Grave para gerar o link</span> : (
                            <span className={CONVITE[f.status!]?.[1]} title={[f.enviado_em && `Link gerado em ${dataHoraBr(f.enviado_em)}`, f.respondida_em && `Resposta em ${dataHoraBr(f.respondida_em)}`].filter(Boolean).join(' • ') || undefined}>
                              {f.status === 'convidado' && !f.tem_link ? 'Sem link' : CONVITE[f.status!]?.[0]}
                            </span>
                          )}
                        </td>
                        <td className="text-center whitespace-nowrap">
                          {aberta && f.id && (
                            <button type="button" title="Gerar o link de resposta (e copiar, mandar por e-mail ou WhatsApp)" onClick={() => gerarLink(f)} className="p-1 rounded text-stone-400 hover:text-blue-600 cursor-pointer">
                              <Link2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {aberta && f.status !== 'respondida' && (
                            <button type="button" title="Remover fornecedor" onClick={() => setConfirma({ titulo: 'Remover fornecedor', mensagem: `Remover ${f.nome} da cotação? O link dele para de funcionar ao gravar.`, rotulo: 'Remover', perigo: true, acao: async () => (setConfirma(null), muda('fornecedores', form.fornecedores.filter((_, k) => k !== i))) })} className="p-1 rounded text-stone-400 hover:text-rose-600 cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!form.fornecedores.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-stone-500">Nenhum fornecedor. Use “Adicionar fornecedor”.</td></tr>}
                  </tbody>
                </table>
              </div>
            </SecaoCrm>
          </fieldset>
        </TelaCheia>

        {pesquisa === 'produto' && <PesquisaCatalogo tipo="produtos" titulo="Adicionar produto" onEscolher={adicionarProduto} onFechar={() => setPesquisa(null)} />}
        {pesquisa === 'fornecedor' && <PesquisaCatalogo tipo="fornecedores" titulo="Convidar fornecedor" onEscolher={adicionarFornecedor} onFechar={() => setPesquisa(null)} />}
        {link && <DialogoLink cotacaoId={form.id!} numero={`${form.numero}${form.nome ? ` - ${form.nome}` : ''}`} f={link.f} url={link.url} onFechar={() => setLink(null)} onOk={setOk} onAviso={setAviso} onErro={setErro} />}
        {avisos}
      </>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      <ListaCrm
        className="flex-1"
        id="cotacoes"
        linhas={linhas}
        carregando={carregando}
        chave={(r) => r.id}
        onNovo={novo}
        rotuloNovo="Nova cotação"
        onEditar={(r) => abrir(r.id)}
        expansivel={() => true}
        aberta={(r) => expandida === r.id}
        onAlternar={(r) => {
          setExpandida((x) => (x === r.id ? null : r.id));
          if (!detalhes[r.id]) api(`/api/cotacoes/${r.id}`).then((d) => setDetalhes((x) => ({ ...x, [r.id]: d })), (e) => setErro(e.message));
        }}
        detalhe={(r) => <DetalheCotacao d={detalhes[r.id]} />}
        vazio="Nenhuma cotação no período."
        barraExtra={
          <div className="flex items-center gap-2 text-xs">
            <span className="w-36 shrink-0"><DateField value={filtro.de} onChange={(v) => setFiltro({ ...filtro, de: v })} placeholder="De" /></span>
            <span className="w-36 shrink-0"><DateField value={filtro.ate} onChange={(v) => setFiltro({ ...filtro, ate: v })} placeholder="Até" /></span>
            <select value={filtro.status} onChange={(e) => setFiltro({ ...filtro, status: e.target.value })} className={INPUT_CLASS + ' !w-36 shrink-0'}>
              <option value="">Todas</option>
              {Object.keys(SITUACAO).map((s) => <option key={s} value={s}>{SITUACAO[s][0]}</option>)}
            </select>
          </div>
        }
        colunas={[
          { key: 'numero', label: 'Número', alinhar: 'numero', largura: 90 },
          { key: 'nome', label: 'Nome', largura: 280 },
          { key: 'data_abertura', label: 'Abertura', alinhar: 'centro', largura: 100, render: (r) => dataBr(r.data_abertura) },
          { key: 'prazo_resposta', label: 'Responder até', alinhar: 'centro', largura: 110, render: (r) => dataBr(r.prazo_resposta) },
          { key: 'comprador', label: 'Comprador', largura: 150 },
          { key: 'itens', label: 'Itens', alinhar: 'numero', largura: 70 },
          { key: 'respondidas', label: 'Respostas', alinhar: 'numero', largura: 90, render: (r) => `${r.respondidas}/${r.fornecedores}` },
          { key: 'pedidos', label: 'Pedidos', largura: 120 },
          { key: 'status', label: 'Situação', alinhar: 'centro', largura: 110, render: (r) => <Pilula s={r.status} /> },
        ]}
        acoes={(r) => (
          // Posições fixas: Mapa | Editar/Consultar, Cancelar
          <>
            {r.status === 'aberta' ? <Vazio icone={Scale} titulo="Mapa comparativo" /> : <BotaoAcao icone={Scale} titulo="Mapa comparativo" descricao="Compara os preços e escolhe o vencedor de cada item" onClick={() => abrir(r.id, true)} />}
            <SeparadorAcoes />
            <BotaoAcao icone={ABERTAS.includes(r.status) ? Pencil : Eye} titulo={ABERTAS.includes(r.status) ? 'Editar' : 'Consultar'} descricao="Abre a cotação" onClick={() => abrir(r.id)} />
            {ABERTAS.includes(r.status) ? <BotaoAcao icone={Ban} titulo="Cancelar" descricao="Cancela a cotação; os links param de funcionar" tom="perigo" onClick={() => cancelar(r)} /> : <Vazio icone={Ban} titulo="Cancelar" />}
          </>
        )}
      />
      {avisos}
    </div>
  );
}

/** Detalhe da linha selecionada: produtos cotados (menor preço e vencedor) e fornecedores (situação, total cotado, pedido) */
function DetalheCotacao({ d }: { d?: Cotacao }) {
  if (!d) return <p className="px-10 py-3 text-xs text-stone-500 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Carregando…</p>;
  const nome = (fid: number) => d.fornecedores.find((f) => f.id === fid)?.nome ?? '';
  const TH = 'px-3 py-2';
  const TR = 'border-b border-stone-100 dark:border-stone-800/60';
  const cabecalho = 'text-[10px] font-bold uppercase tracking-widest text-stone-500 border-b border-stone-200 dark:border-stone-800';
  return (
    <div className="px-10 py-3 grid grid-cols-1 xl:grid-cols-2 gap-6 text-xs">
      <div>
        <p className="mb-1 text-[11px] font-bold uppercase tracking-widest text-stone-600 dark:text-stone-300">Produtos cotados</p>
        <table className="w-full text-left border-collapse">
          <thead><tr className={cabecalho}><th className={`${TH} w-8 text-right`}>#</th><th className={TH}>Produto</th><th className={`${TH} text-right`}>Quantidade</th><th className={`${TH} text-right`}>Menor preço</th><th className={TH}>Vencedor</th></tr></thead>
          <tbody>
            {d.itens.map((it: any) => {
              const rs = d.respostas.filter((r) => r.cotacao_item_id === it.id);
              const menor = rs.length ? Math.min(...rs.map((r) => Number(r.preco_unitario))) : null;
              const venc = rs.find((r) => Number(r.vencedor));
              return (
                <tr key={it.id} className={TR}>
                  <td className={`${TH} text-right text-stone-500`}>{it.item}</td>
                  <td className={TH}>{it.descricao}</td>
                  <td className={`${TH} text-right tabular-nums whitespace-nowrap`}>{qtd(it.quantidade)} {it.unidade}</td>
                  <td className={`${TH} text-right tabular-nums`}>{menor == null ? '' : moeda(menor)}</td>
                  <td className={TH}>{venc ? `${nome(venc.cotacao_fornecedor_id)} • ${moeda(venc.preco_unitario)}` : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div>
        <p className="mb-1 text-[11px] font-bold uppercase tracking-widest text-stone-600 dark:text-stone-300">Fornecedores</p>
        <table className="w-full text-left border-collapse">
          <thead><tr className={cabecalho}><th className={TH}>Fornecedor</th><th className={TH}>Situação</th><th className={`${TH} text-center`}>Respondida em</th><th className={`${TH} text-right`}>Total cotado</th><th className={`${TH} text-right`}>Pedido</th></tr></thead>
          <tbody>
            {d.fornecedores.map((f) => {
              const rs = d.respostas.filter((r) => r.cotacao_fornecedor_id === f.id);
              const total = rs.reduce((s, r) => {
                const it = d.itens.find((i) => i.id === r.cotacao_item_id);
                return s + Math.round(Number(r.quantidade ?? it?.quantidade ?? 0) * Number(r.preco_unitario) * 100) / 100;
              }, 0);
              const [rot, cor] = CONVITE[f.status ?? ''] ?? [f.status, ''];
              return (
                <tr key={f.id} className={TR}>
                  <td className={TH}>{f.nome}</td>
                  <td className={`${TH} ${cor}`}>{rot}</td>
                  <td className={`${TH} text-center tabular-nums`}>{dataHoraBr(f.respondida_em)}</td>
                  <td className={`${TH} text-right tabular-nums`}>{rs.length ? moeda(total) : ''}</td>
                  <td className={`${TH} text-right tabular-nums`}>{f.pedido ?? ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Link recém-gerado: só aparece agora (no banco fica o hash). Copiar, e-mail, WhatsApp ou abrir para digitar a resposta */
function DialogoLink({ cotacaoId, numero, f, url, onFechar, onOk, onAviso, onErro }: {
  cotacaoId: number; numero: string; f: Fornecedor; url: string; onFechar: () => void; onOk: (m: string) => void; onAviso: (m: string) => void; onErro: (m: string) => void;
}) {
  const texto = `Olá! Segue o link para responder a nossa cotação nº ${numero}: ${url}`;
  const fone = String(f.whatsapp ?? '').replace(/\D/g, '');
  const [enviando, setEnviando] = useState(false);
  const copiar = async () => {
    await navigator.clipboard.writeText(url);
    onOk('Link copiado.');
  };
  /** Envia pelo SMTP da empresa (BM-Master); sem SMTP configurado, abre o programa de e-mail com a mensagem pronta */
  const enviar = async () => {
    setEnviando(true);
    try {
      const r = await api(`/api/cotacoes/${cotacaoId}/fornecedores/${f.id}/email`, 'POST', { url });
      onOk(`Link enviado por e-mail para ${r.para}.`);
    } catch (e: any) {
      if (e.codigo !== 'sem_smtp') return onErro(e.message);
      onAviso(`${e.message} Abrindo o seu programa de e-mail.`);
      window.location.href = `mailto:${f.email ?? ''}?subject=${encodeURIComponent(`Cotação nº ${numero}`)}&body=${encodeURIComponent(texto)}`;
    } finally {
      setEnviando(false);
    }
  };
  return (
    <ConfirmDialog titulo={`Link de ${f.nome}`} mensagem="Este link só aparece agora. Mande ao fornecedor; quem tiver o link pode responder a cotação." confirmar="Fechar" tom="normal" semCancelar onConfirmar={onFechar} onCancelar={onFechar}>
      <input readOnly value={url} onFocus={(e) => e.target.select()} className={`${INPUT_CLASS} font-mono text-[11px]`} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={copiar} className={BOTAO_CLARO}><Copy className="w-3.5 h-3.5" /> Copiar</button>
        <button type="button" disabled={enviando} onClick={enviar} title={f.email ? `Envia o link para ${f.email}` : 'Fornecedor sem e-mail: informe na cotação'} className={BOTAO_CLARO}>
          {enviando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />} E-mail
        </button>
        <a href={`https://wa.me/${fone ? `55${fone.replace(/^55(?=\d{10,11}$)/, '')}` : ''}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer" className={BOTAO_CLARO}><MessageCircle className="w-3.5 h-3.5" /> WhatsApp</a>
        <a href={url} target="_blank" rel="noreferrer" title="Abre a página do fornecedor para digitar a resposta recebida por telefone" className={BOTAO_CLARO}><ExternalLink className="w-3.5 h-3.5" /> Abrir</a>
      </div>
    </ConfirmDialog>
  );
}
