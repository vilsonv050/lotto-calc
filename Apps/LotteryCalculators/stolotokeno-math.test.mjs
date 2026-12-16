import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {
  PRICE, MODES, METHODS, PARITY, parityP, prizeCode, hitProbabilities, prizeProbability,
  ticketDigits, winningFields, validPick, quote, matches, historical, analyze, forecast, backtest,
} from './stolotokeno-math.mjs';

const seq=(length,first=1)=>Array.from({length},(_,i)=>i+first);
const zeros=n=>Array(n).fill(0);
const sum=a=>a.reduce((x,y)=>x+y,0);
const count=(a,x)=>a.filter(v=>v===x).length;
const intersection=(a,b)=>a.filter(n=>b.includes(n)).length;
const parity=['EVEN','ODD','FIFTY_FIFTY'];
const methods=['frequent','rare','overdue'];
const modes=['numbers','parity','column'];
function close(a,b,epsilon=1e-13){
  assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=epsilon,[a,b].join(' != '));
}

// Указатель по номеру категории источника, независимо от структуры таблицы в калькуляторе.
// Код 1 относится к первому туру. Здесь участвуют только категории второго тура.
const cells='10/10 9/10 9/9 8/10 8/9 8/8 7/10 7/9 7/8 7/7 6/10 6/9 6/8 6/7 6/6 5/10 5/9 5/8 5/7 5/6 5/5 4/7 4/6 4/5 4/4 3/6 3/5 3/4 3/3 2/4 2/3 2/2 1/1 0/10 0/9 0/8 0/7 4/10 4/9 4/8 3/7 1/2'.split(' ');
function code(size,hits){
  const pos=cells.indexOf(hits+'/'+size);
  return pos<0?0:pos+2;
}
function choose(n,k){
  if(k<0||k>n)return 0n;
  let left=1n,right=1n;
  for(let i=1;i<=k;i++){left*=BigInt(n+1-i);right*=BigInt(i);}
  return left/right;
}
// Из 80 выбираем 20 выигрышных номеров, учитывая фиксированный набор игрока.
const space=choose(80,20);
function probability(size,k){return Number(choose(size,k)*choose(80-size,20-k))/Number(space);}
const numberPs=seq(10).map(size=>sum(seq(size+1,0).map(k=>code(size,k)?probability(size,k):0)));
const evenPs=seq(21,0).map(e=>probability(40,e));
const parityPs=[sum(evenPs.slice(11)),sum(evenPs.slice(0,10)),evenPs[10]];

