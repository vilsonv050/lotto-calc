// КЕНО. https://m.stoloto.ru/keno2/ и https://www.lotonews.ru/draws/archive/keno2
export const PRICE=100;
export const PARITY=['EVEN','ODD','FIFTY_FIFTY'];
export const MODES=['numbers','parity','column'];
export const METHODS=['frequent','rare','overdue'];
const range=(n,start=0)=>Array.from({length:n},(_,i)=>i+start);
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
function requireValue(test,message){if(!test)throw new RangeError(message);}
function choose(n,k){
  if(k<0||k>n)return 0;
  let c=1;
  for(let i=1;i<=Math.min(k,n-k);i++)c=c*(n-i+1)/i;
  return c;
}
// В 1-м туре сравнивается только номер билета. Во 2-м туре 42 категории
// чисел, 3 варианта чётности и 10 индексов для одной категории столбцов.
// Индексы API начинаются с 1. Редкая категория без данных не даёт суммы.
const codes=[null,{1:34},{1:43,2:33},{2:32,3:30},{2:31,3:29,4:26},
  {3:28,4:25,5:22},{3:27,4:24,5:21,6:16},{0:38,3:42,4:23,5:20,6:15,7:11},
  {0:37,4:41,5:19,6:14,7:10,8:7},{0:36,4:40,5:18,6:13,7:9,8:6,9:4},
  {0:35,4:39,5:17,6:12,7:8,8:5,9:3,10:2}];
