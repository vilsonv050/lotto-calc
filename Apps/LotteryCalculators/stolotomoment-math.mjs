// «Лови момент» — готовый билет 8/20 + 1/4. Тариф на 17.12.2026.
// https://www.stoloto.ru/lovi_moment
// https://www.lotonews.ru/draws/archive/lovi_moment
// Пространство исходов и порядок категорий совпадают с «Рапидо Старт».
// Денежные результаты пересчитываются только по собственному тарифу игры.
import * as fields from './stolotorapido-math.mjs';
export const { LABELS, TOTAL, HIT_WAYS, PRIZE_P, JACKPOT_P, SUM_WAYS,
  normalize, matches, historical, forecast } = fields;
export const PRICE = 7;
export const PAYOUTS = Object.freeze([null,5000,500,100,80,50,30,10,7,0,0,0,0,0,0,0,0,0]);
export const MULTIPLIERS = Object.freeze([1,2,3,4,5,10,20,50,100]);

export function ticketSeries(count, multiplier=1) {
  if (!Number.isInteger(count) || count < 1 || count > 1000) throw new RangeError('Укажите от 1 до 1 000 билетов.');
  if (!MULTIPLIERS.includes(multiplier)) throw new RangeError('Недопустимый множитель.');
  return {count, multiplier, cost: PRICE * count * multiplier};
}

function byTariff(score) {
  const cost = score.tested * PRICE;
  const fixedPayout = score.distribution.reduce((sum,hits,i)=>sum + hits * (PAYOUTS[i] ?? 0), 0);
  if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(fixedPayout)) throw new RangeError('Превышена точность денежного расчёта.');
  const payout = score.jackpots ? null : fixedPayout;
  const net = payout === null ? null : payout - cost;
  return {...score, cost, fixedPayout, payout, net, roi: cost && net !== null ? net/cost : null};
}

export function model(distribution) {
  return byTariff(fields.model(distribution));
}

export function analyze(draws, options) {
  const result = fields.analyze(draws, options);
  if (result.saved) result.saved.score = byTariff(result.saved.score);
  return result;
}

export function backtest(draws, options) {
  const result = fields.backtest(draws, options);
  for (const key of ['frequent','rare','overdue','saved']) {
    if (result[key]) result[key] = byTariff(result[key]);
  }
  return result;
}
