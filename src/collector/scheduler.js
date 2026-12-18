import { logger } from '../lib/logger.js';

/**
 * Dispara `fn` imediatamente, e depois a cada `intervalMs`.
 *
 * Propriedades importantes:
 *   1. Se `fn` demora mais que `intervalMs`, o tick seguinte VÊ o lock e
 *      é pulado — nunca sobrepõe execuções.
 *   2. Erros de `fn` são logados mas NÃO derrubam o scheduler.
 *   3. Retorna uma função pra parar (`clearInterval` + espera tick atual).
 *
 * @param {() => Promise<void>} fn
 * @param {number} intervalMs
 * @returns {() => void} stopper
 */
export function startScheduler(fn, intervalMs) {
  let rodando = false;

  async function tick() {
    if (rodando) {
      logger.warn('tick anterior ainda rodando — pulando este ciclo');
      return;
    }
    rodando = true;
    const inicio = Date.now();
    try {
      await fn();
    } catch (err) {
      // Nunca propaga pra fora — se propagar, o setInterval morre.
      logger.error({ err: err.message, stack: err.stack }, 'tick falhou');
    } finally {
      rodando = false;
      logger.debug({ duracaoMs: Date.now() - inicio }, 'tick concluído');
    }
  }

  // Primeiro tick imediato (sem esperar intervalo). Depois agenda.
  tick();
  const timer = setInterval(tick, intervalMs);

  return () => clearInterval(timer);
}
