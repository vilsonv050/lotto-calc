import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from './stolotoalfa-math.mjs';

// Все восемь завершённых розыгрышей на 17.12.2026 из Лотоновостей (game=4x20alfa).
const rows=`1|2026-12-03 12:00:30|19,15,4,9|11,10,6,15|250|0,0,0,0,0,0,0,1000,0,0,250,250
2|2026-12-04 12:00:30|17,11,18,5|4,16,7,17|250|0,0,0,0,0,0,0,1000,0,0,250,0
3|2026-12-05 12:00:30|14,19,18,3|20,6,18,4|250|0,0,0,0,0,0,0,1000,500,500,250,250
4|2026-12-06 12:00:30|6,15,19,11|1,15,11,3|250|0,0,0,0,0,0,1500,0,0,0,250,250
5|2026-12-07 12:00:30|12,16,17,4|8,5,16,10|250|0,0,0,0,0,0,0,1000,0,0,250,250
6|2026-12-08 12:00:30|18,17,15,9|2,5,3,18|250|0,0,0,0,0,0,0,0,0,0,250,250
7|2026-12-09 15:30:00|7,13,12,2|10,3,18,5|250|0,0,0,0,0,5000,1500,1000,500,500,250,250
8|2026-12-16 13:15:00|9,11,18,1|18,19,4,11|250|0,0,50000,15000,8000,5000,1500,1000,500,500,250,250`.trim().split('\n').map(line=>{
  const [id,stamp,a,b,p,w]=line.split('|');
  return {id:+id,date:stamp.slice(0,10),time:stamp.slice(11),numbers:a.split(',').map(Number),
    second:b.split(',').map(Number),price:+p,payouts:w.split(',').map(Number)};
});
const ticket={numbers:[1,2,3,4],second:[5,6,7,8]};
const hits=a=>a.map(e=>e.hits);
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' != '+b);

test('4×20 Альфа · две независимые четвёрки, симметричные группы',()=>{
  assert.equal(game.TOTAL,23474025);
  assert.equal(game.JACKPOT_P,1/23474025);
  assert.equal(game.PRIZE_P,1-(4060/4845)**2);
  assert.equal(game.HIT_WAYS.reduce((a,b)=>a+b),game.TOTAL);
  assert.deepEqual(game.PAYOUTS,[null,null,50000,15000,8000,5000,1500,1000,500,500,250,250,0,0,0]);
  for(let i=0;i<=4;i++)for(let j=0;j<=4;j++){
    const d={numbers:[...ticket.numbers.slice(0,i),...[9,10,11,12].slice(i)],
      second:[...ticket.second.slice(0,j),...[9,10,11,12].slice(j)]};
    const m=game.matches(ticket,d);
    assert.equal(m.label,i+'+'+j);
    assert.equal(m.category,Math.max(i,j)+'+'+Math.min(i,j));
    assert.equal(m.prize,Math.max(i,j)>=2);
    assert.equal(m.jackpot,i+j===8);
  }
  assert.throws(()=>game.normalize({...ticket,second:[1,2,3,3]}));
  assert.throws(()=>game.normalize({...ticket,numbers:[1,2,3,21]}));
  const identical={numbers:ticket.numbers,second:ticket.numbers};
  assert.ok(game.matches(identical,identical).jackpot);
});

test('4×20 Альфа · за 4+3 или 4+4 нет суммы, частичный итог не выдаётся за полный',()=>{
  const counts=Array(15).fill(0);
  counts[10]=2;counts[11]=1;
  assert.equal(game.model(counts).net,0);
  for(const k of [0,1]){
    const d=counts.slice();d[k]=1;
    const sc=game.model(d);
    assert.deepEqual([sc.hits,sc.jackpots,sc.cost,sc.fixedPayout,sc.missingPayouts,sc.payout,sc.net,sc.roi],
      [4,k===0?1:0,1000,750,1,null,null,null]);
  }
  const exact=rows.at(-1),near={numbers:exact.numbers,second:[18,19,4,12]};
  assert.equal(game.matches(near,exact).index,1);
  const a=game.analyze([exact],{ticket:near}).saved.score;
  assert.equal(a.net,null);
  assert.equal(a.historical.won,null);
  assert.equal(a.historical.hits,1);
  const b=game.backtest([{...near,id:7},exact],{window:1,ticket:near});
  assert.equal(b.frequent.net,null);
  assert.equal(b.saved.payout,null);
  assert.equal(b.saved.historical.missingPayouts,1);
  assert.equal(game.historical([{...exact,payouts:[0,125000,...exact.payouts.slice(2)]}],near).won,125000);
  assert.equal(game.drawPayout(11,rows[1]),null);
  assert.equal(game.drawPayout(12,rows[1]),0);
});

