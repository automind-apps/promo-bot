import { config } from './config.js';
import { logger } from './lib/logger.js';
import { getDb, closeDb } from './db/sqlite.js';
import { migrate } from './db/migrate.js';
import { buildSources, runCollector } from './collector/worker.js';
import { startScheduler } from './collector/scheduler.js';

// Loga uma versão "segura" da config (sem a chave).
const { OPENAI_API_KEY: _omit, ...safe } = config;
logger.info({ config: safe }, 'promo-bot subindo');

// Garante que o schema está atualizado ANTES de qualquer worker tocar o banco.
// migrate() é idempotente — em 99% das vezes é no-op e custa milissegundos.
const db = getDb();
const rodadas = migrate(db);
if (rodadas.length > 0) {
  logger.info({ rodadas }, 'migrations aplicadas no boot');
}

// ============================================================
// Coletor: puxa de cada fonte RSS a cada 10min e grava em observacoes.
// ============================================================

const sources = buildSources();
logger.info({ fontes: sources.map(s => s.name) }, 'fontes carregadas');

const COLETA_MS = 10 * 60 * 1000; // 10 minutos

const stopColetor = startScheduler(async () => {
  const stats = await runCollector(sources);
  logger.info({ stats }, 'ciclo de coleta concluído');
}, COLETA_MS);

// Handlers de shutdown: fecha o processo de forma limpa.
function shutdown(signal) {
  logger.info({ signal }, 'encerrando');
  stopColetor();
  closeDb();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));   // Ctrl+C
process.on('SIGTERM', () => shutdown('SIGTERM')); // kill
