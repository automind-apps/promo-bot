import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import Parser from 'rss-parser';

import {
  detectarMarketplace,
  extrairIdExterno,
  urlCanonica,
  extrairPreco,
  extrairPrecoDe,
  extrairCupom,
  fazerHash,
  normalize,
} from '../src/lib/normalizer.js';

const FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'sample-feed.xml',
);

// Lê e parseia a fixture UMA vez por arquivo de teste (síncrono no topo).
const parser = new Parser();
const feed = await parser.parseString(readFileSync(FIXTURE_PATH, 'utf8'));
const rawOffers = feed.items.map(item => ({
  tituloBruto: item.title,
  url: item.link,
  descricao: item.contentSnippet || item.content || '',
  guid: item.guid,
}));

// ========================================
// Testes unitários das helpers.
// ========================================

test('detectarMarketplace: hosts conhecidos', () => {
  assert.equal(detectarMarketplace('www.amazon.com.br'),       'amazon');
  assert.equal(detectarMarketplace('amazon.com'),              'amazon');
  assert.equal(detectarMarketplace('produto.mercadolivre.com.br'), 'mercadolivre');
  assert.equal(detectarMarketplace('www.magazineluiza.com.br'), 'magalu');
  assert.equal(detectarMarketplace('shopee.com.br'),           'shopee');
  assert.equal(detectarMarketplace('exemplo.local'),           'outro');
});

test('extrairIdExterno: Amazon ASIN', () => {
  const url = new URL('https://www.amazon.com.br/dp/B0ABC12345?tag=x');
  assert.equal(extrairIdExterno(url, 'amazon'), 'B0ABC12345');
});

test('extrairIdExterno: ML MLB-xxxxx', () => {
  const url = new URL('https://produto.mercadolivre.com.br/MLB-999888-iphone');
  assert.equal(extrairIdExterno(url, 'mercadolivre'), 'MLB999888');
});

test('urlCanonica: remove UTMs e tag, mantém variation', () => {
  const url = new URL(
    'https://amazon.com.br/dp/B0ABC12345?tag=promobit-20&utm_source=feed&variation=72111',
  );
  const canonica = urlCanonica(url);
  assert.ok(!canonica.includes('utm_source'));
  assert.ok(!canonica.includes('tag=promobit-20'));
  assert.ok(canonica.includes('variation=72111'), 'variation precisa ficar');
});

test('urlCanonica: ML matt_tool fora, variation dentro', () => {
  const url = new URL(
    'https://produto.mercadolivre.com.br/MLB-999?variation=72111&matt_tool=12345',
  );
  const canonica = urlCanonica(url);
  assert.ok(!canonica.includes('matt_tool'));
  assert.ok(canonica.includes('variation=72111'));
});

test('extrairPreco: formatos variados', () => {
  assert.equal(extrairPreco('TV por R$ 2.399'),           239900);
  assert.equal(extrairPreco('iPhone R$4.499,00'),         449900);
  assert.equal(extrairPreco('R$ 299,90 à vista'),         29990);
  assert.equal(extrairPreco('sem preço aqui'),            null);
  assert.equal(extrairPreco(null),                        null);
});

test('extrairPrecoDe: só pega o "de X por Y"', () => {
  assert.equal(extrairPrecoDe('De R$ 3.299 por R$ 2.399'), 329900);
  assert.equal(extrairPrecoDe('melhor preço!'),             null);
});

test('extrairCupom: cupom, código, code', () => {
  assert.equal(extrairCupom('com cupom LG10'),        'LG10');
  assert.equal(extrairCupom('código: ABC123'),        'ABC123');
  assert.equal(extrairCupom('use code foo42'),        'FOO42');
  assert.equal(extrairCupom('sem desconto'),          null);
});

test('fazerHash: determinístico, preço e variante mudam o hash', () => {
  const url = 'https://amazon.com.br/dp/B0X1234567';
  const h1 = fazerHash(url, 10000, 6);
  const h2 = fazerHash(url, 10000, 6);
  assert.equal(h1, h2, 'mesma URL/preço/janela → mesmo hash');

  const h3 = fazerHash(url, 10001, 6);
  assert.notEqual(h1, h3, 'preço diferente → hash diferente');

  // Resolve o bug "sapato preto vs sapato branco": variante na URL
  // produz hash diferente, mesmo com mesmo idExterno base.
  const hA = fazerHash(url + '?variant=preto', 10000, 6);
  const hB = fazerHash(url + '?variant=branco', 10000, 6);
  assert.notEqual(hA, hB, 'variantes diferentes → hashes diferentes');
});

// ========================================
// Testes de integração com a fixture.
// ========================================

test('fixture item 1: TV LG — tudo extraído', () => {
  const offer = normalize(rawOffers[0], 6);
  assert.ok(offer, 'deve ter retornado Offer, não null');
  assert.equal(offer.marketplace,       'amazon');
  assert.equal(offer.idExterno,         'B0ABC12345');
  assert.equal(offer.precoCentavos,     239900);
  assert.equal(offer.precoDeCentavos,   329900);
  assert.equal(offer.cupom,             'LG10');
  assert.ok(!offer.url.includes('utm_source'));
  assert.ok(!offer.url.includes('tag=promobit-20'));
});

test('fixture item 2: iPhone — ML com variation preservada', () => {
  const offer = normalize(rawOffers[1], 6);
  assert.ok(offer);
  assert.equal(offer.marketplace, 'mercadolivre');
  assert.equal(offer.idExterno,   'MLB999888');
  assert.equal(offer.precoCentavos, 449900);
  assert.equal(offer.precoDeCentavos, null, 'sem "de X por Y" na descrição');
  assert.ok(offer.url.includes('variation=72111'));
  assert.ok(!offer.url.includes('matt_tool'));
});

test('fixture item 3: preço só na descrição', () => {
  const offer = normalize(rawOffers[2], 6);
  assert.ok(offer, 'deve conseguir pegar o R$ 299,90 da descrição');
  assert.equal(offer.precoCentavos, 29990);
  assert.equal(offer.cupom,         null);
});
