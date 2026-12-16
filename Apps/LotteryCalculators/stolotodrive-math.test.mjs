import test from 'node:test';
import assert from 'node:assert/strict';
import * as drive from './stolotodrive-math.mjs';
import * as start from './stolotorapido-math.mjs';

const all = Array.from({length:20}, (_,i) => i+1);
const ticket = {numbers:all.slice(0,8),bonus:1};
const total = a => a.reduce((r,n) => r+n,0);
const rows = (items,first=1) => items.map((item,i) => ({...item,id:first+i}));

// Отдельный срез «Рапидо Драйв» №28704–29003.
// https://www.lotonews.ru/draws/archive/rapidodrive
// Первые пять шестнадцатеричных цифр — маска 20 чисел, последняя — второе поле.
// Частоты и прогнозы пересчитаны независимо по каждому предыдущему окну.
const sample = rows(`
b2b201 0ac954 08e781 c221e4 129722 4c1a93 10e353 062e92 26c462 879812 1491b4 08ae54 83d484 381274 a442b1
60a563 6511c3 2c6d01 403d31 84d1a1 6091b4 d0d053 1e0933 e82923 493854 951492 9228e2 168aa3 507a13 540ab4
4da053 339a04 071563 38e603 3d20a3 4c9252 b15881 226744 886d44 196464 0e9944 744941 927903 8d9062 f94011
7801e1 926614 8a30e4 30ae14 5d3802 13b212 0a7854 588962 8f2421 c43194 3cd101 e44262 6185c2 095273 324d82
b022e2 f0a882 7882c1 d18264 c819a1 292933 834d41 4d40d1 4b1852 224d91 726033 ca3414 511d82 45e212 758094
4582b4 2c1593 0f08e1 661311 45a893 4941d3 948d24 320673 40a2f4 4e8644 069742 2478c3 6807a1 644742 74d404
a55183 690354 cac481 a0c6a3 5a4452 706b02 48c951 2541b4 447892 6c1892 cc0d13 8a1653 4eb083 84a1d1 0a5cc3
496c43 0555c1 198a92 24d681 784644 675044 203dc2 315941 150ba4 706253 138351 1ba181 62c863 485ac2 07e483
c82991 646a23 076891 895924 835922 514172 c5e044 1a6923 516581 958522 007b52 817a84 e0a4c3 ad1052 500fa1
2e2851 6221e3 ec00d1 c95412 751a04 b50942 f68404 ba0e02 c03c91 f98082 0c53c1 c1c513 d111c2 82d702 a09173
ad9101 559a01 750a42 905aa4 cb0a83 50c4e4 467091 fe0104 32c524 d08351 001ef2 c9b044 360b23 8291b2 684331
4f0a22 908973 117a83 804f61 246ac4 214ba4 8f0b03 a48723 616452 a49923 917303 20a6b2 426a52 0cae83 279284
402bb4 e88344 a4a2c2 1d0173 048ed1 11ba21 c90a63 d29064 42cb24 0c8cb3 496a22 dad003 549911 359442 ac2c22
792182 1326a2 c511a2 3a5142 31ac14 930c62 2d6843 4b5061 631264 253c43 9846c1 65d403 2524d3 845a91 860ad3
361264 083a71 12a691 023f13 aa0473 885272 a92854 f82213 86a924 d41611 268b82 364163 113e83 25c1c4 d4c242
a219a3 616452 7f0802 146661 e11d01 582171 c75803 5944a1 292564 eb0114 234d21 d50153 43c701 84c712 533824
055991 573022 cb4113 11a8b2 780c94 453c11 8be044 331c23 0cfa03 6035a1 b32481 4ba0a4 b50524 715413 a70832
270742 5049d1 41aa62 6406b3 1cd283 e0d052 703382 a821d4 286b82 2496a1 125394 518c64 1885d2 571121 7d0a03
ae0c43 5d2812 5a8d03 6210f2 121b33 2059e4 0435e1 a38981 495851 a053c2 1ca981 cc2703 4489e3 156314 e98482
201eb4 303332 e8a031 2c8d42 0abd02 2b01e3 3b4121 50a8e2 7c1184 3a3821 85d603 429783 f0c223 89e213 f11052
`.trim().split(/\s+/).map(item => ({
  numbers:all.filter(n => Number.parseInt(item.slice(0,5),16) & (1 << (n-1))),
  bonus:Number(item[5]),
})),28704);

test('Экспорты «Старта» и «Драйва» совпадают, тарифы и результаты независимы', () => {
  assert.deepEqual(Object.keys(drive).sort(),[...Object.keys(start),'systemTicket'].sort());
  assert.equal(drive.PRICE,75);
  assert.equal(start.PRICE,60);
  assert.deepEqual(drive.PAYOUTS,[null,75000,7500,2250,900,600,300,150,75,0,0,0,0,0,0,0,0,0]);
  assert.deepEqual(start.PAYOUTS,[null,60000,1200,600,420,360,240,120,60,0,0,0,0,0,0,0,0,0]);
  assert.ok(Object.isFrozen(drive.PAYOUTS));
  for (const key of ['normalize','matches','forecast','historical','LABELS','HIT_WAYS','SUM_WAYS']) {
    assert.equal(drive[key],start[key]);
  }
  const input = Object.freeze(Array.from({length:18},(_,i)=>Number(i===2)));
  assert.equal(drive.model(input).net,7425);
  assert.equal(start.model(input).net,1140);
  assert.equal(drive.model(input).net,7425);
});

