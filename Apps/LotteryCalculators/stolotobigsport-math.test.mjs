import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {
  TOTAL, JACKPOT_P, PRICE, CATEGORIES, LABELS, HIT_WAYS, PRIZE_13, PRIZE_P, PRIZE_15,
  SUM_WAYS, SECOND_SUM_WAYS, normalize, matches, systemTicket, categoryCount,
  isPrize, drawPayout, historical, analyze, forecast, backtest,
} from './stolotobigsport-math.mjs';

const range=(n,start=1)=>Array.from({length:n},(_,i)=>start+i);
const zeros=n=>Array(n).fill(0);
const sum=arr=>arr.reduce((s,n)=>s+n,0);
const common=(a,b)=>a.filter(n=>b.includes(n)).length;
const byValue=(a,b)=>a-b;
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-10, [a,b].join(' != '));
const ticket={numbers:[1,2,3,4,5],second:[1,2]};
const labels='5+2 5+1 5+0 4+2 4+1 4+0 3+2 2+2 3+1 3+0 1+2 2+1 2+0 1+1 1+0 0+2 0+1 0+0'.split(' ');
const methods=['frequent','rare','overdue'];
const winning=(a,b,k)=>a>=2||(a===1&&b>=15-k);
const indexOf=(a,b)=>labels.indexOf(a+'+'+b);
const example=(id,a,b,k=14)=>({id,numbers:[...range(a),...range(5-a,31)],
  second:[...range(b),...range(2-b,9)],price:30,payouts:range(k,100)});
const values=t=>t.map(x=>x.ways);
const hits=t=>t.map(x=>x.hits);
const expectedTotal=95344200;

// Контроль прямым перебором всех 2 118 760 пятёрок и 45 пар.
// Количество попаданий в каждый расширенный набор считаем с помощью границы набора.
const sizes=[[5,2],[6,3],[8,4],[12,7],[30,8],[49,9],[50,10],[5,10],[50,2]];
function enumerate(){
  const first=zeros(226),second=zeros(17),odd=zeros(6),odd2=zeros(3),overlap=zeros(3);
  const systems=sizes.map(([m,n])=>({m,n,a:zeros(6),b:zeros(3)}));
  for(let a=1;a<=46;a++)for(let b=a+1;b<=47;b++)for(let c=b+1;c<=48;c++)
  for(let d=c+1;d<=49;d++)for(let e=d+1;e<=50;e++){
    first[a+b+c+d+e-15]++;
    odd[(a%2)+(b%2)+(c%2)+(d%2)+(e%2)]++;
    overlap[+(a<=2)+ +(b<=2)]+=45;
    for(const s of systems){
      const m=s.m;
      s.a[+(a<=m)+ +(b<=m)+ +(c<=m)+ +(d<=m)+ +(e<=m)]++;
    }
  }
  for(let a=1;a<=9;a++)for(let b=a+1;b<=10;b++){
    second[a+b-3]++;
    odd2[(a%2)+(b%2)]++;
    for(const s of systems)s.b[+(a<=s.n)+ +(b<=s.n)]++;
  }
  const both=zeros(242),parity=zeros(4);
  for(const [x,p] of first.entries())for(const [y,q] of second.entries()){
    both[x+y]+=p*q;
    parity[2*((x+15)%2)+(y+3)%2]+=p*q;
  }
  const ways=zeros(18);
  for(let a=0;a<=5;a++)for(let b=0;b<=2;b++)ways[indexOf(a,b)]=systems[0].a[a]*systems[0].b[b];
  return {first,second,odd,odd2,overlap,systems,both,parity,ways};
}
const ref=enumerate();

