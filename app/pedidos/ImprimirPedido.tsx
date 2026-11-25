import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { api, dataBr, docBr, foneBr, moeda, qtd } from '@/lib/api';

/**
 * Impressão do pedido de compra (modelo do ImprimirDav do erp-vendas): A4 pelo navegador (Ctrl+P / botão Imprimir,
 * que também salva em PDF), sem o menu do app. O número sai grande; o pedido de informá-lo no xPed da NF-e vai no rodapé.
 */
const FRETE: Record<number, string> = { 9: 'Sem frete', 0: 'Por conta do remetente (CIF)', 1: 'Por conta do destinatário (FOB)', 2: 'Por conta de terceiros', 3: 'Próprio do remetente', 4: 'Próprio do destinatário' };
const cepBr = (v: unknown) => String(v ?? '').replace(/\D/g, '').replace(/^(\d{5})(\d{3})$/, '$1-$2');
const linha = (partes: unknown[]) => partes.map((p) => String(p ?? '').trim()).filter(Boolean).join(', ');

export default function ImprimirPedido() {
  const { id } = useParams();
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    api(`/api/pedidos/${id}/impressao`).then(setD, (e) => setErro(e.message));
  }, [id]);
  useEffect(() => {
    if (d) document.title = `Pedido de compra ${d.numero}`;
  }, [d]);

  if (erro) return <p className="p-8 text-sm text-rose-700">{erro}</p>;
  if (!d) return <p className="p-8 text-sm text-stone-500">Carregando…</p>;

  const desconto = Number(d.valor_desconto) > 0;
  const aviso = d.status === 'rascunho' ? 'RASCUNHO: ainda não aprovado' : d.status === 'cancelado' ? 'PEDIDO CANCELADO' : '';

  return (
    <div className="min-h-screen bg-stone-200 print:bg-white text-black">
      <style>{'@page { size: A4 portrait; margin: 12mm } @media print { html, body { background: #fff !important } }'}</style>

      <div className="print:hidden sticky top-0 z-10 flex items-center justify-center gap-6 bg-white border-b border-stone-300 px-4 py-2 text-sm">
        <button type="button" onClick={() => window.print()} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-1.5 font-semibold text-white hover:bg-blue-700 cursor-pointer">
          <Printer className="w-4 h-4" /> Imprimir / salvar PDF
        </button>
      </div>

      <div className="mx-auto my-6 print:my-0 w-[210mm] max-w-full print:w-full bg-white p-[12mm] print:p-0 shadow print:shadow-none text-[11px] leading-snug">
        {/* Comprador (filial) e número em destaque */}
        <div className="flex justify-between gap-6 pb-2 border-b-2 border-black">
          <div>
            <h1 className="text-xl font-bold tracking-wide">PEDIDO DE COMPRA</h1>
            <p className="mt-1 text-sm font-bold">{d.emit_razao}</p>
            <p>CNPJ: {docBr(d.emit_cnpj)}{d.emit_ie ? `   IE: ${d.emit_ie}` : ''}</p>
            <p>{linha([`${d.emit_logradouro ?? ''} ${d.emit_numero ?? ''}`, d.emit_bairro, d.emit_cidade && `${d.emit_cidade}/${d.emit_uf}`, d.emit_cep && `CEP ${cepBr(d.emit_cep)}`])}</p>
            <p>{linha([d.emit_fone && `Fone: ${foneBr(d.emit_fone)}`, d.emit_email])}</p>
          </div>
          <div className="text-right shrink-0">
            <p>Nº do pedido</p>
            <p className="text-4xl font-bold font-mono leading-none my-1">{d.numero}</p>
            <p>Emissão: {dataBr(d.data_emissao)}</p>
            {d.previsao_entrega && <p className="font-bold">Entrega prevista: {dataBr(d.previsao_entrega)}</p>}
          </div>
        </div>

        {aviso && <p className="my-2 text-center text-base font-bold">{aviso}</p>}

        {/* Fornecedor */}
        <div className="py-2 border-b border-black">
          <p className="font-bold">FORNECEDOR</p>
          <p>{d.fornecedor}{d.cpf_cnpj ? ` - ${String(d.cpf_cnpj).length === 11 ? 'CPF' : 'CNPJ'}: ${docBr(d.cpf_cnpj)}` : ''}{d.ie ? `   IE: ${d.ie}` : ''}</p>
          <p>{linha([`${d.logradouro ?? ''} ${d.end_numero ?? ''}`, d.complemento, d.bairro, d.cidade_nome && `${d.cidade_nome}/${d.cidade_uf}`, d.cep && `CEP ${cepBr(d.cep)}`])}</p>
          <p>{linha([d.fone_principal && `Fone: ${foneBr(d.fone_principal)}`, d.email])}</p>
          {d.comprador && <p className="mt-1">Comprador: {linha([d.comprador, d.comprador_email])}</p>}
        </div>

        <table className="w-full mt-2 border-collapse">
          <thead>
            <tr className="border-b border-black text-left">
              <th className="py-1 pr-2 w-10">Item</th>
              <th className="py-1 pr-2 w-24">Seu código</th>
              <th className="py-1 pr-2">Descrição</th>
              <th className="py-1 pr-2 text-right w-16">Qtd</th>
              <th className="py-1 pr-2 w-16">Un</th>
              <th className="py-1 pr-2 text-right w-20">Vl. unit.</th>
              {desconto && <th className="py-1 pr-2 text-right w-20">Desconto</th>}
              <th className="py-1 text-right w-24">Total</th>
            </tr>
          </thead>
          <tbody>
            {d.itens.map((i: any) => (
              <tr key={i.item} className="border-b border-stone-300 align-top">
                <td className="py-1 pr-2 font-bold">{i.item}</td>
                <td className="py-1 pr-2 font-mono">{i.codigo_fornecedor}</td>
                <td className="py-1 pr-2">{i.descricao}</td>
                <td className="py-1 pr-2 text-right">{qtd(i.quantidade)}</td>
                <td className="py-1 pr-2">{i.unidade}{Number(i.fator) !== 1 ? ` (${qtd(i.fator)})` : ''}</td>
                <td className="py-1 pr-2 text-right">{Number(i.preco_unitario).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</td>
                {desconto && <td className="py-1 pr-2 text-right">{Number(i.valor_desconto) ? moeda(i.valor_desconto) : ''}</td>}
                <td className="py-1 text-right">{moeda(i.valor_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-end mt-2">
          <table className="w-64">
            <tbody>
              <tr><td className="py-0.5">Produtos</td><td className="text-right">{moeda(d.valor_produtos)}</td></tr>
              {desconto && <tr><td className="py-0.5">Desconto</td><td className="text-right">-{moeda(d.valor_desconto)}</td></tr>}
              {Number(d.valor_frete) > 0 && <tr><td className="py-0.5">Frete</td><td className="text-right">{moeda(d.valor_frete)}</td></tr>}
              {Number(d.valor_outras) > 0 && <tr><td className="py-0.5">Outras despesas</td><td className="text-right">{moeda(d.valor_outras)}</td></tr>}
              <tr className="border-t border-black font-bold text-sm"><td className="py-1">TOTAL</td><td className="text-right">{moeda(d.valor_total)}</td></tr>
            </tbody>
          </table>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-4">
          <div>
            <p className="font-bold">CONDIÇÃO DE PAGAMENTO</p>
            <p>{d.condicao ?? '—'}</p>
            {d.parcelas.length > 0 && <p>{d.parcelas.map((p: any) => `${p.numero}ª ${dataBr(p.vencimento)} ${p.forma_pagamento} ${moeda(p.valor)}`).join('   ·   ')}</p>}
          </div>
          <div>
            <p className="font-bold">TRANSPORTE</p>
            <p>{FRETE[d.modalidade_frete] ?? ''}{d.transportadora ? ` · ${d.transportadora}` : ''}</p>
          </div>
        </div>
        {d.observacoes_fornecedor && (
          <div className="mt-3">
            <p className="font-bold">OBSERVAÇÕES</p>
            <p className="whitespace-pre-line">{d.observacoes_fornecedor}</p>
          </div>
        )}

        {/* Rodapé */}
        <div className="mt-4 border-2 border-black px-3 py-2 text-center font-bold">
          Informe o número {d.numero} no campo xPed (pedido de compra) da NF-e e o número de cada item acima no nItemPed.
        </div>
      </div>
    </div>
  );
}
