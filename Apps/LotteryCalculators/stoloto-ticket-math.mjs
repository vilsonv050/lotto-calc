// Два вида готовых билетов. Порядок чисел внутри комбинации не влияет на результат.
function choose(n,k) {
  if (k<0 || k>n) return 0;
  let c=1;
  for (let i=1;i<=k;i++) c=c*(n-i+1)/i;
  return c;
}
export function createTicketGame({size:K,pool:N,price:PRICE,tariff,symmetric=false,multipliers=[1]}) {
  const MULTIPLIERS=Object.freeze(multipliers);
  const CATEGORIES=tariff.length;
  const validCount=x=>x===CATEGORIES||x===CATEGORIES-1;
  function categoryIndex(k) {
    if(!Number.isInteger(k)||k<0||k>K)throw new RangeError('Число совпадений вне диапазона.');
    return symmetric?Math.min(k,K-k):K-k;
  }
  const isJackpot=k=>categoryIndex(k)===0;
  const TOTAL=choose(N,K);
  const HIT_WAYS=Object.freeze(Array.from({length:K+1},(_,k)=>choose(K,k)*choose(N-K,K-k)));
  const PAYOUTS=Object.freeze(HIT_WAYS.map((_,k)=>categoryIndex(k)<CATEGORIES?tariff[categoryIndex(k)]:0));
  const winningWays=count=>HIT_WAYS.reduce((a,w,k)=>a+(categoryIndex(k)<count?w:0),0);
  const prizeWays=winningWays(CATEGORIES);
  const JACKPOT_P=(symmetric?2:1)/TOTAL;
  const PRIZE_P=prizeWays/TOTAL;
  const PREVIOUS_P=winningWays(CATEGORIES-1)/TOTAL;
  const oddWays=HIT_WAYS.map((_,k)=>choose(N/2,k)*choose(N/2,K-k));
  const evenWays=oddWays.reduce((s,c,k)=>k%2?s:s+c,0);
  // При k соседних парах выбранные числа образуют K−k блоков.
  const adjacentWays=Array.from({length:K},(_,k)=>choose(K-1,k)*choose(N-K+1,K-k));
  const SUM_MIN=K*(K+1)/2,SUM_MAX=K*(2*N-K+1)/2;
  function sumDistribution() {
    const dp=Array.from({length:K+1},()=>new Uint32Array(SUM_MAX+1));
    dp[0][0]=1;
    for(let n=1;n<=N;n++) {
      for(let k=Math.min(n,K);k>0;k--) {
        for(let s=SUM_MAX;s>=n;s--) dp[k][s]+=dp[k-1][s-n];
      }
    }
    return Object.freeze(Array.from(dp[K].subarray(SUM_MIN)));
  }
  const SUM_WAYS=sumDistribution();

  function positiveInt(value, name) {
    if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(name + ' должно быть положительным целым числом.');
  }

  function check(numbers) {
    if(!Array.isArray(numbers)||numbers.length!==K) throw new TypeError('Нужно ровно '+K+' чисел.');
    for(let i=0;i<K;i++) {
      const n=numbers[i];
      if(!Number.isInteger(n)||n<1||n>N) throw new RangeError('Допустимы целые числа от 1 до '+N+'.');
      if(numbers.indexOf(n)!==i) throw new RangeError('Все числа должны быть разными.');
    }
  }
  function draw(row,previousId) {
    if(!row||!Number.isSafeInteger(row.id)||row.id<=previousId)
      throw new RangeError('Номера тиражей должны быть положительными и строго возрастать.');
    check(row.numbers);
    return row.numbers;
  }
  function intersection(a,b) {
    let k=0;
    for(let i=0;i<K;i++) if(b.includes(a[i])) k++;
    return k;
  }
  function normalize(numbers) {
    check(numbers);
    return numbers.slice().sort((a,b)=>a-b);
  }
  function matches(numbers,actual) {
    check(numbers); check(actual);
    return intersection(numbers,actual);
  }

  function complement(numbers){
    if(!symmetric)throw new RangeError('Обратный набор определён только для выбора половины поля.');
    check(numbers);
    return values.filter(v=>!numbers.includes(v));
  }
  function checkFactor(factor){
    if(!MULTIPLIERS.includes(factor))throw new RangeError('Недопустимый множитель для этой игры.');
  }
  // Независимая генерация каждой комбинации в каждом тираже. Для нескольких
  // копий одного билета независимы лишь разные тиражи, не отдельные копии.
  function ticketSeries(tickets,draws,factor=1,identical=false){
    positiveInt(tickets,'Количество билетов');positiveInt(draws,'Количество тиражей');checkFactor(factor);
    const lines=tickets*draws,cost=lines*PRICE*factor;
    if(!Number.isSafeInteger(cost))throw new RangeError('Превышена точность денежного расчёта.');
    const trials=identical?draws:lines;
    const chance=p=>trials===1?p:-Math.expm1(trials*Math.log1p(-p));
    return {tickets,draws,lines,trials,cost,factor,prize:chance(PRIZE_P),jackpot:chance(JACKPOT_P)};
  }

  /** Условный расчёт по единому тарифу. distribution[k] — число тиражей с k совпадениями.
   * hits учитывает все призовые категории, включая суперприз. */
  function model(distribution,factor=1) {
    checkFactor(factor);
    if (!Array.isArray(distribution) || distribution.length !== K+1) throw new TypeError('Нужны счётчики от 0 до '+K+' совпадений.');
    let tested = 0, totalMatches = 0, hits = 0, fixedPayout = 0;
    for (let k = 0; k <= K; k++) {
      const count = distribution[k];
      if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Число тиражей должно быть целым и неотрицательным.');
      tested += count;
      totalMatches += k * count;
      if (categoryIndex(k)<CATEGORIES) hits += count;
      if (PAYOUTS[k] !== null) fixedPayout += count * PAYOUTS[k] * factor;
    }
    const jackpots = distribution[K]+(symmetric?distribution[0]:0);
    const cost = tested * PRICE * factor;
    if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(fixedPayout)) throw new RangeError('Превышена точность денежного расчёта.');
    const payout = jackpots ? null : fixedPayout;
    const net = payout === null ? null : payout - cost;
    return {
      tested, distribution: distribution.slice(), hits, rate: tested ? hits / tested : null,
      expected: tested * PRIZE_P, expectedRate: PRIZE_P, jackpots,
      totalMatches, average: tested ? totalMatches / tested : null,
      factor, cost, fixedPayout, payout, net, roi: cost && net !== null ? net / cost : null,
    };
  }

  function cents(value) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
    const n = Math.round(value * 100);
    return n > 0 && Number.isSafeInteger(n) && Math.abs(value * 100 - n) < 1e-6 ? n : null;
  }

  // При отсутствии таблицы неизвестна только младшая категория.
  // Нулевая архивная сумма в призовой категории не подтверждает выплату.
  function categoryCount(row){
    const n=row?.payouts?.length;
    return Array.isArray(row?.payouts)&&validCount(n)?n:null;
  }
  function isPrize(k,row) {
    const i=categoryIndex(k);
    if(i<CATEGORIES-1)return true;
    if(i>=CATEGORIES)return false;
    const groups=categoryCount(row);
    return groups===null?null:groups===CATEGORIES;
  }
  function drawPayout(k,row){
    if(isPrize(k,row)===false)return 0;
    if(categoryCount(row)===null)return null;
    const amount=cents(row.payouts[categoryIndex(k)]);
    return amount===null?null:amount/100;
  }

  function totals() {
    return {cost:0,won:0,missingPrices:0,missingPayouts:0,unknownCategories:0,hits:0,jackpots:0};
  }
  function accrue(t,row,k) {
    const price=cents(row.price);
    if(price===null)t.missingPrices++; else t.cost+=price;
    const prize=isPrize(k,row);
    if(prize===false)return;
    if(prize===null)t.unknownCategories++;
    else t.hits++;
    if(isJackpot(k))t.jackpots++;
    const amount=drawPayout(k,row);
    if(amount===null)t.missingPayouts++; else t.won+=Math.round(amount*100);
  }
  function settlement(t) {
    const {cost,won,missingPrices,missingPayouts,unknownCategories,hits,jackpots}=t;
    if(!Number.isSafeInteger(cost)||!Number.isSafeInteger(won))throw new RangeError('Превышена точность денежного расчёта.');
    return {cost:missingPrices?null:cost/100,knownCost:cost/100,won:missingPayouts?null:won/100,
      knownWon:won/100,net:missingPrices||missingPayouts?null:(won-cost)/100,
      missingPrices,missingPayouts,unknownCategories,hits,jackpots};
  }
  function historical(draws,numbers) {
    check(numbers);
    const t=totals();
    let prev=0;
    for(const row of draws) {
      accrue(t,row,intersection(numbers,draw(row,prev)));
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

  function analyze(draws,{horizon=10,numbers=null}={}) {
    positiveInt(horizon,'Число тиражей');
    const individual=Array.from({length:N},(_,i)=>event('number_'+(i+1),'Число '+(i+1),i+1,choose(N-1,K-1)));
    const odd=oddWays.map((w,k)=>event('odd_'+k,'Нечётных '+k+' из '+K,k,w));
    const sums=SUM_WAYS.map((w,i)=>event('sum_'+(i+SUM_MIN),'Сумма '+(i+SUM_MIN),i+SUM_MIN,w));
    const repeats=HIT_WAYS.map((w,k)=>event('repeats_'+k,'Общих с предыдущим '+k,k,w));
    const adjacent=adjacentWays.map((w,k)=>event('adjacent_'+k,'Соседних пар '+k,k,w));
    const parity={even:event('even','Чётная сумма','even',evenWays),odd:event('odd','Нечётная сумма','odd',TOTAL-evenWays)};
    const saved=numbers===null?null:{
      numbers:normalize(numbers),
      distribution:HIT_WAYS.map((w,k)=>event('matches_'+k,'Совпадений '+k,k,w)),
      prize:event('prize','Приз по текущим категориям','prize',prizeWays),
      jackpot:event('jackpot','Суперприз','jackpot',symmetric?2:1),
    };
    const count=draws.length;
    let start=0,lastId=0,previous=null,gaps=0,missing=0,transitions=0;
    for(const row of draws) {
      const actual=draw(row,lastId),id=row.id;
      if(!lastId||id!==lastId+1) {
        start=id;
        if(lastId){gaps++;missing+=id-lastId-1;}
      } else {
        hit(repeats[intersection(previous,actual)],id,start+1);
        transitions++;
      }
      previous=actual;lastId=id;
      let sum=0,odds=0,pairs=0;
      for(const n of actual) {
        sum+=n; odds+=n%2;
        if(actual.includes(n+1))pairs++;
        hit(individual[n-1],id,start);
      }
      hit(odd[odds],id,start);
      hit(adjacent[pairs],id,start);
      hit(sums[sum-SUM_MIN],id,start);
      hit(sum%2?parity.odd:parity.even,id,start);
      if(saved) {
        const k=intersection(saved.numbers,actual);
        hit(saved.distribution[k],id,start);
        if(categoryIndex(k)<CATEGORIES)hit(saved.prize,id,start);
        if(isJackpot(k))hit(saved.jackpot,id,start);
      }
    }
    finish([...individual,...odd,...sums,...adjacent,parity.even,parity.odd],count,start,lastId,horizon);
    finish(repeats,transitions,start+1,lastId,horizon);
    if(saved) {
      finish([...saved.distribution,saved.prize,saved.jackpot],count,start,lastId,horizon);
      saved.score=model(saved.distribution.map(s=>s.hits));
    }
    return {count,firstId:count?draws[0].id:null,lastId:lastId||null,gaps,missing,transitions,
      numbers:individual,odd,sums,repeats,adjacent,parity,saved};
  }

  // При равенстве частоты или паузы первым берём меньший номер.
  const values=Array.from({length:N},(_,i)=>i+1);
  function pick(scores,direction) {
    return values.slice().sort((a,b)=>direction*(scores[a-1]-scores[b-1])||a-b)
      .slice(0,K).sort((a,b)=>a-b);
  }
  function ranked(counts,pauses) {
    return {frequent:pick(counts,-1),rare:pick(counts,1),overdue:pick(pauses,-1)};
  }
  function forecast(draws,window=50) {
    positiveInt(window,'Окно');
    const counts=Array(N).fill(0),pauses=Array(N).fill(window);
    let available=0,prev=Infinity;
    for(let i=draws.length-1;i>=0;i--) {
      const row=draws[i],numbers=draw(row,0);
      if(row.id>=prev)throw new RangeError('Номера тиражей должны строго возрастать.');
      if(available&&row.id+1!==prev)break;
      if(available<window)for(const n of numbers) {
        counts[n-1]++;
        if(pauses[n-1]===window)pauses[n-1]=available;
      }
      prev=row.id;
      available++;
    }
    const ready=available>=window;
    if(!ready)for(let i=0;i<N;i++)pauses[i]=Math.min(pauses[i],available);
    return {ready,window,available,counts,pauses,...(ready?ranked(counts,pauses):{frequent:null,rare:null,overdue:null})};
  }

  // Каждая цель использует только непрерывное предыдущее окно. Денежная сводка
  // отдельно хранит единый образец тарифа и опубликованные суммы по каждому тиражу.
  function backtest(draws,{window=50,limit=5000,numbers=null}={}) {
    positiveInt(window,'Окно');
    if(!Number.isSafeInteger(limit)||limit<0)throw new RangeError('Лимит должен быть целым числом от 0.');
    if(numbers!==null)check(numbers);
    let last=0,eligible=0;
    for(let i=0;i<draws.length;i++) {
      draw(draws[i],last);
      last=draws[i].id;
      if(i>=window&&last-draws[i-window].id===window)eligible++;
    }
    const tested=limit?Math.min(limit,eligible):eligible;
    const methods=['frequent','rare','overdue'];
    if(numbers!==null)methods.push('saved');
    const tally=methods.map(()=>({distribution:Array(K+1).fill(0),ledger:totals()}));
    const counts=new Int32Array(N),latest=new Int32Array(N),pauses=new Int32Array(N);
    let skip=eligible-tested,prev=-1,firstId=null,lastId=null,expectedWays=0;
    for(let i=window;i<draws.length;i++) {
      const row=draws[i];
      if(row.id-draws[i-window].id!==window)continue;
      if(skip){skip--;continue;}
      if(prev!==i-1) {
        counts.fill(0);latest.fill(i-window-1);
        for(let j=i-window;j<i;j++)for(const n of draws[j].numbers){counts[n-1]++;latest[n-1]=j;}
      } else {
        for(const n of draws[i-window-1].numbers)counts[n-1]--;
        for(const n of draws[i-1].numbers){counts[n-1]++;latest[n-1]=i-1;}
      }
      for(let j=0;j<N;j++)pauses[j]=Math.min(window,i-1-latest[j]);
      const groups=categoryCount(row);
      if(groups===null)expectedWays=null;
      else if(expectedWays!==null)expectedWays+=groups===CATEGORIES?prizeWays:winningWays(CATEGORIES-1);
      const pred=ranked(counts,pauses);
      pred.saved=numbers;
      for(let j=0;j<methods.length;j++) {
        const k=intersection(pred[methods[j]],row.numbers);
        tally[j].distribution[k]++;
        accrue(tally[j].ledger,row,k);
      }
      prev=i;firstId??=row.id;lastId=row.id;
    }
    const result={window,limit,eligible,tested,firstId,lastId,saved:null,expectedHistorical:expectedWays===null?null:expectedWays/TOTAL};
    for(let j=0;j<methods.length;j++) {
      const score=model(tally[j].distribution);
      score.historical=settlement(tally[j].ledger);
      result[methods[j]]=score;
    }
    return result;
  }
  return {K,N,PRICE,MULTIPLIERS,CATEGORIES,PAYOUTS,TOTAL,HIT_WAYS,PRIZE_P,PREVIOUS_P,JACKPOT_P,SUM_MIN,SUM_MAX,SUM_WAYS,
      categoryIndex,categoryCount,isPrize,isJackpot,drawPayout,normalize,matches,complement,ticketSeries,
      model,historical,analyze,forecast,backtest};
}
