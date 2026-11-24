import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { FormCrm, Campo, INPUT_CLASS } from '@/components/FormCrm';
import { BotaoAcao } from '@/components/MenuAcoes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { NumberField } from '@/components/NumberField';
import { Toggle } from '@/components/Toggle';
import { CampoPesquisa } from '@/components/CampoPesquisa';
import { PesquisaCatalogo } from '@/components/PesquisaCatalogo';
import { api, dataBr, docBr, moeda, qtd } from '@/lib/api';

interface Vinculo {
  id?: number;
  pessoa_id: number | null;
  fornecedor_nome?: string;
  fornecedor_doc?: string | null;
  produto_id: number | null;
  produto_nome?: string;
  sku?: string;
  variante_id: number | null;
  variante_nome?: string | null;
  codigo_fornecedor: string | null;
  descricao_fornecedor: string | null;
  unidade_fornecedor: string | null;
  embalagem_id: number | null;
  embalagem_sigla?: string | null;
  fator: number | string;
  ultimo_preco?: number | string | null;
  ultima_compra_em?: string | null;
  prazo_entrega_dias: number | string | null;
  lote_minimo: number | string | null;
  preferencial: number | boolean;
  ativo: number | boolean;
}

interface ProdutoCompra {
  id: number;
  unidade: string;
  variantes: { id: number; sku_variante: string; nome_adicional: string | null }[];
  embalagens: { id: number; sigla: string; descricao: string; fator: string }[];
}

type Pessoa = { id: number; nome: string };
type Produto = { id: number; nome: string };

const NOVO: Vinculo = {
  pessoa_id: null, produto_id: null, variante_id: null, codigo_fornecedor: '', descricao_fornecedor: '', unidade_fornecedor: '',
  embalagem_id: null, fator: '1', prazo_entrega_dias: '', lote_minimo: '', preferencial: false, ativo: true,
};

