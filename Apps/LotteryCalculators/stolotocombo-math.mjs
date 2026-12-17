// Остатки сладки / Безумное комбо. Модель для сравнения по тарифу от 16.12.2026.
// https://www.stoloto.ru/ostatki-sladki/rules
// https://www.lotonews.ru/draws/archive/ostatki-sladki/27706
import {createTicketGame} from './stoloto-ticket-math.mjs';
export const {K,N,PRICE,MULTIPLIERS,CATEGORIES,PAYOUTS,TOTAL,HIT_WAYS,PRIZE_P,PREVIOUS_P,JACKPOT_P,SUM_MIN,SUM_MAX,SUM_WAYS,
    categoryIndex,categoryCount,isPrize,isJackpot,drawPayout,normalize,matches,complement,ticketSeries,
    model,historical,analyze,forecast,backtest}=createTicketGame({
  size:12,pool:24,price:15,symmetric:true,tariff:[null,750,150,60,20],multipliers:[1,2,3,4,5,10,20,50,100]
});
