import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from './stolotolite-math.mjs';

// № 1 взят из 5x36lite2 («Альфа-Мания»), № 2–44 совпадают в обоих архивах.
const rows=`1|2026-03-14 15:00:00|30,8,17,18,19|200|0,0,2000,200
2|2026-03-21 15:00:00|26,33,7,22,25|200|0,0,2000,200
3|2026-03-23 12:00:30|19,21,30,16,32|200|0,0,0,200
4|2026-03-24 12:00:30|1,21,29,30,5|200|0,0,0,200
5|2026-03-25 12:00:30|1,21,10,15,31|200|0,0,0,200
6|2026-03-26 12:00:30|13,32,30,29,16|200|0,0,0,0
7|2026-03-27 12:00:30|2,25,5,32,4|200|0,0,2000,200
8|2026-03-30 12:00:30|36,9,3,21,27|200|0,0,2000,200
9|2026-03-31 12:00:30|21,8,27,6,5|200|0,0,0,200
10|2026-04-01 12:00:30|34,19,12,22,23|200|0,0,2000,200
11|2026-04-02 12:00:30|20,10,33,12,4|200|0,0,2000,200
12|2026-04-03 12:00:30|11,13,4,9,6|200|0,0,0,200
13|2026-04-04 15:00:00|30,24,13,35,29|200|0,0,2000,200
14|2026-04-18 15:00:00|22,13,23,15,26|200|0,50000,2000,200
15|2026-05-02 15:00:00|29,20,8,28,11|200|2500000,50000,2000,200
16|2026-05-16 15:00:00|7,19,8,6,12|200|0,50000,2000,200
17|2026-05-30 15:00:00|23,8,3,1,14|200|11133200,50000,2000,200
18|2026-06-13 15:00:00|30,21,1,5,32|200|8552700,50000,2000,200
19|2026-06-27 15:00:00|10,11,12,25,23|200|7717700,50000,2000,200
20|2026-07-11 15:00:00|31,10,11,13,3|200|5997300,50000,2000,200
21|2026-07-25 15:00:00|5,31,15,8,7|200|0,50000,2000,200
22|2026-08-08 15:00:00|12,25,15,30,9|200|0,50000,2000,200
23|2026-08-22 15:00:00|3,24,21,16,4|200|0,50000,2000,200
24|2026-09-05 15:00:00|31,35,33,12,3|200|0,50000,2000,200
25|2026-09-19 15:00:00|26,13,18,29,19|200|27569400,50000,2000,200
26|2026-09-30 13:15:00|20,5,34,19,32|200|0,50000,2000,200
27|2026-10-07 13:15:00|1,9,23,10,31|200|0,50000,2000,200
28|2026-10-14 13:15:00|29,6,14,25,20|200|13990500,50000,2000,200
29|2026-10-21 13:15:00|14,12,4,20,22|200|0,50000,2000,200
30|2026-10-28 13:15:00|18,19,30,9,1|200|5000000,50000,2000,200
31|2026-11-04 13:15:00|21,25,17,14,35|200|5000000,50000,2000,200
32|2026-11-11 13:15:00|4,10,33,28,19|200|0,50000,2000,200
33|2026-11-18 13:15:00|25,31,7,28,22|200|0,50000,2000,200
34|2026-11-25 13:15:00|27,34,15,9,29|200|0,50000,2000,200
35|2026-12-02 13:15:00|15,1,36,34,16|200|12859900,50000,2000,200
36|2026-12-09 13:15:00|27,10,35,22,13|200|0,50000,2000,200
37|2026-12-10 10:00:30|27,32,30,7,31|200|0,50000,2000,200
38|2026-12-11 10:00:30|13,19,27,17,11|200|0,50000,2000,200
39|2026-12-12 10:00:30|8,36,21,19,33|200|0,50000,2000,200
40|2026-12-13 10:00:30|26,30,5,33,8|200|0,50000,2000,200
41|2026-12-14 10:00:30|33,35,34,2,23|200|0,50000,2000,200
42|2026-12-15 10:00:30|26,32,36,35,7|200|7208900,50000,2000,200
43|2026-12-16 10:00:30|8,6,17,9,7|200|0,50000,2000,200
44|2026-12-17 10:00:30|17,3,34,15,29|200|0,50000,2000,200`.trim().split('\n').map(line=>{
  const [id,stamp,a,p,w]=line.split('|');
  return {id:+id,date:stamp.slice(0,10),time:stamp.slice(11),numbers:a.split(',').map(Number),
    price:+p,payouts:w.split(',').map(Number)};
});
const numbers=[1,2,3,4,5];
const hits=a=>a.map(e=>e.hits);
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' != '+b);

