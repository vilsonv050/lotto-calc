import assert from 'node:assert/strict';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as four from './stolotofour-math.mjs';
import * as mini from './stolotomini-math.mjs';

const ticket={numbers:[1,2,3,4],second:[5,6,7,8]};
const sum=arr=>arr.reduce((s,n)=>s+n,0);
function parse(text) {
  return text.trim().split(/\r?\n/).map(line=>{
    const [id,stamp,a,b,price,payouts]=line.split('|');
    return {id:+id,date:stamp.slice(0,10),time:stamp.slice(11),
      numbers:a.split(',').map(Number),second:b.split(',').map(Number),
      price:price?+price:null,payouts:payouts?payouts.split(',').map(Number):null};
  });
}
function snapshot(s){return parse(gunzipSync(Buffer.from(s,'base64')).toString('utf8'));}

// Самодостаточные срезы по 300 завершённых тиражей. Сжатые gzip строки:
// id|YYYY-MM-DD HH:mm:ss|поле 1|поле 2|цена|выплаты по категориям.
// https://www.lotonews.ru/draws/archive/4x20 — № 16715…17014
const primary=snapshot(`
H4sIAAAAAAACCnVdWZbl2qn8f6PwAOS1dt94bDn4RwRsCXRUy3Y6q25djhLRBgGVx8z9r6Qy/pvLf1P+T27/S0n++9evceV9zT/5
kte1rpL+qvx+up7/5Dza1VO6dktXH+Ma8n2b/f+yiB1BbP9fmv+r6W9euV77Gn95iMycr+qk5lobZLQrp5Sv3OXLnEt/1dui/F4a
5c+X/Er5Vf6tS/799Sf/frvKJc/x89hti7gi/6zVefWlcsfQ515B7jB1yFPLw2ZoQT6gXPg5vvQhP9DuIlM+YHTVx86Uu4PcafrI
BVoW0R1y8aspOv994rqvJgrOWf55L1s10fjE8khRsmoCTzwheeAVNjxxfgneTX6k0tu1oOSGpyhVRfdJ0TmIXkcZ1MTV/uQDRMfp
+lBFr8O+1CXqqplyZ6YySgly91GGPBJeGV4tX6I81Lfk0aBteY2r2wOPQcH1JbjeWs5UR/+DOV3105yLSO5zXruIkpspOang5gWX
ZIIhEXZcIbZRJ2+pra0hVix/bCx5h1ONYtCIS/C9ko8eJoRlGm/mmxOfuQXnPrJ+wa9KbVCt/Jm05OdqJr8kyh8v+Y86KLSJm1fo
wzvJFv8TCV3+0ErwjSqvT5Sxu1mdPnrwv1KOaQy8tgZFi1kzhOTyq+lURVgTw1t48FFMKZuSgweWag+9aMFiavATfsoOcnsW/S6o
puTBp0ZUauV4ocp2Xlj+k9N5aoib8JRywVf6LXnPmfVLbqPPq7RW9csoiF9NXvlS2+6Ttl1T+Ij7nWboGc+uiikp+mMd8tkJKh/6
ZcLda5fHN5+UP0D5+SXf3um6GPtgMiIGjuQtvBRRCD5SImlrIn6LyfA3x4mrqVJ8CeLv99po5pe8SxHdr993ilc555D4J25ZxRap
9rootAah9egELxSKWH/mnuVa8aXWyafPeMgJW5HHbjvZEzNI1fYSrgqB9ujqkL0p/XGhJf7IL/zVgJkX6E5ygUi118noWnuQ3p58
YDEFr1PFv3UyYIy5Fn4DrfRkqSbrg48g+qRIKEQeQVQsZiKSYxCsS36XT70hDQG2zIJcYNlRjXC+RJuRMCPCbv9UOfgJ/GPn1W57
Een4QxIAxYvMRia9qK4gfXgbod3pg9fwMiW576NuCbNr6O+0rKJbV0uJDnqnSUQUVCSVEQY2mJN7nZLH+UXDuLzKueyblpolCIat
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
zkqyvzOhtHUvNLVV/h8Qjb801WoAAA==
`);
// https://www.lotonews.ru/draws/archive/4x20mini — № 6792…7091
const small=snapshot(`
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
6UuCeWKBwcIjIaTxpay/dvKx6P0/89YNgVxcAAA=
`);

