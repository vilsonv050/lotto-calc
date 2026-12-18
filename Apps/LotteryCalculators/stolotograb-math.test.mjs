// node --test stolotograb-math.test.mjs. Автономный срез и полный архив, если он установлен.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {METHODS,validate,seriesKey,groupDraws,validPair,sameFormat,matches,checkTicket,
  quote,analyze,historical,forecast,backtest,journalResults} from './stolotograb-math.mjs';

const parse=text=>text.trim().split(/\r?\n/).map(line=>{
  const [id,stamp,c,p,a,n,v,titles]=line.split('|');
  return {id:+id,date:stamp.slice(0,10),time:stamp.slice(11),combinations:c.split(','),price:+p,
    payouts:a.split(',').map(Number),ticketCount:+n,participants:v.split(',').map(Number),prizes:titles?.split('~')};
});
// https://www.stoloto.ru/spec/archive/ и https://www.lotonews.ru/draws/archive/spec
const sample=parse(`
1755|2022-09-21 12:05:00|190 0,03 0,31 0,03 0|25|1000,500,100,50|800|1,8,25,50
3146|2025-05-16 10:05:00|554 06,554 06|5|69999,101|28040|1,1
3276|2025-08-22 08:05:00|061 65|10|500000|100000|1
3319|2025-09-11 08:05:00|200 30|10|500000|100000|1
3359|2025-10-03 08:05:00|568 96|10|500000|100000|1
3434|2025-11-23 08:05:00|042 27|10|500000|100000|1
3459|2025-12-07 08:05:00|019 87|10|500000|100000|1
3487|2025-12-24 11:05:00|471 05|10|500000|100000|1
3508|2026-01-11 10:05:00|067 85|10|500000|100000|1
3540|2026-02-02 10:05:00|421 05|10|500000|100000|1
3557|2026-02-14 08:05:00|613 25|10|500000|100000|1
3569|2026-02-21 11:05:00|088 89|10|500000|100000|1
3588|2026-03-06 08:05:00|168 10|10|500000|100000|1
3616|2026-04-02 10:05:00|428 27|10|500000|100000|1
3620|2026-04-10 10:05:00|072 41|10|500000|100000|1
3645|2026-04-30 08:05:00|319 98|10|500000|100000|1
3678|2026-05-22 08:05:00|339 01|10|500000|100000|1
3703|2026-06-15 08:05:00|814 64|10|500000|100000|1
3735|2026-07-04 10:05:00|922 31|10|500000|100000|1
3773|2026-07-24 23:35:00|09 0|30000|300000|20|1
3751|2026-08-07 10:05:00|995 44|10|500000|100000|1
3792|2026-09-10 11:05:00|730 00|10|500000|100000|1
3814|2026-09-30 11:05:00|410 95|10|500000|100000|1
3825|2026-10-21 11:05:00|279 07|10|500000|100000|1
3837|2026-10-27 11:05:00|048 12,729 0,500 0,066 0|5|100000,1000,300,5|66000|1,40,80,200
3842|2026-11-05 11:05:00|0 0|500|1000|20|5
3870|2026-12-04 08:05:00|675 029|1|69900|139800|1
3871|2026-12-08 11:05:00|055 15|5|100000|40000|1
3851|2026-12-09 10:05:00|850 35|5|250000|100000|1
3852|2026-12-09 11:05:00|143 25|10|500000|100000|1
`);
const get=id=>sample.find(d=>d.id===id);
const group=groupDraws(sample).find(g=>g.last.id===3852);
const rows=group.rows;

test('Хронология по дате. Меньший номер может быть более поздним результатом',()=>{
  const mixed=[...sample].reverse();
  const copy=mixed.map(d=>d.id);
  const a=groupDraws(mixed);
  assert.deepEqual(mixed.map(d=>d.id),copy);
  assert.equal(a.length,9);
  assert.equal(a[0].last.id,3852);
  assert.equal(a[0].rows.length,22);
  assert.equal(a[0].rows[0].id,3276);
  assert.equal(a[1].last.id,3851);
  assert.equal(a[2].last.id,3871);
  const nonIncreasing=rows.map((d,i)=>({...d,id:200-i}));
  assert.deepEqual(backtest(nonIncreasing).rare,backtest(rows).rare);
  assert.equal(analyze(nonIncreasing).lastId,179);
});