test('Два независимых поля, суммы, чётность, повторы и пересечения проверены перебором',()=>{
  assert.equal(PRICE,30);
  assert.equal(CATEGORIES,14);
  assert.equal(TOTAL,expectedTotal);
  assert.equal(JACKPOT_P,1/expectedTotal);
  assert.deepEqual(LABELS,labels);
  assert.deepEqual(HIT_WAYS,ref.ways);
  assert.deepEqual(SUM_WAYS,ref.first);
  assert.deepEqual(SECOND_SUM_WAYS,ref.second);
  const model=analyze([],{ticket,horizon:3});
  const times=n=>v=>v*n;
  const cases=[
    [model.numbers,Array(50).fill(expectedTotal/10)],
    [model.second,Array(10).fill(expectedTotal/5)],
    [model.sums,ref.first.map(times(45))],[model.secondSums,ref.second.map(times(2118760))],
    [model.allSums,ref.both],[model.odd,ref.odd.map(times(45))],[model.secondOdd,ref.odd2.map(times(2118760))],
    [model.overlap,ref.overlap],[Object.values(model.parity),ref.parity],
    [model.repeats,ref.systems[0].a.map(times(45))],[model.secondRepeats,ref.systems[0].b.map(times(2118760))],
    [model.saved.distribution,ref.ways],
  ];
  for(const [items,expected] of cases){
    assert.deepEqual(values(items),expected);
    for(const item of items){
      assert.equal(item.p,item.ways/expectedTotal);
      close(item.chance,1-(1-item.p)**3);
      assert.deepEqual([item.observations,item.hits,item.frequency,item.current,item.record],[0,0,null,null,null]);
    }
  }
  for(const [items,min,max] of [[model.sums,15,240],[model.secondSums,3,19],[model.allSums,18,259]]){
    assert.deepEqual(items.map(v=>v.value),range(max-min+1,min));
    assert.equal(sum(values(items)),expectedTotal);
  }
  assert.equal(model.saved.prize.p,PRIZE_P);
  assert.equal(model.saved.jackpot.p,JACKPOT_P);
  assert.deepEqual([PRIZE_13,PRIZE_P,PRIZE_15],[13,14,15].map(k=>sum(ref.ways.slice(0,k))/expectedTotal));
});

test('Системы по обеим осям и все три схемы выигрыша, включая полное покрытие',()=>{
  for(const {m,n,a,b} of ref.systems)for(const k of [13,14,15]){
    let ways=0;
    for(let i=0;i<6;i++)for(let j=0;j<3;j++)if(winning(i,j,k))ways+=a[i]*b[j];
    const lines=a[5]*b[2];
    const expected={lines,cost:30*lines,prize:ways/expectedTotal,jackpot:lines/expectedTotal};
    assert.deepEqual(systemTicket(m,n,k),expected);
    if(k===14)assert.deepEqual(systemTicket(m,n),expected);
  }
  assert.deepEqual(systemTicket(50,10),{lines:95344200,cost:2860326000,prize:1,jackpot:1});
  assert.equal(systemTicket(5,2).prize,PRIZE_P);
});

test('Все 18 исходов, включая 0+2, и 13, 14 либо 15 призовых категорий',()=>{
  const shuffled={numbers:[5,1,2,4,3],second:[2,1]};
  assert.deepEqual(normalize(shuffled),ticket);
  assert.deepEqual(shuffled,{numbers:[5,1,2,4,3],second:[2,1]});
  for(let a=0;a<=5;a++)for(let b=0;b<=2;b++)for(const k of [13,14,15]){
    const row=example(1,a,b,k),index=indexOf(a,b),label=a+'+'+b,paid=winning(a,b,k);
    assert.deepEqual(matches(shuffled,row),{first:a,second:b,index,label,category:label,prize:winning(a,b,14),jackpot:index===0});
    assert.equal(categoryCount(row),k);
    assert.equal(isPrize(index,row),paid);
    assert.equal(drawPayout(index,row),paid?100+index:0);
    const actual=historical([row],shuffled);
    assert.equal(actual.hits,+paid);
    assert.equal(actual.jackpots,+(index===0));
    assert.equal(actual.net,(paid?100+index:0)-30);
  }
  // Номер из первого поля билета не засчитывается во втором, и наоборот.
  assert.equal(matches({numbers:[1,2,3,4,5],second:[6,7]},{numbers:[6,7,8,9,10],second:[1,2]}).label,'0+0');
});

