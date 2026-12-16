// «Большое Спортлото» • 5 из 50 и 2 из 10. Условия тиража № 3556.
// https://www.stoloto.ru/5x2/rules • https://www.lotonews.ru/draws/archive/5x2/3556
function choose(n,k) {
  if (k<0 || k>n) return 0;
  let c=1;
  for (let i=1;i<=k;i++) c=c*(n-i+1)/i;
  return c;
}
export const PRICE=30, CATEGORIES=14;
const A=choose(50,5), B=choose(10,2);
export const TOTAL=A*B, JACKPOT_P=1/TOTAL;
// В первых 13 позициях категории совпадают. 0+2 не входит ни в одну таблицу.
export const LABELS=Object.freeze(['5+2','5+1','5+0','4+2','4+1','4+0','3+2','2+2','3+1','3+0','1+2','2+1','2+0','1+1','1+0','0+2','0+1','0+0']);
const group=(a,b)=>LABELS.indexOf(a+'+'+b);
const counts=(size,n)=>Array.from({length:n+1},(_,k)=>choose(n,k)*choose(size-n,n-k));
const firstWays=counts(50,5),secondWays=counts(10,2);
export const HIT_WAYS=Object.freeze(LABELS.map(pair=>firstWays[+pair[0]]*secondWays[+pair[2]]));
const sum=a=>a.reduce((x,y)=>x+y,0);
const tables=[13,14,15];
const prizeWays=Object.fromEntries(tables.map(k=>[k,sum(HIT_WAYS.slice(0,k))]));
export const PRIZE_13=prizeWays[13]/TOTAL,PRIZE_P=prizeWays[14]/TOTAL,PRIZE_15=prizeWays[15]/TOTAL;

function sumWays(size,n) {
  const max=n*(2*size-n+1)/2;
  const dp=Array.from({length:n+1},()=>new Uint32Array(max+1));
  dp[0][0]=1;
  for(let i=1;i<=size;i++)for(let k=Math.min(n,i);k>0;k--)
    for(let s=max;s>=i;s--)dp[k][s]+=dp[k-1][s-i];
  return Array.from(dp[n].subarray(n*(n+1)/2));
}
export const SUM_WAYS=Object.freeze(sumWays(50,5));
export const SECOND_SUM_WAYS=Object.freeze(sumWays(10,2));
const combined=Array(SUM_WAYS.length+SECOND_SUM_WAYS.length-1).fill(0);
SUM_WAYS.forEach((v,i)=>SECOND_SUM_WAYS.forEach((w,j)=>combined[i+j]+=v*w));
const odd=(size,n)=>Array.from({length:n+1},(_,k)=>choose(size/2,k)*choose(size/2,n-k));
const firstOdd=odd(50,5),secondOdd=odd(10,2);
const evenA=sum(firstOdd.filter((_,k)=>k%2===0)),evenB=secondOdd[0]+secondOdd[2];

function positiveInt(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(name + ' должно быть положительным целым числом.');
}
function field(nums,second=false) {
  const n=second?2:5,max=second?10:50;
  if(!Array.isArray(nums)||nums.length!==n)throw new TypeError(second?'Во втором поле нужны два числа.':'В первом поле нужны пять чисел.');
  for(let i=0;i<n;i++){
    const v=nums[i];
    if(!Number.isInteger(v)||v<1||v>max)throw new RangeError('Допустимы целые числа от 1 до '+max+'.');
    if(nums.indexOf(v)!==i)throw new RangeError('Числа внутри одного поля не должны повторяться.');
  }
  return nums;
}
function common(a,b){let hits=0;for(const value of a)if(b.includes(value))hits++;return hits;}
function checkDraw(row,prev){
  if(!row||!Number.isSafeInteger(row.id)||row.id<=prev)throw new RangeError('Номера тиражей должны быть положительными и строго возрастать.');
}
export function normalize(ticket) {
  field(ticket?.numbers);field(ticket.second,true);
  return {numbers:ticket.numbers.slice().sort((a,b)=>a-b),second:ticket.second.slice().sort((a,b)=>a-b)};
}

export function categoryCount(row){
  const n=Array.isArray(row?.payouts)?row.payouts.length:0;
  return tables.includes(n)?n:null;
}
export function isPrize(index,row) {
  if(!Number.isInteger(index)||index<0||index>=LABELS.length)throw new RangeError('Неизвестный результат.');
  if(index<13)return true;
  if(index>=15)return false;
  const n=categoryCount(row);
  return n===null?null:index<n;
}
function cents(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  const n = Math.round(value * 100);
  return n > 0 && Number.isSafeInteger(n) && Math.abs(value * 100 - n) < 1e-6 ? n : null;
}

