import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { config } from '../config.js';

let _db;

/**
 * Abre (ou reusa) a conexão com o SQLite. Chamada muitas vezes, mas só
 * cria a conexão uma. Singleton por processo.
 */
export function getDb() {
  if (_db) return _db;

  const dbPath = join(config.DATA_DIR, 'promo.db');
  mkdirSync(dirname(dbPath), { recursive: true });

  _db = new Database(dbPath);

  // WAL: leituras concorrentes durante escrita. Grava em arquivo .db-wal paralelo.
  _db.pragma('journal_mode = WAL');

  // Foreign keys: SQLite ignora FKs por padrão. Nós queremos a checagem.
  _db.pragma('foreign_keys = ON');

  // synchronous=NORMAL com WAL: durabilidade boa, performance ótima.
  // (FULL é mais seguro mas mais lento; OFF arrisca corrupção em crash.)
  _db.pragma('synchronous = NORMAL');

  return _db;
}

export function closeDb() {
  if (_db) {
    _db.close();
    _db = undefined;
  }
}

/**
 * Para testes: abre um banco em memória, sem tocar no disco.
 * Cada chamada cria um NOVO banco isolado.
 */
export function openInMemory() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  return db;
}
