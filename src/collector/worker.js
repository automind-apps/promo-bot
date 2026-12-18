import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { getDb } from '../db/sqlite.js';
import { logger } from '../lib/logger.js';
import { normalize } from '../lib/normalizer.js';
import { createRssSource } from './rss-source.js';
import { createJsonFileSource } from './json-file-source.js';

/**
 * @typedef {import('./base-source.js').Source} Source
 *
 * @typedef {Object} StatsFonte
 * @property {number} fetched     Quantas RawOffer a fonte devolveu
 * @property {number} inserido    Quantas gravaram em observacoes
 * @property {number} descartado  Quantas normalize() rejeitou (null)
 * @property {number} duplicado   Quantas INSERT OR IGNORE pulou
 *
 * @typedef {Object} Stats
 * @property {Record<string, StatsFonte>} porFonte
 * @property {number} totalInserido
 */

// ============================================================
// Monta as fontes a partir de config/sources.json.
// ============================================================

const CONFIG_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '..', '..', 'config', 'sources.json',
);

/** @returns {Source[]} */
export function buildSources() {
  const fontes = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  return fontes.map(f => {
    if (f.type === 'rss')       return createRssSource({ name: f.name, url: f.url });
    if (f.type === 'json-file') return createJsonFileSource({ name: f.name, path: f.path });
    throw new Error(`Tipo de fonte desconhecido: ${f.type}`);
  });
}

// ============================================================
// runCollector: UMA passada pelo pipeline.
// ============================================================

/**
 * Pega ofertas de cada fonte, normaliza, grava em `observacoes` com
 * INSERT OR IGNORE (dedupe gratuita via UNIQUE(hash)).
 *
 * @param {Source[]} sources
 * @param {object}  [opts]
 * @param {import('better-sqlite3').Database} [opts.db]  Pra testes com :memory:
 * @param {number}  [opts.janelaHoras=6]
 * @returns {Promise<Stats>}
 */
export async function runCollector(sources, opts = {}) {
  const db = opts.db ?? getDb();
  const janelaHoras = opts.janelaHoras ?? 6;

  // `prepare` monta o plano de execução uma vez. Chamar .run() depois é barato.
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO observacoes (
      id, hash, marketplace, id_externo, titulo, url, imagem_url,
      preco_centavos, preco_de_centavos, cupom, status, visto_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nova', ?)
  `);

  /** @type {Stats} */
  const stats = { porFonte: {}, totalInserido: 0 };

  for (const source of sources) {
    const nome = source.name;
    const porFonte = stats.porFonte[nome] = { fetched: 0, inserido: 0, descartado: 0, duplicado: 0 };

    const raws = await source.fetchOffers();
    porFonte.fetched = raws.length;

    // Transação por fonte: ou grava tudo, ou nada. Também é MAIS RÁPIDO
    // que N transações implícitas (uma por INSERT).
    const inserirTodas = db.transaction((offers) => {
      for (const offer of offers) {
        const result = stmt.run(
          randomUUID(),
          offer.hash,
          offer.marketplace,
          offer.idExterno,
          offer.titulo,
          offer.url,
          offer.imagemUrl,
          offer.precoCentavos,
          offer.precoDeCentavos,
          offer.cupom,
          Date.now(),
        );
        // result.changes é 1 quando o INSERT aconteceu de fato,
        // e 0 quando o OR IGNORE pulou (hash duplicado).
        if (result.changes > 0) porFonte.inserido++;
        else porFonte.duplicado++;
      }
    });

    const offers = [];
    for (const raw of raws) {
      const offer = normalize(raw, janelaHoras);
      if (offer) offers.push(offer);
      else porFonte.descartado++;
    }

    inserirTodas(offers);
    stats.totalInserido += porFonte.inserido;

    logger.info({ fonte: nome, ...porFonte }, 'fonte processada');
  }

  return stats;
}
