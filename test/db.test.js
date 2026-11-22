import test from 'node:test';
import assert from 'node:assert/strict';
import { openInMemory } from '../src/db/sqlite.js';
import { migrate } from '../src/db/migrate.js';

test('migrations criam as 4 tabelas do MVP', () => {
  const db = openInMemory();
  migrate(db);

  const tabelas = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    .all()
    .map(r => r.name);

  const esperadas = ['copies', 'observacoes', 'produtos', 'schema_migrations'];
  for (const nome of esperadas) {
    assert.ok(tabelas.includes(nome), `faltou tabela ${nome}`);
  }
});

test('migrations são idempotentes — rodar 2x não quebra', () => {
  const db = openInMemory();
  const primeira = migrate(db);
  const segunda  = migrate(db);

  assert.ok(primeira.length > 0, 'primeira rodada devia aplicar algo');
  assert.equal(segunda.length, 0, 'segunda rodada não devia aplicar nada');
});

test('hash duplicado em observacoes é rejeitado pela UNIQUE', () => {
  const db = openInMemory();
  migrate(db);

  const insert = db.prepare(`
    INSERT INTO observacoes (id, hash, marketplace, titulo, url, preco_centavos, status, visto_em)
    VALUES (?, ?, 'amazon', 'teste', 'https://x', 1000, 'nova', ?)
  `);

  insert.run('o1', 'hashA', Date.now());
  assert.throws(
    () => insert.run('o2', 'hashA', Date.now()),
    /UNIQUE constraint failed/,
  );
});

test('status inválido em observacoes é rejeitado pelo CHECK', () => {
  const db = openInMemory();
  migrate(db);

  const insert = db.prepare(`
    INSERT INTO observacoes (id, hash, marketplace, titulo, url, preco_centavos, status, visto_em)
    VALUES (?, ?, 'amazon', 'teste', 'https://x', 1000, ?, ?)
  `);

  assert.throws(
    () => insert.run('o1', 'h1', 'xxx_invalido', Date.now()),
    /CHECK constraint failed/,
  );
});

test('foreign key copies -> observacoes exige observacao existente', () => {
  const db = openInMemory();
  migrate(db);

  const insert = db.prepare(`
    INSERT INTO copies (id, observacao_id, texto, modelo, guard_ok, criado_em)
    VALUES (?, ?, 'teste', 'gpt-4o-mini', 1, ?)
  `);

  assert.throws(
    () => insert.run('c1', 'obs-inexistente', Date.now()),
    /FOREIGN KEY constraint failed/,
  );
});

test('observacoes aceita e persiste os campos ex-tabelas colapsadas', () => {
  const db = openInMemory();
  migrate(db);

  db.prepare(`
    INSERT INTO observacoes (
      id, hash, marketplace, titulo, url, preco_centavos, status, visto_em,
      url_afiliado, copy_texto, postado_em, wa_msg_id
    ) VALUES (?, ?, 'amazon', 'iPhone', 'https://x', 129990, 'postada', ?, ?, ?, ?, ?)
  `).run(
    'o1', 'h1', Date.now(),
    'https://amazon.com.br/dp/X?tag=meutag-20',
    '⚡ iPhone 15 por R$1.299,90',
    Date.now(),
    'wamid.ABC',
  );

  const row = db.prepare('SELECT * FROM observacoes WHERE id = ?').get('o1');
  assert.equal(row.url_afiliado, 'https://amazon.com.br/dp/X?tag=meutag-20');
  assert.equal(row.wa_msg_id, 'wamid.ABC');
  assert.ok(row.copy_texto.includes('R$1.299,90'));
});
