import test from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import * as hunt from './stolotohunt-math.mjs';
import * as challenge from './stolotochallenge-math.mjs';

const sum=a=>a.reduce((x,y)=>x+y,0);
const hits=a=>a.map(e=>e.hits);
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' != '+b);
const seq=(length,offset=1)=>Array.from({length},(_,i)=>offset+i);
const ticket=m=>({numbers:seq(m.K),second:seq(m.K,5)});

test('Охота · 12 симметричных категорий из 15',()=>{
  assert.equal(hunt.TOTAL,23474025);
  assert.deepEqual(hunt.FIELD_WAYS,[1820,2240,720,64,1]);
  assert.deepEqual(hunt.HIT_WAYS,[1,128,1440,4480,3640,4096,92160,286720,232960,518400,3225600,2620800,5017600,8153600,3312400]);
  assert.equal(hunt.PRIZE_P,1-(4060/4845)**2);
  assert.deepEqual(hunt.PAYOUTS,[null,150000,15000,3000,6000,4500,1500,750,675,450,150,150,0,0,0]);
  assert.throws(()=>hunt.systemTicket(4,4,2));
});

test('Вызов · все 105 625 исходов разбиваются на 9 упорядоченных групп',()=>{
  const counts=Array(9).fill(0),pairs=[];
  for(let i=1;i<=26;i++)for(let j=i+1;j<=26;j++)pairs.push([i,j]);
  const t=ticket(challenge);
  let prize=0,jackpot=0;
  for(const numbers of pairs)for(const second of pairs){
    const row=challenge.matches(t,{numbers,second});
    counts[row.index]++;
    assert.equal(row.category,row.label);
    if(numbers.some(k=>k<=3)||second.some(k=>k>=5&&k<=7))prize++;
    if(numbers[1]<=3&&second[0]>=5&&second[1]<=7)jackpot++;
  }
  assert.deepEqual(challenge.LABELS,['2+2','1+2','2+1','0+2','2+0','1+1','1+0','0+1','0+0']);
  assert.deepEqual(counts,[1,48,48,276,276,2304,13248,13248,76176]);
  assert.deepEqual(counts,challenge.HIT_WAYS);
  assert.equal(challenge.PRIZE_P,29449/105625);
  assert.equal(challenge.TOTAL,105625);
  assert.deepEqual(challenge.systemTicket(3,3),{lines:9,cost:180,prize:prize/105625,jackpot:jackpot/105625});
  assert.deepEqual(challenge.PAYOUTS,[null,1000,1000,40,40,40,20,20,0]);
});

test('Вызов · множитель применяется только к стоимости и обычным выигрышам модели',()=>{
  const distribution=[0,1,1,1,1,1,1,1,1];
  for(const f of [1,2,3,4,5,10,20,50,100]){
    const a=challenge.model(distribution,f);
    assert.deepEqual([a.hits,a.cost,a.payout,a.net],[7,160*f,2160*f,2000*f]);
    const b=challenge.systemTicket(3,3,f);
    assert.equal(b.cost,180*f);
    assert.equal(b.prize,challenge.systemTicket(3,3).prize);
    assert.equal(b.jackpot,9/105625);
  }
  const a=challenge.model([1,0,0,0,0,1,0,0,0],10);
  assert.deepEqual([a.jackpots,a.cost,a.fixedPayout,a.payout,a.net],[1,400,400,null,null]);
  for(const f of [0,6,1.1,'2',101])assert.throws(()=>challenge.model(distribution,f));
  assert.throws(()=>challenge.model([0]));
  assert.throws(()=>challenge.model([0,1,1,1,1,1,1,1,-1]));
});