export function drawPayout(index,row) {
  if(isPrize(index,row)===false)return 0;
  if(!categoryCount(row))return null;
  const value=cents(row.payouts[index]);
  return value===null?null:value/100;
}

function totals() {
  return {cost:0,won:0,missingPrices:0,missingPayouts:0,unknownCategories:0,hits:0,jackpots:0,
    expectedWays:0,unknownTables:0,tested:0,firstTotal:0,secondTotal:0,distribution:Array(LABELS.length).fill(0)};
}
function accrue(t,row,a,b) {
  const index=group(a,b);
  t.tested++;t.firstTotal+=a;t.secondTotal+=b;
  t.distribution[index]++;
  const categories=categoryCount(row);
  if(categories===null)t.unknownTables++;
  else t.expectedWays+=prizeWays[categories];
  const price=cents(row.price);
  if(price===null)t.missingPrices++;else t.cost+=price;
  const prize=isPrize(index,row);
  if(prize===false)return;
  if(prize===null)t.unknownCategories++;else t.hits++;
  if(index===0)t.jackpots++;
  const amount=drawPayout(index,row);
  if(amount===null)t.missingPayouts++;else t.won+=Math.round(amount*100);
}
function settlement(t) {
  const {cost,won,missingPrices,missingPayouts,unknownCategories,hits,jackpots}=t;
  if(!Number.isSafeInteger(cost)||!Number.isSafeInteger(won))throw new RangeError('Превышена точность денежного расчёта.');
  return {cost:missingPrices?null:cost/100,knownCost:cost/100,won:missingPayouts?null:won/100,
    knownWon:won/100,net:missingPrices||missingPayouts?null:(won-cost)/100,
    missingPrices,missingPayouts,unknownCategories,hits,jackpots};
}
function score(t) {
  const money=settlement(t);
  const tested=t.tested;
  const expected=t.unknownTables?null:t.expectedWays/TOTAL;
  return {...money,payout:money.won,distribution:t.distribution,tested,
    rate:tested&&!t.unknownCategories?t.hits/tested:null,expected,expectedRate:tested&&expected!==null?expected/tested:null,
    average:tested?(t.firstTotal+t.secondTotal)/tested:null,averageFirst:tested?t.firstTotal/tested:null,
    averageSecond:tested?t.secondTotal/tested:null,roi:money.cost&&money.net!==null?money.net/money.cost:null};
}
export function historical(draws,ticket) {
  const a=field(ticket?.numbers),b=field(ticket.second,true);
  const t=totals();
  let prev=0;
  for(const row of draws) {
    checkDraw(row,prev);
    accrue(t,row,common(a,field(row.numbers)),common(b,field(row.second,true)));
    prev=row.id;
  }
  return settlement(t);
}

function event(key, label, value, ways) {
  return { key, label, value, ways, hits: 0, lastId: null, closed: 0, gapTotal: 0, record: null };
}

function hit(item, id, start) {
  if (item.lastId !== null && item.lastId >= start) {
    const gap = id - item.lastId - 1;
    item.closed++;
    item.gapTotal += gap;
    if (item.record === null || item.record < gap) item.record = gap;
  }
  item.lastId = id;
  item.hits++;
}

function finish(items, observations, start, end, horizon) {
  for (const item of items) {
    item.observations = observations;
    item.p = item.ways / TOTAL;
    item.chance = horizon === 1 ? item.p : -Math.expm1(horizon * Math.log1p(-item.p));
    item.frequency = observations ? item.hits / observations : null;
    item.average = item.closed ? item.gapTotal / item.closed : null;
    delete item.gapTotal;
    const tail = observations > 0 && start <= end;
    item.currentCensored = tail && (item.lastId === null || item.lastId < start);
    item.current = !tail ? null : item.currentCensored ? end - start + 1 : end - item.lastId;
  }
}


