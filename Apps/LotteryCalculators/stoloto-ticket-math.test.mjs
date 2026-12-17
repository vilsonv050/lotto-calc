import test from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import * as combo from './stolotocombo-math.mjs';
import * as change from './stolotochange-math.mjs';

const seq=(length,offset=1)=>Array.from({length},(_,i)=>offset+i);
const hits=items=>items.map(e=>e.hits);
const sum=items=>items.reduce((a,b)=>a+b,0);
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' != '+b);

test('Остатки сладки · симметричные группы для 12 из 24, два способа выиграть суперприз',()=>{
  assert.equal(combo.TOTAL,2704156);
  assert.equal(combo.JACKPOT_P,1/1352078);
  assert.deepEqual(combo.HIT_WAYS,[1,144,4356,48400,245025,627264,853776,627264,245025,48400,4356,144,1]);
  assert.deepEqual(combo.PAYOUTS,[null,750,150,60,20,0,0,0,20,60,150,750,null]);
  assert.equal(combo.PRIZE_P,595852/2704156);
  assert.equal(combo.PREVIOUS_P,105802/2704156);
  const a=seq(12),b=combo.complement(a);
  assert.deepEqual(b,seq(12,13));
  assert.deepEqual(combo.complement(b),a);
  for(let k=0;k<=12;k++) {
    const d=[...a.slice(0,k),...b.slice(k)];
    assert.equal(combo.matches(a,d),k);
    assert.equal(combo.matches(b,d),12-k);
    assert.equal(combo.categoryIndex(k),combo.categoryIndex(12-k));
    assert.equal(combo.isJackpot(k),k===0||k===12);
  }
  assert.throws(()=>change.complement(seq(6)));
});

test('Удача на сдачу · категории 6 из 36, один и два совпадения',()=>{
  assert.equal(change.TOTAL,1947792);
  assert.equal(change.JACKPOT_P,1/1947792);
  assert.deepEqual(change.HIT_WAYS,[593775,855036,411075,81200,6525,180,1]);
  assert.deepEqual(change.PAYOUTS,[0,15,30,60,450,3000,null]);
  approx(change.PRIZE_P,1-593775/1947792);
  approx(change.PREVIOUS_P,1-(593775+855036)/1947792);
  assert.equal(change.model([0,1,0,0,0,0,0]).net,-15);
  assert.equal(change.model([0,0,1,0,0,0,0]).net,0);
});

test('Цена и число категорий берутся из тиража независимо друг от друга',()=>{
  const early={id:12707,numbers:[7,4,20,21,16,5,2,10,23,12,15,11],price:20,payouts:[0,1000,250,200]};
  const modern={id:27706,numbers:[21,14,16,13,19,7,5,12,10,20,9,24],price:15,payouts:[0,750,150,60,20]};
  assert.equal(combo.drawPayout(3,early),200);
  assert.equal(combo.drawPayout(9,modern),60);
  for(const k of [4,8]){
    assert.equal(combo.drawPayout(k,early),0);
    assert.equal(combo.drawPayout(k,modern),20);
    assert.equal(combo.isPrize(k,{}),null);
    assert.equal(combo.drawPayout(k,{payouts:[]}),null);
  }
  const jack={id:16902,numbers:[20,6,23,2,21,17,7,9,24,16,11,22],price:15,payouts:[3811895,750,200,150]};
  assert.equal(combo.historical([jack],jack.numbers).won,3811895);
  assert.deepEqual(combo.historical([jack],jack.numbers),combo.historical([jack],combo.complement(jack.numbers)));
  assert.equal(combo.historical([modern],modern.numbers).won,null);
  assert.equal(combo.historical([early,modern],seq(12)).cost,35);
  const absent={id:20190,numbers:[22,14,24,5,21,10,15,17,8,20,1,23],price:15,payouts:null};
  const ledger=combo.historical([absent],seq(12));
  assert.deepEqual([ledger.cost,ledger.unknownCategories,ledger.missingPayouts,ledger.net],[15,1,1,null]);
  const normalized=combo.backtest([early,absent,modern],{window:1});
  assert.equal(normalized.tested,0);
});

test('Удача · 1061 и 1062, приз за одно число и опубликованный суперприз',()=>{
  const a={id:1061,numbers:[34,28,7,25,36,20],price:30,payouts:[0,3000,450,60,30]};
  const b={id:1062,numbers:[33,11,32,17,4,8],price:30,payouts:[9568867,3000,450,60,30,15]};
  const t=[1,2,3,4,5,7];
  assert.equal(change.drawPayout(1,a),0);
  assert.equal(change.drawPayout(1,b),15);
  assert.equal(change.historical([b],b.numbers).net,9568837);
  const h=change.historical([a,b],t);
  assert.deepEqual([h.hits,h.cost,h.won,h.net],[1,60,15,-45]);
  const score=change.analyze([a,b],{numbers:t}).saved.score;
  assert.deepEqual([score.hits,score.cost,score.payout,score.net],[2,60,30,-30]);
  const check=change.backtest([{...a,id:1060},a,b],{window:1,numbers:t});
  approx(check.expectedHistorical,change.PREVIOUS_P+change.PRIZE_P);
  assert.deepEqual(check.saved.historical,h);
  const partial=change.historical([{...a,price:null},{...b,payouts:null}],t);
  assert.deepEqual([partial.cost,partial.knownCost,partial.won,partial.knownWon,partial.net,partial.missingPrices,partial.missingPayouts,partial.unknownCategories],[null,30,null,0,null,1,1,1]);
});

