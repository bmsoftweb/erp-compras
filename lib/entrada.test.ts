// Conversão, custo e divergências da entrada de nota. Rodar:  npx tsx lib/entrada.test.ts
import assert from 'node:assert/strict';
import { avaliarItem, chaveNfeValida, custoUnitario, dentroTolerancia, medioEntrada, medioEstorno, quantidadeEstoque, valorEstoque, valorProduto } from './entrada';

// Conversão: 10 CX de 12 = 120 UN; 2,5 FD de 24 = 60; fator 1 não muda; 3 × 0,3333 com 4 casas
assert.equal(quantidadeEstoque(10, 12), 120);
assert.equal(quantidadeEstoque('2.5', '24.0000'), 60);
assert.equal(quantidadeEstoque(7, 1), 7);
assert.equal(quantidadeEstoque(3, 0.3333), 0.9999);

// Custo: 300,00 − 0 + frete 12,00 + ST 20,40 = 332,40 ÷ 120 UN = 2,77 por lata
const item1 = { valor_produto: 300, valor_frete: 12, valor_icms_st: 20.4 };
assert.equal(valorEstoque(item1), 332.4);
assert.equal(custoUnitario(item1, 120), 2.77);
// 16,50 − 1,50 + IPI 0,75 = 15,75 ÷ 3 = 5,25; seguro e outras também somam
assert.equal(custoUnitario({ valor_produto: '16.50', valor_desconto: '1.50', valor_ipi: '0.75' }, 3), 5.25);
assert.equal(valorEstoque({ valor_produto: 10, valor_seguro: 0.1, valor_outras: 0.2 }), 10.3);
// Dízima fica com 6 casas; quantidade zero não divide
assert.equal(custoUnitario({ valor_produto: 10 }, 3), 3.333333);
assert.equal(custoUnitario({ valor_produto: 10 }, 0), 0);

// Tolerância: 5% de 100 aceita 105 e 95, não 105,01
assert.equal(dentroTolerancia(100, 105, 5), true);
assert.equal(dentroTolerancia(100, 95, 5), true);
assert.equal(dentroTolerancia(100, 105.01, 5), false);
assert.equal(dentroTolerancia(10, 10, 0), true);
assert.equal(dentroTolerancia(10, 10.0001, 0), false);

const regras = { tolerancia_preco_pct: 2, tolerancia_quantidade_pct: 10, permite_entrada_sem_pedido: 1 };
// Pedido de 10 CX (fator 12) a 30,00, saldo 10: nota com 120 UN por 300,00 bate certinho
const pedido = { saldo: 10, fator: 12, preco: 30 };
let r = avaliarItem({ produto: true, qtdEstoque: 120, valorLiquido: 300, pedido, regras });
assert.deepEqual([r.divergencia, r.avisos, r.quantidadePedido], [[], [], 10]);
// 11 CX: 10% acima do saldo = dentro da tolerância (aviso); 12 CX = fora (divergência)
r = avaliarItem({ produto: true, qtdEstoque: 132, valorLiquido: 330, pedido, regras });
assert.deepEqual(r.divergencia, []);
assert.equal(r.avisos.length, 1);
r = avaliarItem({ produto: true, qtdEstoque: 144, valorLiquido: 360, pedido, regras });
assert.deepEqual(r.divergencia, ['quantidade']);
// Preço 30,60 (2%) é aviso; 30,61 é divergência; mais barato além da tolerância também diverge
r = avaliarItem({ produto: true, qtdEstoque: 120, valorLiquido: 306, pedido, regras });
assert.deepEqual([r.divergencia, r.avisos.length], [[], 1]);
r = avaliarItem({ produto: true, qtdEstoque: 120, valorLiquido: 306.1, pedido, regras });
assert.deepEqual(r.divergencia, ['preco']);
r = avaliarItem({ produto: true, qtdEstoque: 120, valorLiquido: 250, pedido, regras });
assert.deepEqual(r.divergencia, ['preco']);
// Saldo já recebido (0): qualquer quantidade diverge
r = avaliarItem({ produto: true, qtdEstoque: 12, valorLiquido: 30, pedido: { ...pedido, saldo: 0 }, regras });
assert.deepEqual(r.divergencia, ['quantidade']);
// Sem pedido: só diverge se a filial não permite; sem produto sempre diverge
r = avaliarItem({ produto: true, qtdEstoque: 1, valorLiquido: 1, pedido: null, regras });
assert.deepEqual([r.divergencia, r.quantidadePedido], [[], null]);
r = avaliarItem({ produto: false, qtdEstoque: 1, valorLiquido: 1, pedido: null, regras: { ...regras, permite_entrada_sem_pedido: 0 } });
assert.deepEqual(r.divergencia, ['produto', 'sem_pedido']);

// Custo médio: primeira entrada (sem saldo) fica com o custo da nota
assert.deepEqual(medioEntrada(0, 0, 120, 2.77), { custo_medio: 2.77, estoque_valor: 332.4 });
// Com saldo: 100 a 2,50 (250,00) + 120 a 2,77 (332,40) = 582,40 ÷ 220 = 2,647273
let m = medioEntrada(100, 2.5, 120, 2.77);
assert.deepEqual(m, { custo_medio: 2.647273, estoque_valor: 582.4 });
// Saldo negativo (vendeu sem estoque): recomeça do custo da nota; -10 + 120 = 110 × 2,77
assert.deepEqual(medioEntrada(-10, 2.5, 120, 2.77), { custo_medio: 2.77, estoque_valor: 304.7 });
// Estorno da entrada acima: volta para ~2,50 nos 100 que ficaram
m = medioEstorno(220, m.custo_medio, 120, 2.77);
assert.ok(Math.abs(m.custo_medio - 2.5) < 1e-5 && m.estoque_valor === 250);
// Estorno que zera o saldo mantém o médio; o que deixa negativo também (o estoque já saiu)
assert.deepEqual(medioEstorno(120, 2.77, 120, 2.77), { custo_medio: 2.77, estoque_valor: 0 });
assert.deepEqual(medioEstorno(20, 2.77, 120, 2.77), { custo_medio: 2.77, estoque_valor: -277 });
// Vendido abaixo do médio: o valor que sobra não fecha, mantém o médio
assert.equal(medioEstorno(30, 2, 20, 5).custo_medio, 2);

// Nota digitada: 3 × 10,333 = 30,999 → 31,00; 2,5 × 4,10 = 10,25
assert.equal(valorProduto(3, 10.333), 31);
assert.equal(valorProduto(2.5, 4.1), 10.25);
// Chave de acesso: DV certo, DV errado, modelo 65 e tamanho errado
const chave = '3526110000000000000155001000000123100000000';
const dv = [...Array(10).keys()].find((d) => chaveNfeValida(chave + d))!;
assert.ok(chaveNfeValida(chave + dv));
assert.ok(!chaveNfeValida(chave + ((dv + 1) % 10)));
assert.ok(!chaveNfeValida(chave.slice(0, 20) + '65' + chave.slice(22) + dv));
assert.ok(!chaveNfeValida('123'));
// DV calculado à mão: só o "55" (pesos 8 e 7) → 5×8 + 5×7 = 75; 75 mod 11 = 9; 11 − 9 = 2
assert.ok(chaveNfeValida('0'.repeat(20) + '55' + '0'.repeat(21) + '2'));
assert.ok(!chaveNfeValida('0'.repeat(20) + '55' + '0'.repeat(21) + '3'));

console.log('entrada: ok');