test('Цена, тираж, число туров, длины полей, суммы и число победителей разделяют серии',()=>{
  const a=get(3852);
  const changes=[{price:20},{ticketCount:15000},{participants:[2]},{payouts:[250000]},
    {combinations:['14 325']},{combinations:['143 5']},{combinations:['143 25','0 0'],participants:[1,1],payouts:[50,30]}];
  for(const field of changes){
    const different={...a,...field,id:1,date:'2027-01-01'};
    assert.notEqual(seriesKey(a),seriesKey(different));
    assert.equal(groupDraws([a,different]).length,2);
    for(const fn of [analyze,forecast,backtest])assert.throws(()=>fn([a,different]));
  }
  assert.equal(seriesKey(a),seriesKey({...a,combinations:['000 00'],prizes:['Эквивалент']}));
  assert.throws(()=>forecast(rows,{tour:2}));
});

test('Ведущие нули, одинаковые пары по разным турам и допустимый код 0 0',()=>{
  assert.equal(validPair('055 15'),true);
  assert.equal(sameFormat('055 15','55 15'),false);
  assert.equal(sameFormat('675 029','675 29'),false);
  assert.throws(()=>checkTicket(get(3871),['55 15']));
  assert.equal(checkTicket(get(3871),['055 15']).amount,100000);
  assert.equal(checkTicket(get(3870),['675 029']).amount,69900);
  assert.equal(checkTicket(get(3842),['0 0']).amount,1000);
  assert.deepEqual(matches('055 12','055 15'),{first:true,second:false,exact:false,digits:4});
  assert.equal(checkTicket(get(3871),['055 12']).amount,0);
  assert.equal(checkTicket(get(3146),['554 06','554 06']).amount,70100);
  assert.equal(checkTicket(get(1755),['190 0','03 0','31 0','03 0']).amount,1650);
  assert.equal(checkTicket(get(1755),['190 0','03 0','31 0','04 0']).amount,1600);
  const partial=checkTicket(get(3837),['048 12',null,'500 0',null]);
  assert.deepEqual([partial.checked,partial.exact,partial.known,partial.amount],[2,2,100300,null]);
  assert.throws(()=>checkTicket(get(3837),['048 12']));
});

test('Денежные суммы и бюджет для указанного выпуска',()=>{
  assert.deepEqual(quote(20,get(3773).price),{count:20,price:30000,cost:600000});
  assert.equal(quote(3,5.25).cost,15.75);
  assert.equal(historical(rows,'143 25').cost,220);
  assert.equal(historical(rows,'143 25').prizeValue,500000);
  assert.equal(historical(rows,'143 25').hits,1);
  assert.equal(historical([get(1755)],'03 0',{tour:4}).prizeValue,50);
  for(const v of [0,-5,1.1,'2',NaN,Number.MAX_SAFE_INTEGER])assert.throws(()=>quote(v,100));
  for(const p of [null,undefined,0,-1,'1',NaN,Infinity,0.001])assert.throws(()=>quote(1,p));
});

