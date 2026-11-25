import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { ListaCrm } from '@/components/ListaCrm';
import { FormCrm, Campo, INPUT_CLASS } from '@/components/FormCrm';
import { BotaoAcao, Vazio } from '@/components/MenuAcoes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AvisoErro } from '@/components/AvisoErro';
import { Toggle } from '@/components/Toggle';
import { api } from '@/lib/api';
import { FORMAS_PAGAMENTO, prazosDe } from '@/lib/parcelas';

interface Condicao {
  id?: number;
  nome: string;
  prazos: string;
  forma_pagamento: string;
  ativo: number | boolean;
}

const NOVO: Condicao = { nome: '', prazos: '', forma_pagamento: 'Boleto', ativo: true };

/** "28,56,84" → "28/56/84 dias"; "0" → "À vista" */
const descreverPrazos = (p: string) => {
  const dias = prazosDe(p);
  return dias.length === 1 && dias[0] === 0 ? 'À vista' : `${dias.join('/')} dias`;
};

export default function CondicoesPage() {
  const [linhas, setLinhas] = useState<Condicao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [form, setForm] = useState<Condicao | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState('');
  const [erro, setErro] = useState('');
  const [excluir, setExcluir] = useState<Condicao | null>(null);

  const carregar = useCallback(async () => {
    try {
      setLinhas(await api<Condicao[]>('/api/condicoes'));
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);
  useEffect(() => void carregar(), [carregar]);
  useRefreshDaTela(carregar);

  const muda = (campo: keyof Condicao, valor: unknown) => setForm((f) => (f ? { ...f, [campo]: valor } : f));
  const abrir = (c: Condicao) => (setErroForm(''), setForm({ ...c }));

  const salvar = async () => {
    if (!form) return;
    setSalvando(true);
    setErroForm('');
    try {
      await api(form.id ? `/api/condicoes/${form.id}` : '/api/condicoes', form.id ? 'PATCH' : 'POST', form);
      setForm(null);
      await carregar();
    } catch (e: any) {
      setErroForm(e.message);
    } finally {
      setSalvando(false);
    }
  };

  const confirmarExcluir = async () => {
    await api(`/api/condicoes/${excluir!.id}`, 'DELETE');
    setExcluir(null);
    await carregar();
  };

  const sel = (e: React.FocusEvent<HTMLInputElement>) => e.target.select();

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      {form ? (
        <FormCrm
          id="condicoes"
          onSubmit={(e) => (e.preventDefault(), salvar())}
          onCancel={() => setForm(null)}
          saving={salvando}
          erro={erroForm}
          onFecharErro={() => setErroForm('')}
          rodape={form.id ? `Condição #${form.id}` : 'Inclusão'}
        >
          <Campo rotulo="Nome" span={2}>
            <input autoFocus required maxLength={100} value={form.nome} onFocus={sel} onChange={(e) => muda('nome', e.target.value)} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Prazos (dias)" dica={`Separados por vírgula, ex.: 28,56,84. Vazio ou 0 = à vista. ${descreverPrazos(form.prazos)}`}>
            <input inputMode="numeric" maxLength={100} value={form.prazos} onFocus={sel} onChange={(e) => muda('prazos', e.target.value.replace(/[^\d,]/g, ''))} className={INPUT_CLASS} />
          </Campo>
          <Campo rotulo="Forma de pagamento">
            <select required value={form.forma_pagamento} onChange={(e) => muda('forma_pagamento', e.target.value)} className={INPUT_CLASS}>
              {FORMAS_PAGAMENTO.map((f) => <option key={f}>{f}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Ativo">
            <Toggle checked={!!Number(form.ativo)} onChange={(v) => muda('ativo', v)} />
          </Campo>
        </FormCrm>
      ) : (
        <ListaCrm
          className="flex-1"
          id="condicoes"
          linhas={linhas}
          carregando={carregando}
          chave={(r) => r.id!}
          onNovo={() => abrir({ ...NOVO })}
          onEditar={abrir}
          vazio="Nenhuma condição de pagamento cadastrada."
          colunas={[
            { key: 'nome', label: 'Nome', largura: 260 },
            { key: 'prazos', label: 'Prazos', largura: 160, render: (r) => descreverPrazos(r.prazos) },
            { key: 'parcelas', label: 'Parcelas', alinhar: 'numero', largura: 80, render: (r) => prazosDe(r.prazos).length },
            { key: 'forma_pagamento', label: 'Forma', largura: 150 },
            { key: 'ativo', label: 'Ativo', alinhar: 'centro', largura: 70, render: (r) => (Number(r.ativo) ? 'Sim' : 'Não') },
          ]}
          acoes={(r) => (
            <>
              <BotaoAcao icone={Pencil} titulo="Editar" descricao="Abre a condição para edição" onClick={() => abrir(r)} />
              {Number(r.ativo) ? <BotaoAcao icone={Trash2} titulo="Excluir" descricao="Inativa a condição (pede confirmação)" tom="perigo" onClick={() => setExcluir(r)} /> : <Vazio icone={Trash2} titulo="Excluir" />}
            </>
          )}
        />
      )}
      {excluir && (
        <ConfirmDialog
          titulo="Excluir condição"
          mensagem={`Excluir a condição “${excluir.nome}”? Ela fica inativa: some da escolha nos pedidos novos, e os pedidos que já a usam continuam com ela.`}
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
