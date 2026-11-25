import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Login from './app/page';
import { LayoutApp } from '@/components/LayoutApp';
import Condicoes from './app/condicoes/page';
import Configuracoes from './app/configuracoes/page';
import ProdutosFornecedores from './app/produtos-fornecedores/page';
import Pedidos from './app/pedidos/page';
import Entradas from './app/entradas/page';
import Xmls from './app/xmls/page';
import Fornecedores from './app/fornecedores/page';
import ImprimirPedido from './app/pedidos/ImprimirPedido';
import Cotacoes from './app/cotacoes/page';
import ResponderCotacao from './app/cotacoes/ResponderCotacao';

/** Uma rota por tela; a impressão do pedido e a resposta pública da cotação ficam fora da casca (sem menu) */
export const App: React.FC = () => (
  <Routes>
    <Route path="/" element={<Login />} />
    <Route path="/imprimir-pedido/:id" element={<ImprimirPedido />} />
    <Route path="/cotacao/:token" element={<ResponderCotacao />} />
    <Route element={<LayoutApp />}>
      <Route path="/cotacoes" element={<Cotacoes />} />
      <Route path="/pedidos" element={<Pedidos />} />
      <Route path="/entradas" element={<Entradas />} />
      <Route path="/xmls" element={<Xmls />} />
      <Route path="/fornecedores" element={<Fornecedores />} />
      <Route path="/produtos-fornecedores" element={<ProdutosFornecedores />} />
      <Route path="/condicoes" element={<Condicoes />} />
      <Route path="/configuracoes" element={<Configuracoes />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);
