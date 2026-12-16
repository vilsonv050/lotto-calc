// «Охота. Вызов» и «Проще, чем дважды два» — один розыгрыш с двумя вариантами оформления.
// Тариф для сравнения на 16.12.2026. Суммы архивных выплат берутся из конкретного тиража.
// https://www.lotonews.ru/draws/archive/oxota-vyzov/347106 — семь фиксированных призов
// https://www.stoloto.ru/dvazhdydva — выбор чисел и ставка
import {createHunt} from './stoloto-hunt-math.mjs';
export const {K,N,PRICE,PAYOUTS,MULTIPLIERS,CATEGORIES,FIELD,TOTAL,LABELS,FIELD_WAYS,HIT_WAYS,SUM_MIN,SUM_MAX,SUM_WAYS,
  JACKPOT_P,PRIZE_P,normalize,matches,categoryCount,isPrize,drawPayout,model,historical,analyze,forecast,backtest,systemTicket}=createHunt({
  pool:26,size:2,price:20,multipliers:[1,2,3,4,5,10,20,50,100],
  tariff:[null,1000,1000,40,40,40,20,20]
});