function outcome(numbers){
  // Считаем итоговые частоты, затем из лидеров выбираем того, кто завершил набор раньше.
  const columns=numbers.map(n=>n%10||10);
  const counts=seq(10).map(i=>count(columns,i));
  const top=Math.max(...counts);
  const leaders=seq(10).filter(i=>counts[i-1]===top);
  const column=leaders.sort((a,b)=>columns.lastIndexOf(a)-columns.lastIndexOf(b))[0];
  const even=numbers.filter(n=>!(n%2)).length;
  return {column,parity:even>10?'EVEN':even<10?'ODD':'FIFTY_FIFTY',even};
}
function draw(id,numbers,digits='000000097'){
  const {column,parity}=outcome(numbers);
  return {id,numbers,digits,column,parity,price:100,payouts:seq(56,501)};
}
function readArchive(text){
  return text.trim().split(/\r?\n/).map(line=>{
    const [id,stamp,digits,balls,column,parity,price,payouts]=line.split('|');
    const arr=s=>s.split(',').map(Number);
    return {id:+id,date:stamp.slice(0,10),time:stamp.slice(11),digits,numbers:arr(balls),
      column:+column,parity,price:+price,payouts:payouts?arr(payouts):[]};
  });
}
// Несколько реальных строк из https://www.lotonews.ru/draws/archive/keno2 для автономного теста.
const sample=readArchive(`
333635|2026-12-16 12:32:30|682927126|77,48,8,71,7,54,56,38,5,44,70,35,21,64,1,4,18,29,24,3|4|EVEN|100|0,0,0,0,0,0,0,0,0,0,0,750,0,0,0,0,250,300,0,1200,4180,20000,200,750,1920,0,200,400,300,0,100,300,0,280,200,150,150,150,100,150,200,100,0,170,0,0,0,0,0,700,0,0,0,0,0,0
333636|2026-12-16 13:02:30|831845049|24,72,74,69,22,14,7,71,67,80,39,32,78,9,57,23,29,43,54,46|9|FIFTY_FIFTY|100|0,0,0,0,0,0,0,0,0,0,0,750,1000,0,0,0,250,300,0,1200,0,0,200,750,1920,0,200,400,300,0,100,300,0,280,200,0,150,150,100,150,200,100,100,0,0,340,0,0,0,0,0,0,0,0,700,0
333637|2026-12-16 13:17:30|179302114|15,22,21,60,23,59,69,26,47,40,6,46,20,54,62,37,29,48,41,66|6|EVEN|100|0,0,0,0,0,0,0,0,0,0,0,750,1000,0,0,0,250,0,0,1200,4180,0,200,750,1920,0,200,400,0,1500,0,300,300,280,200,150,150,150,100,150,200,100,100,170,0,0,0,0,0,0,0,700,0,0,0,0
333638|2026-12-16 13:32:30|457076894|56,78,21,22,69,35,62,43,49,28,73,53,65,57,79,66,15,36,75,50|5|ODD|100|0,0,0,0,50000,0,0,5000,0,0,0,750,1000,0,0,0,250,300,0,1200,0,0,200,750,1920,0,200,400,300,0,100,300,300,280,200,150,0,150,100,150,0,100,100,0,170,0,0,0,0,0,700,0,0,0,0,0
333639|2026-12-16 14:02:30|776287341|59,6,48,67,10,33,34,17,7,65,41,31,18,8,58,32,12,36,61,38|8|EVEN|100|0,0,0,0,0,0,0,5000,0,0,0,750,0,0,0,0,250,300,500,1200,4180,0,200,750,1920,0,200,400,300,0,100,300,300,280,200,150,150,150,100,150,200,100,100,170,0,0,0,0,0,0,0,0,0,700,0,0
333640|2026-12-16 14:17:30|225155766|21,40,18,38,80,12,70,4,55,60,19,62,77,14,78,5,50,6,59,1|10|EVEN|100|0,0,0,0,0,0,0,5000,0,0,0,750,0,0,0,0,250,300,0,1200,4180,0,200,750,1920,0,200,400,300,0,100,300,0,280,200,0,150,150,100,150,0,100,100,170,0,0,0,0,0,0,0,0,0,0,0,700
333641|2026-12-16 14:32:30|100736400|21,76,1,52,45,53,32,66,67,37,55,69,20,51,41,73,25,42,23,77|1|ODD|100|0,0,0,0,0,0,0,5000,0,0,0,750,1000,0,0,0,250,300,0,1200,4180,0,200,750,0,0,200,400,300,0,100,300,0,280,200,150,150,150,100,150,200,100,100,0,170,0,700,0,0,0,0,0,0,0,0,0
333642|2026-12-16 15:02:30|770918759|13,2,35,76,39,66,49,41,10,27,60,50,69,5,48,21,78,16,56,17|6|FIFTY_FIFTY|100|0,0,0,0,0,0,0,5000,0,0,0,750,0,0,0,0,250,300,500,1200,0,0,200,750,1920,0,200,400,300,0,100,300,300,280,200,0,150,150,100,150,200,100,100,0,0,340,0,0,0,0,0,700,0,0,0,0
`);

// Повторяемая тестовая последовательность с изменяющимися ценами и размерами выплат.
const synthetic=seq(135).map(i=>{
  const balls=seq(80);
  let seed=i*163;
  for(let k=0;k<20;k++){
    seed=(seed*48271)%2147483647;
    const j=k+seed%(80-k);
    [balls[k],balls[j]]=[balls[j],balls[k]];
  }
  const row=draw(i,balls.slice(0,20),String(seed%1000000000).padStart(9,'0'));
  row.price=30+(i%3)*20;
  row.payouts=seq(56).map(k=>(i+k)%17===0?0:100+i+k);
  return row;
});

test('Первый тур сохраняет девять позиций номера и нули слева',()=>{
  assert.equal(ticketDigits('97'),'000000097');
  assert.equal(ticketDigits(' 000007890 '),'000007890');
  assert.equal(ticketDigits(0),'000000000');
  assert.equal(ticketDigits('987654321'),'987654321');
  for(const value of [null,undefined,'','   ','-1','1.2','1 2','1234567890','1a',Infinity])assert.throws(()=>ticketDigits(value),RangeError);
  const d=[draw(1,seq(20)),draw(2,seq(20),'900000000'),draw(3,seq(20),'090000090')];
  const {digits}=analyze(d);
  assert.equal(digits.length,9);
  for(const [j,position] of digits.entries()){
    assert.equal(position.length,10);
    assert.deepEqual(position.map(r=>r.hits),seq(10,0).map(v=>d.filter(r=>Number(r.digits[j])===v).length));
    assert.ok(position.every(r=>r.p===.1));
  }
  assert.equal(digits[0][0].hits,2);
  assert.equal(digits[7][9].hits,2);
});