test('Множитель влияет на стоимость и обычные выплаты, копии в одном тираже зависят друг от друга',()=>{
  const distribution=[0,1,1,1,1,1,1,1,1,1,1,1,0];
  for(const f of [1,2,3,4,5,10,20,50,100]){
    const a=combo.model(distribution,f);
    assert.deepEqual([a.hits,a.cost,a.payout,a.net],[8,165*f,1960*f,1795*f]);
    const b=combo.ticketSeries(2,3,f),c=combo.ticketSeries(2,3,f,true);
    assert.equal(b.cost,90*f);
    assert.equal(c.cost,b.cost);
    approx(b.prize,1-(1-combo.PRIZE_P)**6);
    approx(c.prize,1-(1-combo.PRIZE_P)**3);
    approx(b.jackpot,1-(1-combo.JACKPOT_P)**6);
    approx(c.jackpot,1-(1-combo.JACKPOT_P)**3);
  }
  assert.equal(change.ticketSeries(2,3).cost,180);
  assert.throws(()=>change.ticketSeries(2,3,2));
  assert.throws(()=>combo.ticketSeries(0,3));
  assert.throws(()=>combo.ticketSeries(2,2.1));
  assert.throws(()=>combo.ticketSeries(Number.MAX_SAFE_INTEGER,2));
  const unknown=combo.model([1,1,0,0,0,0,0,0,0,0,0,0,1],10);
  assert.deepEqual([unknown.jackpots,unknown.fixedPayout,unknown.payout,unknown.net],[2,7500,null,null]);
  for(const f of [7,11,0,1.1,'2'])assert.throws(()=>combo.model(distribution,f));
});

for(const [title,m] of [['Остатки сладки',combo],['Удача на сдачу',change]]) {
  test(title+' · полные распределения и проверка входа',()=>{
    const t=seq(m.K),b=t.slice().reverse(),stats=m.analyze([],{numbers:t,horizon:1000});
    assert.deepEqual(m.normalize(b),t);
    assert.deepEqual(b,t.slice().reverse());
    assert.equal(m.SUM_WAYS.length,m.K===12?145:181);
    assert.deepEqual(m.SUM_WAYS,m.SUM_WAYS.slice().reverse());
    for(const group of [stats.repeats,stats.odd,stats.adjacent,stats.sums,stats.saved.distribution,Object.values(stats.parity)]){
      assert.equal(sum(group.map(e=>e.ways)),m.TOTAL);
      assert.equal(sum(hits(group)),0);
      assert.equal(group[0].frequency,null);
    }
    approx(stats.numbers[0].p,m.K/m.N);
    approx(stats.saved.jackpot.chance,1-(1-m.JACKPOT_P)**1000);
    for(const v of [0,m.N+1,1.1,'1',2])assert.throws(()=>m.normalize([v,...seq(m.K-1,2)]));
    assert.throws(()=>m.normalize(t.slice(1)));
    assert.throws(()=>m.model(t));
    assert.throws(()=>m.model([...t,-1]));
    assert.throws(()=>m.model([...t,Number.MAX_SAFE_INTEGER]));
    assert.throws(()=>m.analyze([],{horizon:-1}));
  });

  test(title+' · частоты, паузы и расчёт перед целью без пропусков',()=>{
    const t=seq(m.K),other=seq(m.K,m.K/2+1);
    const rows=[1,2,3,4,8,9,10].map(id=>({id,numbers:[1,3,4].includes(id)?t:other}));
    const a=m.analyze(rows);
    assert.deepEqual([a.gaps,a.missing,a.transitions],[1,3,5]);
    const e=a.numbers[0];
    assert.deepEqual([e.hits,e.lastId,e.record,e.average,e.closed,e.current,e.currentCensored],[3,4,1,.5,2,3,true]);
    assert.equal(sum(hits(a.repeats)),5);
    assert.equal(m.forecast(rows,4).ready,false);
    assert.equal(m.forecast(rows,3).available,3);
    const b=m.backtest(rows,{window:2,limit:0,numbers:t});
    assert.deepEqual([b.eligible,b.tested,b.firstId,b.lastId,b.saved.jackpots,b.expectedHistorical],[3,3,3,10,2,null]);
    assert.equal(m.backtest(rows,{window:2,limit:1}).firstId,10);
    assert.equal(m.backtest(rows,{window:4}).tested,0);
    const train=[{id:1,numbers:t},{id:2,numbers:t}];
    assert.deepEqual(m.forecast(train,2).frequent,t);
    assert.equal(m.backtest([...train,{id:3,numbers:t}],{window:2}).frequent.jackpots,1);
    assert.equal(m.backtest([...train,{id:3,numbers:other}],{window:2}).frequent.jackpots,0);
    assert.throws(()=>m.analyze(rows.slice().reverse()));
    assert.throws(()=>m.backtest([...train,...train]));
    assert.throws(()=>m.forecast([],0));
  });
}

