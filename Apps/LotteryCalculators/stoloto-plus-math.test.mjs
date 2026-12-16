import assert from 'node:assert/strict';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as six from './stolotosixplus-math.mjs';
import * as five from './stolotofiveplus-math.mjs';

const sum=a=>a.reduce((x,y)=>x+y,0);
const series=(k,start=1)=>Array.from({length:k},(_,i)=>start+i);
const ticket=g=>({numbers:series(g.K),bonus:1});
function parse(text) {
  return text.trim().split(/\r?\n/).map(line=>{
    const [id,stamp,nums,bonus,price,payouts]=line.split('|');
    return {id:+id,date:stamp.slice(0,10),time:stamp.slice(11),
      numbers:nums.split(',').map(Number),bonus:+bonus,
      price:price?+price:null,payouts:payouts?payouts.split(',').map(Number):null};
  });
}
function snapshot(s){return parse(gunzipSync(Buffer.from(s,'base64')).toString('utf8'));}

// Самодостаточные срезы по 300 завершённых тиражей. Сжатые gzip строки:
// id|YYYY-MM-DD HH:mm:ss|числа первого поля|второе поле|цена|выплаты по категориям.
// https://www.lotonews.ru/draws/archive/6x45plus — № 12490…12789
const sample6=snapshot(`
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
`);
// https://www.lotonews.ru/draws/archive/5x36plus — № 171457…171756
const sample5=snapshot(`
H4sIAAAAAAACCn1cXbImIap8v6uYBdRECCjqrK0XfwUtFc5HRf9E9EMeFVMggWqokEv9hwn5v4D/BfhP6v/L5X+U/kF7iB7iBx78
R/9q+Zce+VWL/Pk/EGS7kZAGTJA4MON3faA/WCJsN1j4X1IsPwM9kO0BCJCcHHKtig/CQ0X2W//l31Bw0HnUcUh+KMuWMUdQNFBc
+x0bHavC+I3mrANp4eTgc9OUHihPfujBHh03GySthcdxIcmmixwXfkOLg85FIT9NkOPAPTotO+Qy1LBtHlsd+wWOFjV0gvzud+DU
SE2gGNqpOfTaMgsQhY5Uoj1bRpXLUFltlQQb3lBNDk7XBZOuD3jO/AcODr4sNo4tN/TQODqdc1us5Ra/3Bp0HMRIjxyhxTar5ODr
QSildXEITFYtt+q1MOobTjEva3HYZa+uO87TZBGWHXa5HHy6PMJhLYqQll1t7VjMnB/1HCkycnPI9QJJD9oED/Rxv5Zd/V1YyCVH
rYLOEbolh17GKtPdkbzE39tu4JCLVyhXOxfGD240Qy1Ma9tlea3xoOWH/V6ZHHTuucr7x2kv+DixoRa+/n2sOd7DWHbwJPLSrTjo
XLhrVEhq6hztmR10EUuMXOTAGNGjGWLh699RQFkjWXhDzSHX8xs+VsIKxpGsGU4hHU7Nlz/+hpiRPTn0WrfIbvv8GR/oi1f4n/QS
Q9AoBx7ECK6no0O+1yPBTBzHh3vvZLCw6SjZQtELzkFc6dlB1xOSZVFdVeRee3HIHfXHehJVSrQkG+CO+RKv66MxKUJWh1zOpui9
Zn0/4arNYOk4ZYljujLc0APsDkgvcLjHrrETf685bslBp4m6Bq/HRj4LtDTa0V43WzXm4m8elYQOSjtR4BV8iKJlLY/eWK9hdj4e
jlbNDnle64wEg8IcrVocdlpJ3oxci3hjiKCWSm+Ixxk/yrie8pu9JVWHXBsGeeOsrjQ6qiVS3e5FvZLcbIvW7A651xT6qk/EaL+Q
HHanjl29yhNkqwUsldrJsDVg6KuJ1kQH3RkQvIEuh5lfAUumHdrfOIWyZwzR2aFpCZmBb/oTQksVh1x0Uu/dhMdy/HBdw6gtvmA6
xKRX/LFrw6otv8ZRSZNlWb9/mKw5+NZghNPVhLfcHXIeumo+IaSMrIWGV0eAyfVoGiM58u81ERyUtpPi9f4+8uuChl1HgTUxs/AD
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
`);

