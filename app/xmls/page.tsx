import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CloudDownload, Download, FileArchive, FileInput, FileSearch } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { BotaoAcao, Vazio } from '@/components/MenuAcoes';
import { AvisoErro } from '@/components/AvisoErro';
import { DateField } from '@/components/DateField';
import { api, dataBr, docBr, hojeIso, moeda } from '@/lib/api';
import { somarDias } from '@/lib/parcelas';

type Tipo = 'nfe' | 'cte' | 'nfse';
interface Controle { ultimo_nsu: string; max_nsu: string | null; ultima_consulta_em: string | null; ultimo_status: string | null; proxima_consulta_em: string | null }

const ABAS: [Tipo, string][] = [['nfe', 'NF-e'], ['cte', 'CT-e'], ['nfse', 'NFS-e']];
/** NF-e e CT-e vêm da SEFAZ; NFS-e do ADN (Ambiente de Dados Nacional) */
const origemDe = (t: Tipo) => (t === 'nfse' ? 'ADN' : 'SEFAZ');
const NOME: Record<Tipo, string> = { nfe: 'documentos de NF-e', cte: 'CT-e', nfse: 'NFS-e' };

/** O que é o documento baixado (schema da SEFAZ) */
const ESPECIE: Record<string, [string, string]> = {
  procNFe: ['Nota completa', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'],
  resNFe: ['Resumo', 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'],
  procCTe: ['CT-e', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'],
  NFSE: ['NFS-e', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'],
};
const especie = (t: string) => ESPECIE[t] ?? ['Evento', 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'];
const dataHoraBr = (v?: string | null) => (v ? `${dataBr(v)} ${v.slice(11, 16)}` : '');

/** Arquivo que o servidor devolve (XML ou .zip) vira download no navegador */
async function baixar(url: string, nome: string, corpo?: unknown) {
  const r = await fetch(url, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : undefined);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erro ${r.status}`);
  const nomeServidor = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') ?? '')?.[1];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await r.blob());
  a.download = nomeServidor ?? nome;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function XmlsPage() {
  const [tipo, setTipo] = useState<Tipo>('nfe');
  const [filtro, setFiltro] = useState({ de: somarDias(hojeIso(), -30), ate: '' });
  const [dados, setDados] = useState<{ linhas: any[]; controle: Controle | null; cnpj: string }>({ linhas: [], controle: null, cnpj: '' });
  const [carregando, setCarregando] = useState(true);
  const [buscando, setBuscando] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ok, setOk] = useState('');
  const [gerando, setGerando] = useState<number | null>(null);
  const navigate = useNavigate();
  const origem = origemDe(tipo);
  const cnpjFilial = dados.cnpj.replace(/\D/g, '');

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      setDados(await api(`/api/xmls/${tipo}?${new URLSearchParams(Object.entries(filtro).filter(([, v]) => v))}`));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, [tipo, filtro]);
  useEffect(() => void carregar(), [carregar]);
  useRefreshDaTela(carregar);

  /** Lê a SEFAZ (ou o ADN) em trechos (o servidor para em ~35 s e devolve pendente) até acabar */
  const buscar = async () => {
    let novos = 0;
    try {
      for (let pendente = true; pendente;) {
        setBuscando(novos ? `Buscando… ${novos} novos` : 'Buscando…');
        const r = await api(`/api/xmls/${tipo}/buscar`, 'POST');
        novos += r.novos;
        pendente = r.pendente;
        if (!pendente) novos ? setOk(`${novos} ${novos === 1 ? 'documento novo baixado' : 'documentos novos baixados'} ${tipo === 'nfse' ? 'do' : 'da'} ${origem}.`) : setAviso(r.mensagem || `Nenhum documento novo ${tipo === 'nfse' ? 'no' : 'na'} ${origem}.`);
      }
    } catch (e: any) {
      if (novos) setOk(`${novos} documentos novos baixados antes da parada.`);
      e.codigo === 'espera' ? setAviso(e.message) : setErro(e.message);
    } finally {
      setBuscando(null);
      await carregar();
    }
  };

  const baixarZip = async () => {
    try {
      await baixar(`/api/xmls/${tipo}/zip`, `${tipo}-${filtro.de}${filtro.ate ? `-a-${filtro.ate}` : ''}.zip`, { ids: dados.linhas.map((l) => l.id) });
    } catch (e: any) {
      setErro(e.message);
    }
  };
  /** Importa o XML baixado (mesma rota do "Notas da SEFAZ" das Entradas) e abre a entrada para conferir */
  const darEntrada = async (r: any) => {
    setGerando(r.id);
    try {
      const e = await api('/api/entradas/importar', 'POST', tipo === 'nfse' ? { nfse_distribuicao_id: r.id } : { distribuicao_id: r.id });
      navigate(`/entradas?abrir=${e.id}`);
    } catch (e: any) {
      setErro(e.message);
      setGerando(null);
    }
  };
  const baixarUm = (r: any) => baixar(`/api/xmls/${tipo}/${r.id}/xml`, `${r.chave || r.nsu}.xml`).catch((e) => setErro(e.message));

  const c = dados.controle;
  const botaoBuscar = tipo === 'nfse' ? 'Buscar no ADN' : 'Buscar na SEFAZ';
  const BOTAO = 'shrink-0 flex items-center gap-1.5 h-[34px] px-3 rounded-lg font-semibold border cursor-pointer disabled:opacity-50 disabled:cursor-default';

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      <div className="flex items-center gap-1 px-4 pt-3 border-b border-stone-200 dark:border-stone-800">
        {ABAS.map(([t, rotulo]) => (
          <button key={t} type="button" onClick={() => setTipo(t)} className={`px-4 py-2 -mb-px text-sm font-semibold border-b-2 cursor-pointer ${tipo === t ? 'border-cyan-600 text-cyan-700 dark:text-cyan-400' : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'}`}>
            {rotulo}
          </button>
        ))}
        <p className="ml-auto pb-2 text-[11px] text-stone-500 text-right">
          {c?.ultima_consulta_em ? `Última consulta ${c.ultima_consulta_em} · ${c.ultimo_status ?? ''}` : `Ainda sem consulta ${tipo === 'nfse' ? 'ao' : 'à'} ${origem} por aqui.`}
          {c?.proxima_consulta_em && <b className="text-amber-700 dark:text-amber-400"> · nova consulta a partir das {c.proxima_consulta_em}</b>}
        </p>
      </div>
      <ListaCrm
        key={tipo}
        className="flex-1"
        id={`xmls-${tipo}`}
        linhas={dados.linhas}
        carregando={carregando}
        chave={(r) => r.id}
        vazio={`${tipo === 'nfse' ? 'Nenhuma NFS-e' : `Nenhum ${tipo === 'nfe' ? 'documento de NF-e' : 'CT-e'}`} no período. Use “${botaoBuscar}”.`}
        barraExtra={
          <div className="flex items-center gap-2 text-xs">
            <span className="w-36 shrink-0"><DateField value={filtro.de} onChange={(v) => setFiltro({ ...filtro, de: v || somarDias(hojeIso(), -30) })} placeholder="De" /></span>
            <span className="w-36 shrink-0"><DateField value={filtro.ate} onChange={(v) => setFiltro({ ...filtro, ate: v })} placeholder="Até" /></span>
            <button type="button" onClick={buscar} disabled={!!buscando || !!c?.proxima_consulta_em}
              title={c?.proxima_consulta_em ? `A SEFAZ só aceita nova consulta a partir das ${c.proxima_consulta_em}` : tipo === 'nfse' ? 'Baixa do ADN (Padrão Nacional) as NFS-e em que o CNPJ da filial aparece (prestador ou tomador)' : `Baixa da SEFAZ os ${NOME[tipo]} emitidos contra o CNPJ da filial`}
              className={`${BOTAO} text-white bg-cyan-600 border-cyan-600 hover:bg-cyan-700`}>
              <CloudDownload className="w-3.5 h-3.5" /> {buscando ?? botaoBuscar}
            </button>
            <button type="button" onClick={baixarZip} disabled={!dados.linhas.length} title="Baixa num .zip os XMLs da lista (período escolhido)"
              className={`${BOTAO} text-stone-600 dark:text-stone-300 border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800`}>
              <FileArchive className="w-3.5 h-3.5" /> Baixar .zip ({dados.linhas.length})
            </button>
          </div>
        }
        colunas={tipo === 'nfse' ? [
          { key: 'data_documento', label: 'Emissão', alinhar: 'centro', largura: 130, render: (r) => dataHoraBr(r.data_documento) },
          { key: 'numero', label: 'Número', alinhar: 'numero', largura: 90, render: (r) => r.numero ?? '' },
          { key: 'emitente_nome', label: 'Prestador', largura: 260, render: (r) => (r.emitente_cnpj && r.emitente_cnpj === cnpjFilial ? 'Esta filial (emitida)' : r.emitente_nome) },
          { key: 'emitente_cnpj', label: 'CNPJ', largura: 150, render: (r) => docBr(r.emitente_cnpj) },
          { key: 'tomador_cnpj', label: 'Tomador', largura: 150, render: (r) => (!r.tomador_cnpj ? '' : r.tomador_cnpj === cnpjFilial ? 'Esta filial' : docBr(r.tomador_cnpj)) },
          { key: 'valor', label: 'Valor', alinhar: 'numero', largura: 110, render: (r) => (r.valor == null ? '' : moeda(r.valor)) },
          { key: 'tipo', label: 'Documento', alinhar: 'centro', largura: 100, render: (r) => <Especie t={r.tipo} dica={r.tipo_evento ? `Evento ${r.tipo_evento}` : undefined} /> },
          { key: 'entrada', label: 'Entrada', alinhar: 'numero', largura: 80, render: (r) => r.entrada ?? '' },
          { key: 'chave', label: 'Chave', largura: 370, render: (r) => <span className="font-mono">{r.chave}</span> },
        ] : tipo === 'nfe' ? [
          { key: 'data_documento', label: 'Data', alinhar: 'centro', largura: 130, render: (r) => dataHoraBr(r.data_documento) },
          { key: 'emitente_nome', label: 'Emitente', largura: 300 },
          { key: 'valor', label: 'Valor', alinhar: 'numero', largura: 110, render: (r) => (r.valor == null ? '' : moeda(r.valor)) },
          { key: 'tipo', label: 'Documento', alinhar: 'centro', largura: 120, render: (r) => <Especie t={r.tipo} dica={r.tipo === 'resNFe' ? 'Só o resumo: o XML completo vem depois da manifestação (ciência) no BM-NFe' : undefined} /> },
          { key: 'manifestado', label: 'Manifestada', alinhar: 'centro', largura: 100, render: (r) => (r.tipo === 'resNFe' ? (Number(r.manifestado) ? 'Sim' : 'Não') : '') },
          { key: 'entrada', label: 'Entrada', alinhar: 'numero', largura: 80, render: (r) => r.entrada ?? '' },
          { key: 'chave', label: 'Chave', largura: 330, render: (r) => <span className="font-mono">{r.chave}</span> },
        ] : [
          { key: 'data_documento', label: 'Emissão', alinhar: 'centro', largura: 130, render: (r) => dataHoraBr(r.data_documento) },
          { key: 'numero', label: 'Número', alinhar: 'numero', largura: 90, render: (r) => (r.numero ? `${r.numero}${r.serie ? `/${r.serie}` : ''}` : '') },
          { key: 'emitente_nome', label: 'Transportadora', largura: 260 },
          { key: 'emitente_cnpj', label: 'CNPJ', largura: 150, render: (r) => docBr(r.emitente_cnpj) },
          { key: 'tomador_cnpj', label: 'Tomador', largura: 150, render: (r) => (!r.tomador_cnpj ? '' : r.tomador_cnpj === cnpjFilial ? 'Esta filial' : docBr(r.tomador_cnpj)) },
          { key: 'valor', label: 'Valor', alinhar: 'numero', largura: 110, render: (r) => (r.valor == null ? '' : moeda(r.valor)) },
          { key: 'tipo', label: 'Documento', alinhar: 'centro', largura: 100, render: (r) => <Especie t={r.tipo} /> },
          { key: 'chave', label: 'Chave', largura: 330, render: (r) => <span className="font-mono">{r.chave}</span> },
        ]}
        acoes={(r) => (
          <>
            {tipo !== 'cte' && (r.entrada_id
              ? <BotaoAcao icone={FileSearch} titulo="Abrir entrada" descricao={`Abre a entrada ${r.entrada} desta nota`} rotulo="Entrada" onClick={() => navigate(`/entradas?abrir=${r.entrada_id}`)} />
              // NFS-e: só a recebida (a emitida pela própria filial não entra nas compras)
              : (tipo === 'nfe' ? r.tipo === 'procNFe' : r.tipo === 'NFSE' && r.emitente_cnpj !== cnpjFilial)
                ? <BotaoAcao icone={FileInput} titulo="Dar entrada" descricao="Gera a entrada da nota com este XML e abre para conferir" tom="verde" carregando={gerando === r.id} onClick={() => darEntrada(r)} />
                : <Vazio icone={FileInput} titulo="Dar entrada" />)}
            <BotaoAcao icone={Download} titulo="Baixar XML" descricao="Salva o arquivo XML no computador" onClick={() => baixarUm(r)} />
          </>
        )}
      />
      {erro && <AvisoErro mensagem={erro} onFechar={() => setErro('')} />}
      {aviso && <AvisoErro tom="alerta" mensagem={aviso} onFechar={() => setAviso('')} />}
      {ok && <AvisoErro tom="sucesso" mensagem={ok} onFechar={() => setOk('')} />}
    </div>
  );
}

const Especie: React.FC<{ t: string; dica?: string }> = ({ t, dica }) => {
  const [rotulo, cor] = especie(t);
  return <span title={dica} className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${cor}`}>{rotulo}</span>;
};