test('Архив · разные цены, возврат, неопубликованные призы и нулевой выигрыш',()=>{
  const t=ticket(hunt), p=[0,0,0,0,0,0,0,0,0,0,0,250];
  const d={id:1,numbers:[1,2,9,10],second:[9,10,11,12],price:250,payouts:p};
  const a={...d,id:2,price:150,payouts:[...p.slice(0,-1),150]};
  const b={...d,id:3,price:null,payouts:null,numbers:[5,6,7,8]};
  assert.equal(hunt.drawPayout(11,d),250);
  assert.equal(hunt.drawPayout(14,b),0);
  assert.deepEqual(hunt.historical([d,a],t),{cost:400,knownCost:400,won:400,knownWon:400,net:0,missingPrices:0,missingPayouts:0,hits:2,jackpots:0});
  assert.deepEqual(hunt.historical([d,a,b,{id:4,...t,price:150,payouts:p}],t),
    {cost:null,knownCost:550,won:null,knownWon:400,net:null,missingPrices:1,missingPayouts:1,hits:3,jackpots:1});
  assert.equal(hunt.drawPayout(1,{payouts:[0,123]}),null);
  assert.equal(challenge.drawPayout(6,{payouts:[0,0,0,0,0,0,20,200]}),20);
  assert.equal(challenge.drawPayout(7,{payouts:[0,0,0,0,0,0,20,200]}),200);
});

for (const [title,m] of [['Охота',hunt],['Вызов',challenge]]) {
  test(title+' · поля независимы, порядок внутри свободный, полнота категорий',()=>{
    const t=ticket(m),n=m.K;
    const repeated={numbers:seq(n),second:seq(n)};
    assert.equal(m.matches(repeated,repeated).jackpot,true);
    assert.equal(m.matches(t,{numbers:t.second,second:t.numbers}).prize,false);
    const reverse=t.numbers.slice().reverse();
    assert.deepEqual(m.normalize({numbers:reverse,second:t.second}),t);
    assert.deepEqual(reverse,t.numbers.slice().reverse());
    for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){
      const d={numbers:[...t.numbers.slice(0,i),...seq(n-i,10)],second:[...t.second.slice(0,j),...seq(n-j,10)]};
      const h=m.matches(t,d);
      assert.equal(h.label,i+'+'+j);
      assert.equal(h.category,n===4?Math.max(i,j)+'+'+Math.min(i,j):h.label);
      assert.equal(h.prize,Math.max(i,j)>=(n===4?2:1));
      assert.equal(h.jackpot,i+j===n*2);
    }
    assert.equal(sum(m.HIT_WAYS),m.TOTAL);
    assert.equal(sum(m.SUM_WAYS),m.FIELD);
    assert.deepEqual(m.SUM_WAYS,m.SUM_WAYS.slice().reverse());
    assert.equal(m.JACKPOT_P,1/m.TOTAL);
    const stats=m.analyze([],{ticket:t,horizon:1000});
    for(const group of [stats.overlap,stats.repeats,stats.allSums,stats.sums,stats.odd,stats.saved.distribution,Object.values(stats.parity)]){
      assert.equal(sum(group.map(e=>e.ways)),m.TOTAL);
      assert.equal(sum(hits(group)),0);
      assert.equal(group[0].frequency,null);
    }
    approx(stats.saved.jackpot.chance,1-(1-1/m.TOTAL)**1000);
    approx(stats.numbers[0].p,m.K/m.N);
    assert.deepEqual(m.systemTicket(n,n),{lines:1,cost:m.PRICE,jackpot:1/m.TOTAL,prize:m.PRIZE_P});
    assert.equal(m.systemTicket(n+1,n+1).lines,(n+1)**2);
    assert.equal(m.systemTicket(n+1,n+1).cost,n===4?3750:180);
    assert.deepEqual(m.systemTicket(m.N,m.N),{lines:m.TOTAL,cost:m.TOTAL*m.PRICE,prize:1,jackpot:1});
    for(const i of [m.N+1,0,n-1,n+.1])assert.throws(()=>m.systemTicket(i,n));
    for(const v of [0,m.N+1,1.1,'1',2])assert.throws(()=>m.normalize({...t,second:[v,...seq(n-1,2)]}));
  });

  test(title+' · паузы и обновление прогнозов после разрыва',()=>{
    const t=ticket(m),other={numbers:seq(m.K,12),second:seq(m.K,10)};
    const rows=[1,2,3,4,8,9,10].map(id=>({id,...([1,3,4].includes(id)?t:other)}));
    const a=m.analyze(rows);
    assert.deepEqual([a.gaps,a.missing,a.transitions],[1,3,5]);
    const e=a.numbers[0];
    assert.deepEqual([e.hits,e.lastId,e.record,e.average,e.closed,e.current,e.currentCensored],[3,4,1,.5,2,3,true]);
    assert.equal(sum(hits(a.repeats)),5);
    assert.equal(m.forecast(rows,4).ready,false);
    assert.equal(m.forecast(rows,3).available,3);
    const b=m.backtest(rows,{window:2,limit:0,ticket:t});
    assert.deepEqual([b.eligible,b.tested,b.firstId,b.lastId,b.saved.jackpots],[3,3,3,10,2]);
    assert.equal(m.backtest(rows,{window:2,limit:1}).firstId,10);
    assert.equal(m.backtest(rows,{window:4}).tested,0);
    const train=[{id:1,...t},{id:2,...t}];
    assert.deepEqual(m.forecast(train,2).frequent,t);
    assert.equal(m.backtest([...train,{id:3,...t}],{window:2}).frequent.jackpots,1);
    assert.equal(m.backtest([...train,{id:3,...other}],{window:2}).frequent.hits,0);
    assert.throws(()=>m.analyze(rows.slice().reverse()));
    assert.throws(()=>m.backtest([...train,...train]));
    assert.throws(()=>m.analyze([],{horizon:0}));
    assert.throws(()=>m.forecast([],0));
  });
}