test('Числа, столбцы, чётность и повторы проверяются по точным целым числам сочетаний',()=>{
  assert.equal(PRICE,100);
  assert.deepEqual(MODES,modes);
  assert.deepEqual(METHODS,methods);
  assert.deepEqual(PARITY,parity);
  assert.equal(cells.length,42);
  assert.equal(new Set(cells).size,42);
  const base=draw(1,seq(20));
  for(const size of seq(10)){
    const p=hitProbabilities(size);
    assert.equal(p.length,size+1);close(sum(p),1);
    close(sum(p.map((q,i)=>q*i)),size/4);
    close(prizeProbability('numbers',size),numberPs[size-1]);
    for(const k of seq(size+1,0)){
      close(p[k],probability(size,k));
      const pick=[...seq(k),...seq(size-k,21)];
      const expected=code(size,k);
      assert.equal(prizeCode(size,k),expected);
      assert.deepEqual(matches(base,'numbers',pick),
        {hits:k,code:expected,won:expected!==0,amount:expected?500+expected:0});
    }
  }
  for(const [i,p] of parityPs.entries()){
    close(parityP[i],p);close(prizeProbability('parity',parity[i]),p);
  }
  for(const column of seq(10))assert.equal(prizeProbability('column',column),.1);
  const r=analyze([]);
  assert.deepEqual([r.count,r.transitions,r.missing,r.meanSum],[0,0,0,null]);
  for(const [i,event] of r.even.entries())close(event.p,evenPs[i]);
  for(const [i,event] of r.repeats.entries())close(event.p,probability(20,i));
  assert.ok(r.numbers.every(t=>t.p===.25&&t.current===null&&t.frequency===null));
  assert.ok(r.columns.every(t=>t.p===.1&&t.current===null));
});

test('Столбец первым достигает максимума. Порядок выпадения важен, числу 80 соответствует столбец 10',()=>{
  // Все десять столбцов встречаются дважды. Во второй десятке первым выпадает 20.
  const a=[...seq(10),20,...seq(9,11)],b=seq(20);
  assert.deepEqual(winningFields(a),{column:10,parity:'FIFTY_FIFTY',even:10});
  assert.deepEqual(winningFields(b),{column:1,parity:'FIFTY_FIFTY',even:10});
  assert.equal(winningFields([80,70,60,50,40,...seq(15)]).column,10);
  for(const n of seq(21,0)){
    const values=[...seq(n).map(x=>2*x),...seq(20-n).map(x=>2*x-1)];
    const row=draw(n+1,values);
    assert.deepEqual(winningFields(values),outcome(values));
    for(const key of parity){
      const win=key===row.parity,idx=win?44+parity.indexOf(key):0;
      assert.deepEqual(matches(row,'parity',key),{hits:+win,won:win,code:idx,amount:win?500+idx:0});
    }
    for(const col of seq(10)){
      const win=row.column===col,idx=win?46+col:0;
      assert.deepEqual(matches(row,'column',col),{hits:+win,won:win,code:idx,amount:win?500+idx:0});
    }
  }
  for(const r of sample){
    assert.deepEqual(winningFields(r.numbers),outcome(r.numbers));
    assert.equal(matches(r,'column',r.column).amount,700);
    assert.equal(matches(r,'parity',r.parity).amount,r.parity==='FIFTY_FIFTY'?340:170);
  }
});

