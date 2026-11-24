import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CloudDownload, Eye, PackageCheck, Pencil, Plus, Save, Trash2, Undo2, UserPlus, X } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { TelaCheia, SecaoCrm, GradeCampos, Campo, INPUT_CLASS } from '@/components/FormCrm';
import { BotaoAcao, Vazio } from '@/components/MenuAcoes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { PesquisaCatalogo } from '@/components/PesquisaCatalogo';
import { CampoPesquisa } from '@/components/CampoPesquisa';
import { NumberField } from '@/components/NumberField';
import { DateField } from '@/components/DateField';
import { api, dataBr, docBr, hojeIso, moeda, qtd } from '@/lib/api';
import { custoUnitario, quantidadeEstoque } from '@/lib/entrada';
import { FORMAS_PAGAMENTO, gerarParcelas, somaParcelas, somarDias } from '@/lib/parcelas';

interface Embalagem { id: number; sigla: string; fator: string | number }
interface Item {
  id: number; item: number; codigo_fornecedor: string; gtin: string | null; descricao_xml: string; unidade_xml: string;
  quantidade_xml: string; preco_unitario_xml: string; valor_produto: string; valor_desconto: string; valor_frete: string;
  valor_seguro: string; valor_outras: string; valor_ipi: string; valor_icms_st: string;
  pedido_xml: string | null; item_pedido_xml: number | null; lote_xml: string | null; validade_xml: string | null;
  produto_id: number | null; produto_nome: string | null; unidade_produto: string | null; controla_lote: number | null;
  variante_id: number | ''; embalagem_id: number | ''; fator: string | number; pedido_item_id: number | '';
  lote_numero: string; lote_validade: string; divergencia: string | null; avisos: string[]; pedido_numero: number | null; pedido_item: number | null;
  variantes: { id: number; nome_adicional: string | null; ativo?: number }[]; embalagens: Embalagem[];
  /** Pedido escolhido pela tela (o usuário confirma ao salvar) */
  sugerido?: boolean;
}
interface PedidoAberto { id: number; item: number; numero: number; produto_id: number; variante_id: number | null; unidade: string; saldo: number; prazos: string | null; forma_pagamento: string | null; condicao: string | null }
interface Parcela { documento: string | null; vencimento: string; forma_pagamento: string | null; valor: string | number }
interface Entrada {
  id: number; numero: number; status: string; chave: string; numero_nf: number; serie: string; natureza: string | null;
  data_emissao: string; data_entrada: string; emitente_cnpj: string; emitente_nome: string; pessoa_id: number | null; fornecedor: string | null;
  emitente_cadastrado: { id: number; nome: string } | null; localizacao_id: number | ''; observacoes: string; motivo_estorno: string | null;
  valor_produtos: string; valor_desconto: string; valor_frete: string; valor_seguro: string; valor_outras: string; valor_ipi: string; valor_icms_st: string; valor_total: string;
  itens: Item[]; pedidos: PedidoAberto[]; parcelas: Parcela[]; localizacoes: { id: number; codigo: string; descricao: string | null }[];
}

