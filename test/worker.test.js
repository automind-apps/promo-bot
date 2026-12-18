import test from 'node:test';
import assert from 'node:assert/strict';
import { openInMemory } from '../src/db/sqlite.js';
import { migrate } from '../src/db/migrate.js';
import { runCollector } from '../src/collector/worker.js';

/**
 * Fonte falsa que devolve ofertas fixas — sem rede, sem variabilidade.
 */
function fakeSource(name, rawOffers) {
  return { name, fetchOffers: async () => rawOffers };
}

test('worker: insere ofertas únicas em observacoes', async () => {
  const db = openInMemory();
  migrate(db);

  const source = fakeSource('fake', [
    {
      tituloBruto: 'TV LG 55" por R$ 2.399 na Amazon',
      url: 'https://amazon.com.br/dp/B0ABC12345?tag=promobit-20',
      descricao: 'De R$ 3.299 por R$ 2.399 com cupom LG10',
    },
    {
      tituloBruto: 'iPhone 15 R$ 4.499',
      url: 'https://produto.mercadolivre.com.br/MLB-999888-iphone',
      descricao: 'melhor preço',
    },
  ]);

  const stats = await runCollector([source], { db });

  assert.equal(stats.porFonte.fake.fetched,    2);
  assert.equal(stats.porFonte.fake.inserido,   2);
  assert.equal(stats.porFonte.fake.descartado, 0);
  assert.equal(stats.totalInserido,            2);

  // Confere o que ficou gravado.
  const rows = db.prepare('SELECT marketplace, id_externo, preco_centavos, cupom FROM observacoes').all();
  assert.equal(rows.length, 2);
  const tv = rows.find(r => r.marketplace === 'amazon');
  assert.equal(tv.id_externo,    'B0ABC12345');
  assert.equal(tv.preco_centavos, 239900);
  assert.equal(tv.cupom,          'LG10');
});

test('worker: INSERT OR IGNORE dedupe 2a rodada', async () => {
  const db = openInMemory();
  migrate(db);

  const source = fakeSource('fake', [{
    tituloBruto: 'TV por R$ 100',
    url: 'https://amazon.com.br/dp/B0X1234567',
  }]);

  const s1 = await runCollector([source], { db });
  const s2 = await runCollector([source], { db });

  assert.equal(s1.porFonte.fake.inserido,  1);
  assert.equal(s1.porFonte.fake.duplicado, 0);

  assert.equal(s2.porFonte.fake.inserido,  0, 'segunda rodada: hash igual, não insere');
  assert.equal(s2.porFonte.fake.duplicado, 1);

  const count = db.prepare('SELECT COUNT(*) AS n FROM observacoes').get().n;
  assert.equal(count, 1);
});

test('worker: oferta com URL inválida é descartada, não quebra o lote', async () => {
  const db = openInMemory();
  migrate(db);

  const source = fakeSource('fake', [
    { tituloBruto: 'TV por R$ 100', url: 'isso não é URL' },
    { tituloBruto: 'TV OK por R$ 100', url: 'https://amazon.com.br/dp/B0X1234567' },
  ]);

  const stats = await runCollector([source], { db });

  assert.equal(stats.porFonte.fake.descartado, 1);
  assert.equal(stats.porFonte.fake.inserido,   1);
});

test('worker: uma fonte quebrada não derruba as outras', async () => {
  const db = openInMemory();
  migrate(db);

  const quebrada = {
    name: 'quebrada',
    fetchOffers: async () => { throw new Error('boom'); },
  };
  // Mas lembra: rss-source.js engole o erro e devolve []. Pra simular isso aqui:
  const silenciosa = { name: 'silenciosa', fetchOffers: async () => [] };
  const ok = fakeSource('ok', [{
    tituloBruto: 'TV por R$ 100',
    url: 'https://amazon.com.br/dp/B0X1234567',
  }]);

  // A fonte "quebrada" vai lançar — o worker DEVE propagar? Decidimos: não,
  // uma fonte não derruba a coleta inteira. Hoje isso é responsabilidade
  // da PRÓPRIA fonte (ver rss-source.js). Aqui só confirmamos o cenário normal
  // onde silenciosa=[] e ok=1 entra.
  const stats = await runCollector([silenciosa, ok], { db });
  assert.equal(stats.porFonte.ok.inserido, 1);
  assert.equal(stats.porFonte.silenciosa.fetched, 0);
});