// Снимки по 300 розыгрышей из Лотоновостей (game=ostatki-sladki и udachanasdachu).
// Частоты и результаты проверки рассчитаны независимо по 50 предыдущим тиражам.
// Проверяется и сам прогноз, и распределение совпадений, и денежный результат.
function snapshot(encoded){
  const text=gunzipSync(Buffer.from(encoded,'base64')).toString('utf8');
  return text.trim().split(/\r?\n/).map(line=>{
    const [id,stamp,a,p,w]=line.split('|');
    return {id:+id,date:stamp.slice(0,10),time:stamp.slice(11),
      numbers:a.split(',').map(Number),price:p?+p:null,payouts:w?w.split(',').map(Number):null};
  });
}
function verify(m,rows,expected) {
  const numbers=seq(m.K),a=m.analyze(rows,{numbers}),f=m.forecast(rows),b=m.backtest(rows,{numbers});
  assert.deepEqual([a.count,a.firstId,a.lastId,a.transitions],[300,expected.from,expected.to,299]);
  for(const group of ['numbers','odd','adjacent','repeats'])assert.deepEqual(hits(a[group]),expected[group]);
  assert.equal(a.sums.find(e=>e.value===m.K*(m.N+1)/2).hits,expected.middle);
  assert.equal(b.tested,250);
  assert.deepEqual([b.firstId,b.lastId],[expected.from+50,expected.to]);
  for(const key of ['frequent','rare','overdue','saved','all']){
    const [prediction,distribution,count,won]=expected[key];
    const score=key==='all'?a.saved.score:b[key];
    const hist=key==='all'?m.historical(rows,numbers):score.historical;
    if(prediction)assert.deepEqual(f[key],prediction);
    assert.deepEqual(score.distribution,distribution);
    assert.equal(score.hits,count);
    assert.equal(hist.cost,(key==='all'?300:250)*m.PRICE);
    assert.deepEqual([hist.hits,hist.won,hist.net],[count,won,won-hist.cost]);
    assert.deepEqual([score.payout,score.net],[won,won-hist.cost]);
  }
  assert.deepEqual(hits(a.saved.distribution),a.saved.score.distribution);
}
test('Остатки сладки · № 27407–27706 и проверка обратного набора',()=>{
  verify(combo,comboRows,{
    from:27407,to:27706,middle:2,
    numbers:[153,146,156,138,129,145,151,145,149,147,159,155,152,161,154,155,154,159,135,146,156,174,140,141],
    odd:[0,0,0,6,28,72,93,73,23,5,0,0,0],adjacent:[0,0,2,17,47,90,75,49,19,1,0,0],repeats:[0,0,1,2,28,75,105,51,33,4,0,0,0],
    frequent:[[1,3,7,9,10,11,12,14,15,17,19,21],[0,0,0,4,24,51,78,60,30,2,1,0,0],61,1590],
    rare:[[2,4,5,6,8,10,13,16,18,20,23,24],[0,0,0,5,24,61,83,52,21,4,0,0,0],54,1440],
    overdue:[[1,2,3,4,6,8,11,15,17,18,22,23],[0,0,0,4,28,42,86,65,23,1,1,0,0],57,1470],
    saved:[null,[0,0,0,5,27,68,75,49,22,4,0,0,0],58,1520],
    all:[null,[0,0,0,5,28,83,94,60,24,5,1,0,0],63,1790]
  });
  const a=seq(12),b=combo.complement(a);
  assert.deepEqual(combo.historical(comboRows,a),combo.historical(comboRows,b));
});
test('Удача на сдачу · № 1121–1420 и проверка трёх методов',()=>{
  verify(change,changeRows,{
    from:1121,to:1420,middle:3,
    numbers:[61,62,41,50,54,46,49,46,51,48,52,44,65,55,57,52,40,52,51,49,48,44,62,40,48,48,48,33,45,39,51,56,47,54,62,50],
    odd:[1,21,61,107,84,24,2],adjacent:[118,130,47,5,0,0],repeats:[93,140,56,8,2,0,0],
    frequent:[[1,2,14,18,22,31],[69,101,63,16,1,0,0],181,4815],
    rare:[[3,6,8,10,28,30],[76,113,52,9,0,0,0],174,3795],
    overdue:[[8,9,15,25,28,33],[68,110,60,10,2,0,0],182,4950],
    saved:[null,[71,112,51,15,1,0,0],179,4560],
    all:[null,[87,130,66,16,1,0,0],213,5340]
  });
});

const comboRows=snapshot(`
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
`);
const changeRows=snapshot(`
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
`);
