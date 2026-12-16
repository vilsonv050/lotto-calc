// «Рапидо Ультра». Классика 8/20 + 1/4, одна линия ×1. Модель без
// дополнительных способов игры, распределительных надбавок и налогов.
// https://www.stoloto.ru/rapidoultra
// https://www.stoloto.ru/press/news/2026/12/15/s-15-dekabrya-v-rapido-ultra-izmenitsa-cena-bileta?from=news
// https://www.lotonews.ru/draws/archive/rapidoultra/47486 — 8+0 и от 7+0 до 4+1
// https://www.lotonews.ru/draws/archive/rapidoultra/47480 — 7+1
import { priceModel } from './stoloto-rapido-prices.mjs';

// Сопоставление полей и архивные начисления не используют модельный тариф.
export {
  TOTAL, LABELS, HIT_WAYS, PRIZE_P, JACKPOT_P, SUM_WAYS,
  normalize, matches, historical, forecast,
} from './stolotorapido-math.mjs';

export const PRICE = 390;
export const PAYOUTS = Object.freeze([null, 195000, 58500, 7800, 2730, 2340, 1950, 780, 780, 0, 0, 0, 0, 0, 0, 0, 0, 0]);


export const { model, analyze, backtest, systemTicket } = priceModel(PRICE, PAYOUTS);
