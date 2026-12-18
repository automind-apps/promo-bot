import Parser from 'rss-parser';
import { logger } from '../lib/logger.js';

/**
 * Cria uma fonte RSS a partir de uma entrada do config/sources.json.
 * Retorna um objeto que respeita a interface Source (ver base-source.js).
 *
 * Importante: fetchOffers() NUNCA lança. Se o feed cai, logamos e retornamos [].
 * A regra "falha de uma fonte não derruba o coletor" vive AQUI, não no worker.
 */
export function createRssSource({ name, url }) {
  const parser = new Parser({
    timeout: 15_000,
    headers: { 'User-Agent': 'promo-bot/0.1 (+learning project)' },
  });

  return {
    name,
    async fetchOffers() {
      try {
        const feed = await parser.parseURL(url);
        return (feed.items || []).map(item => ({
          tituloBruto: item.title || '',
          url: item.link || '',
          descricao: item.contentSnippet || item.content || item.description || '',
          imagemUrl: item.enclosure?.url,
          guid: item.guid || item.id,
          pubDate: item.isoDate ? new Date(item.isoDate) : undefined,
        }));
      } catch (err) {
        logger.warn({ source: name, err: err.message }, 'fonte RSS falhou');
        return [];
      }
    },
  };
}