test('Разрывы не создают переходов, полные интервалы и цензурированные паузы считаются раздельно',()=>{
  const draws=[example(11,5,2),example(12,0,0),example(13,5,2),example(16,0,0),example(17,0,0)];
  const r=analyze(draws,{horizon:1,ticket});
  assert.deepEqual([r.count,r.firstId,r.lastId,r.gaps,r.missing,r.transitions],[5,11,17,1,2,3]);
  assert.deepEqual(hits(r.repeats),[2,0,0,0,0,1]);
  assert.deepEqual(hits(r.secondRepeats),[2,0,1]);
  for(const item of [r.numbers[0],r.second[0],r.saved.jackpot,r.sums[0],r.secondSums[0],r.allSums[0]]){
    assert.deepEqual([item.hits,item.closed,item.record,item.average,item.lastId,item.current,item.currentCensored],[2,1,1,1,13,2,true]);
    assert.equal(item.p,item.chance);
  }
  assert.deepEqual([r.repeats[0].closed,r.repeats[0].current,r.repeats[0].currentCensored],[1,1,true]);
  assert.deepEqual([r.numbers[30].closed,r.numbers[30].current,r.numbers[30].record],[1,0,0]);
  assert.deepEqual(hits(r.overlap),[3,0,2]);
  assert.deepEqual([analyze(draws.slice(0,-1)).repeats[0].current,analyze(draws.slice(0,1)).transitions],[null,0]);
});

test('История и журнал сохраняют реальные ставки, неизвестные выплаты и смену правил',()=>{
  const draws=[example(1,1,1,13),example(2,1,1,14),example(3,1,0,15),example(4,0,2,15)];
  draws[0].price=20;draws[1].price=150;draws[2].payouts[14]=15.25;
  const settled=historical(draws,ticket);
  assert.deepEqual(settled,{cost:230,knownCost:230,won:128.25,knownWon:128.25,net:-101.75,
    missingPrices:0,missingPayouts:0,unknownCategories:0,hits:2,jackpots:0});
  const model=analyze(draws,{ticket}).saved;
  assert.equal(model.prize.hits,2);
  assert.equal(model.score.hits,2);
  assert.equal(model.score.expected,(sum(ref.ways.slice(0,13))+sum(ref.ways.slice(0,14))+2*sum(ref.ways.slice(0,15)))/expectedTotal);
  const old=analyze(draws.slice(0,1),{ticket}).saved;
  assert.deepEqual([old.prize.hits,old.score.hits],[1,0]);
  const absent=[{...example(1,1,0),price:null,payouts:null},{...example(2,5,2),payouts:zeros(14)},
    {...example(3,0,2),payouts:[]},example(4,2,0)];
  const score=analyze(absent,{ticket}).saved.score;
  assert.deepEqual([score.cost,score.net,score.won,score.rate,score.roi,score.expected,score.expectedRate],Array(7).fill(null));
  assert.deepEqual([score.hits,score.jackpots,score.knownCost,score.knownWon,score.missingPrices,score.missingPayouts,score.unknownCategories],[2,1,90,112,1,2,1]);
  for(const v of [0,-5,Infinity,NaN,'100',null,0.001,Number.MAX_SAFE_INTEGER]){
    const row={...example(1,5,2),price:v,payouts:Array(14).fill(v)};
    assert.equal(drawPayout(0,row),null);
    assert.equal(historical([row],ticket).cost,null);
  }
  for(const size of [0,1,12,16,18]){
    const row={payouts:zeros(size)};
    assert.equal(categoryCount(row),null);
    assert.deepEqual([isPrize(12,row),isPrize(13,row),isPrize(14,row),isPrize(15,row)],[true,null,null,false]);
    assert.deepEqual([drawPayout(12,row),drawPayout(14,row),drawPayout(15,row)],[null,null,0]);
  }
});

