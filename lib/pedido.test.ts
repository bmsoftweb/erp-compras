// Saldo e situação do pedido de compra. Rodar:  npx tsx lib/pedido.test.ts
import assert from 'node:assert/strict';
import { saldoItem, situacaoPedido } from './pedido';

// Saldo: 10 CX pedidas, 3,5 recebidas → 6,5; recebido a mais não fica negativo; sem entrada = tudo
assert.equal(saldoItem({ quantidade: 10, recebido: 3.5 }), 6.5);
assert.equal(saldoItem({ quantidade: '10.0000', recebido: '10.2000' }), 0);
assert.equal(saldoItem({ quantidade: 2, recebido: null }), 2);
assert.equal(saldoItem({ quantidade: 0.3, recebido: 0.1 }), 0.2); // sem erro de ponto flutuante

const itens = (...r: number[]) => r.map((recebido, k) => ({ quantidade: 10 + k, recebido }));
// Nada recebido: volta a aprovado ou enviado (estorno da única entrada)
assert.equal(situacaoPedido('parcial', false, itens(0, 0)), 'aprovado');
assert.equal(situacaoPedido('parcial', true, itens(0, 0)), 'enviado');
assert.equal(situacaoPedido('enviado', true, itens(0, 0)), 'enviado');
// Parte recebida (um item com saldo) = parcial; tudo = recebido; um item a mais e outro faltando = parcial
assert.equal(situacaoPedido('enviado', true, itens(10, 0)), 'parcial');
assert.equal(situacaoPedido('aprovado', false, itens(10, 11)), 'recebido');
assert.equal(situacaoPedido('aprovado', false, itens(12, 5)), 'parcial');
// Recebido e estornado em parte volta a parcial
assert.equal(situacaoPedido('recebido', true, itens(4, 11)), 'parcial');
// Rascunho, encerrado e cancelado não mudam por entrada
assert.equal(situacaoPedido('encerrado', true, itens(10, 11)), 'encerrado');
assert.equal(situacaoPedido('cancelado', false, itens(0, 0)), 'cancelado');
assert.equal(situacaoPedido('rascunho', false, itens(0, 0)), 'rascunho');

console.log('pedido: ok');
