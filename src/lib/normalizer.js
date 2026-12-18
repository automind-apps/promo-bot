import { createHash } from 'node:crypto';
import { parseBRL } from './money.js';

/**
 * RawOffer é definido em collector/base-source.js (interface da fonte).
 * Importamos aqui pra não duplicar a definição — mesmo papel do "import type"
 * do TypeScript.
 *
 * @typedef {import('../collector/base-source.js').RawOffer} RawOffer
 *
 * @typedef {Object} Offer
 * @property {'amazon'|'mercadolivre'|'magalu'|'shopee'|'outro'} marketplace
 * @property {string}  idExterno        ID do produto no marketplace (ex: "B0ABC12345")
 * @property {string}  titulo           Título limpo (trim)
 * @property {string}  url              URL canônica (sem tracking, com variantes)
 * @property {string|null} imagemUrl
 * @property {number}  precoCentavos    Preço praticado, em centavos
 * @property {number|null} precoDeCentavos  Preço "de", se existir
 * @property {string|null} cupom
 * @property {string}  hash             sha256(urlCanonica|preço|janela)
 */

// ============================================================
// 1. Marketplace a partir do hostname da URL.
// ============================================================

const HOST_MAP = [
  [/(^|\.)amazon\.com(\.br)?$/i,          'amazon'],
  [/(^|\.)mercadolivre\.com(\.br)?$/i,    'mercadolivre'],
  [/(^|\.)mercadolibre\.com(\.br)?$/i,    'mercadolivre'], // às vezes aparece assim
  [/(^|\.)magazineluiza\.com(\.br)?$/i,   'magalu'],
  [/(^|\.)magalu\.com(\.br)?$/i,          'magalu'],
  [/(^|\.)shopee\.com(\.br)?$/i,          'shopee'],
];

/** @returns {Offer['marketplace']} */
export function detectarMarketplace(hostname) {
  for (const [regex, nome] of HOST_MAP) {
    if (regex.test(hostname)) return /** @type {Offer['marketplace']} */ (nome);
  }
  return 'outro';
}

// ============================================================
// 2. ID externo (ASIN, MLB-xxxxx, etc) extraído do pathname.
// ============================================================

