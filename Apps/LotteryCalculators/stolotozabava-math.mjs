// «Забава от Русского лото» и «Всё или ничего» используют одни тиражи.
// Для сравнения фиксируем ×1 по № 193941, в истории берём реальные цены и призы.
// https://www.lotonews.ru/draws/archive/zabavaloto/193941
import {createTicketGame} from './stoloto-ticket-math.mjs';

export const game=createTicketGame({
  size:12,pool:24,price:150,symmetric:true,tariff:[null,30000,3000,600,150],
  multipliers:[1,2,3,4,5,10,20,30,50,100]
});
export const SAMPLE_ID=193941;

// Два фиксированных билета в одном розыгрыше зависят друг от друга.
// Четыре непересекающиеся группы — общие, только А, только Б, ни в одном.
const choose=(n,k)=>{
  if(k<0||k>n)return 0;
  let c=1;
  for(let i=1;i<=k;i++)c=c*(n-i+1)/i;
  return c;
};
function outcomes(overlap){
  let either=0,both=0,jackpot=0,total=0;
  const other=12-overlap;
  for(let common=0;common<=overlap;common++){
    for(let a=0;a<=other;a++)for(let b=0;b<=other;b++){
      const ways=choose(overlap,common)*choose(other,a)*choose(other,b)*choose(overlap,12-common-a-b);
      if(!ways)continue;
      total+=ways;
      const x=common+a,y=common+b;
      const winA=game.categoryIndex(x)<5,winB=game.categoryIndex(y)<5;
      if(winA||winB)either+=ways;
      if(winA&&winB)both+=ways;
      if(game.isJackpot(x)||game.isJackpot(y))jackpot+=ways;
    }
  }
  if(total!==game.TOTAL)throw new Error('Не учтены все комбинации.');
  return Object.freeze({either,both,jackpot});
}
const byOverlap=Array.from({length:13},(_,k)=>outcomes(k));

export function compareTickets(first,second,draws=1,factor=1){
  const overlap=game.matches(first,second);
  const {cost}=game.ticketSeries(2,draws,factor);
  const counts=byOverlap[overlap];
  const chance=ways=>-Math.expm1(draws*Math.log1p(-ways/game.TOTAL));
  return {overlap,cost,counts,either:chance(counts.either),both:chance(counts.both),jackpot:chance(counts.jackpot)};
}