// Независимая реализация без скользящих счётчиков. Окно полностью строится заново.
function naiveForecast(history){
  const out={frequent:{},rare:{},overdue:{}};
  for(const [field,size,take] of [['numbers',50,5],['second',10,2]]){
    const counts=zeros(size),pauses=Array(size).fill(history.length);
    for(const [i,row] of history.entries())for(const n of row[field]){
      counts[n-1]++;
      pauses[n-1]=history.length-1-i;
    }
    const pick=score=>range(size).sort((a,b)=>score(b-1)-score(a-1)||a-b).slice(0,take).sort(byValue);
    out.frequent[field]=pick(i=>counts[i]);
    out.rare[field]=pick(i=>-counts[i]);
    out.overdue[field]=pick(i=>pauses[i]);
    out[field==='numbers'?'counts':'secondCounts']=counts;
    out[field==='numbers'?'pauses':'secondPauses']=pauses;
  }
  return out;
}

function referenceScore(rows,picks){
  const distribution=zeros(18);
  let cost=0,knownWon=0,missingPayouts=0,hits=0,expected=0,first=0,second=0;
  for(const [i,row] of rows.entries()){
    const pick=picks[i];
    const a=common(row.numbers,pick.numbers),b=common(row.second,pick.second);
    const k=row.payouts.length,j=indexOf(a,b);
    first+=a;second+=b;cost+=row.price;
    distribution[j]++;
    expected+=sum(ref.ways.slice(0,k));
    if(winning(a,b,k)){
      hits++;
      if(row.payouts[j]>0)knownWon+=row.payouts[j];else missingPayouts++;
    }
  }
  const tested=rows.length,won=missingPayouts?null:knownWon,net=won===null?null:won-cost;
  return {distribution,cost,knownCost:cost,knownWon,won,payout:won,net,missingPayouts,missingPrices:0,
    unknownCategories:0,hits,jackpots:distribution[0],tested,expected:expected/expectedTotal,
    expectedRate:tested?expected/expectedTotal/tested:null,rate:tested?hits/tested:null,
    average:tested?(first+second)/tested:null,averageFirst:tested?first/tested:null,
    averageSecond:tested?second/tested:null,roi:net===null||!cost?null:net/cost};
}

function verifyBacktest(draws,window,limit){
  const result=backtest(draws,{window,limit,ticket});
  const eligible=[];
  for(let i=window;i<draws.length;i++){
    const block=draws.slice(i-window,i+1);
    if(block.every((row,j)=>row.id===block[0].id+j))eligible.push(i);
  }
  const selected=eligible.slice(-limit),targets=selected.map(i=>draws[i]);
  assert.deepEqual([result.eligible,result.tested,result.firstId,result.lastId],
    [eligible.length,selected.length,targets[0]?.id??null,targets.at(-1)?.id??null]);
  // Целевой тираж отсутствует в данных для выбора обоих полей.
  const picks=selected.map(i=>naiveForecast(draws.slice(i-window,i)));
  for(const key of methods)assert.deepEqual(result[key],referenceScore(targets,picks.map(p=>p[key])));
  assert.deepEqual(result.saved,referenceScore(targets,targets.map(()=>ticket)));
  return result;
}

function parse(text){
  return text.trim().split(/\r?\n/).map(line=>{
    const [id,stamp,first,second,price,payouts]=line.split('|');
    const arr=s=>s.split(',').map(Number);
    return {id:+id,date:stamp.slice(0,10),time:stamp.slice(11),numbers:arr(first),second:arr(second),price:+price,payouts:arr(payouts)};
  });
}