test('Теория по двум полям, сумма, чётность, соседние пары и общие числа',()=>{
  assert.equal(six.TOTAL,32580240);
  assert.equal(five.TOTAL,1507968);
  for(const [g,ways,size] of [[six,[3262623,3454542,1233765,182780,11115,234,1],235],[five,[169911,157325,44950,4650,155,1],156]]){
    assert.equal(g.MAIN_TOTAL,sum(ways));
    assert.equal(g.JACKPOT_P,1/g.TOTAL);
    assert.deepEqual(g.HIT_WAYS,ways.slice().reverse().flatMap(k=>[k,3*k]));
    assert.equal(sum(g.HIT_WAYS),g.TOTAL);
    assert.equal(g.PRIZE_P,sum(ways.slice(2))/g.MAIN_TOTAL);
    assert.equal(g.THREE_PLUS_P,sum(ways.slice(3))/g.MAIN_TOTAL);
    assert.equal(g.SUM_WAYS.length,size);
    assert.equal(sum(g.SUM_WAYS),g.MAIN_TOTAL);
    assert.deepEqual(g.SUM_WAYS,[...g.SUM_WAYS].reverse());
    const a=g.analyze([]);
    for(const key of ['bonuses','sums','odd','overlap','repeats','bonusRepeats','parity','adjacent']){
      assert.equal(sum(Object.values(a[key]).map(e=>e.ways)),g.TOTAL,key);
    }
    assert.equal(a.numbers.at(-1).p,g.K/g.N);
    assert.equal(a.overlap[1].p,g.K/g.N);
    assert.equal(a.bonuses[0].p,0.25);
    assert.equal(a.sums[0].current,null);
    assert.equal(a.adjacent.at(-1).ways,4*(g.N-g.K+1));
  }
});

test('Все исходы. Дополнительное поле разделяет только две старшие категории',()=>{
  assert.deepEqual(six.PAYOUTS,[null,1000000,150000,150000,10000,10000,500,500,100,100,0,0,0,0]);
  assert.deepEqual(five.PAYOUTS,[null,null,7500,7500,750,750,75,75,0,0,0,0]);
  for(const g of [six,five]){
    const t=ticket(g);
    for(let k=0;k<=g.K;k++)for(const b of [0,1]){
      const numbers=series(k).concat(series(g.K-k,g.N-g.K+k+1));
      const row={id:1,numbers,bonus:b?1:2,price:g.PRICE,payouts:series(g.K,111)};
      const m=g.matches(t,row);
      const idx=(g.K-k)*2+1-b;
      const group=k===g.K?1-b:k>=2?g.K-k+1:null;
      assert.deepEqual(m,{main:k,bonus:b,index:idx,category:group,label:k+'+'+b,prize:k>=2,jackpot:idx===0,secondPrize:idx===1});
      assert.equal(g.drawPayout(idx,row),group===null?0:111+group);
      const stats=g.analyze([row],{ticket:t}).saved;
      assert.equal(stats.distribution[idx].hits,1);
      assert.equal(stats.score.average,k);
      assert.equal(stats.score.bonusHits,b);
      assert.equal(stats.score.payout,g.PAYOUTS[idx]);
      assert.equal(stats.score.net,g.PAYOUTS[idx]===null?null:g.PAYOUTS[idx]-g.PRICE);
      assert.equal(g.historical([row],t).won,group===null?0:111+group);
    }
    const original={numbers:series(g.K).reverse(),bonus:1};
    assert.deepEqual(g.normalize(original),t);
    assert.equal(original.numbers[0],g.K);
    assert.equal(g.matches(t,{numbers:series(g.K,33-g.K),bonus:1}).label,'0+1');
  }
});