export function prizeCode(size,k){
  requireValue(integer(size,1,10)&&integer(k,0,size),'Недопустимое количество чисел или совпадений.');
  return codes[size][k]??0;
}
export function hitProbabilities(size){
  requireValue(integer(size,1,10),'Выберите от 1 до 10 чисел.');
  return range(size+1).map(k=>choose(20,k)*choose(60,size-k)/choose(80,size));
}
const tie=choose(40,10)**2/choose(80,20);
export const parityP=Object.freeze([(1-tie)/2,(1-tie)/2,tie]);
export function prizeProbability(mode,value){
  if(mode==='numbers')return hitProbabilities(value).reduce((p,w,k)=>p+(prizeCode(value,k)?w:0),0);
  if(mode==='parity'&&PARITY.includes(value))return parityP[PARITY.indexOf(value)];
  if(mode==='column'&&integer(value,1,10))return .1;
  throw new RangeError('Проверьте выбранный способ игры.');
}
export function ticketDigits(value){
  const text=String(value??'').trim();
  requireValue(/^\d{1,9}$/.test(text),'Введите от 1 до 9 цифр номера билета.');
  return text.padStart(9,'0');
}
function numbers(a,min,max){
  requireValue(Array.isArray(a)&&integer(a.length,min,max)&&Array.from(a).every(n=>integer(n,1,80))&&new Set(a).size===a.length,
    'Нужны разные целые числа от 1 до 80.');
}
export function winningFields(values){
  numbers(values,20,20);
  let even=0,max=0,column=0;
  const counts=new Uint8Array(10);
  // При равенстве сохраняется столбец, первым достигший итогового максимума.
  for(const n of values){
    const j=(n-1)%10;
    if(n%2===0)even++;
    if(++counts[j]>max){max=counts[j];column=j+1;}
  }
  return {column,parity:even===10?'FIFTY_FIFTY':even>10?'EVEN':'ODD',even};
}
function checkDraw(d,prev){
  requireValue(Number.isSafeInteger(d?.id)&&d.id>prev,'Тиражи должны идти по возрастанию без дубликатов.');
  requireValue(typeof d.digits==='string'&&/^\d{9}$/.test(d.digits),'Неверный номер первого тура.');
  const result=winningFields(d.numbers);
  requireValue(result.column===d.column&&result.parity===d.parity,'Проверьте столбец и чётность в тираже № '+d.id+'.');
  return result.even;
}
export function validPick(mode,pick){
  if(mode==='column')return integer(pick,1,10);
  if(mode==='parity')return PARITY.includes(pick);
  if(mode!=='numbers')return false;
  try{numbers(pick,1,10);return true;}catch{return false;}
}
function cents(value){
  const n=Math.round(value*100);
  return typeof value==='number'&&Number.isSafeInteger(n)&&n>0&&Math.abs(n-value*100)<1e-6?n:null;
}
export function quote(lines,multiplier,drawCount,price=PRICE){
  requireValue(integer(lines,1,14)&&integer(multiplier,1,10)&&integer(drawCount,1,1000)&&cents(price)!==null,'Проверьте цену, число вариантов, тиражей и множитель.');
  const total=lines*multiplier*drawCount*cents(price);
  requireValue(Number.isSafeInteger(total),'Сумма слишком велика.');
  return {lines,unit:price,one:lines*multiplier*cents(price)/100,cost:total/100};
}
function intersect(a,b){let v=0;for(const n of a)if(b.includes(n))v++;return v;}
function evaluate(d,mode,pick){
  const hits=mode==='numbers'?intersect(pick,d.numbers):Number(d[mode]===pick);
  const code=mode==='numbers'?prizeCode(pick.length,hits):!hits?0:mode==='column'?46+d.column:44+PARITY.indexOf(d.parity);
  const won=code!==0;
  const paid=won&&d.payouts?.length===56?cents(d.payouts[code-1]):null;
  return {hits,won,code,amount:!won?0:paid===null?null:paid/100};
}
export function matches(d,mode,pick){
  requireValue(validPick(mode,pick),'Проверьте набор.');
  checkDraw(d,0);return evaluate(d,mode,pick);
}
function ledger(size){
  return {tested:0,hits:0,correct:0,missing:0,missingPrices:0,costCents:0,wonCents:0,expected:0,distribution:Array(size+1).fill(0)};
}
function add(t,d,mode,pick){
  const r=evaluate(d,mode,pick);
  t.tested++;t.hits+=Number(r.won);t.correct+=r.hits;t.distribution[r.hits]++;
  if(mode!=='numbers')t.expected+=prizeProbability(mode,pick);
  const p=cents(d.price);
  if(p===null)t.missingPrices++;else t.costCents+=p;
  if(r.amount===null)t.missing++;else t.wonCents+=Math.round(r.amount*100);
}
function finishLedger(t,mode,size){
  requireValue(Number.isSafeInteger(t.costCents)&&Number.isSafeInteger(t.wonCents),'Нарушена точность денежных сумм.');
  const cost=t.missingPrices?null:t.costCents/100,won=t.missing?null:t.wonCents/100;
  const net=won===null||cost===null?null:(t.wonCents-t.costCents)/100;
  return {tested:t.tested,hits:t.hits,rate:t.tested?t.hits/t.tested:null,average:t.tested?t.correct/t.tested:null,
    expected:mode==='numbers'?t.tested*prizeProbability(mode,size):t.expected,
    distribution:t.distribution,cost,won,knownWon:t.wonCents/100,missing:t.missing,missingPrices:t.missingPrices,net};
}
export function historical(draws,mode,pick){
  requireValue(validPick(mode,pick),'Сначала выберите набор.');
  const size=mode==='numbers'?pick.length:1,t=ledger(size);
  let prev=0;
  for(const d of draws){checkDraw(d,prev);prev=d.id;add(t,d,mode,pick);}
  return finishLedger(t,mode,size);
}
function item(value,p){return {value,p,hits:0,lastId:null,record:null,closed:0,total:0};}
function hit(o,id,start){
  if(o.lastId!==null&&o.lastId>=start){
    const pause=id-o.lastId-1;
    o.total+=pause;o.closed++;o.record=Math.max(o.record??0,pause);
  }
  o.hits++;o.lastId=id;
}
function finish(rows,len,first,last){
  for(const o of rows){
    o.frequency=len?o.hits/len:null;o.average=o.closed?o.total/o.closed:null;
    const tail=Boolean(len)&&first<=last;
    o.currentCensored=tail&&(o.lastId===null||o.lastId<first);
    o.current=!tail?null:o.currentCensored?last-first+1:last-o.lastId;
  }
}
export function analyze(draws){
  const numbers=range(80,1).map(i=>item(i,.25)),columns=range(10,1).map(i=>item(i,.1));
  const parity=PARITY.map((p,i)=>item(p,parityP[i]));
  const digits=range(9).map(()=>range(10).map(i=>item(i,.1)));
  const even=range(21).map(i=>item(i,choose(40,i)*choose(40,20-i)/choose(80,20)));
  const repeats=range(21).map(i=>item(i,choose(20,i)*choose(60,20-i)/choose(80,20)));
  let prev=0,previous,first=0,missing=0,transitions=0,sum=0;
  for(const d of draws){
    const e=checkDraw(d,prev);
    if(!prev||d.id!==prev+1){first=d.id;if(prev)missing+=d.id-prev-1;}
    else{hit(repeats[intersect(previous,d.numbers)],d.id,first+1);transitions++;}
    for(const n of d.numbers){hit(numbers[n-1],d.id,first);sum+=n;}
    for(let i=0;i<9;i++)hit(digits[i][+d.digits[i]],d.id,first);
    hit(columns[d.column-1],d.id,first);hit(parity[PARITY.indexOf(d.parity)],d.id,first);hit(even[e],d.id,first);
    prev=d.id;previous=d.numbers;
  }
  finish([...numbers,...columns,...parity,...even,...digits.flat()],draws.length,first,prev);
  finish(repeats,transitions,first+1,prev);
  return {numbers,columns,parity,even,repeats,digits,transitions,missing,count:draws.length,firstId:draws[0]?.id,lastId:prev||null,meanSum:draws.length?sum/draws.length:null};
}
function options(mode,size,window){
  requireValue(MODES.includes(mode)&&integer(size,1,10)&&integer(window,1,10000),'Укажите способ, размер набора и окно истории.');
  return mode==='numbers'?range(80,1):mode==='parity'?PARITY:range(10,1);
}
function counter(keys,mode){
  const counts=new Int32Array(keys.length),last=new Int32Array(keys.length).fill(-1);
  function adjust(row,pos,sign){
    for(const value of (mode==='numbers'?row.numbers:[row[mode]])){
      const i=mode==='parity'?PARITY.indexOf(value):value-1;
      counts[i]+=sign;if(sign>0)last[i]=pos;
    }
  }
  function rank(end,size,window){
    const indices=range(keys.length);
    const pick=(values,factor)=>{
      indices.sort((a,b)=>factor*(values[a]-values[b])||a-b);
      return mode==='numbers'?indices.slice(0,size).sort((a,b)=>a-b).map(i=>keys[i]):keys[indices[0]];
    };
    return {frequent:pick(counts,-1),rare:pick(counts,1),overdue:pick(last.map(i=>Math.min(end-i,window)),-1)};
  }
  return {adjust,rank};
}
export function forecast(draws,{mode='numbers',size=10,window=50}={}){
  const c=counter(options(mode,size,window),mode);
  let prev=0,available=0;
  for(const d of draws){checkDraw(d,prev);available=d.id===prev+1?available+1:1;prev=d.id;}
  if(available<window)return {ready:false,available};
  for(let i=draws.length-window;i<draws.length;i++)c.adjust(draws[i],i,1);
  return {ready:true,available,...c.rank(draws.length-1,size,window)};
}
export function backtest(draws,{mode='numbers',size=10,window=50,limit=0}={}){
  const keys=options(mode,size,window);
  requireValue(Number.isSafeInteger(limit)&&limit>=0,'Проверьте лимит.');
  const targets=[];let prev=0;
  for(let i=0;i<draws.length;i++){
    const d=draws[i];checkDraw(d,prev);prev=d.id;
    if(i>=window&&d.id-draws[i-window].id===window)targets.push(i);
  }
  const scores=Object.fromEntries(METHODS.map(m=>[m,ledger(mode==='numbers'?size:1)]));
  const goals=limit?targets.slice(-limit):targets;
  let last=-1,c;
  for(const i of goals){
    if(last!==i-1){
      c=counter(keys,mode);
      for(let j=i-window;j<i;j++)c.adjust(draws[j],j,1);
    }else{
      c.adjust(draws[i-window-1],i-window-1,-1);c.adjust(draws[i-1],i-1,1);
    }
    const picks=c.rank(i-1,size,window);
    for(const m of METHODS)add(scores[m],draws[i],mode,picks[m]);
    last=i;
  }
  return {tested:goals.length,eligible:targets.length,firstId:draws[goals[0]]?.id,lastId:draws[goals.at(-1)]?.id,
    ...Object.fromEntries(METHODS.map(m=>[m,finishLedger(scores[m],mode,size)]))};
}