function fieldEvents(which) {
  const first=which===1, key=first?'number_':'second_';
  const prefix='Поле '+which+' · ',other=first?B:A,min=first?15:3;
  return {
    numbers:Array.from({length:first?50:10},(_,i)=>event(key+(i+1),prefix+'число '+(i+1),i+1,TOTAL/(first?10:5))),
    odd:(first?firstOdd:secondOdd).map((w,k)=>event('odd'+which+'_'+k,prefix+'нечётных '+k,k,w*other)),
    sums:(first?SUM_WAYS:SECOND_SUM_WAYS).map((w,i)=>event('sum'+which+'_'+(i+min),prefix+'сумма '+(min+i),min+i,w*other)),
    repeats:(first?firstWays:secondWays).map((w,k)=>event('repeat'+which+'_'+k,prefix+'повторилось '+k,k,w*other)),
  };
}
function register(f,nums,id,start) {
  let total=0,odd=0;
  for(const n of nums){total+=n;odd+=n%2;hit(f.numbers[n-1],id,start);}
  hit(f.sums[total-f.sums[0].value],id,start);
  hit(f.odd[odd],id,start);
  return total;
}
export function analyze(draws,{horizon=5,ticket=null}={}) {
  const categories=CATEGORIES;
  positiveInt(horizon,'Число тиражей');
  const first=fieldEvents(1),second=fieldEvents(2);
  // При фиксированной второй паре считаем её пересечение с произвольной пятёркой.
  const overlap=[0,1,2].map(k=>event('overlap_'+k,'Общих чисел в полях '+k,k,choose(2,k)*choose(48,5-k)*B));
  const allSums=combined.map((w,i)=>event('both_'+(i+18),'Сумма двух полей '+(i+18),i+18,w));
  const parity={};
  ['Чётная и чётная','Чётная и нечётная','Нечётная и чётная','Нечётная и нечётная'].forEach((label,i)=>{
    const a=i&2?A-evenA:evenA,b=i&1?B-evenB:evenB;
    parity[i]=event('parity_'+i,label,i,a*b);
  });
  const saved=ticket===null?null:{...normalize(ticket),
    distribution:HIT_WAYS.map((w,k)=>event('group_'+k,LABELS[k],k,w)),
    prize:event('prize','Приз по текущим категориям','prize',prizeWays[categories]),
    jackpot:event('jackpot','Суперприз 5+2','jackpot',1)};
  const ledger=totals();
  let prev=0,start=0,lastA=0,lastB=0,gaps=0,missing=0,transitions=0;
  for(const row of draws) {
    checkDraw(row,prev);
    const id=row.id,a=field(row.numbers),b=field(row.second,true);
    if(!prev||id!==prev+1) {
      start=id;
      if(prev){gaps++;missing+=id-prev-1;}
    } else {
      hit(first.repeats[common(a,lastA)],id,start+1);
      hit(second.repeats[common(b,lastB)],id,start+1);
      transitions++;
    }
    const s1=register(first,a,id,start),s2=register(second,b,id,start);
    hit(overlap[common(a,b)],id,start);
    hit(allSums[s1+s2-18],id,start);
    hit(parity[2*(s1%2)+s2%2],id,start);
    if(saved) {
      const m=common(saved.numbers,a),n=common(saved.second,b),i=group(m,n);
      accrue(ledger,row,m,n);
      hit(saved.distribution[i],id,start);
      if(i<categories)hit(saved.prize,id,start);
      if(!i)hit(saved.jackpot,id,start);
    }
    lastA=a;lastB=b;prev=id;
  }
  for(const field of [first,second]) {
    finish([...field.numbers,...field.odd,...field.sums],draws.length,start,prev,horizon);
    finish(field.repeats,transitions,start+1,prev,horizon);
  }
  finish([...overlap,...allSums,...Object.values(parity)],draws.length,start,prev,horizon);
  if(saved) {
    finish([...saved.distribution,saved.prize,saved.jackpot],draws.length,start,prev,horizon);
    saved.score=score(ledger);
  }
  return {count:draws.length,firstId:draws[0]?.id??null,lastId:prev||null,gaps,missing,transitions,
    numbers:first.numbers,second:second.numbers,sums:first.sums,secondSums:second.sums,allSums,odd:first.odd,
    secondOdd:second.odd,repeats:first.repeats,secondRepeats:second.repeats,overlap,parity,saved};
}

