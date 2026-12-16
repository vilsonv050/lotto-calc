import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOTAL, PRICE, PAYOUTS, LABELS, HIT_WAYS, SUM_WAYS, PRIZE_P, JACKPOT_P,
  normalize, matches, model, historical, analyze, forecast, backtest,
} from './stolotorapido-math.mjs';

const all = Array.from({length:20}, (_,i) => i+1);
const ticket = {numbers:all.slice(0,8),bonus:1};
const other = {numbers:all.slice(-8),bonus:4};
const total = a => a.reduce((r,n) => r+n,0);
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-12);
const rows = (items,first=1) => items.map((item,i) => ({...item,id:first+i}));

// Проверяемый срез №190079–190378, https://www.lotonews.ru/draws/archive/rapido2
// Первые пять знаков — 20-битная маска первого поля, шестой — второе поле.
// Эталонные распределения получены отдельно повторной сортировкой каждого окна.
const sample = rows(`
083794 d54112 541d43 0495d1 cac303 302d52 89ca82 4a8ac3 21e251 c26891 b88983 928b82 6483a4 d81582 095713
24b2a2 4cd063 666444 548873 60f031 1a1e41 253384 463c11 a18664 b20a32 19c192 5ccc02 43e0c1 2c8334 8332c2
2a1351 2b01b1 12d0e4 6650c4 28da12 3183c4 706254 c5c242 1d0c64 882ce4 23e282 0a9362 5d0544 1263c1 5498a1
c44c54 2d01e4 813743 eb2044 993034 23c462 260d94 286c62 01bb42 d05a43 223532 e13112 92f402 0585b3 394292
e0c1c4 043ba2 3d8c02 151b84 32a164 80ea54 4f9404 09da43 4d22a3 012d71 269642 1d0272 d84384 4a5462 c51e04
7102e4 065e14 b14544 2ca861 029bc2 01f622 8a0b34 236864 4901f1 a28664 509d84 0cd0d4 92f082 8c2f01 e62814
d48624 8ca194 f28142 295322 d009d1 8eac04 4cd424 544873 5d4304 980ae3 4e1923 a870c3 06b612 409971 4ed041
087712 82b923 6016e2 692511 8313a2 04b5a4 273092 1432d3 f46021 075c23 9601e1 819aa1 168173 0718d1 a2c521
4e8233 6a0361 0bc8c1 8492e4 ca2c23 26a0b3 0ea162 5a4382 5ea202 a801f3 6056a4 f00d81 9c4621 25a254 097852
0b3523 074b81 6058e1 8483e1 a54922 1259c2 c30992 c4e283 26e124 09da12 b5a801 e11c23 ac6213 896162 386432
6321c1 2c1331 82a2e2 4260f4 988b41 90c872 0b0372 2b3414 885663 d96013 845d44 c24e82 6b8902 0d3704 0ace23
d8d013 184f14 c49c84 4923c3 822b33 0b8e84 b1c484 886b13 31cc11 1c1c62 633843 003cf4 25aa44 17e804 05f032
b8c841 c416c1 191ac3 6522c4 985612 3245a3 a85c42 2426b1 1c2f02 1f0542 596141 2e4a41 274234 5e4c01 3505a1
c6a412 da8a03 82c554 039b81 2425e1 892932 19a434 c8c911 871643 029b34 17c244 44a9c2 517214 209b91 725421
a14964 98a431 634524 529981 c14a52 cb0851 5122e3 9066a1 7b0052 429d83 52d064 23a462 c48b21 4a1991 540bc3
aa6282 4c3c43 08adc2 702d81 275304 0642f3 2a89a3 9098d4 482ea4 1429b2 cc1544 0ba924 0c29d4 0a34e4 23e112
b89284 609744 08ae32 80c972 24da13 370251 289873 5462c1 5438a2 d4a223 22c2d3 903472 5241e1 702711 985071
1b2324 ce1c02 9e5104 4138e2 c39884 f52402 c76803 c470a4 9a2621 e45093 7ec002 15f404 d0cc41 536483 009eb3
b82943 581553 0591b2 c81961 d50451 650cc4 24e4c1 097921 c1ad04 6215a1 0ead04 1329a1 968682 c22951 4c6a23
4b9121 090d71 2558a1 31b603 631263 d05681 490b63 131563 b0aa13 788a13 691512 1c9511 6b02c2 d54483 e15422
`.trim().split(/\s+/).map(item => ({
  numbers:all.filter(n => Number.parseInt(item.slice(0,5),16) & (1 << (n-1))),
  bonus:Number(item[5]),
})),190079);