// Выборка из https://www.lotonews.ru/draws/archive/5x2 охватывает все три таблицы.
// Не требует ни сети, ни установленного приложения.
const sample=parse(`
2287|2025-06-07 09:30:00|16,11,42,41,44|8,7|40|0,0,0,0,10000,6000,2400,700,600,240,160,120,80,40
2288|2025-06-07 21:30:00|41,14,6,30,5|3,5|40|0,0,0,0,10000,6000,2400,700,600,240,160,120,80,40
2289|2025-06-08 09:30:00|43,46,49,27,26|10,2|40|0,0,0,0,10000,6000,2400,700,600,240,160,120,80,40
2290|2025-06-08 21:30:00|6,13,42,34,37|6,4|40|0,0,0,20000,10000,6000,2400,700,600,240,160,120,80,40
2291|2025-06-09 09:30:00|30,48,36,15,35|6,3|40|0,0,0,0,10000,0,2400,700,600,240,160,120,80,40
2292|2025-06-09 21:30:00|45,48,20,4,14|4,7|40|0,0,0,0,10000,6000,2400,700,400,360,320,280,240
2293|2025-06-10 09:30:00|46,4,33,19,43|7,1|40|0,0,0,0,0,6000,2400,700,400,360,320,280,240
2294|2025-06-10 21:30:00|30,14,17,46,50|2,6|40|0,0,0,0,10000,6000,2400,700,400,360,320,280,240
2295|2025-06-11 09:30:00|22,3,37,19,14|9,6|40|0,0,0,20000,10000,6000,2400,700,400,360,320,280,240
2296|2025-06-11 21:30:00|13,39,16,24,9|8,10|40|0,0,0,0,10000,6000,2400,700,400,360,320,280,240
2297|2025-06-12 09:30:00|39,19,29,27,28|10,3|40|0,0,0,0,10000,6000,2400,700,400,360,320,280,240
2298|2025-06-12 21:30:00|36,50,27,23,43|10,7|40|0,0,0,0,10000,0,2400,700,400,360,320,280,240
2299|2025-06-13 09:30:00|1,20,38,26,28|3,5|40|0,0,0,0,0,0,2400,700,400,360,320,280,240
2300|2025-06-13 21:30:00|4,18,17,46,11|7,10|40|0,0,0,0,10000,6000,2400,700,400,360,320,280,240
2301|2025-06-14 09:30:00|29,43,49,7,16|5,6|40|0,0,0,0,0,6000,2400,700,400,360,320,280,240
2302|2025-06-14 21:30:00|20,42,24,5,21|3,5|40|0,0,0,0,10000,6000,2400,700,400,360,320,280,240
2303|2025-06-15 09:30:00|25,16,23,1,47|4,10|40|0,0,0,0,0,6000,2400,700,400,360,320,280,240
2304|2025-06-15 21:30:00|2,20,30,33,48|5,1|40|0,0,0,0,0,6000,2400,700,400,360,320,280,240
2305|2025-06-16 09:30:00|28,34,10,19,14|8,5|40|0,0,0,0,10000,6000,2400,700,400,360,320,280,240
2306|2025-06-16 21:30:00|5,16,14,47,40|8,9|40|0,0,0,0,10000,0,2400,700,600,240,160,120,80,40
2307|2025-06-17 09:30:00|7,19,37,1,16|1,7|40|0,0,0,0,10000,6000,2400,700,600,240,160,120,80,40
2308|2025-06-17 21:30:00|15,42,14,26,48|8,9|40|0,0,0,0,10000,6000,0,700,600,240,160,120,80,40
2309|2025-06-18 09:30:00|50,43,19,47,23|5,4|40|0,0,0,0,0,6000,2400,700,600,240,160,120,80,40
2310|2025-06-18 21:30:00|45,49,30,16,21|1,7|40|0,0,0,0,10000,6000,2400,700,600,240,160,120,80,40
3479|2026-11-20 15:00:00|16,29,13,35,8|1,7|30|0,0,1000000,0,7500,4500,1800,525,450,180,120,90,60,30,15
3480|2026-11-20 20:00:00|15,24,25,33,22|8,5|30|0,0,0,0,7500,4500,1800,525,450,180,120,90,60,30,15
3481|2026-11-21 09:30:00|46,10,9,44,21|10,7|30|0,0,0,0,7500,4500,1800,525,450,180,120,90,60,30,15
3482|2026-11-21 15:00:00|14,40,37,1,17|10,5|30|0,0,0,0,0,4500,1800,525,450,180,120,90,60,30,15
3483|2026-11-21 20:00:00|33,9,47,40,50|1,5|30|0,0,0,0,7500,4500,1800,525,450,180,120,90,60,30,15
3484|2026-11-22 09:30:00|25,43,40,28,32|5,3|30|0,0,0,0,7500,4500,1800,525,450,180,120,90,60,30,15
3485|2026-11-22 15:00:00|2,1,45,15,43|7,8|30|0,0,0,0,0,4500,1800,525,450,180,120,90,60,30,15
3486|2026-11-22 20:00:00|45,31,12,41,6|4,7|30|0,0,0,15000,7500,4500,1800,525,450,180,120,90,60,30,15
3487|2026-11-23 09:30:00|29,27,38,39,37|5,4|30|0,0,0,0,7500,4500,1800,525,450,180,120,90,60,30,15
3488|2026-11-23 15:00:00|24,2,1,17,26|10,6|30|0,0,0,0,0,3000,1800,500,450,180,120,90,60,60
3489|2026-11-23 20:00:00|30,36,27,35,31|10,7|30|0,0,0,0,0,0,1800,500,450,180,120,90,60,60
3490|2026-11-24 09:30:00|8,37,5,10,34|8,2|30|0,0,0,0,7500,3000,1800,500,450,180,120,90,60,60
3491|2026-11-24 15:00:00|7,13,22,6,18|4,2|30|0,0,0,0,7500,3000,1800,500,450,180,120,90,60,60
3492|2026-11-24 20:00:00|42,33,30,38,28|7,10|30|0,0,0,0,0,3000,1800,500,450,180,120,90,60,60
3493|2026-11-25 09:30:00|17,37,19,15,42|3,4|30|0,0,0,0,7500,0,1800,500,450,180,120,90,60,60
3494|2026-11-25 15:00:00|38,10,43,23,32|10,7|30|0,0,0,0,0,3000,1800,500,450,180,120,90,60,60
3495|2026-11-25 20:00:00|24,2,38,6,28|7,8|30|0,0,0,0,7500,3000,1800,500,450,180,120,90,60,60
3496|2026-11-26 09:30:00|35,12,43,38,8|7,8|30|0,0,0,0,0,0,1800,500,450,180,120,90,60,60
3497|2026-11-26 15:00:00|18,34,21,5,15|2,6|30|0,0,0,0,7500,3000,1800,500,450,180,120,90,60,60
3498|2026-11-26 20:00:00|36,33,49,18,34|1,10|30|0,0,0,0,7500,0,0,500,450,180,120,90,60,60
3499|2026-11-27 09:30:00|1,14,27,47,23|8,10|30|0,0,0,0,0,3000,1800,500,450,180,120,90,60,60
3500|2026-11-27 15:00:00|13,24,16,6,7|6,10|30|0,0,0,0,7500,3000,1800,500,450,180,120,90,60,60
`);