test('Два независимых поля по четыре числа, суммы, чётность, точные вероятности',()=>{
  assert.equal(four.FIELD,4845);
  assert.equal(four.TOTAL,23474025);
  assert.equal(four.JACKPOT_P,1/23474025);
  assert.deepEqual(four.FIELD_WAYS,[1820,2240,720,64,1]);
  assert.equal(sum(four.HIT_WAYS),four.TOTAL);
  assert.equal(four.HIT_WAYS[0],1);
  assert.equal(four.HIT_WAYS[1],128);
  assert.equal(four.PRIZE_P,(four.TOTAL-(1820+2240)**2)/four.TOTAL);
  assert.equal(mini.PRIZE_P,(four.TOTAL-(1820+2240)**2-2*720*1820)/four.TOTAL);
  assert.deepEqual(four.SUM_WAYS,[...four.SUM_WAYS].reverse());
  assert.equal(four.SUM_WAYS.length,65);
  assert.equal(sum(four.SUM_WAYS),four.FIELD);
  const a=four.analyze([]);
  for(const key of ['sums','secondSums','allSums','odd','secondOdd','overlap','repeats','secondRepeats','parity']){
    assert.equal(sum(Object.values(a[key]).map(e=>e.ways)),four.TOTAL,key);
  }
  assert.equal(a.numbers[0].p,0.2);
  assert.equal(a.second[0].p,0.2);
  assert.equal(a.allSums[0].ways,1);
  assert.equal(a.allSums.at(-1).ways,1);
  assert.equal(a.allSums[0].current,null);
});

test('Все 25 упорядоченных исходов, 15 групп и 11 либо 12 призовых категорий',()=>{
  for(let i=0;i<5;i++)for(let j=0;j<5;j++){
    const t={numbers:[1,2,3,4],second:[1,2,3,4]};
    const row={id:1,numbers:[...t.numbers.slice(0,i),...ticket.second.slice(i)],second:[...t.second.slice(0,j),...ticket.second.slice(j)]};
    const m=four.matches(t,row),n=mini.matches(t,row);
    const group=Math.max(i,j)+'+'+Math.min(i,j);
    assert.deepEqual([m.first,m.second,m.label,m.category],[i,j,i+'+'+j,group]);
    assert.equal(m.prize,Math.max(i,j)>=2);
    assert.equal(n.prize,i+j>=3);
    assert.equal(m.jackpot,i+j===8);
    assert.equal(m.index,four.LABELS.indexOf(group));
    assert.equal(m.index,n.index);
    assert.equal(four.analyze([row],{ticket:t}).saved.distribution[m.index].hits,1);
  }
  const both={numbers:[4,3,2,1],second:[2,4,1,3]};
  assert.deepEqual(mini.normalize(both),{numbers:ticket.numbers,second:ticket.numbers});
  assert.equal(mini.matches(ticket,{numbers:ticket.second,second:ticket.numbers}).label,'0+0');
  assert.equal(mini.matches(ticket,{numbers:ticket.second,second:ticket.second}).label,'0+4');
});

test('Система 5+5, пересечения проверены перебором раскладов 4 из 20',()=>{
  const counts=Array(5).fill(0);
  for(let a=1;a<=17;a++)for(let b=a+1;b<=18;b++)for(let c=b+1;c<=19;c++)for(let d=c+1;d<=20;d++){
    counts[[a,b,c,d].filter(n=>n<=5).length]++;
  }
  for(const g of [four,mini]){
    assert.deepEqual(g.systemTicket(4,4),{lines:1,cost:g.PRICE,prize:g.PRIZE_P,jackpot:g.JACKPOT_P});
    let wins=0;
    for(let i=0;i<5;i++)for(let j=0;j<5;j++)if(g===mini?i+j>=3:Math.max(i,j)>=2)wins+=counts[i]*counts[j];
    assert.deepEqual(g.systemTicket(5,5),{lines:25,cost:g===mini?2000:7500,prize:wins/g.TOTAL,jackpot:25/g.TOTAL});
    assert.equal(g.systemTicket(4,6).lines,15);
    assert.equal(g.systemTicket(17,5).lines,11900);
    assert.equal(g.systemTicket(20,20).prize,1);
    assert.equal(g.systemTicket(20,20).jackpot,1);
    assert.deepEqual(g.systemTicket(7,5),g.systemTicket(5,7));
    assert.equal(g.systemTicket(4,4,11).prize,mini.PRIZE_P);
    assert.equal(g.systemTicket(4,4,12).prize,four.PRIZE_P);
    for(const v of [3,20.5,NaN,21])assert.throws(()=>g.systemTicket(4,v),RangeError);
  }
});

