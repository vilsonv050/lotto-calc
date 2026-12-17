// «4×20 Альфа». Диапазоны и симметричные группы общие с «Охотой».
// https://www.stoloto.ru/4x20alfa/rules — фиксирован приз за 2+1.
// https://www.lotonews.ru/draws/archive/4x20alfa/8 — пример других сумм.
// У 4+4 и 4+3 до № 8 включительно нет опубликованной выплаты победителю.
import {createHunt} from './stoloto-hunt-math.mjs';

const game=createHunt({
  size:4,pool:20,price:250,multipliers:[1],
  tariff:[null,null,50000,15000,8000,5000,1500,1000,500,500,250,250]
});
export const {K,N,PRICE,PAYOUTS,CATEGORIES,FIELD,TOTAL,LABELS,FIELD_WAYS,HIT_WAYS,
  SUM_MIN,SUM_MAX,SUM_WAYS,JACKPOT_P,PRIZE_P,normalize,matches,categoryCount,
  isPrize,drawPayout,historical,systemTicket}=game;
export const WINDOW=3;
export const isJackpot=k=>k===0;

export function ticketSeries(tickets,draws,factor=1,identical=false){
  if(![tickets,draws].every(v=>Number.isSafeInteger(v)&&v>0)||factor!==1)
    throw new RangeError('Нужны целые положительные количества билетов и тиражей, множитель ×1.');
  const lines=tickets*draws,cost=lines*PRICE;
  if(!Number.isSafeInteger(cost))throw new RangeError('Превышена точность денежного расчёта.');
  const trials=identical?draws:lines;
  const chance=p=>trials===1?p:-Math.expm1(trials*Math.log1p(-p));
  return {tickets,draws,lines,trials,cost,factor,prize:chance(PRIZE_P),jackpot:chance(JACKPOT_P)};
}

export function model(distribution) {
  const score=game.model(distribution);
  const missingPayouts=distribution[0]+distribution[1];
  if(missingPayouts)score.payout=score.net=score.roi=null;
  return {...score,missingPayouts};
}
function complete(score){
  return {...score,...model(score.distribution)};
}
export function analyze(draws,options) {
  const stats=game.analyze(draws,options);
  if(stats.saved)stats.saved.score=complete(stats.saved.score);
  return stats;
}
export function forecast(draws,window=WINDOW) {
  return game.forecast(draws,window);
}
export function backtest(draws,{window=WINDOW,...options}={}) {
  const result=game.backtest(draws,{window,...options});
  for(const key of ['frequent','rare','overdue','saved'])if(result[key])result[key]=complete(result[key]);
  return result;
}