test('Цены и призы по тиражу. Неподтверждённая сумма остаётся неизвестной',()=>{
  assert.deepEqual(quote(1,1,1),{lines:1,unit:100,one:100,cost:100});
  assert.deepEqual(quote(14,10,1000,11.25),{lines:14,unit:11.25,one:1575,cost:1575000});
  const first=draw(1,seq(20)),second=draw(2,seq(20)),third=draw(3,seq(20,21));
  first.payouts[33]=280.50;first.price=100.25;
  second.payouts=zeros(56);second.price=0;
  third.payouts=[];
  const h=historical([first,second,third],'numbers',[1]);
  assert.deepEqual(h,{tested:3,hits:2,rate:2/3,average:2/3,expected:.75,
    distribution:[1,2],cost:null,won:null,knownWon:280.5,missing:1,missingPrices:1,net:null});
  const paid=historical([first,third],'numbers',[1]);
  assert.deepEqual([paid.cost,paid.net,paid.won],[200.25,80.25,280.5]);
  for(const payouts of [undefined,[],seq(55),seq(57),zeros(56),...[-1,NaN,'20',Infinity,.001].map(x=>Array(56).fill(x))]){
    const d={...first,payouts};
    assert.equal(matches(d,'numbers',[1]).amount,null);
    assert.equal(matches(d,'numbers',[80]).amount,0);
    assert.equal(matches(d,'column',d.column).amount,null);
    assert.equal(matches(d,'parity',d.parity).amount,null);
  }
  assert.equal(matches(first,'numbers',seq(7,21)).code,38);
  assert.equal(matches(first,'numbers',seq(6,21)).code,0);
  assert.equal(matches(first,'numbers',seq(10,21)).won,true);
  assert.equal(matches(first,'numbers',seq(10)).code,2);
  assert.equal(historical([], 'numbers',[1]).rate,null);
  assert.throws(()=>historical([first,second].map(d=>({...d,price:5e13})),'numbers',[1]),RangeError);
});

test('Паузы и повторы не пересекают пропуски тиражей',()=>{
  const a=seq(20),b=seq(20,21);
  const draws=[draw(11,a),draw(12,b),draw(13,a),draw(17,b),draw(18,b)];
  const r=analyze(draws);
  assert.deepEqual([r.count,r.firstId,r.lastId,r.transitions,r.missing],[5,11,18,3,3]);
  assert.deepEqual([r.repeats[0].hits,r.repeats[20].hits,r.repeats[0].current,r.repeats[0].currentCensored],[2,1,1,true]);
  const x=r.numbers[0];
  assert.deepEqual([x.hits,x.closed,x.current,x.currentCensored,x.record,x.average,x.frequency],[2,1,2,true,1,1,.4]);
  assert.deepEqual([r.numbers[20].closed,r.numbers[20].record,r.numbers[20].current],[1,0,0]);
  assert.equal(r.meanSum,(sum(a)*2+sum(b)*3)/5);
  assert.equal(analyze(draws.slice(0,-1)).repeats[0].current,null);
  assert.deepEqual(forecast(draws,{window:3}),{ready:false,available:2});
});

// Эталон для каждого прогноза заново обходит только окно перед тиражом.
// Никакие счётчики между соседними прогнозами не сохраняются.
function naiveForecast(rows,mode,size){
  const keys=mode==='parity'?parity:seq(mode==='numbers'?80:10);
  const seen=zeros(keys.length),last=Array(keys.length).fill(-1);
  for(const [i,d] of rows.entries()){
    if(mode==='numbers'){
      for(const n of d.numbers){seen[n-1]++;last[n-1]=i;}
    }else{
      const k=keys.indexOf(d[mode]);
      seen[k]++;last[k]=i;
    }
  }
  function rank(score){
    const order=seq(keys.length,0).sort((i,j)=>score(i)-score(j)||i-j);
    return mode==='numbers'?order.slice(0,size).map(i=>keys[i]).sort((a,b)=>a-b):keys[order[0]];
  }
  return {frequent:rank(i=>-seen[i]),rare:rank(i=>seen[i]),overdue:rank(i=>last[i])};
}
function referenceLedger(draws,mode,size,picks){
  const distribution=zeros(mode==='numbers'?size+1:2);
  let cost=0,knownWon=0,missing=0,missingPrices=0,hits=0,total=0,expected=0;
  for(const [i,d] of draws.entries()){
    const pick=picks[i];
    const k=mode==='numbers'?intersection(pick,d.numbers):+(d[mode]===pick);
    total+=k;distribution[k]++;
    if(d.price>0)cost+=d.price;else missingPrices++;
    if(mode==='parity')expected+=parityPs[parity.indexOf(pick)];
    if(mode==='column')expected+=.1;
    const c=mode==='numbers'?code(size,k):!k?0:mode==='column'?46+d.column:44+parity.indexOf(d.parity);
    if(c){
      hits++;
      if(d.payouts.length===56&&d.payouts[c-1]>0)knownWon+=d.payouts[c-1];else missing++;
    }
  }
  const tested=draws.length;
  if(mode==='numbers')expected=tested*numberPs[size-1];
  return {tested,hits,rate:tested?hits/tested:null,average:tested?total/tested:null,distribution,expected,
    cost:missingPrices?null:cost,won:missing?null:knownWon,knownWon,missing,missingPrices,net:missing||missingPrices?null:knownWon-cost};
}
function compareLedger(actual,expected){
  const {expected:p,...rest}=actual,{expected:q,...want}=expected;
  assert.deepEqual(rest,want);
  close(p,q,1e-8);
}
function verify(draws,mode,size,window,limit){
  const options={mode,size,window,limit},actual=backtest(draws,options);
  const eligible=[];
  let run=0;
  for(let i=0;i<draws.length;i++){
    run=i>0&&draws[i].id===draws[i-1].id+1?run+1:1;
    if(run>window)eligible.push(i);
  }
  const ids=eligible.slice(-limit),targets=ids.map(i=>draws[i]);
  assert.deepEqual([actual.eligible,actual.tested,actual.firstId,actual.lastId],[eligible.length,ids.length,targets[0]?.id,targets.at(-1)?.id]);
  const predictions=ids.map(i=>naiveForecast(draws.slice(i-window,i),mode,size));
  for(const method of methods){
    compareLedger(actual[method],referenceLedger(targets,mode,size,predictions.map(p=>p[method])));
  }
  const next=forecast(draws,options);
  assert.deepEqual([next.ready,next.available],[run>=window,run]);
  if(run>=window)assert.deepEqual(next,{ready:true,available:run,...naiveForecast(draws.slice(-window),mode,size)});
  return actual;
}

