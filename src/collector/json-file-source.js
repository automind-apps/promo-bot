import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { logger } from '../lib/logger.js';

/**
 * Fonte que lê RawOffer[] de um arquivo JSON local.
 * Papel: substituir feeds RSS enquanto os agregadores estiverem sem feed público,
 * ou pra desenvolvimento quando queremos dados determinísticos.
 *
 * O arquivo é um array:
 *   [{ tituloBruto, url, descricao?, imagemUrl?, guid?, pubDate? }, ...]
 *
 * Observações:
 *  - Reler o arquivo A CADA fetchOffers() significa que editar o JSON em runtime
 *    reflete no próximo tick do scheduler. Útil pra dev.
 *  - Igual a rss-source.js: NUNCA lança — devolve [] em qualquer erro.
 */
export function createJsonFileSource({ name, path }) {
  const absolutePath = resolve(path);

  return {
    name,
    async fetchOffers() {
      try {
        const bruto = JSON.parse(readFileSync(absolutePath, 'utf8'));
        if (!Array.isArray(bruto)) {
          logger.warn({ source: name, path: absolutePath }, 'JSON não é um array');
          return [];
        }
        // Converte pubDate string → Date (igual ao rss-source).
        return bruto.map(o => ({
          ...o,
          pubDate: o.pubDate ? new Date(o.pubDate) : undefined,
        }));
      } catch (err) {
        logger.warn({ source: name, err: err.message }, 'JsonFileSource falhou');
        return [];
      }
    },
  };
}
