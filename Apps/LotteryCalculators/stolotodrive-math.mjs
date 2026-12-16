// «Рапидо Драйв». Классическая комбинация 8/20 + 1/4, без дополнительных
// ставок, множителей и налогов. Модель ×1 на 16.12.2026.
// https://www.stoloto.ru/rapidodrive — поля и цена
// https://www.lotonews.ru/draws/archive/rapidodrive/28826 — 8+0
// https://www.lotonews.ru/draws/archive/rapidodrive/28918 — 7+1…4+1
// https://www.lotonews.ru/draws/archive/rapidodrive/27633 — другая таблица при той же цене
import { TOTAL as outcomeCount, analyze as analyzeFields, backtest as testFields, model as scoreFields } from './stolotorapido-math.mjs';

// Две серии имеют одинаковую математику совпадений. historical берёт цену и
// выплаты только из переданных строк архива, без подстановки текущего тарифа.
export {
  TOTAL, LABELS, HIT_WAYS, PRIZE_P, JACKPOT_P, SUM_WAYS,
  normalize, matches, historical, forecast,
} from './stolotorapido-math.mjs';

export const PRICE = 75;
export const PAYOUTS = Object.freeze([null, 75000, 7500, 2250, 900, 600, 300, 150, 75, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

// Меняются все денежные поля, в том числе в результатах сохранённого билета
// и каждого метода прогноза. Суперприз остаётся неизвестным в модели.
function driveScore(score) {
  if (score === null) return null;
  const cost = score.tested * PRICE;
  let fixedPayout = 0;
  for (let i = 1; i < 9; i++) fixedPayout += score.distribution[i] * PAYOUTS[i];
  if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(fixedPayout)) {
    throw new RangeError('Превышена точность денежного расчёта.');
  }
  const payout = score.jackpots ? null : fixedPayout;
  const net = payout === null ? null : payout - cost;
  return { ...score, cost, fixedPayout, payout, net, roi: cost && net !== null ? net / cost : null };
}

export function model(distribution) {
  return driveScore(scoreFields(distribution));
}

export function analyze(draws, options = {}) {
  const stats = analyzeFields(draws, options);
  if (!stats.saved) return stats;
  return { ...stats, saved: { ...stats.saved, score: driveScore(stats.saved.score) } };
}

export function backtest(draws, options = {}) {
  const result = testFields(draws, options);
  return { ...result, frequent: driveScore(result.frequent), rare: driveScore(result.rare),
    overdue: driveScore(result.overdue), saved: driveScore(result.saved) };
}

// For a system with m marked numbers and b bonus choices, sub-tickets
// overlap. Count winning draws exactly, not as independent tickets.
function binomial(n,k) {
  if(k<0||k>n)return 0;
  let c=1;
  for(let i=1;i<=k;i++) c=c*(n-i+1)/i;
  return c;
}

export function systemTicket(main, bonuses) {
  if(!Number.isInteger(main)||main<8||main>20||!Number.isInteger(bonuses)||bonuses<1||bonuses>4)
    throw new RangeError('Отметьте от 8 до 20 чисел в первом поле и от 1 до 4 во втором.');
  const lines=binomial(main,8)*bonuses;
  let prizeWays=0;
  for(let hits=4;hits<=8;hits++) {
    // At 4 hits only a matching bonus pays. At 5–8 hits any bonus pays.
    prizeWays+=binomial(main,hits)*binomial(20-main,8-hits)*(hits===4?bonuses:4);
  }
  return {lines,cost:lines*PRICE,prize:prizeWays/outcomeCount,jackpot:lines/outcomeCount};
}