export default function ProdutosFornecedoresPage() {
  const [linhas, setLinhas] = useState<Vinculo[]>([]);
  const [carregando, setCarregando] = useState(true);
  // Filtro da lista: por fornecedor e/ou por produto
  const [filtroForn, setFiltroForn] = useState<Pessoa | null>(null);
  const [filtroProd, setFiltroProd] = useState<Produto | null>(null);
  const [form, setForm] = useState<Vinculo | null>(null);
  const [produto, setProduto] = useState<ProdutoCompra | null>(null);
  const [pesquisa, setPesquisa] = useState<'filtroForn' | 'filtroProd' | 'forn' | 'prod' | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState('');
  const [erro, setErro] = useState('');
  const [excluir, setExcluir] = useState<Vinculo | null>(null);

  const carregar = useCallback(async () => {
    try {
      const q = new URLSearchParams();
      if (filtroForn) q.set('pessoa_id', String(filtroForn.id));
      if (filtroProd) q.set('produto_id', String(filtroProd.id));
      setLinhas(await api<Vinculo[]>(`/api/produtos-fornecedores?${q}`));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [filtroForn, filtroProd]);
  useEffect(() => void carregar(), [carregar]);
  useRefreshDaTela(carregar);

  // Variantes e embalagens do produto do formulário
  const produtoId = form?.produto_id;
  useEffect(() => {
    setProduto(null);
    if (!produtoId) return;
    api<ProdutoCompra>(`/api/produtos/${produtoId}/compra`).then(setProduto).catch((e) => setErro(e.message));
  }, [produtoId]);

  const muda = (campos: Partial<Vinculo>) => setForm((f) => (f ? { ...f, ...campos } : f));
  const abrir = (v: Vinculo) => (setErroForm(''), setForm({ ...v }));
  const novo = () =>
    abrir({
      ...NOVO,
      pessoa_id: filtroForn?.id ?? null, fornecedor_nome: filtroForn?.nome,
      produto_id: filtroProd?.id ?? null, produto_nome: filtroProd?.nome,
    });

  const salvar = async () => {
    if (!form) return;
    setSalvando(true);
    setErroForm('');
    try {
      await api(form.id ? `/api/produtos-fornecedores/${form.id}` : '/api/produtos-fornecedores', form.id ? 'PATCH' : 'POST', form);
      setForm(null);
      await carregar();
    } catch (e: any) {
      setErroForm(e.message);
    } finally {
      setSalvando(false);
    }
  };

  const confirmarExcluir = async () => {
    await api(`/api/produtos-fornecedores/${excluir!.id}`, 'DELETE');
    setExcluir(null);
    await carregar();
  };

  const escolher = (l: any) => {
    const p = { id: Number(l.id), nome: String(l.nome ?? '') };
    if (pesquisa === 'filtroForn') setFiltroForn(p);
    else if (pesquisa === 'filtroProd') setFiltroProd(p);
    else if (pesquisa === 'forn') muda({ pessoa_id: p.id, fornecedor_nome: p.nome });
    else if (pesquisa === 'prod') muda({ produto_id: p.id, produto_nome: p.nome, variante_id: null, embalagem_id: null, fator: '1' });
    setPesquisa(null);
  };

  const embalagem = produto?.embalagens.find((e) => e.id === Number(form?.embalagem_id));
  const sel = (e: React.FocusEvent<HTMLInputElement>) => e.target.select();
  const filtro = (texto: string | undefined, vazio: string, abrirP: () => void, limpar: () => void) => (
    <div className="w-56">
      <CampoPesquisa texto={texto} vazio={vazio} onAbrir={abrirP} onLimpar={limpar} />
    </div>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      {form ? (
        <FormCrm
          id="produtos_fornecedores"
          onSubmit={(e) => (e.preventDefault(), salvar())}
          onCancel={() => setForm(null)}
          saving={salvando}
          erro={erroForm}
          onFecharErro={() => setErroForm('')}
          rodape={form.id ? `Vínculo #${form.id}` : 'Inclusão'}
        >
          <Campo rotulo="Fornecedor" span={2}>
            <CampoPesquisa autoFocus={!form.pessoa_id} obrigatorio texto={form.fornecedor_nome} vazio="Escolha o fornecedor" onAbrir={() => setPesquisa('forn')} />
          </Campo>
          <Campo rotulo="Produto" span={2}>
            <CampoPesquisa autoFocus={!!form.pessoa_id && !form.produto_id} obrigatorio texto={form.produto_nome} vazio="Escolha o produto" onAbrir={() => setPesquisa('prod')} />
          </Campo>
          {!!produto?.variantes.length && (
            <Campo rotulo="Variante">
              <select value={form.variante_id ?? ''} onChange={(e) => muda({ variante_id: Number(e.target.value) || null })} className={INPUT_CLASS}>
                <option value="">— todas —</option>
                {produto.variantes.map((v) => <option key={v.id} value={v.id}>{v.nome_adicional || v.sku_variante}</option>)}
              </select>
            </Campo>
          )}
          <Campo rotulo="Código do fornecedor" dica="cProd da nota do fornecedor">
            <input autoFocus={!!form.pessoa_id && !!form.produto_id} maxLength={60} value={form.codigo_fornecedor ?? ''} onFocus={sel} onChange={(e) => muda({ codigo_fornecedor: e.target.value })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Descrição do fornecedor" span={2}>
            <input maxLength={120} value={form.descricao_fornecedor ?? ''} onFocus={sel} onChange={(e) => muda({ descricao_fornecedor: e.target.value })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Unidade do fornecedor" dica="uCom da nota (ex.: CX)">
            <input maxLength={6} value={form.unidade_fornecedor ?? ''} onFocus={sel} onChange={(e) => muda({ unidade_fornecedor: e.target.value.toUpperCase() })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Embalagem de compra" dica={`Estoque em ${produto?.unidade ?? 'unidade do produto'}`}>
            <select value={form.embalagem_id ?? ''} onChange={(e) => {
              const emb = produto?.embalagens.find((x) => x.id === Number(e.target.value));
              muda({ embalagem_id: emb?.id ?? null, fator: emb ? emb.fator : form.fator });
            }} className={INPUT_CLASS}>
              <option value="">— sem embalagem —</option>
              {produto?.embalagens.map((x) => <option key={x.id} value={x.id}>{`${x.sigla} — ${x.descricao} (${qtd(x.fator)})`}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Fator" dica="Unidades de estoque em 1 unidade do fornecedor (CX com 12 = 12)">
            <NumberField required disabled={!!embalagem} value={embalagem ? embalagem.fator : form.fator} scale={4} onChange={(v) => muda({ fator: v })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Prazo de entrega (dias)">
            <NumberField value={form.prazo_entrega_dias} scale={0} onChange={(v) => muda({ prazo_entrega_dias: v })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Lote mínimo" dica="Na unidade do fornecedor">
            <NumberField value={form.lote_minimo} scale={4} onChange={(v) => muda({ lote_minimo: v })} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Preferencial" dica="Um só por produto: marcar este desmarca os outros fornecedores">
            <Toggle checked={!!Number(form.preferencial)} onChange={(v) => muda({ preferencial: v })} />
          </Campo>
          <Campo rotulo="Ativo">
            <Toggle checked={!!Number(form.ativo)} onChange={(v) => muda({ ativo: v })} />
          </Campo>
          <Campo rotulo="Último preço" dica="Gravado no lançamento da nota">
            <input disabled value={form.ultimo_preco == null ? '' : moeda(form.ultimo_preco)} className={INPUT_CLASS + ' text-right'} />
          </Campo>
          <Campo rotulo="Última compra">
            <input disabled value={dataBr(form.ultima_compra_em)} className={INPUT_CLASS + ' text-center'} />
          </Campo>
        </FormCrm>
      ) : (
        <ListaCrm
          className="flex-1"
          id="produtos_fornecedores"
          linhas={linhas}
          carregando={carregando}
          chave={(r) => r.id!}
          onNovo={novo}
          onEditar={abrir}
          vazio="Nenhum vínculo de produto com fornecedor."
          barraExtra={
            <>
              {filtro(filtroForn?.nome, 'Todos os fornecedores', () => setPesquisa('filtroForn'), () => setFiltroForn(null))}
              {filtro(filtroProd?.nome, 'Todos os produtos', () => setPesquisa('filtroProd'), () => setFiltroProd(null))}
            </>
          }
          colunas={[
            { key: 'fornecedor_nome', label: 'Fornecedor', largura: 220 },
            { key: 'fornecedor_doc', label: 'CNPJ/CPF', largura: 150, render: (r) => docBr(r.fornecedor_doc) },
            { key: 'codigo_fornecedor', label: 'Cód. fornecedor', largura: 120 },
            { key: 'descricao_fornecedor', label: 'Descrição do fornecedor', largura: 220 },
            { key: 'produto_nome', label: 'Produto', largura: 240, render: (r) => (r.variante_nome ? `${r.produto_nome} — ${r.variante_nome}` : r.produto_nome) },
            { key: 'sku', label: 'SKU', largura: 100 },
            { key: 'unidade_fornecedor', label: 'Un. forn.', alinhar: 'centro', largura: 70, render: (r) => r.embalagem_sigla || r.unidade_fornecedor },
            { key: 'fator', label: 'Fator', alinhar: 'numero', largura: 80, render: (r) => qtd(r.fator) },
            { key: 'ultimo_preco', label: 'Último preço', alinhar: 'numero', largura: 110, render: (r) => (r.ultimo_preco == null ? '' : moeda(r.ultimo_preco)) },
            { key: 'ultima_compra_em', label: 'Última compra', alinhar: 'centro', largura: 110, render: (r) => dataBr(r.ultima_compra_em) },
            { key: 'prazo_entrega_dias', label: 'Prazo (dias)', alinhar: 'numero', largura: 90 },
            { key: 'lote_minimo', label: 'Lote mín.', alinhar: 'numero', largura: 90, render: (r) => (r.lote_minimo == null ? '' : qtd(r.lote_minimo)) },
            { key: 'preferencial', label: 'Preferencial', alinhar: 'centro', largura: 100, render: (r) => (Number(r.preferencial) ? 'Sim' : 'Não') },
            { key: 'ativo', label: 'Ativo', alinhar: 'centro', largura: 70, render: (r) => (Number(r.ativo) ? 'Sim' : 'Não') },
          ]}
          acoes={(r) => (
            <>
              <BotaoAcao icone={Pencil} titulo="Editar" descricao="Abre o vínculo para edição" onClick={() => abrir(r)} />
              <BotaoAcao icone={Trash2} titulo="Excluir" descricao="Apaga o vínculo (pede confirmação)" tom="perigo" onClick={() => setExcluir(r)} />
            </>
          )}
        />
      )}
      {pesquisa && (
        <PesquisaCatalogo
          tipo={pesquisa === 'forn' || pesquisa === 'filtroForn' ? 'fornecedores' : 'produtos'}
          titulo={pesquisa === 'forn' || pesquisa === 'filtroForn' ? 'Pesquisar fornecedor' : 'Pesquisar produto'}
          filtros={pesquisa === 'prod' || pesquisa === 'filtroProd' ? 'servico=0' : undefined}
          onEscolher={escolher}
          onFechar={() => setPesquisa(null)}
        />
      )}
      {excluir && (
        <ConfirmDialog
          titulo="Excluir vínculo"
          mensagem={`Excluir o vínculo de “${excluir.produto_nome}” com “${excluir.fornecedor_nome}”${excluir.codigo_fornecedor ? ` (código ${excluir.codigo_fornecedor})` : ''}? A próxima nota com esse código vai pedir a associação de novo.`}
          confirmar="Excluir"
          tom="perigo"
          onConfirmar={confirmarExcluir}
          onCancelar={() => setExcluir(null)}
        />
      )}
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
    </div>
  );
}
