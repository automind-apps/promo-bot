// CLI: node --env-file=.env.dev scripts/migrate.js
// Aplica todas as migrations pendentes no banco real (DATA_DIR/promo.db).

import { getDb, closeDb } from '../src/db/sqlite.js';
import { migrate } from '../src/db/migrate.js';
import { logger } from '../src/lib/logger.js';

const db = getDb();
const rodadas = migrate(db);

if (rodadas.length === 0) {
  logger.info('nada a migrar — banco já está atualizado');
} else {
  logger.info({ rodadas }, 'migrations aplicadas');
}

closeDb();