test('Прогноз и все три стратегии на числах, чётности и столбцах, с лимитом и без него',()=>{
  const gap=synthetic.map((r,i)=>({...r,id:r.id+7*Math.floor(i/45)}));
  for(const [mode,size] of [['numbers',1],['numbers',7],['numbers',10],['column',1],['parity',1]]){
    for(const window of [1,3,17,44,45])for(const limit of [0,1,25]){
      verify(gap,mode,size,window,limit);
    }
    const pick=mode==='numbers'?seq(size):mode==='parity'?'ODD':10;
    compareLedger(historical(gap,mode,pick),referenceLedger(gap,mode,size,gap.map(()=>pick)));
  }
  const first=draw(1,seq(20));
  const next=forecast([first],{window:1,size:5});
  assert.deepEqual(next.frequent,seq(5));
  assert.deepEqual(next.rare,seq(5,21));
  assert.deepEqual(next.overdue,seq(5,21));
  assert.deepEqual(forecast([]),{ready:false,available:0});
  assert.equal(backtest([]).frequent.rate,null);
});

test('Подмена целевого тиража меняет исход, но не выбор по предыдущим тиражам',()=>{
  const history=synthetic.slice(0,20);
  for(const method of methods){
    const pick=naiveForecast(history,'numbers',10)[method];
    const other=seq(80).filter(n=>!pick.includes(n));
    for(let k=0;k<=10;k++){
      const target=draw(21,pick.slice(0,k).concat(other.slice(0,20-k)));
      const r=backtest([...history,target],{window:20,size:10});
      assert.equal(r.tested,1);
      assert.equal(r[method].distribution[k],1);
      assert.equal(r[method].hits,Number(code(10,k)!==0));
    }
  }
});

test('Неверные поля, цена, номер, разрывы порядка, метки результата, ставки и параметры',()=>{
  for(const bad of [null,[],[1,1],[1,'2'],[0],[81],[1.5],seq(11),Array(1),[1,,3]]){
    assert.equal(validPick('numbers',bad),false);
    assert.throws(()=>matches(sample[0],'numbers',bad),RangeError);
    assert.throws(()=>historical([],'numbers',bad),RangeError);
  }
  for(const [mode,pick] of [['parity','even'],['parity',null],['column',0],['column',11],['column','2'],['other',1]]){
    assert.equal(validPick(mode,pick),false);
    assert.throws(()=>prizeProbability(mode,pick),RangeError);
  }
  for(const n of [null,0,11,1.5,NaN,'2']){
    assert.throws(()=>hitProbabilities(n),RangeError);
    assert.throws(()=>prizeCode(n,0),RangeError);
    assert.throws(()=>backtest([],{size:n}),RangeError);
    assert.throws(()=>forecast([],{size:n}),RangeError);
  }
  for(const k of [-1,11,1.5,'1',NaN])assert.throws(()=>prizeCode(10,k),RangeError);
  for(const args of [[0,1,1],[15,1,1],[1,11,1],[1,1,0],[1,2,1001],[2,1.2,1],[1,1,1,.001],[1,1,1,0],[14,10,1000,1e12]]){
    assert.throws(()=>quote(...args),RangeError);
  }
  const base=sample[0],blank=seq(20);delete blank[5];
  for(const bad of [blank,seq(19),seq(21),[1,...seq(19)],[81,...seq(19)],['20',...seq(19)]]){
    assert.throws(()=>winningFields(bad),RangeError);
  }
  const changes=[{id:0},{id:Number.MAX_SAFE_INTEGER+1},{id:'1'},{column:base.column===1?2:1},
    {parity:base.parity==='ODD'?'EVEN':'ODD'},{digits:'00000000'},{digits:123456789},{digits:'00000x000'},{numbers:blank}];
  for(const bad of [[null],[sample[1],sample[0]],[base,base],...changes.map(change=>[{...base,...change}])]){
    for(const fn of [analyze,forecast,backtest,d=>historical(d,'numbers',[1])])assert.throws(()=>fn(bad),RangeError);
  }
  for(const invalid of [-1,0,10001,.5,'10'])for(const fn of [backtest,forecast])assert.throws(()=>fn([],{window:invalid}),RangeError);
  for(const invalid of [-1,1.5,'1',Infinity])assert.throws(()=>backtest([],{limit:invalid}),RangeError);
});