test('Развёрнутый набор учитывает пересечение комбинаций и цену каждой линии',()=>{
  for(const g of [six,five]){
    assert.deepEqual(g.systemTicket(g.K,1),{lines:1,cost:g.PRICE,prize:g.PRIZE_P,jackpot:g.JACKPOT_P,full:1/g.MAIN_TOTAL});
    const result=g.systemTicket(g.K+1,2);
    assert.equal(result.lines,g===six?14:12);
    assert.equal(result.cost,g===six?1400:900);
    assert.equal(result.jackpot,result.lines/g.TOTAL);
    assert.equal(result.prize,g.systemTicket(g.K+1,4).prize);
    assert.equal(result.full,g.systemTicket(g.K+1,4).jackpot);
    function count(m){
      const cache=new Map();
      function visit(n,k,common){
        if(!k)return Number(common>=2);
        if(g.N+1-n<k)return 0;
        const key=[n,k,common].join('.');
        if(!cache.has(key))cache.set(key,visit(n+1,k-1,common+Number(n<=m))+visit(n+1,k,common));
        return cache.get(key);
      }
      return visit(1,g.K,0);
    }
    for(const main of [g.K,g.K+1,10,g.MAX_MAIN]){
      assert.equal(g.systemTicket(main,1).prize,count(main)/g.MAIN_TOTAL);
    }
    for(const v of [4,10.5,NaN,g.MAX_MAIN+1])assert.throws(()=>g.systemTicket(v,2),RangeError);
    for(const v of [0,1.1,5,NaN])assert.throws(()=>g.systemTicket(g.K,v),RangeError);
  }
});

test('Смена тарифа и реальные выплаты двух старших категорий',()=>{
  const [cheap,top]=parse(`
782|2026-06-14 05:30:00|35,21,41,4,5,31|3|60|0,0,90000,6000,300,60
10934|2026-11-25 05:45:00|2,41,26,11,19,36|3|100|44710109,0,0,10000,500,100`);
  assert.equal(six.historical([top],top).won,44710109);
  assert.equal(six.historical([top],{...top,bonus:4}).won,null);
  assert.equal(six.analyze([top],{ticket:{...top,bonus:4}}).saved.score.payout,1000000);
  const fiveHits={numbers:[35,21,41,4,5,6],bonus:4};
  assert.equal(six.historical([cheap],fiveHits).net,89940);
  assert.equal(six.analyze([cheap],{ticket:fiveHits}).saved.score.net,149900);
  const [before,after,second,first]=parse(`
169564|2026-11-08 23:00:30|34,6,7,31,2|3|75|0,0,7500,2625
169565|2026-11-08 23:30:30|6,31,27,28,21|1|75|0,0,0,750,75
170012|2026-11-16 14:00:30|15,2,21,20,25|2|75|0,4170443,7500,750,75
171704|2026-12-15 16:00:30|3,18,29,17,26|1|75|5379017,0,7500,750,75`);
  const two={numbers:[6,31,1,3,4],bonus:1};
  assert.deepEqual([before,after].map(r=>five.prizeThreshold(r)),[3,2]);
  assert.deepEqual([before,after].map(r=>five.drawPayout(five.matches(two,r).index,r)),[0,75]);
  assert.deepEqual(five.historical([before,after],two),{cost:150,knownCost:150,won:75,knownWon:75,
    net:-75,missingPrices:0,missingPayouts:0,unknownCategories:0,hits:1,jackpots:0,secondPrizes:0});
  assert.equal(five.historical([second],{...second,bonus:3}).won,4170443);
  assert.equal(five.historical([first],first).won,5379017);
  const u=five.historical([{...after,price:null,payouts:null}],two);
  assert.deepEqual([u.unknownCategories,u.missingPrices,u.missingPayouts,u.won,u.net],[1,1,1,null,null]);
});

