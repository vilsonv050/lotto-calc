// Спортлото 4 из 20 Мини — https://www.stoloto.ru/4x20mini
// Цена обычной линии и число категорий на 16.12.2026. Денежные результаты
// по архиву берутся исключительно из опубликованных данных каждого тиража.
import { createFour } from './stoloto-four-math.mjs';
export { TOTAL, FIELD, LABELS, FIELD_WAYS, SUM_WAYS, HIT_WAYS, JACKPOT_P, PRIZE_11, PRIZE_12,
  normalize, categoryCount, isPrize, drawPayout, historical, forecast, backtest } from './stoloto-four-math.mjs';
export const {PRICE,CATEGORIES,PRIZE_P,matches,analyze,systemTicket}=createFour(80,11);