// Архивы Лотоновостей (game=oxota и oxota-vyzov), снимки по 300 розыгрышей.
// Ожидаемые значения посчитаны независимым перебором 50 строк перед каждой целью.
// Тесты не зависят от интернета, рабочего каталога, базы пользователя и системных часов.
function snapshot(encoded){
  const text=gunzipSync(Buffer.from(encoded,'base64')).toString('utf8');
  return text.trim().split(/\r?\n/).map(line=>{
    const [id,stamp,a,b,p,w]=line.split('|');
    return {id:+id,date:stamp.slice(0,10),time:stamp.slice(11),
      numbers:a.split(',').map(Number),second:b.split(',').map(Number),
      price:p?+p:null,payouts:w?w.split(',').map(Number):null};
  });
}
function verify(m,rows,expected) {
  const t=ticket(m),a=m.analyze(rows,{ticket:t}),f=m.forecast(rows),b=m.backtest(rows,{ticket:t});
  assert.deepEqual([a.count,a.firstId,a.lastId,a.transitions],[300,expected.from,expected.to,299]);
  assert.deepEqual([hits(a.numbers),hits(a.second)],expected.numbers);
  assert.deepEqual([hits(a.odd),hits(a.secondOdd)],expected.odd);
  assert.deepEqual(hits(a.overlap),expected.overlap);
  assert.deepEqual([hits(a.repeats),hits(a.secondRepeats)],expected.repeats);
  assert.equal(a.allSums.find(e=>e.value===m.K*(m.N+1)).hits,expected.middle);
  assert.equal(b.tested,250);
  assert.deepEqual([b.firstId,b.lastId],[expected.from+50,expected.to]);
  for(const key of ['frequent','rare','overdue','saved','all']){
    const [prediction,distribution,count,won,missing]=expected[key];
    const score=key==='all'?a.saved.score:b[key];
    if(prediction)assert.deepEqual(f[key],{numbers:prediction[0],second:prediction[1]});
    assert.deepEqual(score.distribution,distribution);
    assert.equal(score.hits,count);
    assert.equal(score.historical.cost,(key==='all'?300:250)*m.PRICE);
    assert.deepEqual([score.historical.knownWon,score.historical.missingPayouts],[won,missing]);
    assert.equal(score.historical.net,missing?null:won-score.historical.cost);
  }
  assert.deepEqual(a.saved.score.historical,m.historical(rows,t));
  assert.deepEqual(hits(a.saved.distribution),a.saved.score.distribution);
}
test('Охота · № 49882–50181, три метода и сохранённый набор',()=>{
  verify(hunt,huntRows,{
    from:49882,to:50181,middle:9,
    numbers:[[59,66,57,60,69,63,55,53,58,49,54,63,56,76,53,57,59,66,61,66],[52,69,55,49,47,69,55,63,66,65,63,58,71,51,56,67,73,49,65,57]],
    odd:[[19,77,120,72,12],[10,81,124,66,19]],overlap:[112,142,40,6,0],repeats:[[108,141,47,3,0],[120,125,47,7,0]],
    frequent:[[[4,5,14,20],[9,11,13,17]],[0,0,0,0,0,0,1,5,7,7,32,39,55,68,36],91,23100,1],
    rare:[[[7,10,11,17],[1,2,4,10]],[0,0,0,0,0,0,1,3,0,8,26,28,61,85,38],66,15450,0],
    overdue:[[[2,6,7,20],[1,3,4,10]],[0,0,1,0,0,0,2,4,3,4,26,36,54,83,37],76,19125,1],
    saved:[null,[0,0,0,0,0,0,0,4,1,4,39,26,44,98,34],74,15225,0],
    all:[null,[0,0,0,0,0,1,0,6,1,7,42,32,54,117,40],89,19425,1]
  });
});
test('Вызов · № 346810–347109, три метода и реальный суперприз',()=>{
  verify(challenge,challengeRows,{
    from:346810,to:347109,middle:8,
    numbers:[[22,14,16,22,31,25,26,24,24,22,23,25,18,28,25,23,25,16,23,27,22,20,20,24,28,27],
      [19,22,20,14,27,25,20,24,20,24,23,30,19,25,20,22,24,22,27,26,32,26,20,20,20,29]],
    odd:[[70,157,73],[72,165,63]],overlap:[255,43,2],repeats:[[246,51,2],[254,45,0]],
    frequent:[[[4,16],[6,26]],[0,0,0,1,0,3,30,33,183],67,1380,1],
    rare:[[[3,23],[10,19]],[0,0,0,1,1,4,31,28,185],65,1380,1],
    overdue:[[[2,23],[4,10]],[0,0,0,1,1,7,26,35,180],70,1540,1],
    saved:[null,[0,0,0,0,1,6,22,36,185],65,1440,0],
    all:[null,[0,0,0,0,1,7,27,45,220],80,1760,0]
  });
  const row=challengeRows.find(r=>r.id===347036);
  assert.equal(challenge.historical([row],row).won,672230);
  assert.equal(challenge.analyze([row],{ticket:row}).saved.score.payout,null);
});