function fields(events){return events.map(e=>e.hits);}
function checkMoney(sc,hits,won,missing,cost){
  assert.deepEqual([sc.hits,sc.knownWon,sc.missingPayouts,sc.cost,sc.net],[hits,won,missing,cost,missing?null:won-cost]);
  assert.equal(sc.won,missing?null:won);
}
test('6 из 45 Плюс. Независимые частоты, прогноз и 250 окон №12490…12789',()=>{
  const t=ticket(six),a=six.analyze(sample6,{ticket:t,horizon:5});
  assert.deepEqual([a.firstId,a.lastId,a.count,a.missing,a.transitions],[12490,12789,300,0,299]);
  assert.deepEqual(fields(a.numbers),[44,33,46,41,41,39,32,53,38,35,35,45,48,36,39,35,45,43,40,45,44,33,43,42,34,37,44,40,30,32,50,49,45,38,44,38,26,46,23,37,54,39,35,39,45]);
  assert.deepEqual(fields(a.bonuses),[89,68,63,80]);
  assert.deepEqual(fields(a.odd),[1,18,71,105,78,24,3]);
  assert.deepEqual(fields(a.adjacent),[137,120,41,2,0,0]);
  assert.equal(a.overlap[1].hits,37);
  assert.deepEqual(fields(a.repeats),[115,118,54,12,0,0,0]);
  assert.equal(a.sums[138-21].hits,3);
  assert.ok(Math.abs(a.saved.prize.chance-(1-(1-six.PRIZE_P)**5))<1e-12);
  checkMoney(six.historical(sample6,t),53,10600,1,30000);
  const f=six.forecast(sample6),b=six.backtest(sample6,{ticket:t});
  assert.deepEqual(f.frequent,{numbers:[2,3,24,31,42,44],bonus:1});
  assert.deepEqual(f.rare,{numbers:[5,10,14,18,36,37],bonus:3});
  assert.deepEqual(f.overdue,{numbers:[6,10,11,17,20,29],bonus:2});
  assert.deepEqual([b.tested,b.firstId,b.lastId],[250,12540,12789]);
  assert.deepEqual(b.frequent.distribution,[0,0,0,0,0,0,1,4,9,31,31,76,28,70]);
  assert.deepEqual(b.rare.distribution,[0,0,0,0,0,1,1,4,6,31,22,82,24,79]);
  assert.deepEqual(b.overdue.distribution,[0,0,0,0,0,0,1,6,11,27,21,80,27,77]);
  checkMoney(b.frequent.historical,45,6500,0,25000);checkMoney(b.rare.historical,43,6200,1,25000);
  checkMoney(b.overdue.historical,45,7300,0,25000);checkMoney(b.saved.historical,44,8300,1,25000);
  assert.equal(b.rare.payout,16200);
});