test('Реальные границы схем, статистика обеих сумм и разрыв между фрагментами',()=>{
  const r=analyze(sample,{ticket});
  const lookup=n=>sample.find(d=>d.id===n);
  assert.deepEqual([2291,2292,2305,2306,3487,3488].map(n=>categoryCount(lookup(n))),[14,13,13,14,15,14]);
  assert.deepEqual([r.gaps,r.transitions],[1,sample.length-2]);
  assert.equal(sum(hits(r.numbers)),5*sample.length);
  assert.equal(sum(hits(r.second)),2*sample.length);
  assert.deepEqual(r.saved.score,referenceScore(sample,sample.map(()=>ticket)));
  assert.deepEqual([isPrize(13,lookup(2291)),isPrize(13,lookup(2292)),isPrize(14,lookup(3487)),isPrize(14,lookup(3488))],[true,false,true,false]);
  assert.deepEqual([drawPayout(13,lookup(2291)),drawPayout(13,lookup(2292)),drawPayout(14,lookup(3487)),drawPayout(14,lookup(3488))],[40,0,15,0]);
  for(const [items,fn] of [[r.sums,d=>sum(d.numbers)],[r.secondSums,d=>sum(d.second)],
    [r.allSums,d=>sum(d.numbers)+sum(d.second)],[r.overlap,d=>common(d.numbers,d.second)],
    [r.odd,d=>sum(d.numbers.map(v=>v%2))],[r.secondOdd,d=>sum(d.second.map(v=>v%2))],
    [Object.values(r.parity),d=>2*(sum(d.numbers)%2)+sum(d.second)%2]]){
    assert.deepEqual(hits(items),items.map(e=>sample.filter(d=>fn(d)===e.value).length));
  }
});

