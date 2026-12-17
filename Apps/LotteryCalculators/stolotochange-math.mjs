// Удача на сдачу. Модель для сравнения по тарифу от 16.12.2026.
// https://www.stoloto.ru/udachanasdachu/rules
// https://www.lotonews.ru/draws/archive/udachanasdachu/1420
import {createTicketGame} from './stoloto-ticket-math.mjs';
export const {K,N,PRICE,MULTIPLIERS,CATEGORIES,PAYOUTS,TOTAL,HIT_WAYS,PRIZE_P,PREVIOUS_P,JACKPOT_P,SUM_MIN,SUM_MAX,SUM_WAYS,
    categoryIndex,categoryCount,isPrize,isJackpot,drawPayout,normalize,matches,complement,ticketSeries,
    model,historical,analyze,forecast,backtest}=createTicketGame({
  size:6,pool:36,price:30,tariff:[null,3000,450,60,30,15]
});
