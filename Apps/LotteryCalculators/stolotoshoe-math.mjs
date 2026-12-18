// «Золотая подкова» с № 471. ВГЛ 4 Спорт, алгоритм № 8.
// https://www.stoloto.ru/fzp/rules
export const METHODS=['frequent','rare','overdue'];
const range=(n,start=0)=>Array.from({length:n},(_,i)=>i+start);
const within=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
function check(value,message){if(!value)throw new RangeError(message);}
function distinct(xs,min,max){
  return Array.isArray(xs)&&within(xs.length,min,max)&&Array.from(xs).every(v=>within(v,1,45))&&new Set(xs).size===xs.length;
}
export const validTicket=t=>distinct(t,15,15);
export const column=n=>Math.floor(n/10);
export const LINES=range(3).map(i=>range(5,5*i));
export const positions=range(15).map(i=>({row:Math.floor(i/5),col:i%5}));
export function quote(tickets,draws,price){
  check(within(tickets,1,100)&&within(draws,1,1000),'Проверьте количество билетов и тиражей.');
  if(price==null)return {one:null,cost:null};
  check(Number.isFinite(price)&&price>0&&Number.isSafeInteger(Math.round(price*100)*tickets*draws),'Проверьте стоимость билета.');
  const cents=Math.round(price*100)*tickets;
  return {one:cents/100,cost:cents*draws/100};
}
// P(все k отмеченных чисел есть в первых m ходах).
function cover(m,k){
  if(m<k)return 0;
  let p=1;
  for(let i=0;i<k;i++)p*=(m-i)/(45-i);
  return p;
}
export const standardTicket=t=>validTicket(t)&&t.every((v,i)=>column(v)===i%5);
// Три непересекающиеся строки по пять чисел. Включения и исключения
// учитывают билеты, в которых закрылись одновременно несколько строк.
const chances=range(46).map(m=>{
  const one=cover(m,5),two=cover(m,10),ticket=cover(m,15);
  return Object.freeze({row:m>=43?1:3*one-3*two+ticket,pair:m>=44?1:3*two-2*ticket,ticket});
});
export function probabilities(m){
  check(within(m,0,45),'Укажите ход от 0 до 45.');
  return chances[m];
}
export const lineProbability=m=>probabilities(m).row;
export const pairProbability=m=>probabilities(m).pair;
export const ticketProbability=m=>probabilities(m).ticket;
function validate(d,prev){
  check(Number.isSafeInteger(d?.id)&&d.id>prev&&distinct(d.numbers,1,45),'Проверьте номера тиражей и порядок выпавших чисел.');
  const k=d.numbers.length;
  check(d.notPlayed==null||distinct(d.notPlayed,45-k,45-k)&&new Set([...d.numbers,...d.notPlayed]).size===45,'Остаток не дополняет розыгрыш до 45.');
  const ends=d.rounds;
  check(ends==null||Array.isArray(ends)&&ends.length>=3&&ends.at(-1)===k&&
    Array.from(ends).every((m,i)=>within(m,i?ends[i-1]:1,k)),'Проверьте границы туров.');
  check(d.price==null||Number.isFinite(d.price)&&d.price>0,'Проверьте цену билета.');
}
function orderOf(d){
  const pos=new Uint8Array(46);
  d.numbers.forEach((v,i)=>{pos[v]=i+1;});
  return pos;
}
function evaluate(d,ticket,pos){
  let matched=0;
  const lines=LINES.map(indices=>{
    let last=0;
    for(const i of indices){
      const m=pos[ticket[i]];
      if(m)matched++;
      last=Math.max(last,m||46);
    }
    return last;
  });
  const sorted=lines.slice().sort((a,b)=>a-b);
  const known=v=>v>45?null:v;
  const [lineMove,pairMove,ticketMove]=sorted.map(known);
  const rounds=d.rounds;
  // Граница тура сама по себе не подтверждает выигрыш. В отдельных тиражах
  // правила и график могли отличаться, проверяется только совпадение ходов.
  const ticketRound=rounds?rounds.findIndex((m,i)=>i>=2&&m!==rounds[i-1]&&m===ticketMove)+1:null;
  return {matched,lineMoves:lines.map(known),lineMove,pairMove,ticketMove,
    lineMatch:rounds?lineMove===rounds[0]:null,pairMatch:rounds?pairMove===rounds[1]&&rounds[1]>rounds[0]:null,
    ticketRound,special:ticketMove!==null&&ticketMove<=20};
}
export function outcome(draw,ticket){
  validate(draw,0);
  check(validTicket(ticket),'Нужны 15 разных чисел от 1 до 45.');
  return evaluate(draw,ticket,orderOf(draw));
}
function ledger(){
  return {tested:0,hits:0,lines:0,pairs:0,lineMatches:0,pairMatches:0,ticketMatches:0,unknownRounds:0,
    special:0,expected:0,cost:0,matched:Array(16).fill(0),
    lineTotal:0,pairTotal:0,ticketTotal:0,rows:Array(3).fill(0)};
}
function add(r,d,s){
  r.tested++;r.matched[s.matched]++;
  r.expected+=ticketProbability(d.numbers.length);
  if(d.price==null)r.cost=null;
  else if(r.cost!==null)r.cost+=Math.round(d.price*100);
  if(s.lineMove){r.lines++;r.lineTotal+=s.lineMove;}
  if(s.pairMove){r.pairs++;r.pairTotal+=s.pairMove;}
  if(s.ticketMove){r.hits++;r.ticketTotal+=s.ticketMove;}
  s.lineMoves.forEach((m,i)=>{if(m)r.rows[i]++;});
  if(!d.rounds)r.unknownRounds++;
  if(s.lineMatch)r.lineMatches++;
  if(s.pairMatch)r.pairMatches++;
  if(s.ticketRound)r.ticketMatches++;
  if(s.special)r.special++;
}
function finish(r){
  return {...r,cost:r.cost===null?null:r.cost/100,rate:r.tested?r.hits/r.tested:null,
    meanLine:r.lines?r.lineTotal/r.lines:null,meanPair:r.pairs?r.pairTotal/r.pairs:null,meanTicket:r.hits?r.ticketTotal/r.hits:null,
    won:null,net:null};
}
export function historical(draws,ticket){
  check(validTicket(ticket),'Проверьте заполнение билета.');
  const r=ledger();
  let prev=0;
  for(const d of draws){validate(d,prev);prev=d.id;add(r,d,evaluate(d,ticket,orderOf(d)));}
  return finish(r);
}
export function analyze(draws){
  const numbers=range(45,1).map(value=>({value,hits:0,lastId:null,record:null,current:0,currentCensored:true,sumMove:0,early:0,
    gapCount:0,gapSum:0}));
  const lengths=new Map();
  let prev=0,streak=0,missing=0,absent=0,movesTotal=0,expected=0;
  for(const d of draws){
    validate(d,prev);
    if(prev&&d.id>prev+1){missing+=d.id-prev-1;streak=0;}
    streak++;prev=d.id;
    const k=d.numbers.length;
    movesTotal+=k;
    lengths.set(k,(lengths.get(k)||0)+1);
    expected+=ticketProbability(k);
    if(!d.rounds)absent++;
    for(let i=0;i<k;i++){
      const n=numbers[d.numbers[i]-1];
      if(n.lastId!==null&&n.lastId>=d.id-streak+1){
        const gap=d.id-n.lastId-1;
        n.record=Math.max(n.record??0,gap);
        n.gapCount++;n.gapSum+=gap;
      }
      n.hits++;n.sumMove+=i+1;n.lastId=d.id;
      if(i<15)n.early++;
    }
  }
  for(const n of numbers){
    n.currentCensored=n.lastId===null||n.lastId<prev-streak+1;
    n.current=n.currentCensored?streak:prev-n.lastId;
    n.rate=draws.length?n.hits/draws.length:null;
    n.average=n.hits?n.sumMove/n.hits:null;
    n.meanGap=n.gapCount?n.gapSum/n.gapCount:null;
  }
  const count=draws.length;
  return {count,firstId:draws[0]?.id??null,lastId:prev||null,missing,absent,numbers,
    meanMoves:count?movesTotal/count:null,meanTicket:count?expected/count:null,
    lengths:[...lengths].sort((a,b)=>a[0]-b[0]).map(([value,hits])=>({value,hits}))};
}

const columns=range(5).map(i=>range(45,1).filter(v=>column(v)===i));
function compose(groups){
  return positions.map(({row,col})=>groups[col][row]);
}
export function sampleTicket(){
  return compose(columns.map(list=>{
    const col=list.slice();
    for(let i=col.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[col[i],col[j]]=[col[j],col[i]];}
    return col;
  }));
}
function ranker(window){
  const count=new Uint16Array(46),prev=new Int32Array(46).fill(-1);
  function adjust(d,i,sign){
    for(const n of d.numbers){count[n]+=sign;if(sign>0)prev[n]=i;}
  }
  function rank(end){
    const gap=v=>Math.min(window,end-prev[v]);
    const field=compare=>compose(columns.map(c=>c.slice().sort((a,b)=>compare(a,b)||a-b)));
    return {frequent:field((a,b)=>count[b]-count[a]),rare:field((a,b)=>count[a]-count[b]),
      overdue:field((a,b)=>gap(b)-gap(a))};
  }
  return {adjust,rank};
}
function targets(draws,window){
  check(within(window,1,10000),'Укажите от 1 до 10 000 тиражей для анализа.');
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
  check(Number.isSafeInteger(limit)&&limit>=0,'Проверьте ограничение истории.');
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
