// «5×36» / «Альфа-Мания», одно поле. У «Спортлото 5 из 36» другая механика.
// https://www.lotonews.ru/legal/ — «ВГЛ 1 Спорт», алгоритм № 1.
// https://www.lotonews.ru/draws/archive/5x36lite/44 — три младшие выплаты.
import {createTicketGame} from './stoloto-ticket-math.mjs';

const game=createTicketGame({size:5,pool:36,price:200,tariff:[null,50000,2000,200]});
export const {K,N,PRICE,PAYOUTS,CATEGORIES,TOTAL,HIT_WAYS,PRIZE_P,JACKPOT_P,SUM_MIN,SUM_MAX,SUM_WAYS,
  normalize,matches,model,isJackpot,ticketSeries}=game;
export const WINDOW=10;
export const LABELS=Object.freeze(HIT_WAYS.map((_,k)=>String(k)));
export const isPrize=k=>Number.isInteger(k)&&k>=2&&k<=K;
export const categoryCount=d=>d?.payouts?.length===CATEGORIES&&Array.isArray(d.payouts)?CATEGORIES:null;
export const drawPayout=(k,d)=>!isPrize(k)?0:categoryCount(d)===null?null:game.drawPayout(k,d);

// Правила «5×36» предусматривают четыре категории. Отсутствие суммы
// в архиве не меняет статус выигрыша даже для младшей категории.
const missing=Object.freeze([0,0,0,0]);
const checkRows=rows=>rows.map(d=>categoryCount(d)===null?{...d,payouts:missing}:d);
export function historical(draws,numbers){
  return game.historical(checkRows(draws),numbers);
}
export function analyze(draws,options) {
  const stats=game.analyze(draws,options);
  if(stats.saved)stats.saved.score.historical=historical(draws,stats.saved.numbers);
  return stats;
}
export function forecast(draws,window=WINDOW) {
  return game.forecast(draws,window);
}
export function backtest(draws,{window=WINDOW,...options}={}) {
  return game.backtest(checkRows(draws),{window,...options});
}

function choose(n,k){
  if(k<0||k>n)return 0;
  let ways=1;
  for(let i=1;i<=k;i++)ways=ways*(n-i+1)/i;
  return ways;
}
// В развёрнутом наборе выигрыш есть, если из отмеченных чисел выпали хотя бы два.
export function systemTicket(main){
  if(!Number.isInteger(main)||main<K||main>N)throw new RangeError('Отметьте от 5 до 36 чисел.');
  const lines=choose(main,K);
  const winners=TOTAL-choose(N-main,K)-main*choose(N-main,K-1);
  return {lines,cost:lines*PRICE,prize:winners/TOTAL,jackpot:lines/TOTAL};
}
