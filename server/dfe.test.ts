// Teste sem rede da leitura da distribuição DF-e e do .zip: npx tsx server/dfe.test.ts
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { interpretarResposta, linhaCte, linhaNfe } from './dfe.js';
import { zipar } from './zip.js';

const doc = (nsu: string, schema: string, xml: string) =>
  `<docZip NSU="${nsu}" schema="${schema}">${zlib.gzipSync(Buffer.from(xml)).toString('base64')}</docZip>`;
const resposta = (el: string, ret: string) =>
  `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><${el}Response><${el}Result>${ret}</${el}Result></${el}Response></soap:Body></soap:Envelope>`;

// NF-e: lote com um resumo e uma nota completa
const chave = '42261147818597000140550010000012341000012345';
const nfe = interpretarResposta('nfe', resposta('nfeDistDFeInteresse',
  `<retDistDFeInt><cStat>138</cStat><xMotivo>Documento localizado</xMotivo><ultNSU>000000000000012</ultNSU><maxNSU>000000000000020</maxNSU><loteDistDFeInt>` +
  doc('000000000000011', 'resNFe_v1.01.xsd', `<resNFe><chNFe>${chave}</chNFe><xNome>BETA LTDA</xNome><dhEmi>2026-11-20T10:30:00-03:00</dhEmi><vNF>150.40</vNF></resNFe>`) +
  doc('000000000000012', 'procNFe_v4.00.xsd', `<nfeProc><NFe><infNFe Id="NFe${chave}"><ide><dhEmi>2026-11-20T10:30:00-03:00</dhEmi></ide><emit><xNome>BETA LTDA</xNome></emit><total><ICMSTot><vNF>150.40</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`) +
  '</loteDistDFeInt></retDistDFeInt>'), '000000000000010');
assert.equal(nfe.cStat, '138');
assert.equal(nfe.ultNSU, '000000000000012');
assert.equal(nfe.docs.length, 2);
const [res, proc] = nfe.docs.map(linhaNfe);
assert.deepEqual([res.tipo, res.chave, res.valor, res.data_documento], ['resNFe', chave, 150.4, '2026-11-20 10:30:00']);
assert.deepEqual([proc.tipo, proc.chave, proc.emitente_nome], ['procNFe', chave, 'BETA LTDA']);

// Nada novo: sem docZip
const vazio = interpretarResposta('nfe', resposta('nfeDistDFeInteresse', '<retDistDFeInt><cStat>137</cStat><xMotivo>Nenhum documento</xMotivo><ultNSU>000000000000020</ultNSU><maxNSU>000000000000020</maxNSU></retDistDFeInt>'), '20');
assert.deepEqual([vazio.cStat, vazio.docs.length], ['137', 0]);

// CT-e: tomador pelo toma3 (3 = destinatário) e pelo toma4
const cte = (toma: string) => `<cteProc><CTe><infCte Id="CTe42261100000000000191570010000000771000000770"><ide><serie>1</serie><nCT>77</nCT><dhEmi>2026-11-21T08:00:00-03:00</dhEmi>${toma}</ide>` +
  '<emit><CNPJ>00000000000191</CNPJ><xNome>TRANSP X</xNome></emit><rem><CNPJ>11111111000111</CNPJ></rem><dest><CNPJ>47818597000140</CNPJ></dest>' +
  '<vPrest><vTPrest>320.50</vTPrest></vPrest></infCte></CTe></cteProc>';
const c3 = linhaCte({ nsu: '1', schema: 'procCTe_v4.00.xsd', xml: cte('<toma3><toma>3</toma></toma3>') });
assert.deepEqual([c3.tipo, c3.numero, c3.serie, c3.emitente_cnpj, c3.tomador_cnpj, c3.valor], ['procCTe', 77, '1', '00000000000191', '47818597000140', 320.5]);
const c4 = linhaCte({ nsu: '2', schema: 'procCTe_v4.00.xsd', xml: cte('<toma4><toma>4</toma><CNPJ>22222222000122</CNPJ></toma4>') });
assert.equal(c4.tomador_cnpj, '22222222000122');
assert.equal(c3.chave, '42261100000000000191570010000000771000000770');

// .zip: estrutura mínima (assinaturas e quantidade de arquivos no diretório central)
const z = zipar([{ nome: 'a.xml', dados: Buffer.from('<a/>') }, { nome: 'b.xml', dados: Buffer.from('<b/>') }]);
assert.equal(z.readUInt32LE(0), 0x04034b50);
assert.equal(z.readUInt32LE(z.length - 22), 0x06054b50);
assert.equal(z.readUInt16LE(z.length - 12), 2);

console.log('dfe: ok');