// В каждом поле частота и пауза ограничены одним окном. При равенстве берём
// меньший номер. Одинаковое правило действует в журнале и при проверке на архиве.
const fieldNames=['numbers','second'];
const methods=['frequent','rare','overdue'];
function counters(second) {
  return {take:second?2:5,counts:new Int32Array(second?10:50),last:new Int32Array(second?10:50).fill(-1),pauses:new Int32Array(second?10:50)};
}
function update(counter,nums,pos) {
  for(const n of nums) {
    if(pos===null)counter.counts[n-1]--;
    else {counter.counts[n-1]++;counter.last[n-1]=pos;}
  }
}
function rank(c,end,window) {
  const values=Array.from({length:c.counts.length},(_,i)=>i);
  for(let i=0;i<values.length;i++)c.pauses[i]=Math.min(window,end-c.last[i]);
  function pick(scores,factor) {
    values.sort((a,b)=>factor*(scores[a]-scores[b])||a-b);
    return values.slice(0,c.take).sort((a,b)=>a-b).map(i=>i+1);
  }
  return {frequent:pick(c.counts,-1),rare:pick(c.counts,1),overdue:pick(c.pauses,-1)};
}
export function forecast(draws,window=50) {
  positiveInt(window,'Окно');
  let available=0,prev=0;
  for(const row of draws){
    checkDraw(row,prev);field(row.numbers);field(row.second,true);
    available=row.id===prev+1?available+1:1;
    prev=row.id;
  }
  const ready=available>=window,span=Math.min(available,window);
  const result={ready,available,window,frequent:ready?{}:null,rare:ready?{}:null,overdue:ready?{}:null};
  for(const name of fieldNames) {
    const counter=counters(name==='second');
    for(let i=0;i<span;i++)update(counter,draws[draws.length-span+i][name],i);
    const pred=rank(counter,span-1,span);
    if(ready)for(const m of methods)result[m][name]=pred[m];
    result[name==='numbers'?'counts':'secondCounts']=Array.from(counter.counts);
    result[name==='numbers'?'pauses':'secondPauses']=Array.from(counter.pauses);
  }
  return result;
}

export function backtest(draws,{window=50,limit=5000,ticket=null}={}) {
  positiveInt(window,'Окно');
  if(!Number.isSafeInteger(limit)||limit<0)throw new RangeError('Лимит должен быть целым числом от 0.');
  const saved=ticket===null?null:normalize(ticket);

  let prev=0,eligible=0;
  for(let i=0;i<draws.length;i++){
    const row=draws[i];checkDraw(row,prev);prev=row.id;
    field(row.numbers);field(row.second,true);
    if(i>=window&&prev-draws[i-window].id===window)eligible++;
  }
  const tested=limit?Math.min(limit,eligible):eligible;
  const results={frequent:totals(),rare:totals(),overdue:totals(),saved:saved?totals():null};
  let skip=eligible-tested,last=-1,firstId=null,lastId=null,fields;
  for(let i=window;i<draws.length;i++) {
    const row=draws[i];
    if(row.id-draws[i-window].id!==window)continue;
    if(skip){skip--;continue;}
    if(last!==i-1){
      fields=[counters(false),counters(true)];
      for(let j=i-window;j<i;j++){
        update(fields[0],draws[j].numbers,j);update(fields[1],draws[j].second,j);
      }
    } else {
      update(fields[0],draws[i-window-1].numbers,null);update(fields[1],draws[i-window-1].second,null);
      update(fields[0],draws[i-1].numbers,i-1);update(fields[1],draws[i-1].second,i-1);
    }
    const p=rank(fields[0],i-1,window),q=rank(fields[1],i-1,window);
    for(const method of methods)accrue(results[method],row,common(row.numbers,p[method]),common(row.second,q[method]));
    if(saved)accrue(results.saved,row,common(row.numbers,saved.numbers),common(row.second,saved.second));
    last=i;firstId??=row.id;lastId=row.id;
  }
  return {window,limit,eligible,tested,firstId,lastId,frequent:score(results.frequent),
    rare:score(results.rare),overdue:score(results.overdue),saved:saved?score(results.saved):null};
}

export function matches(ticket,draw) {
  const first=common(field(ticket?.numbers),field(draw?.numbers));
  const second=common(field(ticket.second,true),field(draw.second,true));
  const index=group(first,second);
  return {first,second,index,label:LABELS[index],category:LABELS[index],prize:index<CATEGORIES,jackpot:index===0};
}
export function systemTicket(main,second,categoryTotal=CATEGORIES) {
  if(!Number.isInteger(main)||main<5||main>50||!Number.isInteger(second)||second<2||second>10||!tables.includes(categoryTotal))
    throw new RangeError('Нужно от 5 до 50 чисел в первом поле, от 2 до 10 во втором и действующая таблица выплат.');
  const lines=choose(main,5)*choose(second,2);
  // Для всех трёх схем приз сохраняется при добавлении совпадений.
  let ways=0;
  for(let a=0;a<=5;a++)for(let b=0;b<=2;b++){
    if(group(a,b)<categoryTotal)ways+=choose(main,a)*choose(50-main,5-a)*choose(second,b)*choose(10-second,2-b);
  }
  return {lines,cost:lines*PRICE,prize:ways/TOTAL,jackpot:lines/TOTAL};
}
