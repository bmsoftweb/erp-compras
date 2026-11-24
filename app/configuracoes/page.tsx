import React, { useCallback, useEffect, useState } from 'react';
import { useRefreshDaTela } from '@/components/LayoutApp';
import { FormCrm, Campo, INPUT_CLASS } from '@/components/FormCrm';
import { AvisoErro } from '@/components/AvisoErro';
import { NumberField } from '@/components/NumberField';
import { Toggle } from '@/components/Toggle';
import { api } from '@/lib/api';

interface Config {
  tolerancia_preco_pct: number | string;
  tolerancia_quantidade_pct: number | string;
  permite_entrada_sem_pedido: number | boolean;
  localizacao_padrao_id: number | null;
  condicao_padrao_id: number | null;
  email_copia: string | null;
}

interface Dados {
  config: Config;
  localizacoes: { id: number; codigo: string; descricao: string | null }[];
  condicoes: { id: number; nome: string }[];
}

/** Configuração de compras da filial (com_config): formulário único, sem lista */
export default function ConfiguracoesPage() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [form, setForm] = useState<Config | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');

  const carregar = useCallback(async () => {
    try {
      const d = await api<Dados>('/api/config');
      setDados(d);
      setForm({ ...d.config });
    } catch (e: any) {
      setErro(e.message);
    }
  }, []);
  useEffect(() => void carregar(), [carregar]);
  useRefreshDaTela(carregar);

  const muda = (campo: keyof Config, valor: unknown) => setForm((f) => (f ? { ...f, [campo]: valor } : f));

  const salvar = async () => {
    if (!form) return;
    setSalvando(true);
    setErro('');
    try {
      await api('/api/config', 'PUT', form);
      setOk('Configurações salvas.');
      await carregar();
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  };

  if (!form || !dados) return erro ? <AvisoErro mensagem={erro} onFechar={() => setErro('')} /> : null;

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      <FormCrm
        id="configuracoes"
        onSubmit={(e) => (e.preventDefault(), salvar())}
        onCancel={() => setForm({ ...dados.config })}
        saving={salvando}
        erro={erro}
        onFecharErro={() => setErro('')}
        rodape="Vale para a filial em que você entrou"
      >
        <Campo rotulo="Tolerância de preço (%)" dica="Diferença aceita entre o preço da nota e o do pedido; acima dela, a entrada pede liberação">
          <NumberField value={form.tolerancia_preco_pct} scale={2} onChange={(v) => muda('tolerancia_preco_pct', v)} className={INPUT_CLASS} />
        </Campo>
        <Campo rotulo="Tolerância de quantidade (%)" dica="Quanto a nota pode passar do saldo do pedido sem pedir liberação">
          <NumberField value={form.tolerancia_quantidade_pct} scale={2} onChange={(v) => muda('tolerancia_quantidade_pct', v)} className={INPUT_CLASS} />
        </Campo>
        <Campo rotulo="Entrada sem pedido" dica="Desligado: item sem pedido só entra com liberação de um administrador">
          <Toggle checked={!!Number(form.permite_entrada_sem_pedido)} onChange={(v) => muda('permite_entrada_sem_pedido', v)} />
        </Campo>
        <Campo rotulo="Localização padrão" dica="Destino das entradas quando a nota não escolhe outro">
          <select value={form.localizacao_padrao_id ?? ''} onChange={(e) => muda('localizacao_padrao_id', Number(e.target.value) || null)} className={INPUT_CLASS}>
            <option value="">— escolher em cada entrada —</option>
            {dados.localizacoes.map((l) => <option key={l.id} value={l.id}>{l.descricao ? `${l.codigo} — ${l.descricao}` : l.codigo}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Condição padrão" dica="Sugerida no pedido novo">
          <select value={form.condicao_padrao_id ?? ''} onChange={(e) => muda('condicao_padrao_id', Number(e.target.value) || null)} className={INPUT_CLASS}>
            <option value="">— nenhuma —</option>
            {dados.condicoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="E-mail de cópia" span={2} dica="Recebe cópia dos pedidos enviados por e-mail (vários separados por vírgula)">
          <input maxLength={160} value={form.email_copia ?? ''} onFocus={(e) => e.target.select()} onChange={(e) => muda('email_copia', e.target.value)} className={INPUT_CLASS} />
        </Campo>
      </FormCrm>
      {ok && <AvisoErro tom="sucesso" mensagem={ok} onFechar={() => setOk('')} />}
    </div>
  );
}
