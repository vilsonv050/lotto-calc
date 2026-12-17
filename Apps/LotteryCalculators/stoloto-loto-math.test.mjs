import { test } from 'node:test';
import assert from 'node:assert/strict';
import { METHODS,column,LINES,probabilities,quote,outcome,historical,forecast,backtest,analyze,
  sampleTicket,validTicket } from './stoloto-loto-math.mjs';

const seq=(n,start=1)=>Array.from({length:n},(_,i)=>i+start);
const close=(p,q)=>assert.ok(Math.abs(p-q)<1e-14*Math.max(p,q)+2e-15,`${p} ≠ ${q}`);
const ticket=[1,21,41,61,81,11,31,51,71,82,2,12,32,52,72,3,13,33,53,73,4,22,42,62,83,14,23,43,63,84];
const draw=(id,numbers,rounds=null,price=150)=>({id,numbers,rounds,price,notPlayed:seq(90).filter(x=>!numbers.includes(x))});
const parse=s=>{
  const [id,stamp,ns,price,pay,ends,left]=s.split('|');
  const nums=v=>v?v.split(',').map(Number):[];
  return {id:+id,date:stamp.split(' ')[0],time:stamp.split(' ')[1],numbers:nums(ns),price:+price,
    payouts:nums(pay),rounds:nums(ends),notPlayed:nums(left)};
};
function choose(n,k){
  if(k<0||k>n)return 0;
  let c=1;
  for(let i=1;i<=Math.min(k,n-k);i++)c=c*(n-i+1)/i;
  return c;
}
// Независимая сверка. Перебираем число выпавших чисел в каждой строке,
// затем дополняем исход до длины тиража числами вне билета.
test('Все 91 позиции и четыре вероятности закрытия',()=>{
  const counts=Array.from({length:31},()=>({row:0,pair:0,field:0,ticket:0}));
  function walk(i,sum,ways,rows,upper){
    if(i===6){
      const o=counts[sum];
      if(rows)o.row+=ways;
      if(rows>=2)o.pair+=ways;
      if(upper===3||rows-upper===3)o.field+=ways;
      if(rows===6)o.ticket+=ways;
      return;
    }
    for(let n=0;n<=5;n++)walk(i+1,sum+n,ways*choose(5,n),rows+(n===5),upper+(i<3&&n===5));
  }
  walk(0,0,1,0,0);
  for(const m of seq(91,0)){
    const p=probabilities(m);
    for(const key of Object.keys(p)){
      const expected=counts.reduce((sum,c,n)=>sum+c[key]*choose(60,m-n),0)/choose(90,m);
      close(p[key],expected);
      if(m)assert.ok(p[key]>=probabilities(m-1)[key]);
    }
  }
  assert.ok(Math.abs(probabilities(10).pair*choose(90,10)-15)<1e-12);
  assert.ok(Math.abs(probabilities(15).field*choose(90,15)-2)<1e-12);
  assert.throws(()=>probabilities(91),RangeError);
});
test('Две строки могут относиться к разным полям. Оба особых условия считаются отдельно',()=>{
  const order=[...seq(5),...seq(5,16),...seq(10,6),...seq(10,21)];
  const r=outcome(draw(1,order,[5,20,30]),seq(30));
  assert.deepEqual(r.lineMoves,[5,15,20,10,25,30]);
  assert.deepEqual(r.fieldMoves,[20,30]);
  assert.equal(r.ticketMove,30);
  assert.equal(r.home,true);
  assert.equal(r.russian,false);
  assert.equal(r.lineMatch,true);
  assert.equal(r.fieldMatch,true);
  assert.equal(r.ticketRound,3);
  const a=outcome(draw(2,seq(90),[7,35,67,90]),seq(30));
  assert.equal(a.russian,true);
  assert.equal(a.lineMatch,false);
  assert.equal(a.fieldMatch,false);
  assert.equal(a.ticketRound,0);
  assert.equal(a.matched,30);
});
test('Порядок строк и незакрытые поля. Пустой тур не создаёт второе совпадение',()=>{
  const a=draw(1,seq(89),[5,15,30,30,30,89]);
  assert.equal(outcome(a,seq(30)).ticketRound,3);
  const b=outcome(a,[...seq(29),90]);
  assert.equal(b.ticketMove,null);
  assert.deepEqual(b.fieldMoves,[15,null]);
  assert.equal(b.matched,29);
  assert.equal(b.ticketRound,0);
  const c=outcome(draw(2,seq(89)),ticket);
  assert.equal(c.ticketRound,null);
  assert.equal(c.fieldMatch,null);
  assert.equal(c.lineMatch,null);
});
test('Ошибки заполнения и противоречия источника отклоняются',()=>{
  assert.equal(validTicket(ticket),true);
  for(const t of [[],[...seq(29),1],seq(30,0),[...seq(29),91],Array(30),seq(31),[...seq(29),45.2]]){
    assert.equal(validTicket(t),false);assert.throws(()=>historical([],t),RangeError);
  }
  const d=draw(2,seq(87));
  assert.throws(()=>analyze([d,d]),RangeError);
  assert.throws(()=>analyze([{...d,notPlayed:[1,89,90]}]),RangeError);
  assert.throws(()=>analyze([{...d,rounds:[6,19,88]}]),RangeError);
  assert.throws(()=>analyze([{...d,rounds:[6,5,87]}]),RangeError);
  assert.throws(()=>analyze([draw(1,[1,1,5,6])]),RangeError);
  assert.throws(()=>backtest([],{window:0}),RangeError);
});
test('Цена по каждому тиражу. Контрольная сумма победителя не становится выигрышем образца',()=>{
  assert.deepEqual(quote(3,8,150),{one:450,cost:3600});
  assert.deepEqual(quote(3,8,null),{one:null,cost:null});
  assert.throws(()=>quote(0,1,150),RangeError);
  const d=draw(1,seq(89),[5,15,30,89],200);
  d.payouts=[50000,2500000,3000000,150];
  const r=historical([d,draw(2,seq(90),null,150)],seq(30));
  assert.equal(r.hits,2);assert.equal(r.cost,350);assert.equal(r.won,null);assert.equal(r.net,null);
  assert.equal(historical([{...d,price:null}],seq(30)).cost,null);
});
test('Паузы обрываются при разрыве в номерах. Неполные интервалы исключаются из среднего',()=>{
  const a=analyze([draw(1,[1,2]),draw(2,[2]),draw(3,[2,1]),draw(5,[2]),draw(6,[3])]);
  assert.equal(a.missing,1);
  assert.equal(a.numbers[0].meanGap,1);
  assert.equal(a.numbers[0].record,1);
  assert.equal(a.numbers[0].current,2);
  assert.equal(a.numbers[0].currentCensored,true);
  assert.equal(a.numbers[1].current,1);
  assert.equal(a.numbers[1].currentCensored,false);
  assert.equal(a.numbers[0].average,1.5);
});
test('Прогноз и примеры сохраняют девять диапазонов и пять чисел в строке',()=>{
  const pred=forecast([draw(1,seq(90))],{window:1});
  assert.deepEqual(pred.frequent.slice(0,5),[1,20,40,60,80]);
  assert.deepEqual(pred.frequent,pred.rare);
  for(const t of [...METHODS.map(m=>pred[m]),...seq(24).map(()=>sampleTicket())]){
    assert.equal(validTicket(t),true);
    for(const line of LINES){
      const cols=line.map(i=>column(t[i]));
      assert.equal(new Set(cols).size,5);
      assert.deepEqual(cols,cols.slice().sort((a,b)=>a-b));
    }
    for(const start of [0,15])assert.equal(new Set(t.slice(start,start+15).map(column)).size,9);
  }
});
test('Скользящее окно без подсматривания и заново после пропуска',()=>{
  const rows=seq(40).map(id=>draw(id>20?id+1:id,seq(90).filter(v=>(v*7+id)%11!==0),null,id+1));
  const result=backtest(rows,{window:5});
  assert.equal(result.tested,30);
  assert.equal(forecast(rows.slice(0,22),{window:5}).ready,false);
  for(const method of METHODS){
    const hits=Array(31).fill(0);
    for(let i=5;i<rows.length;i++){
      const prior=rows.slice(i-5,i);
      if(rows[i].id!==prior[0].id+5)continue;
      const t=forecast(prior,{window:5})[method];
      hits[outcome(rows[i],t).matched]++;
    }
    assert.deepEqual(hits,result[method].matched);
  }
  const last=backtest(rows,{window:5,limit:1});
  assert.equal(last.tested,1);
  assert.equal(last.lastId,41);
});
test('Русское лото № 1901 и Жилищная лотерея № 733. Порядок ходов и остаток из архива',()=>{
  const russian=parse('1901|2026-12-16 21:00:00|11,66,24,23,41,2,19,22,18,57,3,61,33,56,37,48,12,34,68,69,80,73,42,46,1,89,10,8,30,44,60,52,86,49,84,29,51,58,75,32,17,67,63,70,53,62,7,13,38,6,83,59,90,28,45,20,40,15,31,74,21,78,43,65,55,9,25,36,64,35,71,14,39,16,77,81,79,54,85,72,50,5,4,76,47,87|150|50000,200000,200000,500,300,300,300,200,200,200,150,150,150,150,150,150,150,150|13,43,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86|26,27,82,88');
  const home=parse('733|2026-12-12 16:45:00|15,57,75,12,50,47,40,7,84,89,68,29,30,82,25,38,26,32,81,2,53,14,33,69,48,36,83,44,72,42,35,74,4,41,39,78,70,10,22,19,63,59,9,11,23,88,61,73,6,1,52,76,46,49,45,34,16,58,71,77,3,67,86,31,37,80,18,60,17,85,20,27,28,54,8,64,56,90,5,24,62,13,65,55,66,51|150|120000,2500000,50000,750,750,500,500,500,300,300,300,200,200,200,150,150,150,150,150,150,150|10,41,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86|21,43,79,87');
  const a=outcome(russian,ticket),b=outcome(home,ticket);
  assert.deepEqual(a.lineMoves,[76,null,80,48,83,72]);
  assert.deepEqual(a.fieldMoves,[null,83]);
  assert.equal(a.matched,29);assert.equal(a.ticketMove,null);
  assert.deepEqual(b.lineMoves,[null,86,51,82,81,null]);
  assert.deepEqual(b.fieldMoves,[null,null]);
  assert.equal(b.matched,28);assert.equal(b.ticketMove,null);
});
test('Жилищная лотерея № 71 и Русское лото № 1403. Повторные границы и пустой остаток',()=>{
  const home=parse('71|2014-04-06 08:15:00|73,14,68,8,33,86,78,18,67,30,7,40,59,82,31,21,85,66,46,13,63,26,41,62,12,54,77,44,90,60,20,84,80,5,42,58,71,9,36,61,70,75,35,19,89,1,3,53,2,52,45,37,47,74,50,55,15,6,81,22,65,29,43,83,10,88,48,38,11,16,24,27,64,28,51,87,17,56,4,79,34,39,49,76,69,72,25|50|50000,500000,333333,0,0,0,1000,700,500,300,200,100,60|6,37,67,67,67,67,70,71,72,73,74,75,87|23,32,57');
  const russian=parse('1403|2021-08-28 18:30:00|18,69,4,1,11,34,80,30,86,5,70,13,14,71,47,22,88,15,39,10,43,60,67,32,24,12,54,37,57,87,19,44,66,52,50,84,8,40,28,21,20,9,6,73,89,83,36,85,35,53,27,2,77,82,81,26,55,68,79,78,38,17,25,42,56,64,41,16,63,49,31,74,46,58,23,48,62,51,29,45,59,90,61,72,33,75,3,76,7,65|100|62500,100000,100000,100000,100000,100000,100000,100000,30769,7000,7000,3000,3000,1000,1000,500,500,200,200,150,150,150,150,125,125,125,100,100,100,100,50,50,50|7,35,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90|');
  assert.deepEqual(home.rounds.slice(2,6),[67,67,67,67]);
  assert.equal(outcome(home,home.numbers.slice(37,67)).ticketRound,3);
  assert.equal(outcome(russian,ticket).matched,30);
  assert.equal(russian.notPlayed.length,0);
});
