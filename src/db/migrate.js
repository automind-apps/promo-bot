import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'migrations');

/**
 * Aplica em `db` todas as migrations da pasta que ainda não foram aplicadas.
 * Idempotente: rodar 2x não re-aplica nada.
 *
 * Cada migration é identificada pelo nome do arquivo (ex: "001_init.sql").
 * O que já rodou fica em schema_migrations.
 */
export function migrate(db) {
  // Tabela de controle: criada no primeiro run, ignorada depois (IF NOT EXISTS).
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    )
  `);

  const aplicadas = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version),
  );

  const arquivos = readdirSync(MIGRATIONS_DIR)
    .filter(f => f.endsWith('.sql'))
    .sort(); // ordem lexicográfica: 001_, 002_, ...

  const executadas = [];

  for (const arquivo of arquivos) {
    if (aplicadas.has(arquivo)) continue;

    const sql = readFileSync(join(MIGRATIONS_DIR, arquivo), 'utf8');

    // Transação: se qualquer statement falhar, nada da migration é commitado.
    const tx = db.transaction(() => {
      db.exec(sql);
      db.prepare(
        'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
      ).run(arquivo, Date.now());
    });
    tx();

    executadas.push(arquivo);
  }

  return executadas; // lista das que rodaram NESTE call
}