const SITUACAO: Record<string, [string, string]> = {
  pendente: ['Pendente', 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'],
  em_conferencia: ['Em conferência', 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'],
  lancada: ['Lançada', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'],
  estornada: ['Estornada', 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'],
  recusada: ['Recusada', 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'],
};
const DIVERGENCIA: Record<string, string> = { produto: 'Produto', sem_pedido: 'Sem pedido', quantidade: 'Quantidade', preco: 'Preço' };
const ABERTAS = ['pendente', 'em_conferencia'];
const TH = '[&>th]:px-2 [&>th]:py-2 [&>th]:font-semibold [&>th]:border-b [&>th]:border-r [&>th]:border-stone-200 dark:[&>th]:border-stone-800';
const TD = '[&>td]:px-2 [&>td]:py-1 [&>td]:border-b [&>td]:border-r [&>td]:border-stone-200 dark:[&>td]:border-stone-800 align-top';

/** Itens em aberto de pedido que servem ao item da nota (mesmo produto/variante; com saldo ou o já escolhido) */
const candidatos = (e: Entrada, it: Item) =>
  e.pedidos.filter((p) => p.produto_id === it.produto_id && (p.variante_id ?? '') === (it.variante_id || '') && (p.saldo > 0 || p.id === it.pedido_item_id));

export default function EntradasPage() {
  const [linhas, setLinhas] = useState<any[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [filtro, setFiltro] = useState({ de: somarDias(hojeIso(), -90), ate: '', status: '' });
  const [form, setForm] = useState<Entrada | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ok, setOk] = useState('');
  const [confirma, setConfirma] = useState<{ titulo: string; mensagem: string; rotulo: string; perigo?: boolean; acao: () => Promise<void> } | null>(null);
  const [motivo, setMotivo] = useState<{ tipo: 'liberacao' | 'estorno'; r: { id: number; numero: number }; texto: string; mensagem: string } | null>(null);
  const [linhaProduto, setLinhaProduto] = useState<number | null>(null);
  const [sefaz, setSefaz] = useState<any[] | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    try {
      setLinhas(await api(`/api/entradas?${new URLSearchParams(Object.entries(filtro).filter(([, v]) => v))}`));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [filtro]);
  useEffect(() => void carregar(), [carregar]);
  useRefreshDaTela(carregar);

  const abrir = async (id: number) => {
    try {
      const d: Entrada = await api(`/api/entradas/${id}`);
      const pendente = d.status === 'pendente';
      setForm({
        ...d, localizacao_id: d.localizacao_id ?? '', observacoes: d.observacoes ?? '',
        itens: d.itens.map((i: any) => {
          const it: Item = { ...i, variante_id: i.variante_id ?? '', embalagem_id: i.embalagem_id ?? '', pedido_item_id: i.pedido_item_id ?? '', lote_numero: i.numero_lote ?? '', lote_validade: i.lote_validade ?? '' };
          // Nota recém-importada sem xPed: sugere o primeiro pedido em aberto do mesmo produto
          if (pendente && it.produto_id && !it.pedido_item_id) {
            const c = candidatos(d, it).find((p) => p.saldo > 0);
            if (c) Object.assign(it, { pedido_item_id: c.id, sugerido: true });
          }
          return it;
        }),
      });
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const importar = async (corpo: { xml?: string; distribuicao_id?: number }) => {
    try {
      const r = await api('/api/entradas/importar', 'POST', corpo);
      setSefaz(null);
      await carregar();
      setOk(`Nota importada na entrada ${r.numero}.`);
      await abrir(r.id);
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const escolherArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) await importar({ xml: await f.text() });
  };

  const abrirSefaz = async () => {
    try {
      setSefaz(await api('/api/entradas/distribuicao'));
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const muda = <K extends keyof Entrada>(campo: K, valor: Entrada[K]) => setForm((f) => (f ? { ...f, [campo]: valor } : f));
  const mudaItem = (k: number, campos: Partial<Item>) => setForm((f) => (f ? { ...f, itens: f.itens.map((it, j) => (j === k ? { ...it, ...campos } : it)) } : f));
  const mudaParcela = (k: number, campo: keyof Parcela, valor: string) =>
    setForm((f) => (f ? { ...f, parcelas: f.parcelas.map((p, j) => (j === k ? { ...p, [campo]: valor } : p)) } : f));

  /** Produto escolhido na linha: a embalagem com a sigla da unidade do XML já traz o fator; o pedido em aberto é sugerido */
  const escolherProduto = async (k: number, p: any) => {
    setLinhaProduto(null);
    try {
      const d = await api(`/api/produtos/${p.id}/compra`);
      const it = form!.itens[k];
      const un = it.unidade_xml.trim().toUpperCase();
      const emb = d.embalagens.find((e: Embalagem) => e.sigla.trim().toUpperCase() === un);
      const fator = emb ? emb.fator : String(d.unidade).toUpperCase() === un ? 1 : '';
      const novo: Item = {
        ...it, produto_id: d.id, produto_nome: d.nome, unidade_produto: d.unidade, controla_lote: d.controla_lote,
        variante_id: d.variantes.length === 1 ? d.variantes[0].id : '', embalagem_id: emb?.id ?? '', fator,
        variantes: d.variantes, embalagens: d.embalagens, lote_numero: '', lote_validade: '', pedido_item_id: '', sugerido: false,
      };
      const c = candidatos(form!, novo).find((x) => x.saldo > 0);
      if (c) Object.assign(novo, { pedido_item_id: c.id, sugerido: true });
      mudaItem(k, novo);
      if (fator === '') setAviso(`Item ${it.item}: a nota vem em ${it.unidade_xml}. Escolha a embalagem ou digite o fator (unidades de ${d.unidade} em 1 ${it.unidade_xml}).`);
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const salvar = async () => {
    if (!form) return;
    setSalvando(true);
    try {
      await api(`/api/entradas/${form.id}`, 'PUT', form);
      await abrir(form.id);
      await carregar();
      setOk('Conferência gravada.');
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };

  const fornecedor = () => {
    const e = form!;
    setConfirma({
      titulo: e.emitente_cadastrado ? 'Marcar como fornecedor' : 'Cadastrar fornecedor',
      mensagem: e.emitente_cadastrado
        ? `${e.emitente_cadastrado.nome} (${docBr(e.emitente_cnpj)}) já está cadastrado: marcar como fornecedor?`
        : `Cadastrar ${e.emitente_nome} (${docBr(e.emitente_cnpj)}) como fornecedor, com o endereço e a IE do XML?`,
      rotulo: e.emitente_cadastrado ? 'Marcar' : 'Cadastrar',
      acao: async () => {
        await api(`/api/entradas/${e.id}/fornecedor`, 'POST');
        setConfirma(null);
        await abrir(e.id);
        setOk('Fornecedor associado à nota.');
      },
    });
  };

  const excluir = (r: any) =>
    setConfirma({
      titulo: 'Excluir entrada', perigo: true, rotulo: 'Excluir',
      mensagem: `Excluir a entrada ${r.numero} (NF ${r.numero_nf} de ${r.fornecedor})? A conferência se perde; o XML pode ser importado de novo.`,
      acao: async () => {
        await api(`/api/entradas/${r.id}`, 'DELETE');
        setConfirma(null);
        setForm(null);
        await carregar();
        setOk(`Entrada ${r.numero} excluída.`);
      },
    });

  const lancado = async (r: { id: number; numero: number }, corpo: { motivo?: string }) => {
    await api(`/api/entradas/${r.id}/lancar`, 'POST', corpo);
    setConfirma(null);
    setMotivo(null);
    setOk(`Entrada ${r.numero} lançada no estoque.`);
    await carregar();
    if (form?.id === r.id) await abrir(r.id);
  };

  /** Lança no estoque (na tela, grava a conferência antes); divergência fora da tolerância pede o motivo da liberação */
  const lancar = (r: { id: number; numero: number }) =>
    setConfirma({
      titulo: 'Lançar no estoque', rotulo: 'Lançar',
      mensagem: `Lançar a entrada ${r.numero} no estoque? As quantidades entram na localização de destino e o custo médio é recalculado. Depois, só estornando.`,
      acao: async () => {
        if (form?.id === r.id) await api(`/api/entradas/${r.id}`, 'PUT', form);
        try {
          await lancado(r, {});
        } catch (e: any) {
          if (e.codigo !== 'liberacao') throw e;
          setConfirma(null);
          setMotivo({ tipo: 'liberacao', r, texto: '', mensagem: e.message });
        }
      },
    });

  const estornado = async (r: { id: number; numero: number }, corpo: { motivo: string; confirmar?: boolean }) => {
    await api(`/api/entradas/${r.id}/estornar`, 'POST', corpo);
    setConfirma(null);
    setMotivo(null);
    setOk(`Entrada ${r.numero} estornada.`);
    await carregar();
    if (form?.id === r.id) await abrir(r.id);
  };

  const estornar = (r: { id: number; numero: number }) =>
    setMotivo({ tipo: 'estorno', r, texto: '', mensagem: `Estornar a entrada ${r.numero}? Sai do estoque o que esta nota pôs, o custo médio é desfeito e o saldo volta ao pedido. A entrada fica na lista como estornada.` });

  const confirmarMotivo = async () => {
    const m = motivo!;
    const texto = m.texto.trim();
    if (!texto) throw new Error(m.tipo === 'estorno' ? 'Informe o motivo do estorno.' : 'Informe o motivo da liberação.');
    if (m.tipo === 'liberacao') return lancado(m.r, { motivo: texto });
    try {
      await estornado(m.r, { motivo: texto });
    } catch (e: any) {
      if (e.codigo !== 'saldo_negativo') throw e;
      setMotivo(null);
      setConfirma({ titulo: 'Saldo negativo', perigo: true, rotulo: 'Estornar assim mesmo', mensagem: e.message, acao: () => estornado(m.r, { motivo: texto, confirmar: true }) });
    }
  };

  const sel = (e: React.FocusEvent<HTMLInputElement>) => e.target.select();
  const avisos = (
    <>
      {confirma && <ConfirmDialog titulo={confirma.titulo} mensagem={confirma.mensagem} confirmar={confirma.rotulo} tom={confirma.perigo ? 'perigo' : 'normal'} onConfirmar={confirma.acao} onCancelar={() => setConfirma(null)} />}
      {motivo && (
        <ConfirmDialog
          titulo={motivo.tipo === 'estorno' ? 'Estornar entrada' : 'Liberar divergência'}
          mensagem={motivo.mensagem}
          confirmar={motivo.tipo === 'estorno' ? 'Estornar' : 'Liberar e lançar'}
          tom={motivo.tipo === 'estorno' ? 'perigo' : 'normal'}
          onConfirmar={confirmarMotivo}
          onCancelar={() => setMotivo(null)}
        >
          <Campo rotulo={motivo.tipo === 'estorno' ? 'Motivo do estorno' : 'Motivo da liberação (fica registrado com o seu usuário)'}>
            <input autoFocus required maxLength={200} value={motivo.texto} onFocus={sel} onChange={(e) => setMotivo({ ...motivo, texto: e.target.value })} className={INPUT_CLASS} />
          </Campo>
        </ConfirmDialog>
      )}
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
      {aviso && <AvisoErro tom="alerta" mensagem={aviso} onFechar={() => setAviso('')} />}
      {ok && <AvisoErro tom="sucesso" mensagem={ok} onFechar={() => setOk('')} />}
    </>
  );

  if (form) {
    const editavel = ABERTAS.includes(form.status);
    const titulo = `Entrada ${form.numero} · NF ${form.numero_nf}${form.serie ? `/${form.serie}` : ''}`;
    const somaParc = somaParcelas(form.parcelas.map((p) => p.valor));
    const difParcelas = form.parcelas.length ? Math.round((Number(form.valor_total) - somaParc) * 100) / 100 : 0;
    const condicao = form.itens.map((i) => form.pedidos.find((p) => p.id === i.pedido_item_id)).find((p) => p?.prazos);
    return (
      <>
        <TelaCheia
          larga
          rodape={`${titulo} • ${SITUACAO[form.status]?.[0] ?? form.status}`}
          onVoltar={() => setForm(null)}
          rotuloVoltar="Voltar para a Lista"
          onSubmit={editavel ? () => void salvar() : undefined}
          rotuloPrincipal="Salvar conferência"
          iconePrincipal={<Save className="w-4 h-4" />}
          salvando={salvando}
          acoes={
            editavel ? (
              <button type="button" onClick={() => lancar(form)} disabled={salvando} title="Grava a conferência e lança as quantidades no estoque, com o custo médio"
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer disabled:opacity-40">
                <PackageCheck className="w-3.5 h-3.5" /><span>Lançar no estoque</span>
              </button>
            ) : form.status === 'lancada' ? (
              <button type="button" onClick={() => estornar(form)} title="Tira do estoque o que a nota pôs e devolve o saldo ao pedido (pede o motivo)"
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold text-rose-600 border border-rose-300 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer">
                <Undo2 className="w-3.5 h-3.5" /><span>Estornar</span>
              </button>
            ) : null
          }
        >
          {!editavel && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              {titulo} está <b>{SITUACAO[form.status]?.[0].toLowerCase()}</b>: só consulta.
              {form.motivo_estorno && <> Motivo do estorno: {form.motivo_estorno}</>}
            </div>
          )}
          <fieldset disabled={!editavel} className="space-y-5 min-w-0">
            <SecaoCrm titulo={titulo}>
              <GradeCampos>
                <Campo rotulo="Fornecedor" span={2}>
                  {form.pessoa_id ? (
                    <input disabled value={`${form.fornecedor} • ${docBr(form.emitente_cnpj)}`} className={INPUT_CLASS} />
                  ) : (
                    <div className="flex items-center gap-2">
                      <input disabled value={`${form.emitente_nome} • ${docBr(form.emitente_cnpj)}`} title="Emitente da nota, sem cadastro de fornecedor" className={INPUT_CLASS} />
                      <button type="button" onClick={fornecedor} title="Sem fornecedor, o de-para pelo código dele e o vínculo com o pedido não funcionam" className="shrink-0 flex items-center gap-1.5 h-[34px] px-3 rounded-lg text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-700 cursor-pointer">
                        <UserPlus className="w-3.5 h-3.5" /> {form.emitente_cadastrado ? 'Marcar como fornecedor' : 'Cadastrar fornecedor'}
                      </button>
                    </div>
                  )}
                </Campo>
                <Campo rotulo="Emissão"><input disabled value={dataBr(form.data_emissao)} className={INPUT_CLASS} /></Campo>
                <Campo rotulo="Data de entrada">
                  <DateField required value={form.data_entrada} onChange={(v) => muda('data_entrada', v)} />
                </Campo>
                <Campo rotulo="Chave de acesso" span={2}><input disabled value={form.chave.replace(/(\d{4})(?=\d)/g, '$1 ')} className={INPUT_CLASS + ' font-mono'} /></Campo>
                <Campo rotulo="Natureza"><input disabled value={form.natureza ?? ''} className={INPUT_CLASS} /></Campo>
                <Campo rotulo="Localização de destino">
                  <select value={form.localizacao_id} onChange={(e) => muda('localizacao_id', Number(e.target.value) || '')} className={INPUT_CLASS}>
                    <option value="">Escolha…</option>
                    {form.localizacoes.map((l) => <option key={l.id} value={l.id}>{l.descricao ? `${l.codigo} — ${l.descricao}` : l.codigo}</option>)}
                  </select>
                </Campo>
              </GradeCampos>
            </SecaoCrm>

            <SecaoCrm titulo="Itens">
              <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800 min-w-0">
                <table className="planilha w-full text-xs border-collapse min-w-[84rem]">
                  <thead className="bg-stone-50 dark:bg-stone-950 text-stone-600 dark:text-stone-300">
                    <tr className={TH}>
                      <th className="w-8 text-right">#</th>
                      <th className="text-left min-w-56">Na nota</th>
                      <th className="w-64 text-left">Produto</th>
                      <th className="w-44 text-left">Embalagem / fator</th>
                      <th className="w-28 text-right">Estoque</th>
                      <th className="w-52 text-left">Pedido</th>
                      <th className="w-44 text-left">Lote</th>
                      <th className="w-56 text-left">Conferência</th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.itens.map((it, k) => {
                      const q = it.produto_id && Number(it.fator) > 0 ? quantidadeEstoque(it.quantidade_xml, it.fator) : 0;
                      const peds = candidatos(form, it);
                      return (
                        <tr key={it.id} className={TD}>
                          <td className="text-right text-stone-500 pt-2">{it.item}</td>
                          <td>
                            <p className="font-semibold">{it.descricao_xml}</p>
                            <p className="text-[11px] text-stone-500">
                              Cód. {it.codigo_fornecedor}{it.gtin ? ` · GTIN ${it.gtin}` : ''}{it.pedido_xml ? ` · xPed ${it.pedido_xml}${it.item_pedido_xml ? `/${it.item_pedido_xml}` : ''}` : ''}
                            </p>
                            <p className="tabular-nums">{qtd(it.quantidade_xml)} {it.unidade_xml} × {Number(it.preco_unitario_xml).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} = <b>{moeda(it.valor_produto)}</b></p>
                          </td>
                          <td className="space-y-1">
                            <CampoPesquisa obrigatorio texto={it.produto_nome ?? ''} vazio="Associar produto…" onAbrir={() => editavel && setLinhaProduto(k)} />
                            {it.produto_id && it.variantes.length > 0 && (
                              <select value={it.variante_id} onChange={(e) => mudaItem(k, { variante_id: Number(e.target.value) || '', pedido_item_id: '', sugerido: false })} className={INPUT_CLASS}>
                                <option value="">Variante…</option>
                                {it.variantes.map((v) => <option key={v.id} value={v.id}>{v.nome_adicional || `#${v.id}`}</option>)}
                              </select>
                            )}
                          </td>
                          <td className="space-y-1">
                            {it.produto_id && (
                              <>
                                <select value={it.embalagem_id} onChange={(e) => {
                                  const emb = it.embalagens.find((x) => x.id === Number(e.target.value));
                                  mudaItem(k, { embalagem_id: emb?.id ?? '', fator: emb ? emb.fator : it.fator });
                                }} className={INPUT_CLASS} title={`Quantas unidades de ${it.unidade_produto} vêm em 1 ${it.unidade_xml} da nota`}>
                                  <option value="">Fator digitado</option>
                                  {it.embalagens.map((x) => <option key={x.id} value={x.id}>{x.sigla} ×{qtd(x.fator)}</option>)}
                                </select>
                                {it.embalagem_id === '' && <NumberField value={it.fator} scale={4} onChange={(v) => mudaItem(k, { fator: v })} className={INPUT_CLASS} />}
                              </>
                            )}
                          </td>
                          <td className="text-right tabular-nums pt-2">
                            {q > 0 && (
                              <>
                                <p className="font-semibold">{qtd(q)} {it.unidade_produto}</p>
                                <p className="text-[11px] text-stone-500" title="Custo por unidade de estoque: produto − desconto + frete + seguro + outras + IPI + ST">
                                  {custoUnitario(it, q).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}
                                </p>
                              </>
                            )}
                          </td>
                          <td>
                            {it.produto_id && !editavel ? (
                              // Lançada/estornada: o pedido pode já estar recebido (fora da lista dos em aberto)
                              <p className="pt-1">{it.pedido_item_id ? `Pedido ${it.pedido_numero} item ${it.pedido_item}` : 'Sem pedido'}</p>
                            ) : it.produto_id && (
                              <>
                                <select value={it.pedido_item_id} onChange={(e) => mudaItem(k, { pedido_item_id: Number(e.target.value) || '', sugerido: false })} className={INPUT_CLASS} disabled={!form.pessoa_id}>
                                  <option value="">— sem pedido —</option>
                                  {peds.map((p) => <option key={p.id} value={p.id}>Pedido {p.numero} item {p.item} · saldo {qtd(p.saldo)} {p.unidade}</option>)}
                                </select>
                                {it.sugerido && <p className="text-[11px] text-cyan-700 dark:text-cyan-400 mt-0.5">Sugerido: confirme ao salvar</p>}
                              </>
                            )}
                          </td>
                          <td className="space-y-1">
                            {it.produto_id && !Number(it.controla_lote) ? (
                              <p className="pt-1 text-stone-500" title="Produto sem controle de lote: entra no lote 0, mesmo com lote no XML">Lote 0</p>
                            ) : it.lote_xml ? (
                              <p className="pt-1">{it.lote_xml}{it.validade_xml ? <span className="text-stone-500"> · val. {dataBr(it.validade_xml)}</span> : ''}</p>
                            ) : it.produto_id ? (
                              <>
                                <input value={it.lote_numero} maxLength={80} placeholder="Número do lote" onFocus={sel} onChange={(e) => mudaItem(k, { lote_numero: e.target.value })} className={INPUT_CLASS} data-obrigatorio="" />
                                <DateField value={it.lote_validade} onChange={(v) => mudaItem(k, { lote_validade: v })} placeholder="Validade" />
                              </>
                            ) : null}
                          </td>
                          <td>
                            <div className="flex flex-wrap gap-1">
                              {(it.divergencia ?? '').split(',').filter(Boolean).map((d) => (
                                <span key={d} className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{DIVERGENCIA[d] ?? d}</span>
                              ))}
                            </div>
                            {it.avisos.map((a, j) => <p key={j} className="text-[11px] text-amber-700 dark:text-amber-400">{a}</p>)}
                            {editavel && !it.divergencia && !it.avisos.length && it.produto_id && <p className="text-[11px] text-emerald-700 dark:text-emerald-400 pt-1">Conferido</p>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {editavel && <p className="mt-2 text-[11px] text-stone-500">Divergências e avisos são refeitos ao salvar. Cada produto associado vira o vínculo do fornecedor: a próxima nota dele já vem associada.</p>}
              <div className="mt-3 flex flex-wrap justify-end gap-x-6 gap-y-2 text-xs">
                {([['Produtos', form.valor_produtos], ['Descontos', form.valor_desconto], ['Frete', form.valor_frete], ['Seguro', form.valor_seguro], ['Outras', form.valor_outras], ['IPI', form.valor_ipi], ['ICMS ST', form.valor_icms_st]] as const)
                  .filter(([, v]) => Number(v)).map(([r, v]) => <span key={r}>{r} <b className="tabular-nums">{moeda(v)}</b></span>)}
                <span className="text-sm">Total da nota <b className="tabular-nums">{moeda(form.valor_total)}</b></span>
              </div>
            </SecaoCrm>

            <SecaoCrm
              titulo="Parcelas"
              direita={editavel && (
                <div className="flex gap-1">
                  {condicao && (
                    <button type="button" onClick={() => muda('parcelas', gerarParcelas(condicao.prazos, Number(form.valor_total), form.data_emissao, condicao.forma_pagamento || 'Boleto').map((p) => ({ ...p, documento: null })))} title={`Condição do pedido ${condicao.numero}: ${condicao.condicao}`} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer">
                      Gerar pela condição do pedido
                    </button>
                  )}
                  <button type="button" onClick={() => muda('parcelas', [...form.parcelas, { documento: null, vencimento: form.data_emissao, forma_pagamento: 'Boleto', valor: Math.max(Number(form.valor_total) - somaParc, 0) }])} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer">
                    <Plus className="w-3.5 h-3.5" /> Parcela
                  </button>
                </div>
              )}
            >
              {form.parcelas.length ? (
                <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800 max-w-3xl">
                  <table className="planilha w-full text-xs border-collapse">
                    <thead className="bg-stone-50 dark:bg-stone-950 text-stone-600 dark:text-stone-300">
                      <tr className={TH}>
                        <th className="w-10 text-right">#</th><th className="w-36 text-left">Duplicata</th><th className="w-40 text-center">Vencimento</th><th className="min-w-40 text-left">Forma</th><th className="w-32 text-right">Valor</th>
                        {editavel && <th className="w-10" />}
                      </tr>
                    </thead>
                    <tbody>
                      {form.parcelas.map((p, k) => (
                        <tr key={k} className={TD}>
                          <td className="text-right text-stone-500">{k + 1}</td>
                          <td><input value={p.documento ?? ''} maxLength={60} onFocus={sel} onChange={(e) => mudaParcela(k, 'documento', e.target.value)} className={INPUT_CLASS} /></td>
                          <td><DateField required value={p.vencimento} onChange={(v) => mudaParcela(k, 'vencimento', v)} /></td>
                          <td>
                            <select value={p.forma_pagamento ?? ''} onChange={(e) => mudaParcela(k, 'forma_pagamento', e.target.value)} className={INPUT_CLASS}>
                              <option value="">—</option>
                              {FORMAS_PAGAMENTO.map((f) => <option key={f}>{f}</option>)}
                            </select>
                          </td>
                          <td><NumberField value={p.valor} scale={2} onChange={(v) => mudaParcela(k, 'valor', v)} className={INPUT_CLASS} /></td>
                          {editavel && (
                            <td className="text-center">
                              <button type="button" title="Remover parcela" onClick={() => setConfirma({ titulo: 'Remover parcela', mensagem: `Remover a parcela ${k + 1}?`, rotulo: 'Remover', perigo: true, acao: async () => (setConfirma(null), muda('parcelas', form.parcelas.filter((_, j) => j !== k))) })} className="p-1 rounded text-stone-400 hover:text-rose-600 cursor-pointer">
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
                <p className="text-xs text-stone-500">A nota não trouxe duplicatas.{condicao ? ' Use “Gerar pela condição do pedido”.' : ''}</p>
              )}
              {difParcelas !== 0 && (
                <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                  As parcelas somam {moeda(somaParc)}; {difParcelas > 0 ? `faltam ${moeda(difParcelas)}` : `passam ${moeda(-difParcelas)}`} do total da nota ({moeda(form.valor_total)}).
                </p>
              )}
            </SecaoCrm>

            <SecaoCrm titulo="Observações">
              <GradeCampos>
                <Campo rotulo="Observações" span={4}>
                  <textarea rows={2} value={form.observacoes} onChange={(e) => muda('observacoes', e.target.value)} className={INPUT_CLASS} />
                </Campo>
              </GradeCampos>
            </SecaoCrm>
          </fieldset>
        </TelaCheia>

        {linhaProduto !== null && (
          <PesquisaCatalogo tipo="produtos" titulo={`Associar: ${form.itens[linhaProduto].descricao_xml}`} onEscolher={(p) => escolherProduto(linhaProduto, p)} onFechar={() => setLinhaProduto(null)} />
        )}
        {avisos}
      </>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      <input ref={arquivo} type="file" accept=".xml,text/xml,application/xml" hidden onChange={escolherArquivo} />
      <ListaCrm
        className="flex-1"
        id="entradas"
        linhas={linhas}
        carregando={carregando}
        chave={(r) => r.id}
        onNovo={() => arquivo.current?.click()}
        rotuloNovo="Importar XML"
        onEditar={(r) => abrir(r.id)}
        vazio="Nenhuma entrada no período."
        barraExtra={
          <div className="flex items-center gap-2 text-xs">
            <span className="w-36 shrink-0"><DateField value={filtro.de} onChange={(v) => setFiltro({ ...filtro, de: v })} placeholder="De" /></span>
            <span className="w-36 shrink-0"><DateField value={filtro.ate} onChange={(v) => setFiltro({ ...filtro, ate: v })} placeholder="Até" /></span>
            <select value={filtro.status} onChange={(e) => setFiltro({ ...filtro, status: e.target.value })} className={INPUT_CLASS + ' !w-36 shrink-0'}>
              <option value="">Todas</option>
              {Object.entries(SITUACAO).map(([k, [r]]) => <option key={k} value={k}>{r}</option>)}
            </select>
            <button type="button" onClick={abrirSefaz} title="Notas da filial baixadas pelo erp-nfe (distribuição DF-e) ainda sem entrada" className="shrink-0 flex items-center gap-1.5 h-[34px] px-3 rounded-lg font-semibold text-stone-600 dark:text-stone-300 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer">
              <CloudDownload className="w-3.5 h-3.5" /> Notas da SEFAZ
            </button>
          </div>
        }
        colunas={[
          { key: 'numero', label: 'Número', alinhar: 'numero', largura: 80 },
          { key: 'data_entrada', label: 'Entrada', alinhar: 'centro', largura: 100, render: (r) => dataBr(r.data_entrada) },
          { key: 'numero_nf', label: 'NF', alinhar: 'numero', largura: 100, render: (r) => `${r.numero_nf}${r.serie ? `/${r.serie}` : ''}` },
          { key: 'data_emissao', label: 'Emissão', alinhar: 'centro', largura: 100, render: (r) => dataBr(r.data_emissao) },
          { key: 'fornecedor', label: 'Fornecedor', largura: 260 },
          { key: 'valor_total', label: 'Total', alinhar: 'numero', largura: 110, render: (r) => moeda(r.valor_total) },
          { key: 'divergencias', label: 'Divergências', alinhar: 'numero', largura: 100, render: (r) => (Number(r.divergencias) ? <b className="text-rose-600">{r.divergencias}</b> : '') },
          { key: 'status', label: 'Situação', alinhar: 'centro', largura: 120, render: (r) => <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${SITUACAO[r.status]?.[1] ?? ''}`}>{SITUACAO[r.status]?.[0] ?? r.status}</span> },
        ]}
        acoes={(r) => (
          // Posições fixas: Lançar ou Estornar (nunca juntos), Conferir/Consultar, Excluir
          <>
            {ABERTAS.includes(r.status) ? <BotaoAcao icone={PackageCheck} titulo="Lançar no estoque" descricao="Lança a conferência gravada no estoque, com o custo médio (pede confirmação)" tom="verde" onClick={() => lancar(r)} />
              : r.status === 'lancada' ? <BotaoAcao icone={Undo2} titulo="Estornar" descricao="Tira do estoque o que a nota pôs e devolve o saldo ao pedido (pede o motivo)" tom="perigo" onClick={() => estornar(r)} />
              : <Vazio />}
            <BotaoAcao icone={ABERTAS.includes(r.status) ? Pencil : Eye} titulo={ABERTAS.includes(r.status) ? 'Conferir' : 'Consultar'} descricao="Abre a nota para associar os produtos e conferir com o pedido" onClick={() => abrir(r.id)} />
            {ABERTAS.includes(r.status) ? <BotaoAcao icone={Trash2} titulo="Excluir" descricao="Apaga a entrada ainda não lançada (pede confirmação)" tom="perigo" onClick={() => excluir(r)} /> : <Vazio />}
          </>
        )}
      />

      {sefaz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-stone-950/70 backdrop-blur-xs" onClick={() => setSefaz(null)} aria-hidden="true" />
          <div role="dialog" aria-modal="true" className="relative z-10 w-full max-w-4xl max-h-[80vh] flex flex-col bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3 border-b border-stone-200 dark:border-stone-800">
              <h2 className="text-sm font-bold">Notas da SEFAZ sem entrada</h2>
              <button type="button" onClick={() => setSefaz(null)} title="Fechar" className="p-1 rounded text-stone-400 hover:text-stone-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="overflow-auto p-4">
              {sefaz.length ? (
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-stone-50 dark:bg-stone-950 text-stone-600 dark:text-stone-300">
                    <tr className={TH}><th className="w-24 text-center">Data</th><th className="text-left">Emitente</th><th className="w-28 text-right">Valor</th><th className="w-28 text-center">Manifestada</th><th className="w-32" /></tr>
                  </thead>
                  <tbody>
                    {sefaz.map((d) => (
                      <tr key={d.id} className={TD}>
                        <td className="text-center">{dataBr(d.data_documento)}</td>
                        <td>{d.emitente_nome}<p className="text-[10px] text-stone-500 font-mono">{d.chave}</p></td>
                        <td className="text-right tabular-nums">{moeda(d.valor)}</td>
                        <td className="text-center">{Number(d.manifestado) ? 'Sim' : 'Não'}</td>
                        <td className="text-center">
                          {Number(d.completo)
                            ? <button type="button" onClick={() => importar({ distribuicao_id: d.id })} className="px-3 py-1 rounded-lg text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-700 cursor-pointer">Dar entrada</button>
                            : <span className="text-[11px] text-stone-500" title="Manifeste a ciência no erp-nfe para baixar o XML completo">Só o resumo</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-xs text-stone-500">Nenhuma nota baixada pelo erp-nfe está sem entrada. A consulta à SEFAZ (distribuição DF-e) e a manifestação são feitas no erp-nfe.</p>
              )}
            </div>
          </div>
        </div>
      )}
      {avisos}
    </div>
  );
}