const ID_REGEX = {
  amazon:        /\/(?:dp|gp\/product|product)\/([A-Z0-9]{10})(?:[\/?]|$)/i,
  mercadolivre:  /(MLB-?\d+)/i,
  magalu:        /\/p\/([^\/?#]+)/i,
  shopee:        /-i\.(\d+\.\d+)/i, // padrão "-i.LOJA.PRODUTO"
};

export function extrairIdExterno(url, marketplace) {
  const regex = ID_REGEX[marketplace];
  if (!regex) return null;
  const m = (url.pathname + url.search).match(regex);
  if (!m) return null;
  // Mercado Livre: normaliza "MLB999" e "MLB-999" pro mesmo formato.
  return marketplace === 'mercadolivre' ? m[1].replace('MLB-', 'MLB') : m[1];
}

// ============================================================
// 3. URL canônica: remove tracking, mantém o que identifica produto.
// ============================================================

/**
 * Parâmetros que SEMPRE removemos. Tudo mais é mantido.
 * Preferimos uma "deny-list" pequena a uma "allow-list" grande —
 * assim parâmetros desconhecidos (e provavelmente úteis) sobrevivem.
 */
const PARAMS_TRACKING = new Set([
  // Tags universais de analytics
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'gclid', 'fbclid', 'mc_cid', 'mc_eid',

  // Amazon
  'tag', 'linkCode', 'linkId', 'ref', 'ref_', 'ref_src',

  // Mercado Livre
  'matt_tool', 'matt_word', 'tracking_id', 'quantity', 'position',
  'type', 'search_layout', 'wid', 'sid', 'c_id',

  // Afiliados em geral
  'aff', 'affiliate', 'aff_id', 'source', 'click_id',
]);

export function urlCanonica(url) {
  const clone = new URL(url.href);

  // searchParams é iterável e mutável — mas se você deletar enquanto itera,
  // bug clássico (pula elementos). Coleta chaves primeiro, depois deleta.
  const paraRemover = [];
  for (const key of clone.searchParams.keys()) {
    if (PARAMS_TRACKING.has(key)) paraRemover.push(key);
  }
  for (const key of paraRemover) clone.searchParams.delete(key);

  // Normaliza: sem hash, sem trailing slash duplicado, host lowercase.
  clone.hash = '';
  clone.hostname = clone.hostname.toLowerCase();

  return clone.toString();
}

// ============================================================
// 4 + 5. Extrair preço do título/descrição, inclusive "de X por Y".
// ============================================================

// R$ seguido de espaço opcional, depois um número com milhar (ponto)
// e decimal (vírgula). Flexível: aceita "R$ 10", "R$ 1.299,90", "R$12,90".
const PRECO_REGEX = /R\$\s*(\d{1,3}(?:[. ]\d{3})*(?:,\d{2})?|\d+(?:,\d{2})?)/gi;

/**
 * Pega o PRIMEIRO preço válido no texto.
 * @returns {number|null} Centavos, ou null se não achou.
 */
export function extrairPreco(texto) {
  if (!texto) return null;
  PRECO_REGEX.lastIndex = 0;
  let match;
  while ((match = PRECO_REGEX.exec(texto)) !== null) {
    const centavos = parseBRL('R$ ' + match[1]);
    if (centavos != null) return centavos;
  }
  return null;
}

/**
 * Padrão "de R$ X por R$ Y" → retorna X em centavos (o preço anterior).
 * @returns {number|null}
 */
export function extrairPrecoDe(texto) {
  if (!texto) return null;
  const m = texto.match(
    /de\s+R\$\s*(\d{1,3}(?:[. ]\d{3})*(?:,\d{2})?)\s+por/i,
  );
  if (!m) return null;
  return parseBRL('R$ ' + m[1]);
}

// ============================================================
// 6. Cupom (opcional, aparece na descrição).
// ============================================================

/** Captura "cupom LG10", "código ABC123", "code FOO". */
export function extrairCupom(texto) {
  if (!texto) return null;
  const m = texto.match(/(?:cupom|c[óo]digo|code)[:\s]+([A-Z0-9]{3,20})/i);
  return m ? m[1].toUpperCase() : null;
}

// ============================================================
// 7. Hash de dedupe (marketplace + id + preço + janela).
// ============================================================

/**
 * Janela temporal: Math.floor(now / janelaMs). Dentro de um bloco de N horas,
 * o mesmo (urlCanonica, preço) gera o MESMO hash; no bloco seguinte, diferente.
 * Dedupe sem perder histórico.
 *
 * Nota: usamos a URL canônica INTEIRA (não só o idExterno) porque variantes
 * de produto aparecem como query string em alguns marketplaces (ex: Magalu com
 * ?variant=preto). Se hashássemos só idExterno, "sapato preto" e "sapato branco"
 * compartilhariam idExterno base e seriam deduplicados — bug. A urlCanonica
 * mantém variantes (deny-list preserva o que desconhece), então entra no hash.
 */
export function fazerHash(urlCanonica, precoCentavos, janelaHoras) {
  const janelaMs = janelaHoras * 3600 * 1000;
  const janelaIdx = Math.floor(Date.now() / janelaMs);
  const material = `${urlCanonica}|${precoCentavos}|${janelaIdx}`;
  return createHash('sha256').update(material).digest('hex');
}

// ============================================================
// 8. normalize(): a função principal — compõe tudo.
// ============================================================

/**
 * Transforma uma RawOffer na Offer canônica pronta pra gravar.
 * Retorna null quando:
 *   - URL inválida
 *   - não conseguiu extrair ID do produto
 *   - não achou preço em título nem descrição
 *
 * @param {RawOffer} raw
 * @param {number} [janelaHoras=6]
 * @returns {Offer|null}
 */
export function normalize(raw, janelaHoras = 6) {
  let url;
  try {
    url = new URL(raw.url);
  } catch {
    return null;
  }

  const marketplace = detectarMarketplace(url.hostname);
  const idExterno = extrairIdExterno(url, marketplace);
  if (!idExterno) return null;

  const precoCentavos = extrairPreco(raw.tituloBruto) ?? extrairPreco(raw.descricao);
  if (precoCentavos == null) return null;

  const precoDeCentavos = extrairPrecoDe(raw.descricao);
  const cupom = extrairCupom(raw.descricao);
  const urlFinal = urlCanonica(url);
  const titulo = (raw.tituloBruto || '').trim();
  const hash = fazerHash(urlFinal, precoCentavos, janelaHoras);

  return {
    marketplace,
    idExterno,
    titulo,
    url: urlFinal,
    imagemUrl: raw.imagemUrl ?? null,
    precoCentavos,
    precoDeCentavos: precoDeCentavos ?? null,
    cupom: cupom ?? null,
    hash,
  };
}