test('Полный перебор 503 880 исходов и независимый подсчёт всех 18 категорий', () => {
  const sums = Array(97).fill(0), distribution = Array(18).fill(0), odd = Array(9).fill(0);
  function visit(next,left,sum,hits,countOdd) {
    if (!left) {
      for (let b=1;b<=4;b++) {
        sums[sum-36]++;
        odd[countOdd]++;
        distribution[LABELS.indexOf(hits + '+' + Number(b === 1))]++;
      }
      return;
    }
    for (let n=next;n<=21-left;n++) visit(n+1,left-1,sum+n,hits+Number(n<=8),countOdd+n%2);
  }
  visit(1,8,0,0,0);
  assert.equal(TOTAL,503880);
  assert.equal(total(distribution),TOTAL);
  assert.deepEqual(HIT_WAYS,distribution);
  assert.deepEqual(SUM_WAYS,sums);
  assert.equal(JACKPOT_P,1/503880);
  assert.equal(PRIZE_P,total(distribution.slice(0,9))/TOTAL);
  const a=analyze([],{horizon:1,ticket});
  assert.deepEqual(a.odd.map(x=>x.ways),odd);
  assert.equal(a.parity.even.ways,total(sums.filter((_,i)=>!(i%2))));
  assert.equal(a.parity.equal.ways,odd[4]);
  assert.equal(a.parity.moreOdd.ways,total(odd.slice(5)));
  assert.equal(a.parity.moreEven.ways,total(odd.slice(0,4)));
  assert.equal(a.saved.jackpot.chance,1/503880);
  assert.ok(a.numbers.every(x=>x.p===0.4));
  assert.ok(a.bonuses.every(x=>x.p===0.25));
  assert.equal(total(a.repeats.map(x=>x.ways)),TOTAL);
});

test('От 8+1 до 0+0. Поля независимы, номера первого поля не зависят от порядка', () => {
  const reversed={numbers:[...ticket.numbers].reverse(),bonus:1};
  assert.deepEqual(normalize(reversed),ticket);
  assert.equal(reversed.numbers[0],8);
  for (let k=0;k<=8;k++) for (const b of [0,1]) {
    const draw={numbers:[...ticket.numbers.slice(0,k),...other.numbers.slice(k)],bonus:b?1:2};
    const m=matches(ticket,draw);
    assert.deepEqual(m,{main:k,bonus:b,index:17-2*k-b,label:k+'+'+b,
      prize:k>=5 || (k===4 && !!b),jackpot:k===8&&!!b});
    const result=analyze(rows([draw]),{ticket}).saved;
    assert.equal(result.distribution[m.index].hits,1);
    assert.equal(result.score.average,k);
    assert.equal(result.score.bonusHits,b);
    assert.equal(result.score.payout,PAYOUTS[m.index]);
  }
});

test('Частоты, суммы, чётность, повторы и паузы на контрольном архиве из 300 строк', () => {
  assert.equal(sample.length,300);
  assert.equal(total(sample.map(d=>d.id%1000*(total(d.numbers.map(n=>n**3))+d.bonus))),1182982138);
  const a=analyze(sample,{ticket,horizon:5});
  assert.deepEqual([a.firstId,a.lastId,a.gaps,a.missing,a.transitions],[190079,190378,0,0,299]);
  assert.deepEqual([a.numbers[0].hits,a.numbers[0].record,a.numbers[0].current],[106,9,3]);
  assert.deepEqual(a.bonuses.map(x=>x.hits),[74,80,64,82]);
  assert.deepEqual(a.odd.map(x=>x.hits),[0,3,27,67,105,77,16,5,0]);
  assert.deepEqual(a.repeats.map(x=>x.hits),[0,22,66,112,65,31,3,0,0]);
  assert.deepEqual(a.bonusRepeats.map(x=>x.hits),[211,88]);
  assert.equal(a.bonusRepeats[1].frequency,88/299);
  assert.deepEqual([a.sums[48].value,a.sums[48].hits,a.sums[48].record,a.sums[48].average,a.sums[48].current],[84,9,50,29.5,10]);
  assert.equal(a.saved.prize.hits,63);
  assert.equal(a.saved.jackpot.hits,0);
  near(a.saved.prize.chance,1-(1-PRIZE_P)**5);
  near(a.saved.jackpot.chance,1-(1-JACKPOT_P)**5);
  near(a.numbers[1].chance,1-0.6**5);
  near(a.bonuses[2].chance,1-0.75**5);
  assert.equal(total(a.numbers.map(x=>x.hits)),2400);
  assert.equal(total(a.sums.map(x=>x.hits)),300);
});