test('Частота, паузы и истории вычисляются по разрядам отдельно в каждом туре',()=>{
  const stats=analyze(rows);
  assert.equal(stats.distinct,22);
  assert.equal(stats.positions.length,5);
  assert.deepEqual(stats.positions.map(e=>[e.field,e.place]),[[1,1],[1,2],[1,3],[2,1],[2,2]]);
  for(const [i,p]of stats.positions.entries()){
    for(const d of p.digits){
      const ids=rows.map((r,j)=>r.combinations[0].replace(' ','')[i]===String(d.digit)?j:-1).filter(j=>j>=0);
      const intervals=ids.slice(1).map((a,j)=>a-ids[j]-1);
      assert.equal(d.hits,ids.length);
      assert.equal(d.frequency,ids.length/22);
      assert.equal(d.current,ids.length?21-ids.at(-1):22);
      assert.equal(d.currentCensored,!ids.length);
      assert.equal(d.record,intervals.length?Math.max(...intervals):null);
      assert.equal(d.average,intervals.length?intervals.reduce((x,y)=>x+y)/intervals.length:null);
    }
  }
  assert.equal(analyze([get(3837)],{tour:2}).positions[0].digits[7].hits,1);
  assert.equal(analyze([get(3837)],{tour:4}).positions[0].digits[0].hits,1);
  assert.equal(analyze([]).count,0);
  assert.equal(historical([],'0 0').rate,null);
});

// Независимо сравниваем каждую пару-кандидат со всеми строками её окна.
function pick(candidates,method){
  const rank=c=>{
    let hits=0,wait=0;
    for(let i=0;i<c.length;i++){
      if(c[i]===' ')continue;
      hits+=candidates.filter(v=>v[i]===c[i]).length;
      wait+=candidates.slice().reverse().findIndex(v=>v[i]===c[i]);
    }
    return method==='overdue'?-wait:method==='frequent'?-hits:hits;
  };
  return candidates.map(c=>[c,rank(c)]).sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0]))[0][0];
}
function replay(rows,window,tour,limit=0){
  const test=backtest(rows,{window,tour,limit});
  const first=limit?Math.max(window,rows.length-limit):window;
  const count=Math.max(0,rows.length-first);
  assert.equal(test.tested,count);
  assert.equal(test.firstId,rows[first]?.id??null);
  assert.equal(test.lastId,count?rows.at(-1).id:null);
  const scores=METHODS.map(()=>({tested:0,hits:0,first:0,second:0,matchedDigits:0,totalDigits:0,cost:0,prizeValue:0}));
  for(let i=first;i<rows.length;i++){
    const prev=rows.slice(i-window,i);
    const p=forecast(prev,{window,tour}),actual=rows[i].combinations[tour-1];
    const candidates=prev.map(r=>r.combinations[tour-1]);
    for(const [j,key]of METHODS.entries()){
      const code=pick(candidates,key),s=scores[j];
      assert.equal(p[key],code);
      assert.ok(candidates.includes(code));
      const [a,b]=code.split(' '),[x,y]=actual.split(' ');
      s.tested++;s.hits+=Number(code===actual);s.first+=Number(a===x);s.second+=Number(b===y);
      s.totalDigits+=a.length+b.length;
      s.matchedDigits+=[...a+b].filter((v,k)=>(x+y)[k]===v).length;
      s.cost+=rows[i].price;
      if(code===actual)s.prizeValue+=rows[i].payouts[tour-1];
    }
  }
  for(const [i,key]of METHODS.entries())for(const [field,v]of Object.entries(scores[i]))assert.equal(test[key][field],v);
  return scores;
}
test('Проверка по предыдущему окну. Результат цели доступен только на этапе сравнения',()=>{
  const f=forecast(rows);
  assert.deepEqual([f.frequent,f.rare,f.overdue],['339 01','143 25','072 41']);
  const a=backtest(rows);
  assert.deepEqual([a.tested,a.firstId,a.lastId],[12,3588,3852]);
  assert.deepEqual(METHODS.map(m=>[a[m].hits,a[m].matchedDigits,a[m].cost]),[[0,5,120],[0,4,120],[0,4,120]]);
  for(const w of [1,3,5,10,20,22,23])for(const lim of [0,2])replay(rows,w,1,lim);
  for(const method of METHODS){
    const changed={...rows.at(-1),combinations:[forecast(rows.slice(0,-1))[method]]};
    const r=backtest([...rows.slice(0,-1),changed],{limit:1});
    assert.equal(r[method].hits,1);
  }
  assert.equal(forecast([]).ready,false);
});

