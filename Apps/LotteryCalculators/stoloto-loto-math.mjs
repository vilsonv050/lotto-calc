// Два готовых поля по 15 чисел, каждое из трёх горизонтальных строк.
// https://www.stoloto.ru/ruslotto/rules · https://www.stoloto.ru/gzhl/rules
export const METHODS=['frequent','rare','overdue'];
const range=(n,start=0)=>Array.from({length:n},(_,i)=>i+start);
const within=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
function check(value,message){if(!value)throw new RangeError(message);}
function distinct(xs,min,max){
  return Array.isArray(xs)&&within(xs.length,min,max)&&Array.from(xs).every(v=>within(v,1,90))&&new Set(xs).size===xs.length;
}
export const validTicket=t=>distinct(t,30,30);
export const column=n=>Math.min(8,Math.floor(n/10));
export const LINES=range(6).map(i=>range(5,5*i));
export const positions=range(30).map(i=>({row:Math.floor(i/5),col:i%5}));
export function quote(tickets,draws,price){
  check(within(tickets,1,1000)&&within(draws,1,1000),'Проверьте количество билетов и тиражей.');
  if(price==null)return {one:null,cost:null};
  check(Number.isFinite(price)&&price>0&&Number.isSafeInteger(Math.round(price*100)*tickets*draws),'Проверьте стоимость билета.');
  const cents=Math.round(price*100)*tickets;
  return {one:cents/100,cost:cents*draws/100};
}
// P(все k отмеченных чисел есть в первых m ходах).
function cover(m,k){
  if(m<k)return 0;
  let p=1;
  for(let i=0;i<k;i++)p*=(m-i)/(90-i);
  return p;
}
// Строки не пересекаются. Включения-исключения по шести строкам, для двух
// и более строк коэффициент порядка j имеет модуль C(6,j) * (j-1).
const chances=range(91).map(m=>{
  let row=0,pair=0;
  for(const [j,c] of [0,6,15,20,15,6,1].entries()){
    if(!j)continue;
    const term=(j%2?1:-1)*c*cover(m,5*j);
    row+=term;pair-=(j-1)*term;
  }
  const ticket=cover(m,30);
  return Object.freeze({row:m>=85?1:row,pair:m>=86?1:pair,field:m>=89?1:2*cover(m,15)-ticket,ticket});
});
export function probabilities(m){
  check(within(m,0,90),'Укажите ход от 0 до 90.');
  return chances[m];
}
export const lineProbability=m=>probabilities(m).row;
export const fieldProbability=m=>probabilities(m).field;
export const ticketProbability=m=>probabilities(m).ticket;
function validate(d,prev){
  check(Number.isSafeInteger(d?.id)&&d.id>prev&&distinct(d.numbers,1,90),'Проверьте номера тиражей и порядок выпавших чисел.');
  const k=d.numbers.length;
  check(d.notPlayed==null||distinct(d.notPlayed,90-k,90-k)&&new Set([...d.numbers,...d.notPlayed]).size===90,'Остаток не дополняет розыгрыш до 90.');
  const ends=d.rounds;
  check(ends==null||Array.isArray(ends)&&ends.length>=3&&ends.at(-1)===k&&
    Array.from(ends).every((m,i)=>within(m,i?ends[i-1]:1,k)),'Проверьте границы туров.');
  check(d.price==null||Number.isFinite(d.price)&&d.price>0,'Проверьте цену билета.');
}
function orderOf(d){
  const pos=new Uint8Array(91);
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
      last=Math.max(last,m||91);
    }
    return last;
  });
  const fields=[Math.max(...lines.slice(0,3)),Math.max(...lines.slice(3))];
  const sorted=lines.slice().sort((a,b)=>a-b);
  const known=v=>v>90?null:v;
  const lineMove=known(sorted[0]),pairMove=known(sorted[1]),fieldMove=known(Math.min(...fields)),ticketMove=known(Math.max(...fields));
  const rounds=d.rounds;
  // Повторная граница — тур без новых ходов. Сопоставляем только фактический ход.
  const ticketRound=rounds?rounds.findIndex((m,i)=>i>=2&&m!==rounds[i-1]&&m===ticketMove)+1:null;
  return {matched,lineMoves:lines.map(known),fieldMoves:fields.map(known),lineMove,pairMove,fieldMove,ticketMove,
    lineMatch:rounds?lineMove===rounds[0]:null,fieldMatch:rounds?fieldMove===rounds[1]&&rounds[1]>rounds[0]:null,
    ticketRound,russian:fieldMove===15,home:pairMove===10};
}
export function outcome(draw,ticket){
  validate(draw,0);
  check(validTicket(ticket),'Нужны 30 разных чисел от 1 до 90.');
  return evaluate(draw,ticket,orderOf(draw));
}
function ledger(){
  return {tested:0,hits:0,lines:0,fields:0,lineMatches:0,fieldMatches:0,ticketMatches:0,unknownRounds:0,
    russian:0,home:0,expected:0,cost:0,matched:Array(31).fill(0),
    lineTotal:0,fieldTotal:0,ticketTotal:0,rows:Array(6).fill(0),halves:[0,0]};
}
function add(r,d,s){
  r.tested++;r.matched[s.matched]++;
  r.expected+=ticketProbability(d.numbers.length);
  if(d.price==null)r.cost=null;
  else if(r.cost!==null)r.cost+=Math.round(d.price*100);
  if(s.lineMove){r.lines++;r.lineTotal+=s.lineMove;}
  if(s.fieldMove){r.fields++;r.fieldTotal+=s.fieldMove;}
  if(s.ticketMove){r.hits++;r.ticketTotal+=s.ticketMove;}
  s.lineMoves.forEach((m,i)=>{if(m)r.rows[i]++;});
  s.fieldMoves.forEach((m,i)=>{if(m)r.halves[i]++;});
  if(!d.rounds)r.unknownRounds++;
  if(s.lineMatch)r.lineMatches++;
  if(s.fieldMatch)r.fieldMatches++;
  if(s.ticketRound)r.ticketMatches++;
  if(s.russian)r.russian++;
  if(s.home)r.home++;
}
function finish(r){
  return {...r,cost:r.cost===null?null:r.cost/100,rate:r.tested?r.hits/r.tested:null,
    meanLine:r.lines?r.lineTotal/r.lines:null,meanField:r.fields?r.fieldTotal/r.fields:null,meanTicket:r.hits?r.ticketTotal/r.hits:null,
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
  const numbers=range(90,1).map(value=>({value,hits:0,lastId:null,record:null,current:0,currentCensored:true,sumMove:0,early:0,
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

// Два поля на девяти столбцах. В каждой строке пять чисел, используются
// все столбцы на каждом поле, а числа двух полей не повторяются.
const columns=range(9).map(i=>range(90,1).filter(v=>column(v)===i));
const layout=[[0,2,4,6,8],[1,3,5,7,8],[0,1,3,5,7],[0,1,3,5,7],[0,2,4,6,8],[1,2,4,6,8]].flat();
function compose(groups){
  const offsets=new Uint8Array(9);
  return layout.map(c=>groups[c][offsets[c]++]);
}
export function sampleTicket(){
  return compose(columns.map(list=>{
    const col=list.slice();
    for(let i=col.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[col[i],col[j]]=[col[j],col[i]];}
    return col;
  }));
}
function ranker(window){
  const count=new Uint16Array(91),prev=new Int32Array(91).fill(-1);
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