test('Окно 50, пересчёт 250 прогнозов и выбор для следующего тиража', () => {
  const f=forecast(sample);
  assert.deepEqual(f.frequent,{numbers:[2,5,7,9,13,17,19,20],bonus:1});
  assert.deepEqual(f.rare,{numbers:[1,3,4,6,11,12,15,18],bonus:4});
  assert.deepEqual(f.overdue,{numbers:[1,3,5,6,8,10,12,14],bonus:4});
  assert.equal(total(f.counts),400);
  assert.deepEqual(f.bonusCounts,[17,10,15,8]);
  assert.deepEqual(f.bonusPauses,[3,0,1,19]);
  const r=backtest(sample,{ticket});
  assert.deepEqual([r.eligible,r.tested,r.firstId,r.lastId],[250,250,190129,190378]);
  assert.deepEqual(r.frequent.distribution,[0,0,0,0,1,4,3,21,18,54,18,60,14,49,2,6,0,0]);
  assert.deepEqual(r.rare.distribution,[0,0,0,0,0,2,4,19,25,54,18,78,12,23,4,10,1,0]);
  assert.deepEqual(r.overdue.distribution,[0,0,0,0,0,2,7,15,14,61,18,71,13,39,3,6,0,1]);
  assert.deepEqual(r.saved.distribution,[0,0,0,0,2,2,7,21,23,53,23,63,5,36,3,11,0,1]);
  assert.deepEqual([r.frequent.hits,r.rare.hits,r.overdue.hits,r.saved.hits],[47,50,38,55]);
  assert.deepEqual([r.frequent.cost,r.frequent.payout,r.frequent.net],[15000,6180,-8820]);
});

test('Разрывы номеров не образуют соседей или закрытых пауз', () => {
  const d=[...rows([ticket,ticket,other,ticket],100),...rows([other,other,other],108),...rows([other,other],120)];
  const a=analyze(d,{ticket});
  assert.deepEqual([a.gaps,a.missing,a.transitions],[2,13,6]);
  const one=a.numbers[0];
  assert.deepEqual([one.hits,one.closed,one.record,one.average,one.current,one.currentCensored],[3,2,1,0.5,2,true]);
  assert.deepEqual([a.bonusRepeats[1].hits,a.repeats[8].hits,a.repeats[0].hits],[4,4,2]);
  assert.equal(a.saved.jackpot.closed,2);
  const f=forecast(d,3);
  assert.deepEqual([f.ready,f.available,f.frequent,f.rare,f.overdue],[false,2,null,null,null]);
  const r=backtest(d,{window:2,limit:0});
  assert.deepEqual([r.eligible,r.tested,r.firstId,r.lastId],[3,3,102,110]);
  const last=backtest(d,{window:2,limit:1});
  assert.deepEqual([last.eligible,last.tested,last.firstId,last.lastId],[3,1,110,110]);
  assert.equal(last.frequent.distribution[0],1);
  assert.equal(last.frequent.net,null);
});

test('Без подглядывания. Сравнение каждого шага с прогнозом строго по предыдущим N', () => {
  const d=sample.map((row,i)=>({...row,id:row.id+9*Math.floor(i/75)}));
  for (const window of [1,2,8,50,74,75]) {
    const goals=[];
    for (let i=window;i<d.length;i++) {
      if (d[i].id!==d[i-window].id+window) continue;
      goals.push({f:forecast(d.slice(i-window,i),window),draw:d[i]});
    }
    for (const limit of [0,1,50,300]) {
      const r=backtest(d,{window,limit});
      assert.equal(r.eligible,goals.length);
      for (const method of ['frequent','rare','overdue']) {
        const distribution=Array(18).fill(0);
        for (const {f,draw} of goals.slice(-limit)) distribution[matches(f[method],draw).index]++;
        assert.deepEqual(r[method].distribution,distribution);
      }
    }
  }
});

