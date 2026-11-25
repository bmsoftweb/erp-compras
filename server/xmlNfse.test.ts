// Leitura do XML da NFS-e do Padrão Nacional. Rodar:  npx tsx server/xmlNfse.test.ts
import assert from 'node:assert/strict';
import { ehNfse, lerNfse } from './xmlNfse';
import { aPagarDe, totalRetido } from '../lib/entrada';

// Chave: cMun(7) + ambGer(1) + tpInsc(1) + CNPJ(14) + nNFSe(13) + AAMM(4) + código(9) + DV(1) = 50
const CHAVE = '4209102' + '2' + '2' + '47818597000140' + '0000000000123' + '2611' + '123456789' + '5';

/** NFS-e com ISS retido pelo tomador, PIS/COFINS/CSLL retidos (tpRetPisCofins 3), INSS e IR */
export const XML_NFSE = `<?xml version="1.0" encoding="UTF-8"?>
<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01"><infNFSe Id="NFS${CHAVE}">
<xLocEmi>Joinville</xLocEmi><xLocPrestacao>Joinville</xLocPrestacao><nNFSe>123</nNFSe><cLocIncid>4209102</cLocIncid><xLocIncid>Joinville</xLocIncid>
<xTribNac>Manutenção e reparação de máquinas</xTribNac><verAplic>1.0</verAplic><ambGer>2</ambGer><tpEmis>1</tpEmis><procEmi>1</procEmi><cStat>100</cStat>
<dhProc>2026-11-20T10:20:00-03:00</dhProc><nDFSe>999</nDFSe>
<emit><CNPJ>47818597000140</CNPJ><IM>12345</IM><xNome>Beta Servicos Tecnicos Ltda</xNome><xFant>Beta</xFant>
<enderNac><xLgr>Rua do Principe</xLgr><nro>110</nro><xBairro>Centro</xBairro><cMun>4209102</cMun><UF>SC</UF><CEP>89201001</CEP></enderNac><fone>4798105123</fone></emit>
<valores><vBC>1000.00</vBC><pAliqAplic>5.00</pAliqAplic><vISSQN>50.00</vISSQN><vTotalRet>221.50</vTotalRet><vLiq>778.50</vLiq></valores>
<DPS versao="1.01"><infDPS Id="DPS420910224781859700014000001000000000000123">
<tpAmb>2</tpAmb><dhEmi>2026-11-20T10:15:00-03:00</dhEmi><verAplic>1.0</verAplic><serie>1</serie><nDPS>123</nDPS><dCompet>2026-11-20</dCompet><tpEmit>1</tpEmit><cLocEmi>4209102</cLocEmi>
<prest><CNPJ>47818597000140</CNPJ></prest>
<toma><CNPJ>08511951000137</CNPJ><xNome>EMPRESA DEMONSTRACAO LTDA.</xNome></toma>
<serv><locPrest><cLocPrestacao>4209102</cLocPrestacao></locPrest><cServ><cTribNac>140101</cTribNac><xDescServ>Manutencao   preventiva do compressor</xDescServ></cServ></serv>
<valores><vServPrest><vServ>1000.00</vServ></vServPrest>
<trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>2</tpRetISSQN><pAliq>5.00</pAliq></tribMun>
<tribFed><piscofins><CST>01</CST><vBCPisCofins>1000.00</vBCPisCofins><pAliqPis>0.65</pAliqPis><pAliqCofins>3.00</pAliqCofins><vPis>6.50</vPis><vCofins>30.00</vCofins><tpRetPisCofins>3</tpRetPisCofins></piscofins>
<vRetCP>110.00</vRetCP><vRetIRRF>15.00</vRetIRRF><vRetCSLL>10.00</vRetCSLL></tribFed>
<totTrib><indTotTrib>0</indTotTrib></totTrib></trib></valores>
</infDPS></DPS></infNFSe></NFSe>`;

if (process.argv[1]?.replace(/\\/g, '/').endsWith('server/xmlNfse.test.ts')) {
  assert.ok(ehNfse(XML_NFSE));
  assert.ok(!ehNfse('<nfeProc><NFe><infNFe/></NFe></nfeProc>'));
  const n = lerNfse(XML_NFSE);
  assert.equal(n.chave, CHAVE);
  assert.equal(n.chave.length, 50);
  assert.equal(n.chave.slice(9, 23), '47818597000140');
  assert.equal(n.modelo, 'SE');
  assert.equal(n.numero_nf, 123);
  assert.equal(n.data_emissao, '2026-11-20');
  assert.equal(n.emitente.doc, '47818597000140');
  assert.equal(n.destinatario_doc, '08511951000137');
  assert.equal(n.itens.length, 1);
  assert.equal(n.itens[0].descricao_xml, 'Manutencao preventiva do compressor');
  assert.equal(n.itens[0].codigo_fornecedor, '140101');
  assert.equal(n.totais.valor_total, 1000);
  assert.deepEqual(n.retencoes, {
    valor_iss_retido: 50, valor_inss_retido: 110, valor_ir_retido: 15, valor_pis_retido: 6.5, valor_cofins_retido: 30, valor_csll_retido: 10,
  });
  // As retenções lidas batem com o vTotalRet e o vLiq da nota
  assert.equal(totalRetido(n.retencoes), n.total_retido_nota);
  assert.equal(aPagarDe({ ...n.totais, ...n.retencoes }), n.liquido_nota);

  // ISS não retido (1) e PIS/COFINS não retidos (2): só ficam INSS, IR e CSLL
  const semIss = lerNfse(XML_NFSE.replace('<tpRetISSQN>2<', '<tpRetISSQN>1<').replace('<tpRetPisCofins>3<', '<tpRetPisCofins>2<'));
  assert.equal(semIss.retencoes.valor_iss_retido, 0);
  assert.equal(semIss.retencoes.valor_pis_retido, 0);
  assert.equal(semIss.retencoes.valor_cofins_retido, 0);
  // Só COFINS retido (6)
  const soCofins = lerNfse(XML_NFSE.replace('<tpRetPisCofins>3<', '<tpRetPisCofins>6<'));
  assert.equal(soCofins.retencoes.valor_pis_retido, 0);
  assert.equal(soCofins.retencoes.valor_cofins_retido, 30);

  assert.throws(() => lerNfse('<NFSe><infNFSe Id="NFS123"></infNFSe></NFSe>'), /Chave de acesso/);
  console.log('xmlNfse: ok');
}
