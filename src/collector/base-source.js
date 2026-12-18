/**
 * Interface que TODA fonte de ofertas implementa.
 * Hoje temos RssSource; amanhã pode ter AmazonPAApiSource, MlApiSource, etc.
 *
 * O resto do pipeline (normalizer, worker) NÃO precisa saber
 * se a fonte é RSS, API ou scraping — só chama fetchOffers().
 *
 * @typedef {Object} RawOffer
 * @property {string} tituloBruto   Título como veio da fonte, sem limpar
 * @property {string} url           URL de destino (ainda com parâmetros do agregador)
 * @property {string=} descricao    HTML/texto descritivo (contém preço "de", cupom etc)
 * @property {string=} imagemUrl    Thumbnail (quando disponível)
 * @property {string=} guid         ID da oferta na fonte, se tiver
 * @property {Date=} pubDate        Data de publicação na fonte
 *
 * @typedef {Object} Source
 * @property {string} name                        Ex: "promobit"
 * @property {() => Promise<RawOffer[]>} fetchOffers
 */

export {}; // só pra marcar como módulo ESM (os tipos ficam no JSDoc)