test('Все 18 сочетаний совпадений, включая суперприз и возврат цены билета', () => {
  assert.equal(drive.TOTAL,503880);
  assert.equal(drive.JACKPOT_P,1/503880);
  assert.equal(total(drive.HIT_WAYS),503880);
  assert.equal(drive.PRIZE_P,total(drive.HIT_WAYS.slice(0,9))/503880);
  for (let k=0;k<=8;k++) for (const b of [0,1]) {
    const row={id:1,numbers:[...ticket.numbers.slice(0,k),...all.slice(8,16-k)],bonus:b?1:2};
    const m=drive.matches(ticket,row);
    const i=17-2*k-b;
    assert.deepEqual(m,{main:k,bonus:b,index:i,label:k+'+'+b,prize:i<9,jackpot:i===0});
    const result=drive.analyze([row],{ticket}).saved;
    assert.equal(result.distribution[i].hits,1);
    assert.equal(result.score.average,k);
    assert.equal(result.score.bonusHits,b);
    assert.equal(result.score.cost,75);
    assert.equal(result.score.payout,drive.PAYOUTS[i]);
    assert.equal(result.score.net,i===0?null:drive.PAYOUTS[i]-75);
    assert.equal(result.score.roi,i===0?null:(drive.PAYOUTS[i]-75)/75);
  }
  const mixed=drive.model(Array(18).fill(1));
  assert.equal(mixed.fixedPayout,total(drive.PAYOUTS.slice(1,9)));
  assert.deepEqual([mixed.hits,mixed.jackpots,mixed.payout,mixed.net,mixed.roi],[9,1,null,null,null]);
});

test('«Драйв», 300 тиражей, независимая проверка событий и статистики сохранённого билета', () => {
  assert.equal(sample.length,300);
  assert.equal(total(sample.map(d=>d.id%1000*(total(d.numbers.map(n=>n**3))+d.bonus))),4454636150);
  const a=drive.analyze(sample,{ticket,horizon:5});
  assert.deepEqual([a.firstId,a.lastId,a.gaps,a.missing,a.transitions],[28704,29003,0,0,299]);
  assert.deepEqual(a.bonuses.map(x=>x.hits),[71,79,81,69]);
  assert.deepEqual(a.odd.map(x=>x.hits),[0,0,22,70,102,71,31,4,0]);
  assert.deepEqual(a.repeats.map(x=>x.hits),[3,18,61,92,86,31,7,1,0]);
  assert.equal(a.bonusRepeats[1].hits,81);
  assert.equal(a.sums[84-36].hits,11);
  assert.equal(a.saved.prize.hits,55);
  assert.equal(a.saved.score.cost,22500);
  assert.equal(a.saved.score.payout,2250+3*900+2*600+6*300+19*150+24*75);
  assert.deepEqual(a.saved.score,drive.model(a.saved.distribution.map(s=>s.hits)));
  assert.ok(Math.abs(a.saved.prize.chance-(1-(1-drive.PRIZE_P)**5))<1e-12);
  assert.equal(total(a.numbers.map(x=>x.hits)),2400);
});

test('Данные окна 50 и независимые распределения по 250 следующим тиражам', () => {
  const f=drive.forecast(sample);
  assert.deepEqual(f.frequent,{numbers:[2,4,5,9,16,17,18,19],bonus:2});
  assert.deepEqual(f.rare,{numbers:[1,3,7,10,11,14,15,20],bonus:4});
  assert.deepEqual(f.overdue,{numbers:[2,4,5,6,7,8,14,15],bonus:4});
  const r=drive.backtest(sample,{ticket});
  assert.deepEqual([r.eligible,r.tested,r.firstId,r.lastId],[250,250,28754,29003]);
  assert.deepEqual(r.frequent.distribution,[0,0,0,0,0,3,6,25,11,60,29,61,3,39,2,9,0,2]);
  assert.deepEqual(r.rare.distribution,[0,0,0,0,0,3,7,13,15,55,25,65,15,31,4,17,0,0]);
  assert.deepEqual(r.overdue.distribution,[0,0,0,0,3,2,4,15,19,53,26,52,14,41,8,12,1,0]);
  assert.deepEqual(r.saved.distribution,[0,0,0,1,3,2,5,16,21,60,19,60,11,36,2,13,0,1]);
  for (const [name,hits,won] of [['frequent',45,8175],['rare',38,6975],['overdue',43,8775],['saved',48,11625]]) {
    const s=r[name];
    assert.deepEqual([s.hits,s.cost,s.fixedPayout,s.payout,s.net,s.roi],[hits,18750,won,won,won-18750,(won-18750)/18750]);
    assert.deepEqual(s,drive.model(s.distribution));
  }
});