test('Выбор чисел использует только непрерывный хвост и одинаково разрешает ничьи',()=>{
  const tail=sample.filter(d=>d.id>=3400);
  for(const window of [1,2,7,tail.length,tail.length+1]){
    const f=forecast(sample,window);
    const expected=naiveForecast(tail.slice(-window));
    assert.deepEqual([f.ready,f.available,f.window],[window<=tail.length,tail.length,window]);
    for(const key of ['counts','secondCounts','pauses','secondPauses'])assert.deepEqual(f[key],expected[key]);
    for(const key of methods)assert.deepEqual(f[key],f.ready?expected[key]:null);
  }
  const last=example(7,5,2);
  assert.deepEqual(forecast([last],1).frequent,ticket);
  for(const key of ['rare','overdue'])assert.deepEqual(forecast([last],1)[key],{numbers:range(5,6),second:[3,4]});
  assert.equal(forecast([example(5,2,0),last],2).ready,false);
});

test('Прогноз не видит результат, ограничения и пропуски проверяются на каждом шаге',()=>{
  const block=sample.slice(0,8),p=naiveForecast(block);
  for(const key of methods){
    for(let a=0;a<=5;a++)for(let b=0;b<=2;b++){
      const target=example(block.at(-1).id+1,a,b);
      const arrange=(numbers,size,hits)=>numbers.slice(0,hits).concat(range(size).filter(n=>!numbers.includes(n)).slice(0,numbers.length-hits));
      target.numbers=arrange(p[key].numbers,50,a);
      target.second=arrange(p[key].second,10,b);
      const report=backtest([...block,target],{window:block.length,limit:0});
      assert.equal(report.tested,1);
      assert.equal(report[key].distribution[indexOf(a,b)],1);
    }
  }
  for(const window of [1,2,7,14,20,50])for(const limit of [0,1,7,100])verifyBacktest(sample,window,limit);
  assert.equal(backtest(sample).saved,null);
  assert.deepEqual([backtest([]).frequent.roi,backtest([]).frequent.rate,forecast([]).ready],[null,null,false]);
});

