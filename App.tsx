import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Login from './app/page';
import { LayoutApp } from '@/components/LayoutApp';
import Condicoes from './app/condicoes/page';
import Configuracoes from './app/configuracoes/page';
import ProdutosFornecedores from './app/produtos-fornecedores/page';
import Pedidos from './app/pedidos/page';
import Entradas from './app/entradas/page';
import ImprimirPedido from './app/pedidos/ImprimirPedido';

/** Uma rota por tela; a impressão do pedido fica fora da casca (sem menu) */
export const App: React.FC = () => (
  <Routes>
    <Route path="/" element={<Login />} />
    <Route path="/imprimir-pedido/:id" element={<ImprimirPedido />} />
    <Route element={<LayoutApp />}>
      <Route path="/pedidos" element={<Pedidos />} />
      <Route path="/entradas" element={<Entradas />} />
      <Route path="/produtos-fornecedores" element={<ProdutosFornecedores />} />
      <Route path="/condicoes" element={<Condicoes />} />
      <Route path="/configuracoes" element={<Configuracoes />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);
