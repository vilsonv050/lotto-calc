import { analyze as analyzeFields, backtest as testFields, model as scoreFields } from './stolotorapido-math.mjs';
import { systemTicket as systemFields } from './stolotodrive-math.mjs';


// Keep the combinatorics identical while pricing each game's model independently.
// A null category means the model cannot quote a confirmed amount.
export function priceModel(PRICE, PAYOUTS) {
  function scoreAtTariff(score) {
    if (score === null) return null;
    const cost = score.tested * PRICE;
    let fixedPayout = 0;
    let unknown = 0;
    for (let i = 0; i < 9; i++) {
      if (PAYOUTS[i] === null) unknown += score.distribution[i];
      else fixedPayout += score.distribution[i] * PAYOUTS[i];
    }
    if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(fixedPayout)) {
      throw new RangeError('Превышена точность денежного расчёта.');
    }
    const payout = unknown ? null : fixedPayout;
    const net = payout === null ? null : payout - cost;
    return { ...score, cost, fixedPayout, payout, net, roi: cost && net !== null ? net / cost : null };
  }

  function model(distribution) {
    return scoreAtTariff(scoreFields(distribution));
  }

  function analyze(draws, options = {}) {
    const stats = analyzeFields(draws, options);
    if (!stats.saved) return stats;
    return { ...stats, saved: { ...stats.saved, score: scoreAtTariff(stats.saved.score) } };
  }

  function backtest(draws, options = {}) {
    const result = testFields(draws, options);
    return { ...result, frequent: scoreAtTariff(result.frequent), rare: scoreAtTariff(result.rare),
      overdue: scoreAtTariff(result.overdue), saved: scoreAtTariff(result.saved) };
  }

  // Структура пересечений линий одинакова для всех классических игр 8/20 + 1/4.
  function systemTicket(main, bonuses) {
    const result = systemFields(main, bonuses);
    return { ...result, cost: result.lines * PRICE };
  }
  return {model, analyze, backtest, systemTicket};
}
