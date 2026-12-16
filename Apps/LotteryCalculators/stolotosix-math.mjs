// «Спортлото 6 из 45». Порядок чисел не влияет на результат.
// https://www.stoloto.ru/6x45/rules — максимум 54 264 линии в развёрнутом билете.
// https://www.lotonews.ru/draws/archive/6x45/19765 — пример тарифа на 15.12.2026.
// https://www.lotonews.ru/draws/archive/6x45/19745 — пример отдельной категории «2».
// Модель фиксирует один тариф для сравнения. historical использует сами строки архива.
export const PRICE = 70;
export const PAYOUTS = Object.freeze([0, 0, 0, 1400, 2800, 100000, null]);
function choose(n,k) {
  if (k<0 || k>n) return 0;
  let c=1;
  for (let i=1;i<=k;i++) c=c*(n-i+1)/i;
  return c;
}
export const TOTAL=choose(45,6);
export const HIT_WAYS=Object.freeze(Array.from({length:7},(_,k)=>choose(6,k)*choose(39,6-k)));
const prizeWays=HIT_WAYS.slice(3).reduce((a,b)=>a+b,0);
export const JACKPOT_P=1/TOTAL;
export const PRIZE_P=prizeWays/TOTAL;
export const TWO_PLUS_P=(prizeWays+HIT_WAYS[2])/TOTAL;
const oddWays=HIT_WAYS.map((_,k)=>choose(23,k)*choose(22,6-k));
const evenWays=oddWays.reduce((s,c,k)=>k%2?s:s+c,0);
// Если среди шести чисел k соседних пар, то они образуют 6−k блоков.
// Разбиваем 6 на длины блоков и отделяем их друг от друга хотя бы одним пропуском.
const adjacentWays=Array.from({length:6},(_,k)=>choose(5,5-k)*choose(40,6-k));

function sumDistribution() {
  const dp=Array.from({length:7},()=>new Uint32Array(256));
  dp[0][0]=1;
  for(let n=1;n<=45;n++) {
    for(let k=Math.min(n,6);k>0;k--) {
      for(let s=255;s>=n;s--) dp[k][s]+=dp[k-1][s-n];
    }
  }
  return Object.freeze(Array.from(dp[6].subarray(21)));
}
export const SUM_WAYS=sumDistribution(); // от 1+…+6=21 до 40+…+45=255

function positiveInt(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(name + ' должно быть положительным целым числом.');
}

function check(numbers) {
  if(!Array.isArray(numbers)||numbers.length!==6) throw new TypeError('Нужно ровно 6 чисел.');
  for(let i=0;i<6;i++) {
    const n=numbers[i];
    if(!Number.isInteger(n)||n<1||n>45) throw new RangeError('Допустимы целые числа от 1 до 45.');
    if(numbers.indexOf(n)!==i) throw new RangeError('Все 6 чисел должны быть разными.');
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
  for(let i=0;i<6;i++) if(b.includes(a[i])) k++;
  return k;
}
export function normalize(numbers) {
  check(numbers);
  return numbers.slice().sort((a,b)=>a-b);
}
export function matches(numbers,actual) {
  check(numbers); check(actual);
  return intersection(numbers,actual);
}

export function systemTicket(main,minimum=3,price=PRICE) {
  if(!Number.isInteger(main)||main<6||main>21) throw new RangeError('Отметьте от 6 до 21 числа.');
  if(minimum!==2&&minimum!==3) throw new RangeError('Укажите призовой порог 2 или 3.');
  const rate=cents(price);
  if(rate===null) throw new RangeError('Цена одной линии должна быть положительной.');
  const lines=choose(main,6);
  if(!Number.isSafeInteger(rate*lines)) throw new RangeError('Превышена точность денежного расчёта.');
  // Пересекающиеся линии учитываются один раз для каждого возможного тиража.
  let ways=0;
  for(let k=minimum;k<=6;k++) ways+=choose(main,k)*choose(45-main,6-k);
  return {lines,cost:lines*rate/100,prize:ways/TOTAL,jackpot:lines/TOTAL};
}

/** Условный расчёт по единому тарифу. distribution[k] — число тиражей с k совпадениями.
 * hits учитывает все призовые категории, включая суперприз. */
export function model(distribution) {
  if (!Array.isArray(distribution) || distribution.length !== 7) throw new TypeError('Нужны 7 счётчиков от 0 до 6 совпадений.');
  let tested = 0, totalMatches = 0, hits = 0, fixedPayout = 0;
  for (let k = 0; k <= 6; k++) {
    const count = distribution[k];
    if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Число тиражей должно быть целым и неотрицательным.');
    tested += count;
    totalMatches += k * count;
    if (k >= 3) hits += count;
    if (PAYOUTS[k] !== null) fixedPayout += count * PAYOUTS[k];
  }
  const jackpots = distribution[6];
  const cost = tested * PRICE;
  if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(fixedPayout)) throw new RangeError('Превышена точность денежного расчёта.');
  const payout = jackpots ? null : fixedPayout;
  const net = payout === null ? null : payout - cost;
  return {
    tested, distribution: distribution.slice(), hits, rate: tested ? hits / tested : null,
    expected: tested * PRIZE_P, expectedRate: PRIZE_P, jackpots,
    totalMatches, average: tested ? totalMatches / tested : null,
    cost, fixedPayout, payout, net, roi: cost && net !== null ? net / cost : null,
  };
}

