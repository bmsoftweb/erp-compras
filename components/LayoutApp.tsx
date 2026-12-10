import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Sidebar from '@/components/Sidebar';
import { TelaHeader } from '@/components/TelaHeader';
import { RodapeSistema } from '@/components/RodapeSistema';

/**
 * Casca das telas logadas, como no Romaneio e no crmWeb: menu, cabeçalho e barra de status ficam aqui, uma vez só,
 * e não são refeitos ao trocar de opção. Cada tela desenha apenas o conteúdo; o título vem da rota.
 */

const TELAS: Record<string, { titulo: string; subtitulo: string; semCabecalho?: boolean }> = {
  '/cotacoes': { titulo: 'Cotações', subtitulo: 'Preços pedidos a vários fornecedores; o vencedor de cada item vira pedido' },
  '/pedidos': { titulo: 'Pedidos de compra', subtitulo: 'Pedidos ao fornecedor; o número vai no xPed da nota' },
  '/entradas': { titulo: 'Entradas de nota', subtitulo: 'Notas do fornecedor: conferência, vínculo com o pedido e lançamento no estoque' },
  '/xmls': { titulo: 'Baixar XMLs', subtitulo: 'NF-e e CT-e da SEFAZ e NFS-e do ADN em que a filial aparece' },
  '/fornecedores': { titulo: 'Fornecedores', subtitulo: 'Cadastro de pessoas do grupo (o mesmo do BM-Vendas e do CRM), aberto nos fornecedores' },
  '/produtos-fornecedores': { titulo: 'Produtos × fornecedores', subtitulo: 'Código do fornecedor, embalagem de compra e último preço' },
  '/condicoes': { titulo: 'Condições de pagamento', subtitulo: 'Prazos combinados com os fornecedores' },
  '/configuracoes': { titulo: 'Configurações', subtitulo: 'Tolerâncias, entrada sem pedido e padrões da filial' },
};

/** O botão de recarregar do cabeçalho chama o que a tela ativa registrou */
const RefreshCtx = createContext<{ registrar: (fn: (() => void) | null) => void }>({ registrar: () => {} });

/** A tela registra como se recarrega (o botão só aparece nas que registram) */
export function useRefreshDaTela(fn: () => void) {
  const { registrar } = useContext(RefreshCtx);
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    registrar(() => ref.current());
    return () => registrar(null);
  }, [registrar]);
}

export const LayoutApp: React.FC = () => {
  const { pathname } = useLocation();
  const [empresa, setEmpresa] = useState<string | undefined>();
  const [nome, setNome] = useState('');
  const [opcoes, setOpcoes] = useState<string[] | null>(null); // opções do menu liberadas pelo perfil (null = todas)
  const [refresh, setRefresh] = useState<(() => void) | null>(null);
  const registrar = useCallback((fn: (() => void) | null) => setRefresh(() => fn), []);

  useEffect(() => {
    fetch('/api/user')
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => {
        if (!u) return;
        setNome(u.userName || '');
        setEmpresa(u.empresaNome);
        setOpcoes(u.opcoes ?? null);
      })
      .catch(() => {});
  }, []);

  const tela = TELAS[pathname] ?? { titulo: '', subtitulo: '' };
  // Opção do menu fora do perfil (endereço direto): vai para a primeira liberada; nenhuma = aviso no lugar da tela
  const raiz = '/' + pathname.split('/')[1];
  const primeira = opcoes ? Object.keys(TELAS).find((k) => opcoes.includes(k)) : undefined;
  if (opcoes && raiz in TELAS && !opcoes.includes(raiz) && primeira) return <Navigate to={primeira} replace />;
  const semOpcao = !!opcoes && !primeira;
  return (
    <RefreshCtx.Provider value={{ registrar }}>
      <div className="min-h-screen bg-elegant-bg font-sans text-elegant-text">
        <Sidebar userName={nome || 'Admin'} opcoes={opcoes} />
        <div className="lg:ml-[var(--larg-menu)] h-screen flex flex-col min-w-0 overflow-hidden">
          {!tela.semCabecalho && <TelaHeader titulo={tela.titulo} subtitulo={tela.subtitulo} empresaNome={empresa} onRefresh={refresh ?? undefined} />}
          <div className="flex-1 min-h-0 flex flex-col">
            {semOpcao ? <div className="p-8 text-sm text-stone-500">Nenhuma opção deste módulo liberada para o seu perfil.</div> : <Outlet />}
          </div>
          <RodapeSistema />
        </div>
      </div>
    </RefreshCtx.Provider>
  );
};
