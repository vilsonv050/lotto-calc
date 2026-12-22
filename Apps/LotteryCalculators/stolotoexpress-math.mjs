// Русское лото Экспресс, ВГТЛ-1, алгоритм № 6.
// https://www.stoloto.ru/rocketbingo/rules
// Порядок чисел важен в обеих записях. Билет читается построчно, без центра.
export const PRICE=75, MULTIPLIERS=[1,2,3,4,5,10,20,30,50,100];
export const METHODS=['frequent','rare','overdue'];
const seq=(n,start=0)=>Array.from({length:n},(_,i)=>i+start);
const between=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
function requireValue(test,msg){ if(!test)throw new RangeError(msg); }
function distinct(t,min,max){
  return Array.isArray(t)&&between(t.length,min,max)&&Array.from(t).every(v=>between(v,1,75))&&new Set(t).size===t.length;
}
export const validTicket=t=>distinct(t,24,24);
// Convert once before multiplying. Decimal prices such as 75.01 can
// otherwise produce a fractional kopeck from floating-point rounding.
export function seriesCost(tickets,multiplier,draws,price){
  requireValue(between(draws,1,7)&&between(tickets,1,100)&&MULTIPLIERS.includes(multiplier)&&Number.isFinite(price)&&price>0,'Проверьте число билетов, множитель и цену.');
  const kopecks=Math.round(price*100);
  const one=kopecks*multiplier*tickets, total=one*draws;
  requireValue(kopecks>0&&kopecks/100===price&&Number.isSafeInteger(total),'Стоимость вне диапазона расчёта.');
  return {one:one/100,cost:total/100};
}
export function quote(tickets,multiplier,draws,price=PRICE){
  requireValue(between(draws,1,5),'Укажите от 1 до 5 тиражей.');
  return seriesCost(tickets,multiplier,draws,price);
}
const cells=seq(25).filter(x=>x!==12);
export const positions=cells.map(i=>({row:Math.floor(i/5),col:i%5}));
const subset=fn=>positions.flatMap(({row,col},i)=>fn(row,col)?[i]:[]);
export const LINES=[
  ...seq(5).map(r=>subset(i=>i===r)),
  ...seq(5).map(c=>subset((i,j)=>j===c)),
  subset((i,j)=>i===j),subset((i,j)=>i+j===4)
];
export const FRAME=subset((i,j)=>i===0||i===4||j===0||j===4);
// Для объединения линий учитываем пересечения по множеству занятых клеток.
// Коэффициенты вычисляются единожды. У разных билетов они совпадают.
const weights=new Int32Array(25);
function collect(start,mask,sign){
  for(let i=start;i<LINES.length;i++){
    const union=LINES[i].reduce((n,j)=>n|(1<<j),mask);
    let count=0;
    for(let n=union;n;n&=n-1)count++;
    weights[count]+=sign;
    collect(i+1,union,-sign);
  }
}
collect(0,0,1);
function cover(m,k){
  if(k>m)return 0;
  let p=1;
  for(let i=0;i<k;i++)p*=(m-i)/(75-i);
  return p;
}
const probabilities=seq(76).map(m=>{
  if(m>=71)return 1; // четыре невыпавших не могут пересечь все пять строк
  const p=weights.reduce((sum,c,k)=>sum+c*cover(m,k),0);
  return Math.max(0,Math.min(1,p));
});
function moves(m){requireValue(between(m,0,75),'Допустимо от 0 до 75 ходов.');}
export function lineProbability(m){moves(m);return probabilities[m];}
export function frameProbability(m){moves(m);return cover(m,16);}
function validate(row,prev){
  requireValue(Number.isSafeInteger(row?.id)&&row.id>prev&&distinct(row.numbers,1,75),'Проверьте номера тиражей, их порядок и выпавшие числа.');
  const v=row.rounds;
  requireValue(v==null||(Array.isArray(v)&&v.length===5&&Array.from(v).every(n=>between(n,1,row.numbers.length))&&
    v[1]<v[2]&&v[2]<v[3]&&v[3]<v[4]&&v[4]===row.numbers.length),'Границы туров не совпадают с результатом.');
  requireValue(row.price==null||Number.isFinite(row.price)&&row.price>0,'Проверьте стоимость билета.');
}
function orderOf(draw){
  const t=new Uint8Array(76);
  draw.numbers.forEach((v,i)=>{t[v]=i+1;});
  return t;
}
function evaluate(d,ticket,order){
  let matched=0;
  const times=ticket.map(v=>{const time=order[v];if(time)matched++;return time||76;});
  function at(indices){let t=0;for(const i of indices)t=Math.max(times[i],t);return t;}
  let best=76;
  for(const line of LINES)best=Math.min(best,at(line));
  const frameTime=at(FRAME),frameMove=frameTime>75?null:frameTime,lineMove=best>75?null:best;
  let turn=null,frame=null,amount=null;
  if(d.rounds){
    frame=frameTime<=d.rounds[0];
    turn=best>75?0:d.rounds.findIndex((limit,i)=>i>0&&best<=limit);
    const prize=Array.isArray(d.payouts)&&d.payouts.length===5?d.payouts[turn]:null;
    amount=!turn?0:Number.isFinite(prize)&&prize>0?prize:null;
  }
  return {matched,lineMove,frameMove,frame,turn,amount};
}
export function outcome(draw,ticket){
  validate(draw,0);
  requireValue(validTicket(ticket),'Нужно 24 разных числа от 1 до 75.');
  return evaluate(draw,ticket,orderOf(draw));
}
function ledger(){
  return {tested:0,hits:0,expected:0,confirmed:0,cost:0,missing:0,frames:0,unknownRounds:0,
    distribution:[0,0,0,0,0],matched:Array(25).fill(0)};
}
function add(r,d,result){
  r.tested++;
  r.matched[result.matched]++;
  r.expected+=lineProbability(d.numbers.length);
  if(!d.price)r.cost=null;
  else if(r.cost!==null)r.cost+=d.price;
  if(result.lineMove!==null)r.hits++;
  if(result.turn===null)r.unknownRounds++;
  else r.distribution[result.turn]++;
  if(result.frame)r.frames++;
  if(result.amount!==null)r.confirmed+=result.amount;
  // Рамка должна закрыться раньше других участников, чужих билетов в архиве нет.
  if(result.amount===null||result.frame)r.missing++;
}
function finish(r){
  const won=r.missing?null:r.confirmed;
  return {...r,rate:r.tested?r.hits/r.tested:null,won,net:r.cost===null||won===null?null:won-r.cost};
}
export function historical(draws,ticket){
  requireValue(validTicket(ticket),'Проверьте заполнение поля.');
  const r=ledger();
  let prev=0;
  for(const d of draws){validate(d,prev);prev=d.id;add(r,d,evaluate(d,ticket,orderOf(d)));}
  return finish(r);
}
export function analyze(draws){
  const numbers=seq(75,1).map(value=>({value,hits:0,lastId:null,record:null,current:0,currentCensored:true,sumMove:0,early:0}));
  const lengths=new Map(),formats=new Map();
  let prev=0,missing=0,expected=0,streak=0,absent=0,movesTotal=0;
  for(const d of draws){
    validate(d,prev);
    if(prev&&d.id>prev+1){missing+=d.id-prev-1;streak=0;}
    streak++;prev=d.id;
    const k=d.numbers.length;
    movesTotal+=k;
    lengths.set(k,(lengths.get(k)||0)+1);
    expected+=lineProbability(k);
    if(!d.rounds)absent++;
    const key=d.rounds?.join('/')||'';
    const f=formats.get(key)||{rounds:d.rounds,count:0,firstId:d.id};
    f.count++;f.lastId=d.id;formats.set(key,f);
    for(let i=0;i<k;i++){
      const n=numbers[d.numbers[i]-1];
      if(n.lastId!==null&&n.lastId>=d.id-streak+1)n.record=Math.max(n.record??0,d.id-n.lastId-1);
      n.hits++;n.sumMove+=i+1;n.lastId=d.id;
      if(i<15)n.early++;
    }
  }
  for(const n of numbers){
    n.currentCensored=n.lastId===null||n.lastId<prev-streak+1;
    n.current=n.currentCensored?streak:prev-n.lastId;
    n.rate=draws.length?n.hits/draws.length:null;
    n.average=n.hits?n.sumMove/n.hits:null;
  }
  const count=draws.length;
  return {count,firstId:draws[0]?.id??null,lastId:prev||null,missing,absent,numbers,
    meanMoves:count?movesTotal/count:null,meanLine:count?expected/count:null,
    lengths:[...lengths].sort((a,b)=>a[0]-b[0]).map(([value,hits])=>({value,hits})),
    formats:[...formats.values()].sort((a,b)=>b.lastId-a.lastId)};
}
// Готовый билет нельзя составить на сайте. Прогноз — пример поля для сравнения.
const columns=seq(5).map(i=>seq(15,15*i+1));
export function sampleTicket(){
  const groups=columns.map(a=>{
    const col=a.slice();
    for(let i=14;i>0;i--){const j=Math.floor(Math.random()*(i+1));[col[i],col[j]]=[col[j],col[i]];}
    return col;
  });
  return positions.map(({col})=>groups[col].pop());
}
function ranker(window){
  const count=new Uint16Array(76),prev=new Int32Array(76).fill(-1);
  function adjust(d,i,sign){
    for(const n of d.numbers){count[n]+=sign;if(sign>0)prev[n]=i;}
  }
  function rank(end){
    const gap=v=>Math.min(window,end-prev[v]);
    function field(compare){
      const picks=columns.map(c=>c.slice().sort((a,b)=>compare(a,b)||a-b));
      return positions.map(({row,col})=>picks[col][col===2&&row>2?row-1:row]);
    }
    return {frequent:field((a,b)=>count[b]-count[a]),rare:field((a,b)=>count[a]-count[b]),
      overdue:field((a,b)=>gap(b)-gap(a))};
  }
  return {adjust,rank};
}
function targets(draws,window){
  requireValue(between(window,1,10000),'Укажите от 1 до 10 000 тиражей для анализа.');
  const indices=[];
  let prev=0,available=0;
  for(let i=0;i<draws.length;i++){
    const d=draws[i];validate(d,prev);
    available=prev+1===d.id?available+1:1;
    prev=d.id;
    if(available>window)indices.push(i);
  }
  return {indices,available};
}
export function forecast(draws,{window=50}={}){
  const {available}=targets(draws,window);
  if(available<window)return {ready:false,available};
  const r=ranker(window);
  for(let i=draws.length-window;i<draws.length;i++)r.adjust(draws[i],i,1);
  return {ready:true,available,...r.rank(draws.length-1)};
}
export function backtest(draws,{window=50,limit=0}={}){
  requireValue(Number.isSafeInteger(limit)&&limit>=0,'Проверьте ограничение истории.');
  const {indices}=targets(draws,window),goals=limit?indices.slice(-limit):indices;
  const scores=Object.fromEntries(METHODS.map(m=>[m,ledger()]));
  let r,last=-1;
  for(const i of goals){
    if(i!==last+1){
      r=ranker(window);
      for(let j=i-window;j<i;j++)r.adjust(draws[j],j,1);
    }else{
      r.adjust(draws[i-window-1],i-window-1,-1);r.adjust(draws[i-1],i-1,1);
    }
    const picks=r.rank(i-1),order=orderOf(draws[i]);
    for(const m of METHODS)add(scores[m],draws[i],evaluate(draws[i],picks[m],order));
    last=i;
  }
  return {window,limit,eligible:indices.length,tested:goals.length,firstId:draws[goals[0]]?.id??null,
    lastId:draws[goals.at(-1)]?.id??null,...Object.fromEntries(METHODS.map(m=>[m,finish(scores[m])]))};
}
