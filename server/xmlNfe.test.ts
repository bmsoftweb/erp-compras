// Leitura do XML da NF-e do fornecedor. Rodar:  npx tsx server/xmlNfe.test.ts
import assert from 'node:assert/strict';
import { lerNfe } from './xmlNfe';

/** procNFe mínimo, com namespace: item 1 com lote, ST e pedido; item 2 sem GTIN, com IPI e desconto */
export const XML_EXEMPLO = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe42261147818597000140550010000012341000012345" versao="4.00">
<ide><cUF>42</cUF><natOp>Venda de mercadoria</natOp><mod>55</mod><serie>1</serie><nNF>1234</nNF><dhEmi>2026-11-20T10:15:00-03:00</dhEmi><tpNF>1</tpNF></ide>
<emit><CNPJ>47818597000140</CNPJ><xNome>Beta Materiais de Construcao Ltda</xNome><xFant>Beta</xFant><enderEmit><xLgr>Rua do Principe</xLgr><nro>110</nro><xBairro>Centro</xBairro><cMun>4209102</cMun><xMun>Joinville</xMun><UF>SC</UF><CEP>89201001</CEP><fone>4798105123</fone></enderEmit><IE>255123456</IE><CRT>3</CRT></emit>
<dest><CNPJ>08511951000137</CNPJ><xNome>EMPRESA DEMONSTRACAO LTDA.</xNome></dest>
<det nItem="1"><prod><cProd>000123</cProd><cEAN>07891234567895</cEAN><xProd>CERVEJA PILSEN LATA 350ML CX 12</xProd><NCM>22030000</NCM><CEST>0302100</CEST><CFOP>5405</CFOP><uCom>CX</uCom><qCom>10.0000</qCom><vUnCom>30.0000000000</vUnCom><vProd>300.00</vProd><cEANTrib>07891234567895</cEANTrib><uTrib>CX</uTrib><qTrib>10.0000</qTrib><vUnTrib>30.00</vUnTrib><vFrete>12.00</vFrete><indTot>1</indTot><xPed>1</xPed><nItemPed>1</nItemPed><rastro><nLote>L2611</nLote><qLote>10.000</qLote><dFab>2026-11-01</dFab><dVal>2027-05-01</dVal></rastro></prod>
<imposto><ICMS><ICMS10><orig>0</orig><CST>10</CST><vBC>300.00</vBC><pICMS>17.00</pICMS><vICMS>51.00</vICMS><vBCST>420.00</vBCST><pICMSST>17.00</pICMSST><vICMSST>20.40</vICMSST></ICMS10></ICMS></imposto></det>
<det nItem="2"><prod><cProd>ABC-9</cProd><cEAN>SEM GTIN</cEAN><xProd>Produto sem codigo de barras</xProd><NCM>39269090</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>3</qCom><vUnCom>5.5</vUnCom><vProd>16.50</vProd><vDesc>1.50</vDesc><indTot>1</indTot></prod>
<imposto><ICMS><ICMS00><CST>00</CST></ICMS00></ICMS><IPI><cEnq>999</cEnq><IPITrib><CST>50</CST><vIPI>0.75</vIPI></IPITrib></IPI></imposto></det>
<total><ICMSTot><vProd>316.50</vProd><vST>20.40</vST><vFrete>12.00</vFrete><vSeg>0.00</vSeg><vDesc>1.50</vDesc><vIPI>0.75</vIPI><vOutro>0.00</vOutro><vNF>348.15</vNF></ICMSTot></total>
<cobr><dup><nDup>001</nDup><dVenc>2026-12-20</dVenc><vDup>174.08</vDup></dup><dup><nDup>002</nDup><dVenc>2027-01-19</dVenc><vDup>174.07</vDup></dup></cobr>
</infNFe></NFe><protNFe versao="4.00"><infProt><chNFe>42261147818597000140550010000012341000012345</chNFe><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>`;

if (process.argv[1]?.replace(/\\/g, '/').endsWith('server/xmlNfe.test.ts')) {
  const n = lerNfe(XML_EXEMPLO);
  assert.equal(n.chave, '42261147818597000140550010000012341000012345');
  assert.equal(n.numero_nf, 1234);
  assert.equal(n.serie, '1');
  assert.equal(n.data_emissao, '2026-11-20');
  assert.equal(n.emitente.doc, '47818597000140');
  assert.equal(n.emitente.cidade_ibge, '4209102');
  assert.equal(n.destinatario_doc, '08511951000137');
  assert.equal(n.totais.valor_total, 348.15);
  assert.equal(n.itens.length, 2);
  const [a, b] = n.itens;
  assert.equal(a.codigo_fornecedor, '000123'); // zero à esquerda preservado
  assert.equal(a.gtin, '07891234567895');
  assert.equal(a.quantidade_xml, 10);
  assert.equal(a.valor_icms_st, 20.4);
  // FCP retido por ST soma no ST do item e do total
  const fcp = lerNfe(XML_EXEMPLO.replace('<vICMSST>20.40</vICMSST>', '<vICMSST>20.40</vICMSST><vFCPST>1.10</vFCPST>').replace('<vST>20.40</vST>', '<vST>20.40</vST><vFCPST>1.10</vFCPST>'));
  assert.equal(fcp.itens[0].valor_icms_st, 21.5);
  assert.equal(fcp.totais.valor_icms_st, 21.5);
  assert.equal(a.pedido_xml, '1');
  assert.equal(a.item_pedido_xml, 1);
  assert.equal(a.lote_xml, 'L2611');
  assert.equal(a.validade_xml, '2027-05-01');
  assert.equal(b.gtin, null); // "SEM GTIN"
  assert.equal(b.valor_ipi, 0.75);
  assert.equal(b.valor_desconto, 1.5);
  assert.equal(b.item, 2);
  assert.deepEqual(n.duplicatas.map((d) => [d.documento, d.vencimento, d.valor]), [['001', '2026-12-20', 174.08], ['002', '2027-01-19', 174.07]]);
  // Sem protocolo: recusa
  assert.throws(() => lerNfe(XML_EXEMPLO.replace(/<protNFe[\s\S]*<\/protNFe>/, '')), /protocolo/);
  assert.throws(() => lerNfe('<html></html>'), /NF-e/);
  console.log('xmlNfe: ok');
}
