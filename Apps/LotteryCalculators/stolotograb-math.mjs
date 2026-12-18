// «ХочуСхвачу» / «Специгра», ВГЛ 5 Спорт, алгоритм № 3.
// https://www.stoloto.ru/spec/archive/  https://vgl-sport.ru/spec
// https://www.lotonews.ru/legal/ — одна пара на тур, до четырёх туров.
// У разных выпусков различается набор напечатанных комбинаций. Ранжируем
// только опубликованные пары внутри одинаковых наблюдаемых условий.
export const METHODS=Object.freeze(['frequent','rare','overdue']);
export const WINDOW=10;
const array=(size,fn)=>Array.from({length:size},(_,i)=>fn(i));
const int=(x,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=1&&x<=max;
function requireValue(ok,why){if(!ok)throw new RangeError(why);}
export const validPair=value=>typeof value==='string'&&/^\d{1,3} \d{1,3}$/.test(value);
export const stamp=row=>row.date+' '+row.time;
const flatten=pair=>pair.replace(' ','');
const cents=x=>Number.isFinite(x)&&x>0&&Number.isSafeInteger(Math.round(x*100))&&Math.abs(Math.round(x*100)-x*100)<1e-6;
export function validate(row){
  requireValue(row&&int(row.id)&&typeof row.date==='string'&&typeof row.time==='string'&&
    /^\d{4}-\d\d-\d\d$/.test(row.date)&&/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(row.time)&&
    Number.isFinite(Date.parse(row.date+'T00:00:00Z'))&&new Date(row.date+'T00:00:00Z').toISOString().slice(0,10)===row.date,
    'Проверьте номер, дату и время розыгрыша.');
  const size=row.combinations?.length;
  requireValue(Array.isArray(row.combinations)&&int(size,4)&&Array.from(row.combinations).every(validPair),
    'Проверьте пары чисел и ведущие нули.');
  requireValue(cents(row.price)&&int(row.ticketCount)&&Array.isArray(row.payouts)&&row.payouts.length===size&&
    Array.from(row.payouts).every(cents)&&Array.isArray(row.participants)&&row.participants.length===size&&
    Array.from(row.participants).every(x=>int(x,row.ticketCount)),'Проверьте стоимость, число билетов и результаты туров.');
  return row;
}
export function seriesKey(row){
  validate(row);
  return [row.price,row.ticketCount,...row.combinations.map((pair,i)=>
    [pair.indexOf(' '),pair.split(' ')[1].length,row.participants[i],row.payouts[i]].join('_'))].join('-');
}
export function groupDraws(draws){
  const groups=new Map(),ids=new Set(),times=new Set();
  for(const row of draws){
    const key=seriesKey(row);
    requireValue(!ids.has(row.id)&&!times.has(stamp(row)),'Дублируется тираж или время розыгрыша.');
    ids.add(row.id);times.add(stamp(row));
    if(!groups.has(key))groups.set(key,{key,rows:[]});
    groups.get(key).rows.push(row);
  }
  for(const g of groups.values()){
    g.rows.sort((a,b)=>stamp(a).localeCompare(stamp(b)));
    g.last=g.rows.at(-1);
  }
  return [...groups.values()].sort((a,b)=>stamp(b.last).localeCompare(stamp(a.last)));
}
function compatible(rows,tour){
  requireValue(int(tour,4),'Нет такого тура.');
  let key='',previous='';
  const seen=new Set();
  for(const d of rows){
    const current=seriesKey(d);
    requireValue(tour<=d.combinations.length&&(!key||key===current),'Для сравнения выберите одинаковые условия и один тур.');
    requireValue(stamp(d)>previous&&!seen.has(d.id),'Тиражи должны идти по времени розыгрыша без повторов.');
    key=current;previous=stamp(d);seen.add(d.id);
  }
  return key;
}
export function sameFormat(a,b){
  return validPair(a)&&validPair(b)&&a.length===b.length&&a.indexOf(' ')===b.indexOf(' ');
}
export function matches(pair,actual){
  requireValue(sameFormat(pair,actual),'Число цифр в полях должно совпадать с билетом.');
  const [a,b]=pair.split(' '),[c,d]=actual.split(' ');
  return {first:a===c,second:b===d,exact:pair===actual,
    digits:[...flatten(pair)].filter((v,i)=>v===flatten(actual)[i]).length};
}
// Допускается проверить не все туры билета. Два одинаковых результата
// в разных турах относятся каждый только к своей паре.
export function checkTicket(row,pairs){
  validate(row);
  requireValue(Array.isArray(pairs)&&pairs.length===row.combinations.length,'Укажите пару для каждого проверяемого тура.');
  const rounds=Array.from(pairs,(value,i)=>value==null?null:matches(value,row.combinations[i]));
  const checked=rounds.filter(Boolean).length;
  const total=rounds.reduce((sum,m,i)=>sum+(m?.exact?Math.round(100*row.payouts[i]):0),0);
  requireValue(Number.isSafeInteger(total),'Сумма превышает точность расчёта.');
  return {rounds,checked,exact:rounds.filter(m=>m?.exact).length,known:total/100,amount:checked===rounds.length?total/100:null};
}
export function quote(count,price){
  requireValue(int(count)&&cents(price)&&Number.isSafeInteger(Math.round(price*100)*count),'Укажите целое число билетов и цену.');
  return {count,price,cost:Math.round(price*100)*count/100};
}
export function analyze(rows,{tour=1}={}){
  const key=compatible(rows,tour),count=rows.length;
  const pairs=rows.map(d=>d.combinations[tour-1]);
  const first=pairs[0]?.indexOf(' ')||0,size=count?pairs[0].length-1:0;
  const positions=array(size,pos=>{
    const digits=array(10,digit=>{
      const seen=[];
      for(let j=0;j<count;j++)if(+flatten(pairs[j])[pos]===digit)seen.push(j);
      const gaps=seen.slice(1).map((j,i)=>j-seen[i]-1);
      const last=seen.at(-1);
      return {digit,hits:seen.length,frequency:seen.length/count,lastId:rows[last]?.id??null,
        current:last==null?count:count-last-1,currentCensored:last==null,
        record:gaps.length?Math.max(...gaps):null,average:gaps.length?gaps.reduce((n,x)=>n+x,0)/gaps.length:null};
    });
    return {field:pos<first?1:2,place:pos<first?pos+1:pos-first+1,digits};
  });
  const distinct=new Set(pairs).size;
  return {key,count,tour,firstId:rows[0]?.id??null,lastId:rows.at(-1)?.id??null,positions,distinct,
    firstDistinct:new Set(pairs.map(p=>p.split(' ')[0])).size,secondDistinct:new Set(pairs.map(p=>p.split(' ')[1])).size,
    repeats:count-distinct};
}
function ranked(history){
  // Включаем только действительно наблюдавшиеся пары. Числа разных
  // билетов нельзя произвольно соединять из-за ограниченного выпуска.
  const length=history[0].length-1,counts=array(length,()=>Array(10).fill(0));
  const recent=array(length,()=>Array(10).fill(-1));
  history.forEach((v,j)=>[...flatten(v)].forEach((d,i)=>{counts[i][+d]++;recent[i][+d]=j;}));
  const unique=[...new Set(history)].sort();
  const score=(pair,grid)=>[...flatten(pair)].reduce((s,d,i)=>s+grid[i][+d],0);
  const best=(grid,sign)=>unique.reduce((a,b)=>sign*score(a,grid)<=sign*score(b,grid)?a:b);
  return {frequent:best(counts,-1),rare:best(counts,1),overdue:best(recent,1)};
}
export function forecast(rows,{window=WINDOW,tour=1}={}){
  requireValue(int(window,10000),'Укажите окно от 1 до 10 000.');
  const key=compatible(rows,tour);
  const ready=rows.length>=window;
  return {key,tour,window,available:rows.length,ready,...(ready?ranked(rows.slice(-window).map(r=>r.combinations[tour-1])):
    {frequent:null,rare:null,overdue:null})};
}
function tally(){
  return {tested:0,hits:0,first:0,second:0,matchedDigits:0,totalDigits:0,cost:0,prizeValue:0};
}
function add(r,pick,row,tour){
  const actual=row.combinations[tour-1],m=matches(pick,actual);
  r.tested++;r.hits+=Number(m.exact);r.first+=Number(m.first);r.second+=Number(m.second);
  r.matchedDigits+=m.digits;r.totalDigits+=actual.length-1;
  r.cost+=Math.round(row.price*100);
  if(m.exact)r.prizeValue+=Math.round(row.payouts[tour-1]*100);
}
function finalize(r){
  requireValue(Number.isSafeInteger(r.cost)&&Number.isSafeInteger(r.prizeValue),'Сумма превышает точность расчёта.');
  return {...r,cost:r.cost/100,prizeValue:r.prizeValue/100,rate:r.tested?r.hits/r.tested:null,
    average:r.tested?r.matchedDigits/r.tested:null,accuracy:r.totalDigits?r.matchedDigits/r.totalDigits:null};
}
export function historical(rows,pair,{tour=1}={}){
  compatible(rows,tour);requireValue(validPair(pair),'Проверьте обе части пары.');
  const r=tally();
  for(const row of rows)add(r,pair,row,tour);
  return finalize(r);
}
export function backtest(rows,{window=WINDOW,tour=1,limit=0}={}){
  requireValue(int(window,10000)&&Number.isSafeInteger(limit)&&limit>=0,'Проверьте окно и лимит.');
  compatible(rows,tour);
  const eligible=Math.max(0,rows.length-window),tested=limit?Math.min(limit,eligible):eligible;
  const scores=Object.fromEntries(METHODS.map(m=>[m,tally()]));
  const pairs=rows.map(row=>row.combinations[tour-1]);
  for(let i=rows.length-tested;i<rows.length;i++){
    const prediction=ranked(pairs.slice(i-window,i));
    for(const m of METHODS)add(scores[m],prediction[m],rows[i],tour);
  }
  return {window,tour,eligible,tested,firstId:tested?rows[rows.length-tested].id:null,lastId:tested?rows.at(-1).id:null,
    ...Object.fromEntries(METHODS.map(m=>[m,finalize(scores[m])]))};
}
export function journalResults(rows,entry){
  requireValue(entry&&int(entry.horizon,100)&&int(entry.tour,4)&&validPair(entry.pair)&&int(entry.created)&&
    typeof entry.key==='string'&&typeof entry.after==='string','Не удалось прочитать запись журнала.');
  const group=groupDraws(rows).find(g=>g.key===entry.key);
  const future=(group?.rows??[]).filter(d=>stamp(d)>entry.after&&Date.parse(d.date+'T'+d.time+'+03:00')>entry.created);
  return array(entry.horizon,i=>{
    const row=future[i];if(!row)return null;
    return {row,...matches(entry.pair,row.combinations[entry.tour-1])};
  });
}