function cents(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  const n = Math.round(value * 100);
  return n > 0 && Number.isSafeInteger(n) && Math.abs(value * 100 - n) < 1e-6 ? n : null;
}

// Пустой массив и неизвестный формат не позволяют решить, было ли две цифры призом.
export function prizeThreshold(row) {
  const p=row?.payouts;
  return !Array.isArray(p)?null:p.length===4?3:p.length===5?2:null;
}
export function isPrize(k,row) {
  if(k>=3)return true;
  if(k<2)return false;
  const min=prizeThreshold(row);
  return min===null?null:min===2;
}
export function drawPayout(k,row) {
  const win=isPrize(k,row);
  if(win===false)return 0;
  if(win===null||prizeThreshold(row)===null)return null;
  const amount=cents(row.payouts[6-k]);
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
  if(k===6)t.jackpots++;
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
export function historical(draws,numbers) {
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

export function analyze(draws,{horizon=10,numbers=null}={}) {
  positiveInt(horizon,'Число тиражей');
  const individual=Array.from({length:45},(_,i)=>event('number_'+(i+1),'Число '+(i+1),i+1,choose(44,5)));
  const odd=oddWays.map((w,k)=>event('odd_'+k,'Нечётных '+k+' из 6',k,w));
  const sums=SUM_WAYS.map((w,i)=>event('sum_'+(i+21),'Сумма '+(i+21),i+21,w));
  const repeats=HIT_WAYS.map((w,k)=>event('repeats_'+k,'Общих с предыдущим '+k,k,w));
  const adjacent=adjacentWays.map((w,k)=>event('adjacent_'+k,'Соседних пар '+k,k,w));
  const parity={even:event('even','Чётная сумма','even',evenWays),odd:event('odd','Нечётная сумма','odd',TOTAL-evenWays)};
  const saved=numbers===null?null:{
    numbers:normalize(numbers),
    distribution:HIT_WAYS.map((w,k)=>event('matches_'+k,'Совпадений '+k,k,w)),
    prize:event('prize','От трёх совпадений','prize',prizeWays),
    jackpot:event('jackpot','Все 6 совпадений','jackpot',1),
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
    hit(sums[sum-21],id,start);
    hit(sum%2?parity.odd:parity.even,id,start);
    if(saved) {
      const k=intersection(saved.numbers,actual);
      hit(saved.distribution[k],id,start);
      if(k>=3)hit(saved.prize,id,start);
      if(k===6)hit(saved.jackpot,id,start);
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
const values=Array.from({length:45},(_,i)=>i+1);
function pick(scores,direction) {
  return values.slice().sort((a,b)=>direction*(scores[a-1]-scores[b-1])||a-b)
    .slice(0,6).sort((a,b)=>a-b);
}
function ranked(counts,pauses) {
  return {frequent:pick(counts,-1),rare:pick(counts,1),overdue:pick(pauses,-1)};
}
export function forecast(draws,window=50) {
  positiveInt(window,'Окно');
  const counts=Array(45).fill(0),pauses=Array(45).fill(window);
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
  if(!ready)for(let i=0;i<45;i++)pauses[i]=Math.min(pauses[i],available);
  return {ready,window,available,counts,pauses,...(ready?ranked(counts,pauses):{frequent:null,rare:null,overdue:null})};
}

// Каждая цель использует только непрерывное предыдущее окно. Денежная сводка
// отдельно хранит единый образец тарифа и опубликованные суммы по каждому тиражу.
export function backtest(draws,{window=50,limit=5000,numbers=null}={}) {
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
  const tally=methods.map(()=>({distribution:Array(7).fill(0),ledger:totals()}));
  const counts=new Int32Array(45),latest=new Int32Array(45),pauses=new Int32Array(45);
  let skip=eligible-tested,prev=-1,firstId=null,lastId=null;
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
    for(let j=0;j<45;j++)pauses[j]=Math.min(window,i-1-latest[j]);
    const pred=ranked(counts,pauses);
    pred.saved=numbers;
    for(let j=0;j<methods.length;j++) {
      const k=intersection(pred[methods[j]],row.numbers);
      tally[j].distribution[k]++;
      accrue(tally[j].ledger,row,k);
    }
    prev=i;firstId??=row.id;lastId=row.id;
  }
  const result={window,limit,eligible,tested,firstId,lastId,saved:null};
  for(let j=0;j<methods.length;j++) {
    const score=model(tally[j].distribution);
    score.historical=settlement(tally[j].ledger);
    result[methods[j]]=score;
  }
  return result;
}