test('Некорректные поля, тиражи, окна, системы и переполнение денежных сумм',()=>{
  const badFields=[null,{},[],Array(5),[1,2,3,4,4],[1,2,3,4,51],[0,2,3,4,5],[1,2,3,'4',5],[1,2,3,4,5.1]];
  for(const bad of [...badFields.map(numbers=>({numbers,second:[1,2]})),
    ...[null,[],[1,1],[0,2],[5,11],[1,2,3],[2.5,3],['1',2],Array(2)].map(second=>({numbers:range(5),second}))]){
    for(const fn of [normalize,t=>matches(ticket,t),t=>historical([],t),t=>analyze([],{ticket:t}),t=>backtest([],{ticket:t})])assert.throws(()=>fn(bad));
    for(const fn of [analyze,forecast,backtest,d=>historical(d,ticket)])assert.throws(()=>fn([{id:1,...bad}]));
  }
  for(const rows of [[null],[sample[1],sample[0]],[sample[0],sample[0]],...[0,-1,'1',Number.MAX_SAFE_INTEGER+1,NaN].map(id=>[{...sample[0],id}])]){
    for(const fn of [analyze,forecast,backtest,d=>historical(d,ticket)])assert.throws(()=>fn(rows),RangeError);
  }
  for(const bad of [0,-1,1.1,null,'10',Infinity,NaN,Number.MAX_SAFE_INTEGER+1]){
    assert.throws(()=>analyze([],{horizon:bad}),RangeError);
    assert.throws(()=>forecast([],bad),RangeError);
    assert.throws(()=>backtest([],{window:bad}),RangeError);
    if(bad!==0)assert.throws(()=>backtest([],{limit:bad}),RangeError);
  }
  for(const bad of [-1,18,0.5,'1',NaN,null]){
    assert.throws(()=>isPrize(bad,{}),RangeError);
    assert.throws(()=>drawPayout(bad,{}),RangeError);
  }
  for(const args of [[4,2],[51,2],[6.5,2],[5,1],[5,11],[5,'2'],[5,2,12],[5,2,16],[5,2,'14'],[5,2,null]]){
    assert.throws(()=>systemTicket(...args),RangeError);
  }
  assert.throws(()=>historical(sample.slice(0,2).map(d=>({...d,price:5e13})),ticket),RangeError);
  assert.throws(()=>historical([1,2].map(id=>({...example(id,5,2),payouts:Array(14).fill(5e13)})),ticket),RangeError);
});

test('Полная проверка не обрезается по лимиту 5000',()=>{
  const draws=Array.from({length:5103},(_,i)=>({...sample[i%sample.length],id:i+1}));
  const full=backtest(draws,{window:50,limit:0});
  const capped=backtest(draws);
  assert.deepEqual([full.eligible,full.tested,full.firstId,full.lastId],[5053,5053,51,5103]);
  assert.deepEqual([capped.eligible,capped.tested,capped.firstId,capped.lastId],[5053,5000,104,5103]);
});

// При наличии стартового архива дополнительно сравниваем каждую цель с расчётом с нуля.
// Для отдельного расположения можно указать путь в STOLOTO_BIGSPORT_ARCHIVE.
const archive=process.env.STOLOTO_BIGSPORT_ARCHIVE||new URL('../../Scripts/DrawArchives/stoloto-5x2/archive.txt',import.meta.url);
if(process.env.STOLOTO_BIGSPORT_ARCHIVE||existsSync(archive)){
  test('Архив №1–3556, полный независимый бэктест и расчёт исторических выплат',()=>{
    const draws=parse(readFileSync(archive,'utf8')).filter(d=>d.id<=3556);
    assert.deepEqual(draws.map(d=>d.id),range(3556));
    assert.deepEqual(draws.filter(d=>sample.some(s=>s.id===d.id)),sample);
    assert.deepEqual([13,14,15].map(k=>draws.filter(d=>d.payouts.length===k).length),[71,3022,463]);
    const r=analyze(draws,{ticket});
    assert.deepEqual([r.count,r.gaps,r.transitions],[3556,0,3555]);
    assert.deepEqual(r.saved.score,referenceScore(draws,draws.map(()=>ticket)));
    const full=verifyBacktest(draws,50,0);
    assert.deepEqual([full.tested,full.firstId,full.lastId],[3506,51,3556]);
    for(const k of ['frequent','rare','overdue','saved'])assert.equal(sum(full[k].distribution),3506);
    const history=historical(draws.slice(50),ticket);
    for(const [k,v] of Object.entries(history))assert.equal(full.saved[k],v);
  });
}

test('Прогноз проверяет порядок всего архива и использует только непрерывный конец',()=>{
  const rows=ids=>ids.map(id=>({id,numbers:[1,2,3,4,5],second:[1,2]}));
  assert.throws(()=>forecast(rows([4,2,10]),1),RangeError);
  assert.equal(forecast(rows([2,4,10,11]),3).available,2);
});
