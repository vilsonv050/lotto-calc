// «Рапидо Про». Классика ×1, 16.12.2026.
// https://www.stoloto.ru/rapidopro — 8 из 20 и 1 из 4.
// https://www.lotonews.ru/draws/archive/rapidopro/379498 — 7+1, 7+0.
// https://www.lotonews.ru/draws/archive/rapidopro/379502 — от 6+1 до 4+1.
import { priceModel } from './stoloto-rapido-prices.mjs';

// Сопоставление полей и архивные начисления не используют модельный тариф.
export {
  TOTAL, LABELS, HIT_WAYS, PRIZE_P, JACKPOT_P, SUM_WAYS,
  normalize, matches, historical, forecast,
} from './stolotorapido-math.mjs';

export const PRICE = 250;
export const PAYOUTS = Object.freeze([null, null, 62500, 12500, 2500, 1250, 750, 500, 250, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

export const { model, analyze, backtest, systemTicket } = priceModel(PRICE, PAYOUTS);