test('Граница таблиц Мини №4650/4651, неизвестные выплаты и реальный суперприз',()=>{
  const [before,after,win]=parse(`
4650|2026-10-26 09:50:00|7,10,11,1|19,8,7,5|80|0,0,0,0,0,0,480,320,240,160,80,80
4651|2026-10-26 11:20:00|11,9,8,12|6,13,16,2|80|0,0,0,0,0,0,480,320,240,160,80
5304|2026-11-09 06:50:00|18,17,9,19|19,20,17,3|80|20915560,40000,8000,2400,3200,0,480,320,240,160,80`);
  const two={numbers:[7,8,11,15],second:[1,3,4,9]};
  assert.deepEqual([before,after].map(r=>mini.matches(two,r).label),['2+0','2+0']);
  assert.deepEqual([before,after].map(r=>mini.drawPayout(11,r)),[80,0]);
  const hist=mini.historical([before,after],two);
  assert.deepEqual(hist,{cost:160,knownCost:160,won:80,knownWon:80,net:-80,missingPrices:0,
    missingPayouts:0,unknownCategories:0,hits:1,jackpots:0});
  assert.equal(mini.historical([win],win).won,20915560);
  assert.equal(mini.historical([before],before).won,null);
  const noData=mini.historical([{...after,price:null,payouts:null}],two);
  assert.deepEqual([noData.hits,noData.unknownCategories,noData.cost,noData.won,noData.net],[0,1,null,null,null]);
});

function fields(a){return a.map(e=>e.hits);}
function checkMoney(sc,hits,won,missing,cost){
  assert.deepEqual([sc.hits,sc.knownWon,sc.missingPayouts,sc.cost,sc.net],[hits,won,missing,cost,missing?null:won-cost]);
  assert.equal(sc.won,missing?null:won);
}
test('Основная игра по №16715…17014, проверка 250 окон и денежного итога',()=>{
  const a=four.analyze(primary,{ticket,horizon:5});
  assert.deepEqual([a.firstId,a.lastId,a.count,a.missing,a.transitions],[16715,17014,300,0,299]);
  assert.deepEqual(fields(a.numbers),[66,53,65,68,53,58,61,56,51,56,69,60,76,69,53,57,63,62,58,46]);
  assert.deepEqual(fields(a.second),[44,65,48,67,66,52,59,65,73,62,60,62,59,65,66,54,56,64,56,57]);
  assert.deepEqual(fields(a.odd),[8,78,116,87,11]);
  assert.deepEqual(fields(a.secondOdd),[14,83,117,74,12]);
  assert.deepEqual(fields(a.overlap),[114,145,36,5,0]);
  assert.deepEqual(fields(a.repeats),[100,141,54,3,1]);
  assert.deepEqual(fields(a.secondRepeats),[108,148,41,2,0]);
  assert.equal(a.allSums[84-20].hits,5);
  assert.ok(Math.abs(a.saved.prize.chance-(1-(1-four.PRIZE_P)**5))<1e-12);
  checkMoney(a.saved.score,95,67198,0,90000);
  const f=four.forecast(primary),b=four.backtest(primary,{ticket});
  assert.deepEqual(f.frequent,{numbers:[3,8,12,13],second:[6,7,17,18]});
  assert.deepEqual(f.rare,{numbers:[2,6,7,11],second:[1,8,16,20]});
  assert.deepEqual(f.overdue,{numbers:[1,2,15,18],second:[8,15,16,20]});
  assert.deepEqual([b.tested,b.firstId,b.lastId],[250,16765,17014]);
  assert.deepEqual(b.frequent.distribution,[0,0,0,0,0,0,2,1,2,8,38,28,57,72,42]);
  assert.deepEqual(b.rare.distribution,[0,0,0,0,0,0,1,4,2,3,32,23,52,98,35]);
  assert.deepEqual(b.overdue.distribution,[0,0,0,1,0,0,0,5,3,7,36,27,45,88,38]);
  checkMoney(b.frequent,79,47640,0,75000);checkMoney(b.rare,65,39563,0,75000);
  checkMoney(b.overdue,79,47568,0,75000);checkMoney(b.saved,83,59463,0,75000);
});