const huntRows=snapshot(`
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
`);
const challengeRows=snapshot(`
H4sIAAAAAAACCo1cW5LdKgz8v6vIApwqIxCgrO0s/vIwAto2uCo1P5lug2gkIcFY56M5f3SS/2vor7F/zPnP0T97/kw4yP2MHMan
//+dx3mY8zwP1/5R/vefzQwGGDgUBj44EySaQlDgrxw0cZh/po7Cpl/42cO4NohntAU01RG4I/Hmn9spOCC4jGAO8j+TcLL+PgO8
WiAUnG2fLx9/xvsJT9fs3ZHm5Q63HX0AeJ0+cfryaLuGR3gE+DX5ZLfwM/7g9dwF0Nfqh0OyBOTD4tMsQdsW3x9p9eIRvlAYoOgm
iD9/mLCzIREQXEYoaw+DeCawQFDtUJffHkXg71akWYDuMkH+Bf7xQfTFBgwc1PZh0lfeSXmEP0NG7NISHmiqJWzWAe12IgUAVytI
dgVfpzHLkZsaJK9imoVZD0AAfQnBZaBJ47cfhmBPIGkmyDpShwZqGOAG4NeWSNuZj60S7axEf80/JkDek2WzbCdggYOuZfCjS38X
s3WAV5eQl9CgCe4+xTIQVBO4LEKvi/D29VmBQd2hz1thWP8HaADotQdssn12aGtfZiOg67R9jgJ0+DVWAKtRMMVH35f9EexmwcWm
+TzgJ2vf8Abw6v64LNe5WS5HgHfNA6fBFx+6EYyzQHDNPhbH5w9aG97NepPm/nLwyZs2bg3AQKAZQBKsOR8scGPwwOBaBlKzmO2e
cQEIVPImryFtBzCJj86mAS45iPkQw5wAQzVCLLPXHOZ9BnwCvpogKz/HwfUSsgEwt4/TT4bBP8mPJ/mRZn+mDJo2GQhbQPfYX5xV
/OAw2QGHa/GXSxDemo4B3zLAHHR71FyPYVIgtSwwq9fknbRfvwAE1FIxKm7AbDcBR2CoZpCUg8YPAmQB+JUDlZhp/IdN5GcJtlQw
he9Y1mEd/L0BdAt7+cNml4N5ArRqIH0WzjHPBBYIWtxPy5+82BS5n4KXH0To/pynxr1Y8hfefp8BT4P5KYfAvQi9Bw4NgfQbA8kz
OABY1z/tYxni2JMT8HECNydQYkeYQ9BLFPMCDHX+xYHy3Q3cxx9OIGjyT7u4p/DvCxAM4Ov8c/TPu3gbAgJN+OYBKGcPVrev6gfR
FtA9Bmb9mPXaBQdoPQBxcaXr7CcwoPkyfV43jyt/Q8+iGw6A1YNvNm4IAKd29Mrf9XfD3QgiEFxzz9KLh1k7nSAAvkTv827ZRb44
K871xM/9blkTYg1gqbmbLHe3SpMjAdR1ofnBy44WG9AW0JefK9li1ESh7xPEz1LjIdMpqxaX9o4MaGr29sVNnkubeQA7/XSeFK7W
7dsB4NfMpeap97PZA8WsNT+nedc4FiMQgPdkx2U3uU6V5AT0te7F8ma70cQAvGU51XZb/yaz7NrBLlmu7NPNxy2A6fp4KfBsS3zi
AN5XnqYc85WAgaAXeGyewjY7kll7esjLlTLZp5gSAN6je0kPN7FZIsB16bPtqPoL69jLJkMQASI955SNsIrxcs76E3V3VA5Za08r
pwG0ar+Wqu0aTYDWA17aclkGOwXIaYFBy7ycaaBIjOBJf+bs2b0pJ1S7/ToDQctuDHX5PCUGcnpAtpwuj9isSxNyBgBfLs/kHbNJ
yOWcRKdl/bLneOOs5BQA97Bu8nl2d5gQcwKBJvShlbIWnzcG0NwqiXIVI5foSW1a0q/ofSopxgK+eTsqHsOvP+4A7KiXIgzG9ycC
BgIt6qe9Eo71optZbi2bC3nWt0VHbACsOjlfMrmN0SOgtW7Lk9Fepy2Ab67NFJKlgxWa1eaGFlarZKyXnAwQ6PE9ewjZewgiINAq
Xsh1mO30yQJeFW+qe97OYNZdS+xKRsebACXEAKZm/F/D5i+f7wQeCK7tbq7c7m4AJAhAcKme8tL7qfXx8PVZey2vq4lZ8u8fKkBC
Ahzq8UoNee/x7AkErvUO/Lzxn9EG0Lrr08bibRdV7Ky/0E3ghwi3GL0FvCpALhsszxViHeDb9i9dm3M7fAZ4q2Dmxsu6Bil21l5U
n1f7JdsCutgABNQK6GlTuV1mZCOgnfbMSmYU12gBtGa2NFReXsBultxQuqeSnMgabQB9Kb4cYon3LscREGjnXnTnv0YbZwHM+vWE
3hZcxU2C05I9Feguv3AM4Dr13G/YHIXEeYC6ZvOrXmI+OBs3KU5L3jHb3Awtuld8BHwr+YSSDJ8rZ+kmxWmpO/9CrjTvjlLCJ+DV
UfKvOYqElc1ZRtgAjx4Ks8OkjctnArTWe6VUA9ZJGk/i01J3Mb2712ofCBwQ0FVtzDt2Oso/YBmwOnFbsjzaroAHAm6N1lj23fLj
g/K417nzdg/FZ609ztik4F7mrhavd342+3bsU3AvclOJEvHTjSUZOxXca91SlG+mzX/zO2Ofgnupu3Sb/EOcu32bAN9PRuXGzCZT
HfsU3MvcyWf6tHuWkh9bFNwr3PkUa64C4GLaPIG1wVUH7NetfRk7E9zL2+He2X/ABsD21LC2ZtaTjoDWI3A+T7kxuj6AZ61Zvc5B
pWrk16VpCSfAtdqZPR1t4QbgQ2U7LdraQwUCsO7xGmaWGg+zyPQ4VBpZc2C+Yx1gr0mniZY2olsPmwGt8s7JEK8rxBI8oFm/XfpQ
fjXuWWbccyGTf8QVNAKUVGO1gbZOAIMA3PVMJG/LdfYaT0A3X5Z3x+buhsRZYr4vdCwDX1o7EoBJWwlcVmy1taIFcMv3cxzYFgui
A3Rr1pVuLy/WKs4CC8Myx3JaWuszeoDrPT0qZYpN3hADwPtdnZhJNh+PgO4OvDjidboeZ5m1Y04xl/2QM8oJeE335UvaJwbgei2t
lOS2cV8I8Nq4KhckN3mHzHKT3r1IjtDv+/MiDgjGiyrD95d5hzCQaJ+WSolsXQQXD2gVfQkn650uk/K0hF06dlm3axclEdB6ui8F
ni85lwhQ9B5OOebSRoDhPE9g0AZewgr2vxA8ya9fUi+nbNrKPxEQEGjGXi5a9833SmCBoBV2a41pKhC9cjjg4KD+ut63/8AxiVCr
26bGdVXCmsMDx6CHnInzF44AHNrUsuOdy1d4BLge4Owv4n2dJ/ysR6v1zqvg+GUK5gSOXvWtbnk7C2OAwV21J/nxt+U0BAya6NWb
f3ZnCDPr0undnSxs/jIHBwT9TOdKXHJbBgYG1xoudBUGdnPwQNCr3/UO3yosJ/gsxTH3s2NrfTGACAzUb1AOxdv1SgpwuPGIBV2I
NxI6geSyRE4R9ldpE34WpO+tzjDeBV6PgYCj32U8h3romsMChz5tSmbw245MInBAoAXxUJdlZ4hZk0Hbn8a1q9GbAXgg6M6hNiG3
IYcCMOjBIAlWjk9LEYGCx7b7bl/QrMg43GrlK2XeD8GeQKKn4Fx24I8kBkj0AoAxeD/6lYOAQ7eGvVblA8csS+k3gGoa8MllWwck
/bJfvevKO2VYBoZW/+XbnblXCg8Ueuu5hvCiDB+I7ErkdpIojeVA+rnjk0kjUJCmdb5onZYatQLwZoqE1nvX7193kzq1kl7qDfbY
LoQzAOd+KDJunVYn9KRILaXnnpt8eDqXCCwQaNh56No9wB3ANeJQrZrE9fAZ4L3nWu6zuZ2LdJMGqd824OHhynM+7wJAqZ2FqT5/
3HpXF4HBtSOhv6qxu9ELEOj0+ec0b3o1/tgH8b2SfvVf/CGr6Y/NDz/V0U19fGnfiy8JTYDuT8RKaDBLsAVw7zSXRnVYjttNYK2e
5/J13L5XTngGvB48bDkAuaVgx8aH78Xz7DYjXkN8QAdA96uzMpyCX6wWJzD1G/LXoq3a4wkuAJ/eh9KxXDF/Alg7zFS0wqsV8wbA
/dRdC//vxeAEnoVme9egVkZ5OWwL4J5G5inL6qJzQjtAt5MVuVuHDaEMUF3o0N8ivEjMzxJz+g6k3tfjzTr7APAxWfKrbkXCRsD2
Z9Dliq5bTVkAqx2x6hFW5gqzvHhYZAMvR+6DDgbAenciJ1RxvVCBAKx35c7x7PvyZQtgHl9cOegfI3hWl+9+rNaBzTrwBwZ4uw/q
rrvw28gfPDA0ecfy1natshAAPKz27cXpw7dnoYXhzb8p8etL6hIESDR1cVcgWtgvngDWOvrVRl4tfDQA5tmXyvrTs+bi8N6Fa9Vl
ibaA1laRKc/87BrtAN2efpRk9dNBKjJQaAXRDI8ln2UTZ82Jpqv1BQBtVBcDwPV5f+kC7wvAMQKB3gmuF47WnjkKoPvMeXs/NZwy
Sa4X0MsFsfDllWjiMMDRI1ppImxLbUJA4IY/NbF7qp3gFuDaQCp77ovfkUmCvY5ebot9PUULA0l76xl+sm6hJawHrF59oqsysrNh
AILx4tiQOq9nMEnR9HTO+Ho9YHN2EAG8Pggof+lic+UwmPMEvGbwpfW6eXOf8AbwrAHI8BchmHOWYr8CFeul0Q8MFhj6n/uY7gIt
GBww9Lt08psvIL5SMFDouxBXE74PFLMinTZWc+bj5id1rxwBOLS7ZPFE9oSOgB4uUvqHN303vAC+H+RjOQuvzmX/A64lqAaJSgAA
`);