test('5×36 · одно поле без бонусного числа, четыре категории',()=>{
  assert.equal(game.TOTAL,376992);
  assert.equal(game.JACKPOT_P,1/376992);
  assert.deepEqual(game.HIT_WAYS,[169911,157325,44950,4650,155,1]);
  assert.deepEqual(game.PAYOUTS,[0,0,200,2000,50000,null]);
  assert.equal(game.PRIZE_P,49756/376992);
  for(let i=0;i<=5;i++){
    const d=[...numbers.slice(0,i),...[6,7,8,9,10].slice(i)];
    assert.equal(game.matches(numbers,d),i);
    assert.equal(game.isPrize(i),i>=2);
    assert.equal(game.isJackpot(i),i===5);
  }
  assert.throws(()=>game.normalize([1,1,2,3,4]));
  assert.throws(()=>game.normalize([1,2,3,4,37]));
  assert.throws(()=>game.normalize([1,2,3,4,5,6]));
});

test('5×36 · все 44 тиража, частоты и проверка набора',()=>{
  assert.deepEqual(rows[0].numbers,[30,8,17,18,19]);
  const a=game.analyze(rows,{numbers});
  assert.deepEqual([a.firstId,a.lastId,a.transitions],[1,44,43]);
  assert.deepEqual(hits(a.numbers),[7,2,6,6,7,5,7,9,7,7,5,7,8,4,7,4,5,3,10,5,9,6,6,2,7,5,6,3,8,10,7,7,7,6,6,4]);
  assert.deepEqual(hits(a.repeats),[16,20,7,0,0,0]);
  assert.deepEqual(hits(a.odd),[1,1,14,17,10,1]);
  assert.deepEqual(hits(a.adjacent),[20,18,5,1,0]);
  assert.equal(a.sums.length,156);
  assert.equal(a.sums.find(e=>e.value===68).hits,3);
  assert.equal(game.SUM_WAYS.reduce((x,y)=>x+y),game.TOTAL);
  assert.equal(a.numbers[0].current,9);
  const h=a.saved.score.historical;
  assert.deepEqual([h.hits,h.cost,h.won,h.net],[5,8800,2800,-6000]);
  assert.deepEqual(h,game.historical(rows,numbers));
});

test('5×36 · тираж № 6 без победителей, суперприз № 42 и неполные данные',()=>{
  const none=rows[5],jack=rows[41];
  assert.deepEqual(none.payouts,[0,0,0,0]);
  assert.equal(game.drawPayout(2,none),null);
  assert.equal(game.drawPayout(1,none),0);
  const h=game.historical([jack],jack.numbers);
  assert.deepEqual([h.jackpots,h.won,h.net],[1,7208900,7208700]);
  assert.equal(game.analyze([jack],{numbers:jack.numbers}).saved.score.net,null);
  const d={id:1,numbers:[1,2,20,21,22],price:null,payouts:null};
  const r=game.historical([d],numbers);
  assert.deepEqual([r.hits,r.missingPrices,r.missingPayouts,r.cost,r.won,r.net],[1,1,1,null,null,null]);
  assert.equal(game.drawPayout(4,{payouts:[0,50000,2000]}),null);
});

test('5×36 · окно 10, 34 проверки, результат каждого метода',()=>{
  const f=game.forecast(rows),b=game.backtest(rows);
  assert.equal(f.window,10);
  assert.deepEqual(f.frequent,[7,8,17,27,33]);
  assert.deepEqual(f.rare,[4,12,14,18,20]);
  assert.deepEqual(f.overdue,f.rare);
  assert.deepEqual([b.tested,b.eligible,b.firstId,b.lastId],[34,34,11,44]);
  for(const key of ['frequent','rare','overdue']){
    const sc=b[key],h=sc.historical;
    assert.deepEqual([h.hits,h.cost,h.won,h.net],[4,6800,800,-6000]);
    assert.equal(sc.net,-6000);
    const dist=Array(6).fill(0);
    for(let i=10;i<rows.length;i++){
      const before=game.forecast(rows.slice(0,i));
      dist[game.matches(before[key],rows[i].numbers)]++;
    }
    assert.deepEqual(sc.distribution,dist);
  }
  const sparse=rows.filter(x=>x.id!==38);
  assert.equal(game.backtest(sparse).tested,27);
  assert.equal(game.forecast(sparse,7).ready,false);
  assert.equal(game.backtest(rows,{limit:3}).firstId,42);
});

test('5×36 · развёрнутый набор и независимые билеты',()=>{
  const a=game.ticketSeries(2,3),b=game.ticketSeries(2,3,1,true);
  assert.equal(a.cost,1200);assert.equal(a.cost,b.cost);
  approx(a.prize,1-(1-game.PRIZE_P)**6);
  approx(b.prize,1-(1-game.PRIZE_P)**3);
  const c=game.systemTicket(6);
  assert.equal(c.lines,6);assert.equal(c.cost,1200);
  approx(c.jackpot,6/game.TOTAL);
  approx(c.prize,1-(142506+6*27405)/game.TOTAL);
  assert.equal(game.systemTicket(5).prize,game.PRIZE_P);
  assert.equal(game.systemTicket(36).jackpot,1);
  assert.throws(()=>game.systemTicket(4));
  assert.throws(()=>game.systemTicket(37));
});