// Сохраняем автономность при отсутствии полного архива. Явно заданный путь обязателен.
const archive=process.env.STOLOTO_KENO_ARCHIVE||new URL('../../Scripts/DrawArchives/stoloto-keno2/archive.txt',import.meta.url);
if(process.env.STOLOTO_KENO_ARCHIVE||existsSync(archive)){
  test('КЕНО №318643–333642. Проверка 15 000 результатов и каждого прогноза во всех трёх режимах',()=>{
    const draws=readArchive(readFileSync(archive,'utf8')).filter(d=>d.id>=318643&&d.id<=333642);
    assert.deepEqual(draws.map(d=>d.id),seq(15000,318643));
    assert.deepEqual(draws.filter(d=>sample.some(s=>s.id===d.id)),sample);
    const ten=draws.find(d=>d.id===320885),eight=draws.find(d=>d.id===323717);
    assert.deepEqual(matches(ten,'numbers',ten.numbers.slice(0,10)),{hits:10,won:true,code:2,amount:10000000});
    const missed=seq(80).filter(n=>!eight.numbers.includes(n)).slice(0,2);
    assert.equal(matches(eight,'numbers',eight.numbers.slice(0,8).concat(missed)).amount,79392);
    assert.equal(draws.filter(d=>d.digits.startsWith('0')).length,1542);
    assert.deepEqual([1,4,7].map(i=>draws.filter(d=>d.payouts[i-1]>0).length),[0,0,0]);
    const cols=zeros(10),pars=zeros(3),nums=zeros(80),evens=zeros(21),repeated=zeros(21);
    const positions=seq(9).map(()=>zeros(10));
    let total=0,previous=null;
    for(const d of draws){
      const o=outcome(d.numbers);
      assert.equal(o.column,d.column);
      assert.equal(o.parity,d.parity);
      assert.equal(d.payouts.length,56);
      assert.match(d.digits,/^\d{9}$/);
      for(const [i,digit] of [...d.digits].entries())positions[i][+digit]++;
      for(const n of d.numbers)nums[n-1]++;
      if(previous)repeated[intersection(d.numbers,previous)]++;
      previous=d.numbers;
      cols[o.column-1]++;pars[parity.indexOf(o.parity)]++;evens[o.even]++;total+=sum(d.numbers);
    }
    const r=analyze(draws),hits=events=>events.map(e=>e.hits);
    assert.deepEqual([r.count,r.transitions,r.missing,r.meanSum],[15000,14999,0,total/15000]);
    for(const [group,expected] of [[r.numbers,nums],[r.columns,cols],[r.parity,pars],[r.even,evens],[r.repeats,repeated]]){
      assert.deepEqual(hits(group),expected);
    }
    assert.deepEqual(r.digits.map(hits),positions);
    for(const mode of modes){
      const size=mode==='numbers'?10:1;
      const full=verify(draws,mode,size,50,0);
      assert.deepEqual([full.eligible,full.tested,full.firstId,full.lastId],[14950,14950,318693,333642]);
      const pick=mode==='numbers'?seq(10):mode==='parity'?'FIFTY_FIFTY':1;
      compareLedger(historical(draws,mode,pick),referenceLedger(draws,mode,size,draws.map(()=>pick)));
    }
  });
}
