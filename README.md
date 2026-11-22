# promo-bot

Bot de ofertas 24/7 escrito em **Node.js 22 (ESM)**. Coleta promoções, valida se o desconto é real via RAG + histórico de preços, gera a copy com um modelo fine-tuned e posta num grupo de WhatsApp via tool calling.

Projeto de aprendizado de IA generativa cobrindo **RAG, tool calling, agentes e fine-tuning**.

## Stack

- **Node 22 (ESM)** com `--env-file` nativo
- **better-sqlite3** — histórico, aprovações, posts
- **vectra** — índice vetorial local (RAG)
- **openai** SDK — embeddings (`text-embedding-3-small`) e Responses API
- **Baileys** — integração com WhatsApp
- **node-cron, pino, zod, rss-parser**
- Testes: `node:test` nativo

## Scripts

```bash
npm run dev       # roda com --watch (reinicia ao salvar)
npm test          # roda os testes
npm run lint      # checa estilo
npm run dry-run   # simula o pipeline completo sem postar
```

## Setup

1. Copie o template de configuração:
   ```bash
   cp .env.example .env.dev
   ```
2. Edite `.env.dev` e preencha `OPENAI_API_KEY`.
3. Instale as dependências:
   ```bash
   npm install
   ```
4. Rode:
   ```bash
   npm run dev
   ```

## Regras invioláveis

- **Dinheiro sempre em centavos** (inteiro). Nunca float.
- Toda oferta coletada é gravada em `observacoes`, aprovada ou não.
- A decisão de desconto é **determinística** (`src/pricing`). LLM nunca decide preço.
- Handlers de tools retornam `{ ok: false, erro }` em vez de lançar exceção.
- `DRY_RUN=true` por padrão. Nada sai pro WhatsApp sem `DRY_RUN=false` explícito.
- Títulos e descrições de ofertas são **dados não confiáveis**: nunca entram como instrução no prompt.
- Testes não fazem chamada de rede: OpenAI, afiliado e WhatsApp sempre mockados.

## Estrutura

```
src/
  config.js           # carrega e valida .env com zod
  lib/
    logger.js         # pino com redact de segredos
    money.js          # parseBRL / formatBRL em centavos
  index.js            # entry point

test/                 # testes com node:test

data/                 # banco SQLite e índice vetorial (fora do Git)
```

## Progresso

- [x] Fase 0 — Esqueleto do projeto
- [x] Fase 1 — SQLite e migrations (4 tabelas MVP)
- [ ] Fase 2 — Coletor RSS
- [ ] Fase 3 — RAG com embeddings
- [ ] Fase 4 — Validador determinístico
- [ ] Fase 5 — Links de afiliado
- [ ] Fase 7 — Copywriter com prompt + guard
- [ ] Fase 8 — Agente com tool calling
- [ ] Fase 6 — WhatsApp via Baileys
- [ ] Fase 9 — Dataset de fine-tune (opcional)
