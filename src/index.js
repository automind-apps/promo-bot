import { config } from './config.js';
import { logger } from './lib/logger.js';
import { getDb, closeDb } from './db/sqlite.js';
import { migrate } from './db/migrate.js';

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

// Handlers de shutdown: fecha o processo de forma limpa.
function shutdown(signal) {
  logger.info({ signal }, 'encerrando');
  closeDb();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));   // Ctrl+C
process.on('SIGTERM', () => shutdown('SIGTERM')); // kill

// Loop para o processo não morrer: um placeholder até termos o scheduler.
setInterval(() => {}, 1 << 30);
