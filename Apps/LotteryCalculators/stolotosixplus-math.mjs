// Модель ×1 на 16.12.2026. Сумма главного приза заранее неизвестна.
// https://media.stoloto.ru/article/vstrecajte-novuu-lotereu-sportloto-6-iz-45-plus-ot-stoloto — 6+0 и 5
// https://www.lotonews.ru/draws/archive/6x45plus/12731 — 5 совпадений, 3 и 2
// https://www.lotonews.ru/draws/archive/6x45plus/12773 — 4 совпадения
import {createPlus} from './stoloto-plus-math.mjs';

export const {N,K,MAX_MAIN,PRICE,PAYOUTS,CATEGORIES,CATEGORY_LABELS,MAIN_TOTAL,TOTAL,LABELS,HIT_WAYS,
  SUM_MIN,SUM_MAX,SUM_WAYS,PRIZE_P,THREE_PLUS_P,JACKPOT_P,systemTicket,normalize,matches,model,drawPayout,
  prizeThreshold,isPrize,historical,analyze,forecast,backtest}=createPlus({
    pool:45,size:6,price:100,maxMain:19,payouts:[null,1000000,150000,10000,500,100]
  });
