// Для «6 из 45 Плюс» и «5 из 36» второе поле отличает только две старшие
// категории. Для k от 2 до K−1 архив публикует одну выплату с бонусом или без.
function choose(n,k) {
  if (k<0 || k>n) return 0;
  let c=1;
  for (let i=1;i<=k;i++) c=c*(n-i+1)/i;
  return c;
}
function positiveInt(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(name + ' должно быть положительным целым числом.');
}

function cents(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  const n = Math.round(value * 100);
  return n > 0 && Number.isSafeInteger(n) && Math.abs(value * 100 - n) < 1e-6 ? n : null;
}


function hit(item,id,start) {
  if(item.lastId!==null&&item.lastId>=start){
    const pause=id-item.lastId-1;
    item.closed++;item.gapTotal+=pause;
    item.record=Math.max(item.record??0,pause);
  }
  item.lastId=id;item.hits++;
}
function event(key,label,value,ways){
  return {key,label,value,ways,hits:0,lastId:null,closed:0,gapTotal:0,record:null};
}

export function createPlus({pool:N,size:K,price:PRICE,maxMain:MAX_MAIN,payouts}) {
  const MAIN_TOTAL=choose(N,K),TOTAL=4*MAIN_TOTAL;
  const SUM_MIN=K*(K+1)/2,SUM_MAX=K*(2*N-K+1)/2;
  const mainWays=Array.from({length:K+1},(_,k)=>choose(K,k)*choose(N-K,K-k));
  const LABELS=[],HIT_WAYS=[],PAYOUTS=[],CATEGORIES=[];
  const CATEGORY_LABELS=[K+'+1',K+'+0',...Array.from({length:K-2},(_,i)=>String(K-1-i))];
  for(let k=K;k>=0;k--)for(const bonus of [1,0]) {
    const category=k===K?1-bonus:k>=2?K-k+1:null;
    CATEGORIES.push(category);
    LABELS.push(k+'+'+bonus);
    HIT_WAYS.push(mainWays[k]*(bonus?1:3));
    PAYOUTS.push(category===null?0:payouts[category]);
  }
  for(const a of [LABELS,HIT_WAYS,PAYOUTS,CATEGORIES,CATEGORY_LABELS])Object.freeze(a);
  const prizeWays=HIT_WAYS.slice(0,-4).reduce((a,b)=>a+b,0);
  const JACKPOT_P=1/TOTAL,PRIZE_P=prizeWays/TOTAL,THREE_PLUS_P=(prizeWays-4*mainWays[2])/TOTAL;
  const oddWays=mainWays.map((_,k)=>4*choose(Math.ceil(N/2),k)*choose(Math.floor(N/2),K-k));
  const evenWays=oddWays.reduce((a,w,k)=>a+(k%2?0:w),0);
  const adjacentWays=Array.from({length:K},(_,k)=>4*choose(K-1,k)*choose(N-K+1,K-k));
  function sumWays(){
    const dp=Array.from({length:K+1},()=>new Uint32Array(SUM_MAX+1));
    dp[0][0]=1;
    for(let n=1;n<=N;n++)for(let k=Math.min(n,K);k>0;k--)for(let s=SUM_MAX;s>=n;s--)dp[k][s]+=dp[k-1][s-n];
    return Object.freeze(Array.from(dp[K].subarray(SUM_MIN)));
  }
  const SUM_WAYS=sumWays();
  function check(t) {
    if(!Array.isArray(t?.numbers)||t.numbers.length!==K)throw new TypeError('В первом поле нужно '+K+' чисел.');
    for(let i=0;i<K;i++){
      const n=t.numbers[i];
      if(!Number.isInteger(n)||n<1||n>N||t.numbers.indexOf(n)!==i)
        throw new RangeError('В первом поле нужны разные целые числа от 1 до '+N+'.');
    }
    if(!Number.isInteger(t.bonus)||t.bonus<1||t.bonus>4)throw new RangeError('Во втором поле нужно число от 1 до 4.');
  }
  function draw(row,prev){
    if(!Number.isSafeInteger(row?.id)||row.id<=prev)throw new RangeError('Тиражи должны быть строго по возрастанию.');
    check(row);
  }
  function normalize(t) {
    check(t);
    return {numbers:t.numbers.slice().sort((x,y)=>x-y),bonus:t.bonus};
  }
  function outcome(ticket,row) {
    let count=0;
    for(const n of ticket.numbers)if(row.numbers.includes(n))count++;
    return 2*(K-count)+Number(ticket.bonus!==row.bonus);
  }
  function matches(ticket,row) {
    check(ticket);check(row);
    const index=outcome(ticket,row);
    return {main:K-Math.floor(index/2),bonus:1-index%2,index,category:CATEGORIES[index],label:LABELS[index],
      prize:CATEGORIES[index]!==null,jackpot:index===0,secondPrize:index===1};
  }

  function systemTicket(main,bonus) {
    if(!Number.isInteger(main)||main<K||main>MAX_MAIN||!Number.isInteger(bonus)||bonus<1||bonus>4)
      throw new RangeError('Допустимо '+K+'–'+MAX_MAIN+' чисел в первом и 1–4 во втором поле.');
    const lines=choose(main,K)*bonus;
    // Для любого приза достаточно 2 попаданий в отмеченное первое поле.
    // Бонусные линии не меняют этот шанс, но меняют шанс старшего приза.
    return {lines,cost:lines*PRICE,prize:(MAIN_TOTAL-choose(N-main,K)-main*choose(N-main,K-1))/MAIN_TOTAL,
      jackpot:lines/TOTAL,full:choose(main,K)/MAIN_TOTAL};
  }

  // distribution[i] следует порядку LABELS, начиная с K+1 и K+0.
  function model(distribution) {
    if(!Array.isArray(distribution)||distribution.length!==HIT_WAYS.length)throw new TypeError('Неверное число исходов.');
    let tested=0,totalMatches=0,hits=0,bonusHits=0,fixedPayout=0,unknown=0;
    for(let i=0;i<distribution.length;i++) {
      const n=distribution[i];
      if(!Number.isSafeInteger(n)||n<0)throw new RangeError('Нужны целые неотрицательные счётчики.');
      tested+=n;totalMatches+=n*(K-Math.floor(i/2));
      if(i%2===0)bonusHits+=n;
      if(CATEGORIES[i]!==null)hits+=n;
      if(PAYOUTS[i]===null)unknown+=n;
      else fixedPayout+=n*PAYOUTS[i];
    }
    const cost=tested*PRICE;
    if(!Number.isSafeInteger(cost)||!Number.isSafeInteger(fixedPayout))throw new RangeError('Превышена точность денежного расчёта.');
    const payout=unknown?null:fixedPayout,net=payout===null?null:payout-cost;
    return {tested,distribution:distribution.slice(),hits,rate:tested?hits/tested:null,expected:tested*PRIZE_P,
      expectedRate:PRIZE_P,jackpots:distribution[0],secondPrizes:distribution[1],totalMatches,
      average:tested?totalMatches/tested:null,bonusHits,cost,fixedPayout,payout,net,roi:cost&&net!==null?net/cost:null};
  }
  function prizeThreshold(row){
    const len=Array.isArray(row?.payouts)?row.payouts.length:0;
    return len===K?2:len===K-1?3:null;
  }
  function isPrize(index,row) {
    const group=CATEGORIES[index];
    if(group==null)return false;
    if(group<K-1)return true;
    const min=prizeThreshold(row);
    return min===null?null:min===2;
  }
  function drawPayout(index,row) {
    const group=CATEGORIES[index];
    if(isPrize(index,row)===false)return 0;
    if(prizeThreshold(row)===null)return null;
    const value=cents(row.payouts[group]);
    return value===null?null:value/100;
  }
  function totals(){return {cost:0,won:0,missingPrices:0,missingPayouts:0,unknownCategories:0,hits:0,jackpots:0,secondPrizes:0};}
  function accrue(t,row,i) {
    const price=cents(row.price);
    if(price===null)t.missingPrices++;else t.cost+=price;
    const prize=isPrize(i,row);
    if(prize===false)return;
    if(prize===null)t.unknownCategories++;else t.hits++;
    if(i===0)t.jackpots++;
    if(i===1)t.secondPrizes++;
    const amount=drawPayout(i,row);
    if(amount===null)t.missingPayouts++;else t.won+=Math.round(amount*100);
  }
  function settlement(t) {
    const {cost,won,missingPrices,missingPayouts,unknownCategories,hits,jackpots,secondPrizes}=t;
    if(!Number.isSafeInteger(cost)||!Number.isSafeInteger(won))throw new RangeError('Превышена точность денежного расчёта.');
    return {cost:missingPrices?null:cost/100,knownCost:cost/100,won:missingPayouts?null:won/100,
      knownWon:won/100,net:missingPrices||missingPayouts?null:(won-cost)/100,missingPrices,missingPayouts,unknownCategories,hits,jackpots,secondPrizes};
  }
  function historical(draws,ticket){
    check(ticket);
    const t=totals();let prev=0;
    for(const row of draws){draw(row,prev);accrue(t,row,outcome(ticket,row));prev=row.id;}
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
  function analyze(draws,{horizon=5,ticket=null}={}) {
    positiveInt(horizon,'Количество тиражей');
    const numbers=Array.from({length:N},(_,i)=>event('number_'+(i+1),'Поле 1 · число '+(i+1),i+1,4*choose(N-1,K-1)));
    const bonuses=Array.from({length:4},(_,i)=>event('bonus_'+(i+1),'Поле 2 · число '+(i+1),i+1,MAIN_TOTAL));
    const sums=SUM_WAYS.map((w,i)=>event('sum_'+(i+SUM_MIN),'Сумма '+(i+SUM_MIN),i+SUM_MIN,4*w));
    const odd=oddWays.map((w,k)=>event('odd_'+k,'Нечётных '+k+' из '+K,k,w));
    const repeats=mainWays.map((w,k)=>event('repeats_'+k,'Общих с предыдущим '+k,k,4*w));
    const adjacent=adjacentWays.map((w,k)=>event('adjacent_'+k,'Соседних пар '+k,k,w));
    const bonusRepeats=[event('bonus_new','Второе поле изменилось',0,3*MAIN_TOTAL),event('bonus_same','Второе поле повторилось',1,MAIN_TOTAL)];
    const commonWays=choose(N-1,K-1)*4;
    const overlap=[event('apart','Число второго поля отсутствует в первом',0,TOTAL-commonWays),
      event('both','Число второго поля есть в первом',1,commonWays)];
    const parity={even:event('even','Чётная сумма первого поля','even',evenWays),odd:event('odd','Нечётная сумма первого поля','odd',TOTAL-evenWays)};
    const saved=ticket===null?null:{...normalize(ticket),
      distribution:HIT_WAYS.map((w,i)=>event('match_'+i,LABELS[i],i,w)),
      prize:event('prize','Призовая категория','prize',prizeWays),jackpot:event('jackpot',K+'+1','jackpot',1),
      secondPrize:event('second',K+'+0','second',3)};
    let prev=null,lastId=0,start=0,gaps=0,missing=0,transitions=0;
    for(const row of draws){
      draw(row,lastId);
      const id=row.id;
      if(!prev||id!==lastId+1){
        start=id;
        if(prev){gaps++;missing+=id-lastId-1;}
      }else{
        transitions++;
        let same=0;
        for(const n of row.numbers)if(prev.numbers.includes(n))same++;
        hit(repeats[same],id,start+1);
        hit(bonusRepeats[Number(prev.bonus===row.bonus)],id,start+1);
      }
      let total=0,odds=0,pairs=0;
      for(const n of row.numbers){
        total+=n;odds+=n%2;
        if(row.numbers.includes(n+1))pairs++;
        hit(numbers[n-1],id,start);
      }
      hit(bonuses[row.bonus-1],id,start);
      hit(odd[odds],id,start);
      hit(sums[total-SUM_MIN],id,start);
      hit(total%2?parity.odd:parity.even,id,start);
      hit(adjacent[pairs],id,start);
      hit(overlap[Number(row.numbers.includes(row.bonus))],id,start);
      if(saved){
        const i=outcome(saved,row);
        hit(saved.distribution[i],id,start);
        if(CATEGORIES[i]!==null)hit(saved.prize,id,start);
        if(i===0)hit(saved.jackpot,id,start);
        if(i===1)hit(saved.secondPrize,id,start);
      }
      lastId=id;prev=row;
    }
    const count=draws.length;
    finish([...numbers,...bonuses,...sums,...odd,...adjacent,...overlap,parity.even,parity.odd],count,start,lastId,horizon);
    finish([...repeats,...bonusRepeats],transitions,start+1,lastId,horizon);
    if(saved){
      finish([...saved.distribution,saved.prize,saved.jackpot,saved.secondPrize],count,start,lastId,horizon);
      saved.score=model(saved.distribution.map(s=>s.hits));
    }
    return {count,firstId:draws[0]?.id??null,lastId:lastId||null,gaps,missing,transitions,
      numbers,bonuses,sums,odd,parity,adjacent,repeats,bonusRepeats,overlap,saved};
  }

  // Частоты и паузы ограничены одним окном. Первый индекс второго поля — N.
  const mainValues=Array.from({length:N},(_,i)=>i);
  const bonusValues=[N,N+1,N+2,N+3];
  function rank(counts,pauses) {
    function pick(scores,direction){
      const compare=(a,b)=>direction*(scores[a]-scores[b])||a-b;
      return {numbers:mainValues.slice().sort(compare).slice(0,K).sort((a,b)=>a-b).map(i=>i+1),
        bonus:bonusValues.slice().sort(compare)[0]-N+1};
    }
    return {frequent:pick(counts,-1),rare:pick(counts,1),overdue:pick(pauses,-1)};
  }
  function adjust(counts,last,row,i) {
    const amount=i===null?-1:1;
    for(const n of row.numbers){
      counts[n-1]+=amount;
      if(i!==null)last[n-1]=i;
    }
    counts[N+row.bonus-1]+=amount;
    if(i!==null)last[N+row.bonus-1]=i;
  }
  function forecast(draws,window=50) {
    positiveInt(window,'Окно');
    let available=0,prev=0;
    for(const row of draws){
      draw(row,prev);
      available=row.id===prev+1?available+1:1;
      prev=row.id;
    }
    const ready=available>=window,span=Math.min(available,window);
    const counts=Array(N+4).fill(0),last=Array(N+4).fill(-1);
    for(let i=0;i<span;i++)adjust(counts,last,draws[draws.length-span+i],i);
    const pauses=last.map(i=>span-i-1);
    const pred=ready?rank(counts,pauses):{frequent:null,rare:null,overdue:null};
    return {ready,window,available,counts:counts.slice(0,N),bonusCounts:counts.slice(N),
      pauses:pauses.slice(0,N),bonusPauses:pauses.slice(N),...pred};
  }

  // Данные о цели используются только после получения очередного набора.
  function backtest(draws,{window=50,limit=5000,ticket=null}={}) {
    positiveInt(window,'Окно');
    if(!Number.isSafeInteger(limit)||limit<0)throw new RangeError('Лимит должен быть целым числом от 0.');
    if(ticket!==null)check(ticket);
    let prev=0,eligible=0;
    for(let i=0;i<draws.length;i++){
      const row=draws[i];draw(row,prev);prev=row.id;
      if(i>=window&&prev-draws[i-window].id===window)eligible++;
    }
    const tested=limit?Math.min(limit,eligible):eligible;
    const methods=['frequent','rare','overdue'];
    if(ticket!==null)methods.push('saved');
    const tally=methods.map(()=>({distribution:Array(HIT_WAYS.length).fill(0),ledger:totals()}));
    const counts=new Int32Array(N+4),last=new Int32Array(N+4),pauses=new Int32Array(N+4);
    let skip=eligible-tested,previous=-1,firstId=null,lastId=null,fromTwo=0,fromThree=0;
    for(let i=window;i<draws.length;i++) {
      const row=draws[i];
      if(row.id-draws[i-window].id!==window)continue;
      if(skip){skip--;continue;}
      if(previous!==i-1){
        counts.fill(0);last.fill(i-window-1);
        for(let j=i-window;j<i;j++)adjust(counts,last,draws[j],j);
      }else{
        adjust(counts,last,draws[i-window-1],null);
        adjust(counts,last,draws[i-1],i-1);
      }
      for(let j=0;j<N+4;j++)pauses[j]=Math.min(window,i-last[j]-1);
      const pred=rank(counts,pauses);
      pred.saved=ticket;
      for(let j=0;j<methods.length;j++){
        const index=outcome(pred[methods[j]],row);
        tally[j].distribution[index]++;
        accrue(tally[j].ledger,row,index);
      }
      const threshold=prizeThreshold(row);
      if(threshold===2)fromTwo++;
      if(threshold===3)fromThree++;
      previous=i;firstId??=row.id;lastId=row.id;
    }
    const expected=fromTwo+fromThree===tested?fromTwo*PRIZE_P+fromThree*THREE_PLUS_P:null;
    const result={window,limit,eligible,tested,firstId,lastId,saved:null,archiveExpected:expected};
    for(let j=0;j<methods.length;j++){
      const sc=model(tally[j].distribution);
      sc.historical=settlement(tally[j].ledger);
      result[methods[j]]=sc;
    }
    return result;
  }
  return {N,K,MAX_MAIN,PRICE,PAYOUTS,CATEGORIES,CATEGORY_LABELS,MAIN_TOTAL,TOTAL,LABELS,HIT_WAYS,
    SUM_MIN,SUM_MAX,SUM_WAYS,PRIZE_P,THREE_PLUS_P,JACKPOT_P,systemTicket,normalize,matches,model,drawPayout,
    prizeThreshold,isPrize,historical,analyze,forecast,backtest};
}