test('4×20 Альфа · проверка частот и пауз всех восьми тиражей',()=>{
  const a=game.analyze(rows,{ticket});
  assert.deepEqual([a.firstId,a.lastId,a.transitions],[1,8,7]);
  assert.deepEqual(hits(a.numbers),[1,1,1,2,1,1,1,0,3,0,3,2,1,1,3,1,3,4,3,0]);
  assert.deepEqual(hits(a.second),[1,1,3,3,3,2,1,1,0,3,3,0,0,0,2,2,1,4,1,1]);
  assert.deepEqual(hits(a.repeats),[4,3,0,0,0]);
  assert.deepEqual(hits(a.secondRepeats),[3,3,0,1,0]);
  assert.deepEqual(hits(a.odd),[0,1,2,5,0]);
  assert.deepEqual(hits(a.secondOdd),[1,1,5,0,1]);
  assert.deepEqual(hits(a.overlap),[1,5,2,0,0]);
  assert.equal(a.sums.find(e=>e.value===51).hits,2);
  assert.deepEqual(a.allSums.filter(e=>e.hits).map(e=>e.value),[70,81,87,88,89,91,95,102]);
  assert.deepEqual([a.numbers[7].current,a.numbers[7].currentCensored],[8,true]);
  const h=a.saved.score.historical;
  assert.deepEqual([h.hits,h.cost,h.won,h.net],[1,2000,250,-1750]);
  assert.deepEqual(h,game.historical(rows,ticket));
});

test('4×20 Альфа · окно 3, 5 проверок, три метода без подсматривания',()=>{
  const f=game.forecast(rows),b=game.backtest(rows);
  assert.equal(f.window,3);
  assert.deepEqual(f.frequent,{numbers:[1,2,9,18],second:[2,3,5,18]});
  assert.deepEqual(f.rare,{numbers:[3,4,5,6],second:[1,6,7,8]});
  assert.deepEqual(f.overdue,f.rare);
  assert.deepEqual([b.tested,b.eligible,b.firstId,b.lastId],[5,5,4,8]);
  for(const key of ['frequent','rare','overdue']){
    const sc=b[key],h=sc.historical;
    assert.deepEqual([h.hits,h.cost,h.won,h.net],[2,1250,500,-750]);
    assert.equal(sc.net,-750);
    const dist=Array(15).fill(0);
    for(let i=3;i<rows.length;i++){
      const before=game.forecast(rows.slice(0,i));
      dist[game.matches(before[key],rows[i]).index]++;
    }
    assert.deepEqual(sc.distribution,dist);
  }
  const sparse=rows.filter(x=>x.id!==5);
  assert.equal(game.analyze(sparse).transitions,5);
  assert.equal(game.backtest(sparse).tested,1);
  assert.equal(game.forecast(sparse,4).ready,false);
});

test('4×20 Альфа · билеты серии и пересекающиеся комбинации',()=>{
  const a=game.ticketSeries(2,3),b=game.ticketSeries(2,3,1,true);
  assert.equal(a.cost,1500);assert.equal(a.cost,b.cost);
  approx(a.prize,1-(1-game.PRIZE_P)**6);
  approx(b.prize,1-(1-game.PRIZE_P)**3);
  const c=game.systemTicket(5,5);
  assert.equal(c.lines,25);assert.equal(c.cost,6250);
  approx(c.jackpot,25/game.TOTAL);
  approx(c.prize,1-((1365+5*455)/4845)**2);
  assert.equal(game.systemTicket(20,20).prize,1);
  assert.throws(()=>game.ticketSeries(0,3));
  assert.throws(()=>game.ticketSeries(1,1,2));
  assert.throws(()=>game.systemTicket(4,21));
});
