// Resposta do ADN (distribuição de NFS-e) sem rede. Rodar:  npx tsx server/adn.test.ts
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { interpretarAdn, linhaNfse } from './adn';
import { XML_NFSE } from './xmlNfse.test';

const gz = (x: string) => zlib.gzipSync(Buffer.from(x, 'utf8')).toString('base64');
const CHAVE = XML_NFSE.match(/Id="NFS(\w{50})"/)![1];

// Nomes em PascalCase (documentação) e em camelCase (como já veio): os dois servem
const lote = interpretarAdn(200, JSON.stringify({
  StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS',
  LoteDFe: [
    { NSU: 41, ChaveAcesso: CHAVE, TipoDocumento: 'NFSE', ArquivoXml: gz(XML_NFSE), DataHoraGeracao: '2026-11-20T10:21:00' },
    { nsu: 42, chaveAcesso: CHAVE, tipoDocumento: 'EVENTO', tipoEvento: 'CANCELAMENTO', arquivoXml: gz('<evento><dhEvento>2026-11-21T08:00:00-03:00</dhEvento></evento>') },
  ],
}));
assert.equal(lote.docs.length, 2);
const [nota, evento] = lote.docs.map(linhaNfse);
assert.equal(nota.nsu, '41');
assert.equal(nota.chave, CHAVE);
assert.equal(nota.numero, 123);
assert.equal(nota.emitente_cnpj, '47818597000140');
assert.equal(nota.tomador_cnpj, '08511951000137');
assert.equal(nota.valor, 1000);
assert.equal(nota.data_documento, '2026-11-20 10:15:00');
assert.equal(evento.tipo, 'EVENTO');
assert.equal(evento.tipo_evento, 'CANCELAMENTO');
assert.equal(evento.numero, null);
assert.equal(evento.data_documento, '2026-11-21 08:00:00');

// 404 = nada novo; erro com a lista de Erros
assert.deepEqual(interpretarAdn(404, '{"StatusProcessamento":"NENHUM_DOCUMENTO_LOCALIZADO","LoteDFe":[]}').docs, []);
assert.throws(() => interpretarAdn(400, '{"StatusProcessamento":"REJEICAO","Erros":[{"Codigo":"E2220","Descricao":"cnpjConsulta obrigatório"}]}'), /E2220 cnpjConsulta/);
assert.throws(() => interpretarAdn(502, '<html>'), /fora do padrão/);
console.log('adn: ok');