test('При равной оценке выбирается меньшая пара. Порядок чисел внутри пары сохраняется',()=>{
  const a=rows.slice(0,4).map((r,i)=>({...r,combinations:[i%2?'222 22':'111 11']}));
  const r=forecast(a,{window:4});
  assert.deepEqual([r.frequent,r.rare,r.overdue],['111 11','111 11','111 11']);
  const second=forecast([get(1755)],{window:1,tour:2});
  assert.equal(second.frequent,'03 0');
});

test('Запись ждёт совместимые тиражи после фиксации, даже если номер уменьшился',()=>{
  const anchor=rows[5],entry={after:anchor.date+' '+anchor.time,key:group.key,tour:1,horizon:3,
    created:Date.parse(rows[6].date+'T'+rows[6].time+'+03:00'),pair:rows[7].combinations[0]};
  const future=rows.slice(7,9).map((r,i)=>({...r,id:80-i}));
  const result=journalResults([...rows.slice(0,7),get(3851),...future],entry);
  assert.deepEqual(result.map(x=>x?.row.id??null),[80,79,null]);
  assert.equal(result[0].exact,true);
  assert.equal(result[1].exact,false);
  assert.deepEqual(journalResults([get(3851)],entry),[null,null,null]);
});

test('Ошибочные поля и неупорядоченные записи отсекаются до расчётов',()=>{
  for(const value of [0,'',null,'01',' 04 1','12  5','12\t5','1.2 5','22 1 ','11111 1','3 111111','<i> 1'])assert.equal(validPair(value),false);
  for(const invalid of [{id:0},{date:'2026-02-29'},{time:'24:00:00'},{price:0},{payouts:[0]},
    {participants:[100001]},{ticketCount:0},{combinations:['00']},{participants:[undefined]},
    {payouts:Array(1)},{combinations:[]},{combinations:Array(1)},{combinations:Array(5).fill('0 0')}]){
    assert.throws(()=>validate({...rows[0],...invalid}));
  }
  assert.throws(()=>groupDraws([rows[0],rows[0]]));
  assert.throws(()=>groupDraws([rows[0],{...rows[0],id:5}]));
  for(const fn of [analyze,forecast,backtest])assert.throws(()=>fn([...rows].reverse()));
  for(const x of [0,1.5,NaN,10001,'2'])assert.throws(()=>forecast(rows,{window:x}));
  assert.throws(()=>backtest(rows,{limit:-1}));
});

const archive=process.env.STOLOTO_GRAB_ARCHIVE||new URL('../../Scripts/DrawArchives/stoloto-spec/archive.txt',import.meta.url);
if(process.env.STOLOTO_GRAB_ARCHIVE||existsSync(archive)){
  test('Архив 2020–2026. Сверка всех туров и 10 164 условных прогнозов с полным пересчётом',()=>{
    const archiveRows=parse(readFileSync(archive,'utf8')).filter(d=>d.date+' '+d.time<='2026-12-09 11:05:00');
    assert.equal(archiveRows.length,3393);
    const groups=groupDraws(archiveRows);
    assert.equal(groups.length,255);
    assert.equal(groups.filter(g=>g.rows.length>10).length,77);
    assert.deepEqual(groups[0].rows.map(d=>d.id),rows.map(d=>d.id));
    const totals=METHODS.map(()=>[0,0,0,0,0,0,0,0]);
    let rounds=0;
    for(const g of groups)for(let k=1;k<=g.last.combinations.length;k++){
      rounds+=g.rows.length;
      assert.equal(analyze(g.rows,{tour:k}).count,g.rows.length);
      const scores=replay(g.rows,10,k);
      for(const [i,s]of scores.entries())Object.values(s).forEach((value,j)=>{totals[i][j]+=value;});
    }
    assert.equal(rounds,5862);
    // В последней паре столбцов суммы на уровне туров, а не общего бюджета билетов.
    assert.deepEqual(totals,[[3388,31,34,1736,3232,13385,156096,9821],
      [3388,30,33,1710,3114,13385,156096,125980],[3388,25,26,1748,3189,13385,156096,7700]]);
  });
}