test('Тиражи №28826, №28918 и №27633, разные выплаты при одной цене 75 ₽', () => {
  const a={id:28826,numbers:[14,11,15,8,1,10,13,4],bonus:1,price:75,payouts:[0,75000,0,2250,900,600,300,150,75]};
  const b={id:28918,numbers:[16,1,20,2,14,18,3,7],bonus:3,price:75,payouts:[0,0,7500,2250,900,600,300,150,75]};
  const c={id:27633,numbers:[3,4,5,9,13,14,16,17],bonus:4,price:75,payouts:[2735585,0,6000,1500,600,225,225,225,225]};
  assert.deepEqual(drive.PAYOUTS.slice(0,9),[null,a.payouts[1],...b.payouts.slice(2)]);
  assert.equal(drive.historical([a],{...a,bonus:4}).won,75000);
  assert.equal(drive.historical([b],{...b,numbers:[16,1,20,2,14,18,3,8]}).won,7500);
  assert.equal(drive.historical([c],c).won,2735585);
  assert.equal(drive.analyze([c],{ticket:c}).saved.score.payout,null);
  const seven={numbers:[3,4,5,9,13,14,16,18],bonus:4};
  assert.equal(drive.historical([c],seven).won,6000);
  assert.equal(drive.analyze([c],{ticket:seven}).saved.score.payout,7500);
  assert.equal(drive.historical([b],b).won,null);
  assert.equal(drive.historical([b],b).missingPayouts,1);
});

test('Разрывы не пересекаются, прогнозы пересчитываются строго по предыдущим N', () => {
  const d=sample.map((row,i)=>({...row,id:row.id+9*Math.floor(i/75)}));
  const stats=drive.analyze(d);
  assert.deepEqual([stats.gaps,stats.missing,stats.transitions],[3,27,296]);
  for (const window of [1,2,8,50,74,75]) {
    const goals=[];
    for (let i=window;i<d.length;i++) {
      if (d[i].id!==d[i-window].id+window) continue;
      goals.push({f:drive.forecast(d.slice(i-window,i),window),draw:d[i]});
    }
    for (const limit of [0,1,50,300]) {
      const r=drive.backtest(d,{window,limit});
      assert.equal(r.eligible,goals.length);
      assert.equal(r.saved,null);
      for (const method of ['frequent','rare','overdue']) {
        const distribution=Array(18).fill(0);
        for (const {f,draw} of goals.slice(-limit)) distribution[drive.matches(f[method],draw).index]++;
        assert.deepEqual(r[method],drive.model(distribution));
      }
    }
  }
});

test('Неизвестные данные, неверные комбинации и точность расчёта тарифа «Драйв»', () => {
  assert.equal(drive.analyze([]).saved,null);
  assert.equal(drive.backtest([]).frequent.rate,null);
  assert.equal(drive.backtest([]).frequent.roi,null);
  assert.equal(drive.historical(rows([ticket]),ticket).net,null);
  assert.throws(()=>drive.normalize({numbers:[1,1,2,3,4,5,6,7],bonus:4}));
  assert.throws(()=>drive.analyze(rows([ticket]),{ticket:{...ticket,bonus:0}}));
  assert.throws(()=>drive.backtest(sample,{window:0}));
  assert.throws(()=>drive.model(Array(18).fill(-1)));
  const big=Array(18).fill(0);
  big[1]=Math.floor(Number.MAX_SAFE_INTEGER/75000)+1;
  assert.ok(Number.isSafeInteger(start.model(big).payout));
  assert.throws(()=>drive.model(big),RangeError);
});

test('Развёрнутый набор учитывает пересечение комбинаций',()=>{
  const base=drive.systemTicket(8,1);
  assert.deepEqual(base,{lines:1,cost:75,prize:drive.PRIZE_P,jackpot:drive.JACKPOT_P});
  const expanded=drive.systemTicket(9,2);
  assert.equal(expanded.lines,18);
  assert.equal(expanded.cost,1350);
  assert.equal(expanded.jackpot,18/drive.TOTAL);
  // Независимый подсчёт всех выпадений 8/20 и четырёх вариантов второго поля.
  let ways=0;
  function walk(next,left,hits) {
    if(!left){ways+=hits>=5?4:hits===4?2:0;return;}
    for(let n=next;n<=21-left;n++)walk(n+1,left-1,hits+Number(n<=9));
  }
  walk(1,8,0);
  assert.equal(expanded.prize,ways/drive.TOTAL);
  assert.deepEqual(drive.systemTicket(20,4),{lines:drive.TOTAL,cost:drive.TOTAL*75,prize:1,jackpot:1});
  for(const [a,b] of [[7,1],[9,0],[20,5],[21,4],[12.5,2],[9,1.2]])assert.throws(()=>drive.systemTicket(a,b),RangeError);
});
