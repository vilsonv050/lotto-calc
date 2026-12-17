// «Золотое кольцо от Русского лото» — 24 числа, центр свободен.
// https://www.stoloto.ru/goldenring/rules
// https://www.lotonews.ru/draws/archive/goldenring/1
// У обеих игр одинаковые линии и рамка. Границы берём из отдельного архива.
import * as bingo from './stolotoexpress-math.mjs';
export const {positions,LINES,FRAME,METHODS,validTicket,sampleTicket,outcome,
  lineProbability,frameProbability,historical,forecast,backtest}=bingo;
export const PRICE=100;
export const MULTIPLIERS=Object.freeze([...bingo.MULTIPLIERS]);
export const FIXED=Object.freeze([null,200000,7000,200,100]);
const limits=[28,5,10,25,35];

export function quote(tickets,multiplier,draws,price=PRICE){
  if(!Number.isInteger(draws)||draws<1||draws>7)throw new RangeError('Укажите от 1 до 7 тиражей.');
  const {one}=bingo.quote(tickets,multiplier,1,price);
  if(!Number.isSafeInteger(one*draws*100))throw new RangeError('Стоимость вне диапазона расчёта.');
  return {one,cost:one*draws};
}

export function typicalColumns(ticket){
  return validTicket(ticket)&&ticket.every((v,i)=>Math.floor((v-1)/15)===positions[i].col);
}

// Отдельная модель для известных правил. Данные оператора не перезаписываются.
export function tariff(draw){
  if(!Number.isInteger(draw?.id)||draw.id<1||draw.id>135||!Array.isArray(draw.rounds)||
     draw.rounds.length!==5||!limits.every((n,i)=>n===draw.rounds[i])||
     !Array.isArray(draw.payouts)||draw.payouts.length!==5)return draw;
  return {...draw,payouts:draw.payouts.map((v,i)=>i>0&&v===0?FIXED[i]:v)};
}

export function analyze(draws){
  const stats=bingo.analyze(draws);
  for(const entry of stats.numbers)entry.early=0;
  for(const d of draws){
    for(const n of d.numbers.slice(0,5))stats.numbers[n-1].early++;
  }
  return stats;
}
