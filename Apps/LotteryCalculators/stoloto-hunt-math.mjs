// Для каждой игры две независимые выборки без повторов внутри поля.
// В «Охоте» категории симметричны. В «Вызове» архив хранит оба порядка отдельно.
function choose(n,k) {
  if (k<0 || k>n) return 0;
  let c=1;
  for (let i=1;i<=k;i++) c=c*(n-i+1)/i;
  return c;
}
function positiveInt(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(name + ' должно быть положительным целым числом.');
}

function count(bits) {
  bits-=(bits>>>1)&0x55555555;
  bits=(bits&0x33333333)+((bits>>>2)&0x33333333);
  return (((bits+(bits>>>4))&0x0f0f0f0f)*0x01010101)>>>24;
}
function checkDraw(row,prev){
  if(!row||!Number.isSafeInteger(row.id)||row.id<=prev)throw new RangeError('Номера тиражей должны быть положительными и строго возрастать.');
}
function cents(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  const n = Math.round(value * 100);
  return n > 0 && Number.isSafeInteger(n) && Math.abs(value * 100 - n) < 1e-6 ? n : null;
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


export function createHunt({pool:N,size:K,price:PRICE,tariff,multipliers}) {
  const challenge=K===2;
  const FIELD=choose(N,K),TOTAL=FIELD*FIELD,JACKPOT_P=1/TOTAL;
  const MULTIPLIERS=Object.freeze(multipliers);
  const LABELS=Object.freeze(challenge?['2+2','1+2','2+1','0+2','2+0','1+1','1+0','0+1','0+0']:
    ['4+4','4+3','4+2','4+1','4+0','3+3','3+2','3+1','3+0','2+2','2+1','2+0','1+1','1+0','0+0']);
  const CATEGORIES=tariff.length;
  const PAYOUTS=Object.freeze(LABELS.map((_,i)=>i<CATEGORIES?tariff[i]:0));
  const indices=Array.from({length:K+1},(_,a)=>Array.from({length:K+1},(_,b)=>
    LABELS.indexOf(challenge?a+'+'+b:Math.max(a,b)+'+'+Math.min(a,b))));
  const group=(a,b)=>indices[a][b];
  const FIELD_WAYS=Object.freeze(Array.from({length:K+1},(_,k)=>choose(K,k)*choose(N-K,K-k)));
  const HIT_WAYS=Object.freeze(LABELS.map(label=>{
    const [a,b]=label.split('+').map(Number);
    return FIELD_WAYS[a]*FIELD_WAYS[b]*(challenge||a===b?1:2);
  }));
  const prizeWays=HIT_WAYS.slice(0,CATEGORIES).reduce((a,b)=>a+b,0);
  const PRIZE_P=prizeWays/TOTAL;
  const SUM_MIN=K*(K+1)/2,SUM_MAX=K*(2*N-K+1)/2;
  const dp=Array.from({length:K+1},()=>new Uint32Array(SUM_MAX+1));
  dp[0][0]=1;
  for(let n=1;n<=N;n++)for(let k=Math.min(n,K);k>0;k--)for(let s=SUM_MAX;s>=n;s--)dp[k][s]+=dp[k-1][s-n];
  const SUM_WAYS=Object.freeze(Array.from(dp[K].subarray(SUM_MIN)));
  const combined=Array(SUM_WAYS.length*2-1).fill(0);
  SUM_WAYS.forEach((v,i)=>SUM_WAYS.forEach((w,j)=>{combined[i+j]+=v*w;}));
  const oddWays=FIELD_WAYS.map((_,k)=>choose(N/2,k)*choose(N/2,K-k));
  const evenField=oddWays.reduce((a,w,k)=>a+(k%2?0:w),0);
  function mask(nums) {
    if(!Array.isArray(nums)||nums.length!==K)throw new TypeError('В каждом поле должно быть '+K+' числа.');
    let bits=0;
    for(const n of nums) {
      if(!Number.isInteger(n)||n<1||n>N)throw new RangeError('Допустимы целые числа от 1 до '+N+'.');
      const bit=1<<(n-1);
      if(bits&bit)throw new RangeError('Числа внутри одного поля не должны повторяться.');
      bits|=bit;
    }
    return bits;
  }
  function normalize(ticket) {
    mask(ticket?.numbers);mask(ticket.second);
    return {numbers:ticket.numbers.slice().sort((a,b)=>a-b),second:ticket.second.slice().sort((a,b)=>a-b)};
  }
  function categoryCount(row){
    return Array.isArray(row?.payouts)&&row.payouts.length===CATEGORIES?CATEGORIES:null;
  }
  function isPrize(index){return Number.isInteger(index)&&index>=0&&index<CATEGORIES;}
  function drawPayout(index,row) {
    if(!isPrize(index))return 0;
    if(categoryCount(row)===null)return null;
    const value=cents(row.payouts[index]);
    return value===null?null:value/100;
  }
  function matches(ticket,draw) {
    const first=count(mask(ticket?.numbers)&mask(draw?.numbers));
    const second=count(mask(ticket.second)&mask(draw.second));
    const index=group(first,second);
    return {first,second,index,label:first+'+'+second,category:LABELS[index],prize:isPrize(index),jackpot:index===0};
  }

  // Множитель покупает несколько одинаковых линий. Он не меняет вероятность.
  // Делимый суперприз в модель не подставляется и не умножается.
  function validFactor(factor) {
    if(!MULTIPLIERS.includes(factor))throw new RangeError('Недопустимый множитель для этой игры.');
  }
  function model(distribution,factor=1) {
    validFactor(factor);
    if(!Array.isArray(distribution)||distribution.length!==LABELS.length)throw new TypeError('Неверное количество категорий.');
    let tested=0,hits=0,fixedPayout=0,totalMatches=0;
    for(let i=0;i<distribution.length;i++) {
      const n=distribution[i];
      if(!Number.isSafeInteger(n)||n<0)throw new RangeError('Нужны целые неотрицательные счётчики.');
      tested+=n;totalMatches+=n*(Number(LABELS[i][0])+Number(LABELS[i][2]));
      if(isPrize(i))hits+=n;
      if(i)fixedPayout+=n*PAYOUTS[i]*factor;
    }
    const cost=tested*PRICE*factor;
    if(!Number.isSafeInteger(cost)||!Number.isSafeInteger(fixedPayout))throw new RangeError('Превышена точность денежного расчёта.');
    const jackpots=distribution[0],payout=jackpots?null:fixedPayout,net=payout===null?null:payout-cost;
    return {tested,distribution:distribution.slice(),hits,rate:tested?hits/tested:null,expected:tested*PRIZE_P,expectedRate:PRIZE_P,
      jackpots,totalMatches,average:tested?totalMatches/tested:null,factor,cost,fixedPayout,payout,net,roi:cost&&net!==null?net/cost:null};
  }
  function totals() {
    return {cost:0,won:0,missingPrices:0,missingPayouts:0,hits:0,jackpots:0,
      tested:0,firstTotal:0,secondTotal:0,distribution:Array(LABELS.length).fill(0)};
  }
  function accrue(t,row,a,b) {
    const i=group(a,b);
    t.tested++;t.firstTotal+=a;t.secondTotal+=b;
    t.distribution[i]++;
    const price=cents(row.price);
    if(price===null)t.missingPrices++;else t.cost+=price;
    if(!isPrize(i))return;
    t.hits++;
    if(i===0)t.jackpots++;
    const amount=drawPayout(i,row);
    if(amount===null)t.missingPayouts++;else t.won+=Math.round(amount*100);
  }
  function settlement(t) {
    const {cost,won,missingPrices,missingPayouts,hits,jackpots}=t;
    if(!Number.isSafeInteger(cost)||!Number.isSafeInteger(won))throw new RangeError('Превышена точность денежного расчёта.');
    return {cost:missingPrices?null:cost/100,knownCost:cost/100,won:missingPayouts?null:won/100,
      knownWon:won/100,net:missingPrices||missingPayouts?null:(won-cost)/100,missingPrices,missingPayouts,hits,jackpots};
  }
  function score(t) {
    return {...model(t.distribution),historical:settlement(t),averageFirst:t.tested?t.firstTotal/t.tested:null,
      averageSecond:t.tested?t.secondTotal/t.tested:null};
  }
  function historical(draws,ticket) {
    const a=mask(ticket?.numbers),b=mask(ticket.second),t=totals();
    let prev=0;
    for(const row of draws){
      checkDraw(row,prev);
      accrue(t,row,count(a&mask(row.numbers)),count(b&mask(row.second)));
      prev=row.id;
    }
    return settlement(t);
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
    const prefix='Поле '+which+' · ';
    return {
      numbers:Array.from({length:N},(_,i)=>event(key+(i+1),prefix+'число '+(i+1),i+1,FIELD*choose(N-1,K-1))),
      odd:oddWays.map((w,k)=>event('odd'+which+'_'+k,prefix+'нечётных '+k,k,w*FIELD)),
      sums:SUM_WAYS.map((w,i)=>event('sum'+which+'_'+(i+SUM_MIN),prefix+'сумма '+(SUM_MIN+i),SUM_MIN+i,w*FIELD)),
      repeats:FIELD_WAYS.map((w,k)=>event('repeat'+which+'_'+k,prefix+'повторилось '+k,k,w*FIELD)),
    };
  }
  function register(f,nums,bits,id,start) {
    let total=0;
    for(const n of nums){total+=n;hit(f.numbers[n-1],id,start);}
    hit(f.sums[total-SUM_MIN],id,start);
    hit(f.odd[count(bits&0x5555555)],id,start);
    return total;
  }
  function analyze(draws,{horizon=5,ticket=null}={}) {
    positiveInt(horizon,'Число тиражей');
    const first=fieldEvents(1),second=fieldEvents(2);
    const overlap=FIELD_WAYS.map((w,k)=>event('overlap_'+k,'Общих чисел в полях '+k,k,w*FIELD));
    const allSums=combined.map((w,i)=>event('both_'+(i+2*SUM_MIN),'Сумма двух полей '+(i+2*SUM_MIN),i+2*SUM_MIN,w));
    const parity={};
    ['Чётная и чётная','Чётная и нечётная','Нечётная и чётная','Нечётная и нечётная'].forEach((label,i)=>{
      const a=i&2?FIELD-evenField:evenField,b=i&1?FIELD-evenField:evenField;
      parity[i]=event('parity_'+i,label,i,a*b);
    });
    const saved=ticket===null?null:{...normalize(ticket),
      distribution:HIT_WAYS.map((w,k)=>event('group_'+k,LABELS[k],k,w)),
      prize:event('prize','Приз по текущим категориям','prize',prizeWays),
      jackpot:event('jackpot','Суперприз '+K+'+'+K,'jackpot',1)};
    const ta=saved?mask(saved.numbers):0,tb=saved?mask(saved.second):0,ledger=totals();
    let prev=0,start=0,lastA=0,lastB=0,gaps=0,missing=0,transitions=0;
    for(const row of draws) {
      checkDraw(row,prev);
      const id=row.id,a=mask(row.numbers),b=mask(row.second);
      if(!prev||id!==prev+1) {
        start=id;
        if(prev){gaps++;missing+=id-prev-1;}
      } else {
        hit(first.repeats[count(a&lastA)],id,start+1);
        hit(second.repeats[count(b&lastB)],id,start+1);
        transitions++;
      }
      const s1=register(first,row.numbers,a,id,start),s2=register(second,row.second,b,id,start);
      hit(overlap[count(a&b)],id,start);
      hit(allSums[s1+s2-2*SUM_MIN],id,start);
      hit(parity[2*(s1%2)+s2%2],id,start);
      if(saved) {
        const m=count(ta&a),n=count(tb&b),i=group(m,n);
        accrue(ledger,row,m,n);
        hit(saved.distribution[i],id,start);
        if(isPrize(i))hit(saved.prize,id,start);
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
  function counters() {
    return {counts:new Int32Array(N),last:new Int32Array(N).fill(-1),pauses:new Int32Array(N)};
  }
  function update(counter,nums,pos) {
    for(const n of nums) {
      if(pos===null)counter.counts[n-1]--;
      else {counter.counts[n-1]++;counter.last[n-1]=pos;}
    }
  }
  function rank(c,end,window) {
    const values=Array.from({length:N},(_,i)=>i);
    for(let i=0;i<N;i++)c.pauses[i]=Math.min(window,end-c.last[i]);
    function pick(scores,factor) {
      values.sort((a,b)=>factor*(scores[a]-scores[b])||a-b);
      return values.slice(0,K).sort((a,b)=>a-b).map(i=>i+1);
    }
    return {frequent:pick(c.counts,-1),rare:pick(c.counts,1),overdue:pick(c.pauses,-1)};
  }
  function forecast(draws,window=50) {
    positiveInt(window,'Окно');
    let available=0,previous=Infinity;
    for(let i=draws.length-1;i>=0;i--) {
      const row=draws[i];checkDraw(row,0);
      if(row.id>=previous)throw new RangeError('Тиражи должны быть строго по возрастанию.');
      if(available&&row.id+1!==previous)break;
      mask(row.numbers);mask(row.second);
      available++;previous=row.id;
    }
    const ready=available>=window,span=Math.min(available,window);
    const result={ready,available,window,frequent:ready?{}:null,rare:ready?{}:null,overdue:ready?{}:null};
    for(const name of fieldNames) {
      const counter=counters();
      for(let i=0;i<span;i++)update(counter,draws[draws.length-span+i][name],i);
      const pred=rank(counter,span-1,span);
      if(ready)for(const m of methods)result[m][name]=pred[m];
      result[name==='numbers'?'counts':'secondCounts']=Array.from(counter.counts);
      result[name==='numbers'?'pauses':'secondPauses']=Array.from(counter.pauses);
    }
    return result;
  }

  function backtest(draws,{window=50,limit=5000,ticket=null}={}) {
    positiveInt(window,'Окно');
    if(!Number.isSafeInteger(limit)||limit<0)throw new RangeError('Лимит должен быть целым числом от 0.');
    const saved=ticket===null?null:normalize(ticket);
    const a=new Uint32Array(draws.length),b=new Uint32Array(draws.length);
    let prev=0,eligible=0;
    for(let i=0;i<draws.length;i++){
      const row=draws[i];checkDraw(row,prev);prev=row.id;
      a[i]=mask(row.numbers);b[i]=mask(row.second);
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
        fields=[counters(),counters()];
        for(let j=i-window;j<i;j++){
          update(fields[0],draws[j].numbers,j);update(fields[1],draws[j].second,j);
        }
      } else {
        update(fields[0],draws[i-window-1].numbers,null);update(fields[1],draws[i-window-1].second,null);
        update(fields[0],draws[i-1].numbers,i-1);update(fields[1],draws[i-1].second,i-1);
      }
      const p=rank(fields[0],i-1,window),q=rank(fields[1],i-1,window);
      for(const method of methods)accrue(results[method],row,count(a[i]&mask(p[method])),count(b[i]&mask(q[method])));
      if(saved)accrue(results.saved,row,count(a[i]&mask(saved.numbers)),count(b[i]&mask(saved.second)));
      last=i;firstId??=row.id;lastId=row.id;
    }
    return {window,limit,eligible,tested,firstId,lastId,frequent:score(results.frequent),
      rare:score(results.rare),overdue:score(results.overdue),saved:saved?score(results.saved):null};
  }

  function systemTicket(main,second,factor=1) {
    validFactor(factor);
    if(![main,second].every(k=>Number.isInteger(k)&&k>=K&&k<=N))
      throw new RangeError('Отметьте от '+K+' до '+N+' чисел в каждом поле.');
    const lines=choose(main,K)*choose(second,K);
    // В развёрнутом наборе есть линия, покрывающая все попавшие в него числа.
    let ways=0;
    for(let a=0;a<=K;a++)for(let b=0;b<=K;b++){
      if(isPrize(group(a,b)))ways+=choose(main,a)*choose(N-main,K-a)*choose(second,b)*choose(N-second,K-b);
    }
    return {lines,cost:lines*PRICE*factor,prize:ways/TOTAL,jackpot:lines/TOTAL};
  }
  return {K,N,PRICE,PAYOUTS,MULTIPLIERS,CATEGORIES,FIELD,TOTAL,LABELS,FIELD_WAYS,HIT_WAYS,SUM_MIN,SUM_MAX,SUM_WAYS,
    JACKPOT_P,PRIZE_P,normalize,matches,categoryCount,isPrize,drawPayout,model,historical,analyze,forecast,backtest,systemTicket};
}
