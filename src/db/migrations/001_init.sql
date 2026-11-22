-- Fase 1: schema MVP do promo-bot.
-- 3 tabelas de negócio (produtos, observacoes, copies) + schema_migrations
-- (criada pelo runner). Dinheiro sempre em centavos (INTEGER). Nunca float.
--
-- Decisão: começamos minimalista. Tabelas como aprovacoes, embedding_cache,
-- agent_runs, produto_ids_externos, posts e links_afiliado serão adicionadas
-- em migrations futuras QUANDO sentirmos o problema que elas resolvem.

-- =============================================================
-- PRODUTOS: o conceito canônico "iPhone 15 128GB preto".
-- Uma linha por produto no mundo. Resolvido via RAG na Fase 3.
-- =============================================================
CREATE TABLE produtos (
  id             TEXT PRIMARY KEY,
  texto_canonico TEXT NOT NULL,              -- "iphone 15 128gb preto"
  attrs_json     TEXT NOT NULL,              -- {"marca":"apple","capacidade":"128gb",...}
  criado_em      INTEGER NOT NULL
);

-- =============================================================
-- OBSERVACOES: toda oferta COLETADA (aprovada ou não).
-- É o histórico sobre o qual o validador decide se o preço é bom.
-- Carrega também o estado do pipeline e os campos "colapsados" das
-- tabelas que decidimos NÃO criar agora (afiliado, post).
-- =============================================================
CREATE TABLE observacoes (
  id                 TEXT PRIMARY KEY,
  hash               TEXT NOT NULL UNIQUE,   -- dedupe: marketplace+id+preco+janela
  marketplace        TEXT NOT NULL,
  id_externo         TEXT,
  titulo             TEXT NOT NULL,
  url                TEXT NOT NULL,
  imagem_url         TEXT,
  preco_centavos     INTEGER NOT NULL,       -- preço praticado
  preco_de_centavos  INTEGER,                -- "de R$X por R$Y" (pode ser inflado)
  cupom              TEXT,
  produto_id         TEXT REFERENCES produtos(id) ON DELETE SET NULL,
  status             TEXT NOT NULL CHECK (status IN (
                       'nova','resolvida','reprovada',
                       'aprovada','postada','erro'
                     )),
  visto_em           INTEGER NOT NULL,

  -- Preenchidos conforme o pipeline avança (ex-tabelas colapsadas):
  url_afiliado       TEXT,                   -- Fase 5
  copy_texto         TEXT,                   -- copy FINAL aprovada (Fase 7)
  postado_em         INTEGER,                -- timestamp do disparo (Fase 6)
  wa_msg_id          TEXT                    -- id da msg retornado pelo WhatsApp
);

CREATE INDEX idx_obs_produto_visto ON observacoes(produto_id, visto_em);
CREATE INDEX idx_obs_status        ON observacoes(status);

-- =============================================================
-- COPIES: histórico de TODAS as tentativas do copywriter.
-- STAND-BY: a tabela nasce agora, mas só começa a encher na Fase 7.
-- A última copy aprovada também é cacheada em observacoes.copy_texto
-- (pra consulta rápida no disparo). As linhas aqui preservam
-- tentativas rejeitadas, usadas como dataset na Fase 9 (opcional).
-- =============================================================
CREATE TABLE copies (
  id            TEXT PRIMARY KEY,
  observacao_id TEXT NOT NULL REFERENCES observacoes(id) ON DELETE CASCADE,
  texto         TEXT NOT NULL,
  modelo        TEXT NOT NULL,              -- "gpt-4o-mini", "finetuned-xxx", "template-fallback"
  guard_ok      INTEGER NOT NULL,           -- 0/1 passou no guard
  criado_em     INTEGER NOT NULL
);

CREATE INDEX idx_copies_obs ON copies(observacao_id);