test('Мини по №6792…7091, 250 окон, отсутствующие призы не заменяются тарифом',()=>{
  const a=mini.analyze(small,{ticket});
  assert.deepEqual([a.firstId,a.lastId,a.count,a.missing,a.transitions],[6792,7091,300,0,299]);
  assert.deepEqual(fields(a.numbers),[61,52,64,60,63,59,58,58,57,71,58,56,61,75,54,51,66,56,57,63]);
  assert.deepEqual(fields(a.second),[59,57,47,51,76,65,43,65,55,60,55,65,60,53,63,61,66,63,75,61]);
  assert.deepEqual(fields(a.odd),[13,69,136,70,12]);
  assert.deepEqual(fields(a.secondOdd),[12,80,122,69,17]);
  assert.deepEqual(fields(a.overlap),[142,122,33,3,0]);
  assert.deepEqual(fields(a.repeats),[104,152,41,2,0]);
  assert.deepEqual(fields(a.secondRepeats),[120,128,51,0,0]);
  assert.equal(a.allSums[84-20].hits,10);
  checkMoney(a.saved.score,61,7360,1,24000);
  const f=mini.forecast(small),b=mini.backtest(small,{ticket});
  assert.deepEqual(f.frequent,{numbers:[3,4,10,11],second:[5,6,8,16]});
  assert.deepEqual(f.rare,{numbers:[2,7,8,16],second:[2,3,11,14]});
  assert.deepEqual(f.overdue,{numbers:[2,10,18,20],second:[3,7,11,17]});
  assert.deepEqual([b.tested,b.firstId,b.lastId],[250,6842,7091]);
  assert.deepEqual(b.frequent.distribution,[0,0,0,0,0,0,1,1,1,2,36,23,56,100,30]);
  assert.deepEqual(b.rare.distribution,[0,0,0,0,0,0,1,4,2,4,32,36,51,78,42]);
  assert.deepEqual(b.overdue.distribution,[0,0,0,0,0,0,1,1,0,5,36,29,50,91,37]);
  checkMoney(b.frequent,41,4240,0,20000);checkMoney(b.rare,43,5200,1,20000);
  checkMoney(b.overdue,43,4480,0,20000);checkMoney(b.saved,50,5840,1,20000);
});

test('Без утечки до цели, без склейки окон и интервалов через пропуски',()=>{
  const d=primary.map((row,i)=>({...row,id:row.id+9*Math.floor(i/75)}));
  const stats=four.analyze(d);
  assert.deepEqual([stats.gaps,stats.missing,stats.transitions],[3,27,296]);
  for(const window of [1,2,8,50,74,75]){
    const goals=[];
    for(let i=window;i<d.length;i++){
      if(d[i].id!==d[i-window].id+window)continue;
      goals.push({f:four.forecast(d.slice(i-window,i),window),draw:d[i]});
    }
    for(const limit of [0,1,50,300]){
      const r=four.backtest(d,{window,limit});
      assert.equal(r.eligible,goals.length);
      for(const method of ['frequent','rare','overdue']){
        const distribution=Array(15).fill(0);
        for(const {f,draw} of goals.slice(-limit))distribution[four.matches(f[method],draw).index]++;
        assert.deepEqual(r[method].distribution,distribution);
      }
    }
  }
  assert.equal(four.forecast(d,76).ready,false);
  const rows=[1,2,3,5,6,7,8].map(id=>({id,numbers:[1,3,5,6].includes(id)?ticket.numbers:ticket.second,second:ticket.numbers}));
  const last=four.analyze(rows).numbers[0];
  assert.deepEqual([last.closed,last.record,last.average,last.current,last.currentCensored],[2,1,0.5,2,false]);
});

test('Невалидная комбинация, нарушенный порядок и пустой архив',()=>{
  for(const numbers of [[1,1,2,3],[1,2,3],[1,2,3,21],[0,1,2,3],[1,2,3,4.5]]){
    assert.throws(()=>four.normalize({...ticket,numbers}));
    assert.throws(()=>mini.normalize({...ticket,second:numbers}));
  }
  assert.throws(()=>mini.backtest([small[0],small[0]]),RangeError);
  assert.throws(()=>four.analyze(primary,{horizon:0}),RangeError);
  assert.throws(()=>mini.forecast(small,0),RangeError);
  assert.equal(four.backtest([]).frequent.rate,null);
  assert.equal(mini.forecast([]).ready,false);
});