test('Опубликованные выплаты №189420, 189844 и 190247. Модельный тариф не заменяет архив', () => {
  const a={id:189420,numbers:[9,18,20,10,8,6,11,19],bonus:3,price:60,payouts:[0,60000,0,0,0,360,240,120,60]};
  const b={id:189844,numbers:[7,1,8,4,10,5,14,15],bonus:4,price:30,payouts:[3117060,0,3000,900,300,180,120,60,30]};
  const c={id:190247,numbers:[6,10,5,3,13,4,19,16],bonus:3,price:60,payouts:[0,0,1200,600,420,360,240,120,60]};
  assert.equal(PRICE,60);
  assert.deepEqual(PAYOUTS.slice(0,9),[null,a.payouts[1],...c.payouts.slice(2)]);
  assert.equal(historical([a],{...a,bonus:4}).won,60000);
  assert.equal(historical([b],b).won,3117060);
  assert.equal(historical([b],b).net,3117030);
  assert.equal(historical([c],c).won,null);
  const picked={numbers:[7,1,8,4,10,5,14,20],bonus:4};
  assert.equal(historical([b],picked).won,3000);
  assert.equal(analyze([b],{ticket:picked}).saved.score.payout,1200);
  assert.equal(analyze([b],{ticket:b}).saved.score.payout,null);
});

test('Неизвестные цена и приз раздельны, при проигрыше выплата известна', () => {
  const d=rows([{...ticket,price:60,payouts:[0]}, {...other,price:null,payouts:null},
    {...ticket,price:30,bonus:2,payouts:[0,1234.56]}]);
  assert.deepEqual(historical(d,ticket),{cost:null,knownCost:90,won:null,knownWon:1234.56,net:null,
    missingPrices:1,missingPayouts:1,hits:2,jackpots:1});
  assert.equal(historical([d[1]],ticket).won,0);
  assert.equal(historical([d[2]],ticket).net,1204.56);
  assert.equal(historical([d[0]],ticket).cost,60);
  assert.equal(historical([d[0]],ticket).net,null);
  assert.equal(historical([d[0]],other).net,-60);
});

test('Пустой архив, параметры, проверка двух полей и номеров тиражей', () => {
  const a=analyze([]);
  assert.deepEqual([a.count,a.firstId,a.lastId,a.saved,a.numbers[0].current,a.repeats[1].frequency],[0,null,null,null,null,null]);
  assert.equal(forecast([]).ready,false);
  assert.equal(forecast(sample.slice(0,50)).ready,true);
  assert.equal(backtest(sample.slice(0,50)).frequent.rate,null);
  for (const bad of [null,{},...[0,5,1.1,'2',NaN].map(bonus=>({...ticket,bonus})),
    ...[0,21,1,'8',8.5].map(x=>({numbers:[1,2,3,4,5,6,7,x],bonus:1}))]) {
    assert.throws(()=>normalize(bad));
    assert.throws(()=>analyze(rows([bad])));
    assert.throws(()=>forecast(rows([bad])));
    assert.throws(()=>backtest(rows([bad])));
    assert.throws(()=>historical([],bad));
  }
  for(const id of [1,0,-1,'2',2.2,NaN]) {
    const d=[{...ticket,id:1},{...other,id}];
    assert.throws(()=>analyze(d));
    assert.throws(()=>backtest(d));
    assert.throws(()=>forecast(d));
    assert.throws(()=>historical(d,ticket));
  }
  assert.throws(()=>analyze([],{horizon:0}));
  assert.throws(()=>forecast([],1.1));
  assert.throws(()=>backtest([],{limit:-1}));
  assert.throws(()=>backtest([],{window:0}));
  assert.throws(()=>model([1,2]));
  assert.throws(()=>model(Array(18).fill(-1)));
  assert.throws(()=>model(Array(18).fill(Number.MAX_SAFE_INTEGER)));
});
