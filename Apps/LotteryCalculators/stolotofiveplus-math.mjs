// Модель ×1 на 16.12.2026. Суммы двух старших категорий заранее не подставляются.
// https://www.lotonews.ru/draws/archive/5x36plus/171756 — 4, 3 и 2 совпадения
// https://www.lotonews.ru/draws/archive/5x36plus/169564 — пример при пороге 3
import {createPlus} from './stoloto-plus-math.mjs';

export const {N,K,MAX_MAIN,PRICE,PAYOUTS,CATEGORIES,CATEGORY_LABELS,MAIN_TOTAL,TOTAL,LABELS,HIT_WAYS,
  SUM_MIN,SUM_MAX,SUM_WAYS,PRIZE_P,THREE_PLUS_P,JACKPOT_P,systemTicket,normalize,matches,model,drawPayout,
  prizeThreshold,isPrize,historical,analyze,forecast,backtest}=createPlus({
    pool:36,size:5,price:75,maxMain:20,payouts:[null,null,7500,750,75]
  });