test('5 из 36. Независимые частоты, прогноз и 250 окон №171457…171756',()=>{
  const t=ticket(five),a=five.analyze(sample5,{ticket:t});
  assert.deepEqual([a.firstId,a.lastId,a.count,a.missing,a.transitions],[171457,171756,300,0,299]);
  assert.deepEqual(fields(a.numbers),[43,43,37,35,39,41,54,36,38,38,54,46,39,41,27,46,45,51,46,39,41,38,45,34,40,35,55,48,51,48,44,39,34,28,34,48]);
  assert.deepEqual(fields(a.bonuses),[70,81,81,68]);
  assert.deepEqual(fields(a.odd),[7,39,103,93,48,10]);
  assert.deepEqual(fields(a.adjacent),[174,103,22,1,0]);
  assert.equal(a.overlap[1].hits,40);
  assert.deepEqual(fields(a.repeats),[143,128,25,3,0,0]);
  assert.equal(a.sums[92-15].hits,8);
  checkMoney(five.historical(sample5,t),33,10575,0,22500);
  const f=five.forecast(sample5),b=five.backtest(sample5,{ticket:t});
  assert.deepEqual(f.frequent,{numbers:[1,12,18,19,27],bonus:1});
  assert.deepEqual(f.rare,{numbers:[3,9,15,16,34],bonus:4});
  assert.deepEqual(f.overdue,{numbers:[1,7,25,26,33],bonus:2});
  assert.deepEqual([b.tested,b.firstId,b.lastId],[250,171507,171756]);
  assert.deepEqual(b.frequent.distribution,[0,0,1,0,2,3,6,23,26,78,16,95]);
  assert.deepEqual(b.rare.distribution,[0,0,0,0,2,2,8,25,25,80,22,86]);
  assert.deepEqual(b.overdue.distribution,[0,0,0,0,1,0,6,23,30,84,25,81]);
  checkMoney(b.frequent.historical,35,5925,1,18750);checkMoney(b.rare.historical,37,5475,0,18750);
  checkMoney(b.overdue.historical,30,2925,0,18750);checkMoney(b.saved.historical,26,10050,0,18750);
  assert.equal(b.frequent.payout,13425);
});

test('Для каждого результата используются только предшествующие окна без разрывов',()=>{
  for(const [g,sample] of [[six,sample6],[five,sample5]]){
    const d=sample.map((row,i)=>({...row,id:row.id+9*Math.floor(i/75)}));
    const a=g.analyze(d);
    assert.deepEqual([a.gaps,a.missing,a.transitions],[3,27,296]);
    for(const window of [1,8,50,74,75]){
      const goals=[];
      for(let i=window;i<d.length;i++){
        if(d[i].id!==d[i-window].id+window)continue;
        goals.push({f:g.forecast(d.slice(i-window,i),window),draw:d[i]});
      }
      for(const limit of [0,1,50,300]){
        const r=g.backtest(d,{window,limit});
        assert.equal(r.eligible,goals.length);
        for(const method of ['frequent','rare','overdue']){
          const distribution=Array(g.LABELS.length).fill(0);
          for(const {f,draw} of goals.slice(-limit))distribution[g.matches(f[method],draw).index]++;
          assert.deepEqual(r[method].distribution,distribution);
        }
      }
    }
    assert.equal(g.forecast(d,76).ready,false);
    const rows=[1,2,3,5,6,7,8].map(id=>({id,numbers:[1,3,5,6].includes(id)?series(g.K):series(g.K,g.K+1),bonus:1}));
    const last=g.analyze(rows).numbers[0];
    assert.deepEqual([last.closed,last.record,last.average,last.current,last.currentCensored],[2,1,0.5,2,false]);
  }
});

test('Ошибки ввода, точность денежных сумм и пустые архивы',()=>{
  for(const g of [six,five]){
    const t=ticket(g);
    for(const bonus of [0,1.1,5,NaN])assert.throws(()=>g.normalize({...t,bonus}));
    for(const value of [0,2,1.5,g.N+1])assert.throws(()=>g.normalize({...t,numbers:[value,...t.numbers.slice(1)]}));
    assert.throws(()=>g.backtest([{...t,id:1},{...t,id:1}]),RangeError);
    assert.throws(()=>g.analyze([],{horizon:0}),RangeError);
    assert.throws(()=>g.forecast([],0),RangeError);
    assert.throws(()=>g.model(Array(g.LABELS.length).fill(Number.MAX_SAFE_INTEGER)),RangeError);
    assert.equal(g.backtest([]).frequent.rate,null);
    assert.equal(g.forecast([]).ready,false);
  }
});

test('Прогноз проверяет порядок всего архива и использует только непрерывный конец',()=>{
  for(const game of [six,five]){
    const rows=ids=>ids.map(id=>({id,...ticket(game)}));
    assert.throws(()=>game.forecast(rows([4,2,10]),1),RangeError);
    assert.equal(game.forecast(rows([2,4,10,11]),3).available,2);
  }
});
