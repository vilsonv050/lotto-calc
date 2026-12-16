// «Охота». Одинаковые призы для симметричных категорий.
// Тариф для сравнения на 16.12.2026. Суммы архивных выплат берутся из конкретного тиража.
// https://www.lotonews.ru/draws/archive/oxota/50178 — 4+3
// https://www.lotonews.ru/draws/archive/oxota/50181 — 4+2, 4+0 и младшие
// https://www.lotonews.ru/draws/archive/oxota/50135 — 4+1, 3+3
import {createHunt} from './stoloto-hunt-math.mjs';
export const {K,N,PRICE,PAYOUTS,MULTIPLIERS,CATEGORIES,FIELD,TOTAL,LABELS,FIELD_WAYS,HIT_WAYS,SUM_MIN,SUM_MAX,SUM_WAYS,
  JACKPOT_P,PRIZE_P,normalize,matches,categoryCount,isPrize,drawPayout,model,historical,analyze,forecast,backtest,systemTicket}=createHunt({
  pool:20,size:4,price:150,multipliers:[1],
  tariff:[null,150000,15000,3000,6000,4500,1500,750,675,450,150,150]
});
