import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {
  PRICE, MULTIPLIERS, quote, validTicket, outcome, lineProbability, frameProbability,
  analyze, historical, forecast, backtest, sampleTicket, typicalColumns, FIXED, tariff,
} from './stolotoring-math.mjs';

const seq=(n,start=1)=>Array.from({length:n},(_,i)=>i+start);
const zero=n=>Array(n).fill(0);
const methods=['frequent','rare','overdue'];
const ticket=[
   1,16,31,46,61,
   2,17,32,47,62,
   3,18,   48,63,
   4,19,33,49,64,
   5,20,34,50,65,
];
const board=[
  [0,1,2,3,4], [5,6,7,8,9], [10,11,12,13], [14,15,16,17,18], [19,20,21,22,23],
  [0,5,10,14,19], [1,6,11,15,20], [2,7,16,21], [3,8,12,17,22], [4,9,13,18,23],
  [0,6,17,23], [4,8,15,19],
];
const border=[0,1,2,3,4,5,9,10,13,14,18,19,20,21,22,23];
const outside=seq(75).filter(n=>!ticket.includes(n));
const close=(a,b,tol=2e-12)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol,[a,b].join(' != '));

function archiveRows(text){
  return text.trim().split(/\r?\n/).map(line=>{
    const [id,stamp,balls,price,payouts,rounds]=line.split('|');
    const arr=s=>s?s.split(',').map(Number):[];
    return {id:+id,date:stamp.slice(0,10),time:stamp.slice(11),numbers:arr(balls),
      price:+price,payouts:arr(payouts),rounds:arr(rounds)};
  });
}
// Срез №1–135 из https://www.lotonews.ru/draws/archive/goldenring
// На каждый тираж 36 байтов. Первые 35 — ходы без пересортировки.
// Последний содержит два бита наличия выплаты первого и второго туров.
// В турах 3, 4 победители были всегда, в джекпоте ни разу.
const encoded = Buffer.from(`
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
`,'base64');
const sample=seq(135).map(id=>{
  const offset=(id-1)*36, flags=encoded[offset+35];
  return {id,date:new Date(Date.UTC(2026,7,id+3)).toISOString().slice(0,10),
    time:id===1?'18:00:00':'20:00:00',numbers:Array.from(encoded.subarray(offset,offset+35)),
    price:100,payouts:[0,flags&1?200000:0,flags&2?7000:0,200,100],rounds:[28,5,10,25,35]};
});

test('Все 135 номеров и точный порядок ходов. При наличии архива сверяются также даты и выплаты',()=>{
  assert.equal(encoded.length,36*135);
  assert.deepEqual(sample.filter(d=>d.payouts[1]).map(d=>d.id),[1,3,6,40,67,86]);
  assert.equal(sample.filter(d=>d.payouts[2]).length,90);
  assert.equal(sample.at(-1).date,'2026-12-16');
  const env=process.env.STOLOTO_RING_ARCHIVE;
  const file=env||new URL('../../Scripts/DrawArchives/stoloto-goldenring/archive.txt',import.meta.url);
  if(env||existsSync(file))assert.deepEqual(archiveRows(readFileSync(file,'utf8')).slice(0,135),sample);
});

test('Типичные столбцы образца, свободный центр и проверка иной раскладки',()=>{
  assert.equal(typicalColumns(ticket),true);
  const unsorted=[...ticket];
  [unsorted[0],unsorted[19]]=[unsorted[19],unsorted[0]];
  assert.equal(typicalColumns(unsorted),true);
  const mixed=[...ticket];
  [mixed[1],mixed[0]]=[mixed[0],mixed[1]];
  assert.equal(validTicket(mixed),true);
  assert.equal(typicalColumns(mixed),false);
  for(const key of [0,5,10,14,19]) {
    const changed=[...ticket];changed[key]=15;
    assert.equal(typicalColumns(changed),true);
    changed[key]=30;
    assert.equal(typicalColumns(changed),false);
  }
  for(let i=0;i<20;i++) {
    const pick=sampleTicket();
    assert.equal(new Set(pick).size,24);
    for(let c=0;c<5;c++)for(const ix of board[c+5])assert.ok(pick[ix]>15*c&&pick[ix]<=15*(c+1));
  }
});

function choose(n,k){
  if(k<0||k>n)return 0n;
  let c=1n;
  for(let i=1;i<=k;i++)c=c*BigInt(n+1-i)/BigInt(i);
  return c;
}
// Независимая проверка вероятности хотя бы одной линии.
// По строкам перебираем рисунки без закрытой горизонтали. Состояние хранит,
// какие из пяти вертикалей и двух диагоналей ещё могут закрыться.
function boardsWithoutLine(){
  let states=new Map([[127,1]]);
  for(let y=0;y<5;y++){
    const next=new Map();
    for(let row=0;row<31;row++){
      if(y===2&&!(row&4))continue; // свободный центр всегда закрыт
      let hits=0;
      for(let x=0;x<5;x++)if(row&(1<<x))hits++;
      if(y===2)hits--;
      const mask=row|((row>>y&1)<<5)|((row>>(4-y)&1)<<6);
      for(const [state,count] of states){
        const id=((state>>7)+hits)*128+(state&mask);
        next.set(id,(next.get(id)??0)+count);
      }
    }
    states=next;
  }
  return seq(25,0).map(k=>BigInt(states.get(128*k)??0));
}
const noLine=boardsWithoutLine();
function lineP(moves){
  let ways=0n;
  for(let k=0;k<=24;k++)ways+=(choose(24,k)-noLine[k])*choose(51,moves-k);
  return Number(ways)/Number(choose(75,moves));
}
const frameP=m=>Number(choose(59,m-16))/Number(choose(75,m));

test('Точные вероятности любой линии и рамки. Динамический подсчёт по строкам',()=>{
  let last=0;
  for(let moves=1;moves<=75;moves++){
    const p=lineProbability(moves),q=frameProbability(moves);
    close(p,lineP(moves));
    close(q,frameP(moves));
    assert.ok(p>=last-1e-12&&p>=0&&p<=1+1e-12);
    assert.ok(q>=0&&q<=p+1e-12);
    last=p;
  }
  close(lineProbability(4),4/Number(choose(75,4)),1e-18);
  close(frameProbability(16),1/Number(choose(75,16)),1e-26);
  assert.equal(lineProbability(3),0);
  assert.equal(frameProbability(15),0);
  close(lineProbability(71),1);
});

function control(draw,pick){
  const at=new Map(draw.numbers.map((v,i)=>[v,i+1]));
  const moves=pick.map(n=>at.get(n)??Infinity);
  const completed=cells=>Math.max(...cells.map(j=>moves[j]));
  const line=Math.min(...board.map(completed)),frameAt=completed(border);
  const lineMove=Number.isFinite(line)?line:null,frameMove=Number.isFinite(frameAt)?frameAt:null;
  const matched=moves.filter(Number.isFinite).length;
  if(!draw.rounds?.length)return {lineMove,frameMove,matched,turn:null,frame:null,amount:null};
  const turn=draw.rounds.slice(1).findIndex(stop=>line<=stop)+1;
  return {lineMove,frameMove,matched,turn,frame:frameAt<=draw.rounds[0],amount:!turn?0:draw.payouts?.[turn]||null};
}
function verifyOutcome(draw,pick){
  const expected=control(draw,pick),actual=outcome(draw,pick);
  for(const key of Object.keys(expected))assert.equal(actual[key],expected[key],key+' для №'+draw.id);
  return actual;
}
function pattern(cells,move,id=1){
  const balls=cells.map(i=>ticket[i]),last=balls.pop();
  const pre=move-1-balls.length;
  assert.ok(pre>=0&&move<=35);
  const numbers=[...balls,...outside.slice(0,pre),last,...outside.slice(pre,pre+35-move)];
  return {id,numbers,price:100,rounds:[28,5,10,25,35],payouts:[0,200000,7000,200,100]};
}

test('Двенадцать линий выигрывают ровно в первом подходящем туре, включая ход на границе',()=>{
  assert.equal(validTicket(ticket),true);
  for(const cells of board){
    for(const [move,turn] of [[5,1],[6,2],[10,2],[11,3],[25,3],[26,4],[35,4]]){
      const d=pattern(cells,move);
      const r=verifyOutcome(d,ticket);
      assert.deepEqual([r.turn,r.lineMove,r.frame,r.matched,r.amount],[turn,move,false,cells.length,d.payouts[turn]]);
    }
  }
  const none={...pattern(board[0],5),numbers:outside.slice(0,35)};
  const miss=verifyOutcome(none,ticket);
  assert.deepEqual([miss.turn,miss.lineMove,miss.frameMove,miss.matched,miss.amount],[0,null,null,0,0]);
  const combined=pattern([...board[2],...board[7]],8);
  const early=verifyOutcome(combined,ticket);
  assert.deepEqual([early.lineMove,early.turn,early.amount],[4,1,200000]);
});

test('Рамка учитывается отдельно. Своевременная рамка не доказывает первенство билета',()=>{
  for(const cutoff of [23,25,28,30]){
    for(const move of [cutoff-1,cutoff,cutoff+1]){
      const draw=pattern(border,move);
      draw.rounds[0]=cutoff;
      const r=verifyOutcome(draw,ticket);
      assert.deepEqual([r.matched,r.frameMove,r.frame,r.turn,r.amount],[16,move,move<=cutoff,1,200000]);
      const h=historical([draw],ticket);
      assert.equal(h.hits,1);
      assert.equal(h.cost,100);
      assert.equal(h.won,move<=cutoff?null:200000);
      assert.equal(h.net,move<=cutoff?null:199900);
    }
  }
});

test('Модельные суммы отдельно от фактических выплат и неизвестного джекпота',()=>{
  assert.deepEqual(FIXED,[null,200000,7000,200,100]);
  const d=Object.freeze({...pattern(board[0],5,135),payouts:Object.freeze([0,0,0,0,0])});
  const altered=tariff(d);
  assert.notEqual(altered,d);
  assert.notEqual(altered.payouts,d.payouts);
  assert.deepEqual(altered.payouts,[0,200000,7000,200,100]);
  assert.deepEqual(d.payouts,zero(5));
  assert.equal(outcome(d,ticket).amount,null);
  assert.equal(outcome(altered,ticket).amount,200000);
  assert.equal(historical([d],ticket).won,null);
  assert.equal(historical([altered],ticket).net,199900);
  const actual={...d,id:1,payouts:[715422,71000,0,0,250]};
  assert.deepEqual(tariff(actual).payouts,[715422,71000,7000,200,250]);
  assert.deepEqual(actual.payouts,[715422,71000,0,0,250]);
  for(const changes of [{id:0},{id:136},{id:1.1},{id:'1'},{rounds:[27,5,10,25,35]},
      {rounds:[28,5,11,25,35]},{rounds:null},{rounds:[28,5,10,25]},{payouts:null},{payouts:zero(4)}]){
    const row={...d,...changes};
    assert.deepEqual(tariff(row),row);
  }
  for(const row of sample) {
    const modeled=tariff(row);
    assert.deepEqual(modeled.payouts,[0,200000,7000,200,100]);
    assert.deepEqual(modeled.numbers,row.numbers);
    assert.deepEqual(modeled.rounds,row.rounds);
  }
  const eligibleFrame=tariff({...pattern(border,28,1),payouts:[100000000,0,0,0,0]});
  assert.equal(historical([eligibleFrame],ticket).won,null);
});

test('Неизвестные выплаты, ход без разметки туров и денежный результат',()=>{
  const a=pattern(board[0],10,1),b=pattern(board[1],25,2),c=pattern(board[2],35,3);
  a.price=60;b.price=70;c.price=100;
  const h=historical([a,b,c],ticket);
  assert.deepEqual([h.tested,h.hits,h.cost,h.missing,h.rate,h.net,h.won],[3,3,230,0,1,7070,7300]);
  const empty={...a,payouts:zero(5)};
  assert.equal(outcome(empty,ticket).amount,null);
  assert.equal(outcome({...a,payouts:[]},ticket).amount,null);
  const partial=historical([empty,b,c],ticket);
  assert.deepEqual([partial.hits,partial.missing,partial.won,partial.net],[3,1,null,null]);
  assert.equal(outcome({...a,payouts:[0,200000,7000,200]},ticket).amount,null);
  const noRounds={...a,rounds:null};
  const r=outcome(noRounds,ticket);
  assert.deepEqual([r.turn,r.frame,r.amount],[null,null,null]);
  assert.equal(historical([noRounds],ticket).won,null);
});

test('Разрешённые множители и границы количества билетов и тиражей',()=>{
  assert.deepEqual(MULTIPLIERS,[1,2,3,4,5,10,20,30,50,100]);
  assert.equal(PRICE,100);
  for(const m of MULTIPLIERS)for(const n of [1,100])for(const count of seq(7)){
    assert.deepEqual(quote(n,m,count),{one:n*m*100,cost:n*m*count*100});
    assert.deepEqual(quote(n,m,count,95),{one:n*m*95,cost:n*m*count*95});
  }
  for(const args of [[0,1,1],[101,1,1],[1.5,1,1],[1,6,1],[1,1,0],[1,1,8],[1,1,6.1],[1,1,1,0],
                     [1,1,1,NaN],[100,100,7,Number.MAX_VALUE],[100,100,7,9000000000]]){
    assert.throws(()=>quote(...args));
  }
});

// Полная перестройка каждого окна, без общих счётчиков с предыдущей целью.
function referenceForecast(window){
  const count=zero(76),seen=Array(76).fill(-1);
  for(const [i,d] of window.entries())for(const n of d.numbers){count[n]++;seen[n]=i;}
  function fill(score){
    const t=zero(24);
    for(let i=0;i<5;i++){
      const column=seq(15,1+15*i).sort((a,b)=>score(a)-score(b)||a-b);
      for(const [j,key] of board[5+i].entries())t[key]=column[j];
    }
    return t;
  }
  return {frequent:fill(n=>-count[n]),rare:fill(n=>count[n]),overdue:fill(n=>seen[n])};
}

const probabilities=seq(76,0).map(lineP);
function referenceScore(draws,picks){
  let cost=0,confirmed=0,hits=0,missing=0,frames=0,unknownRounds=0,expected=0;
  const distribution=zero(5),matched=zero(25);
  for(const [i,d] of draws.entries()){
    const r=control(d,picks[i]);
    if(d.price==null)cost=null;else if(cost!==null)cost+=d.price;
    if(r.lineMove!==null)hits++;
    if(r.frame)frames++;
    if(r.amount===null||r.frame)missing++;
    if(r.amount!==null)confirmed+=r.amount;
    if(r.turn===null)unknownRounds++;else distribution[r.turn]++;
    matched[r.matched]++;
    expected+=probabilities[d.numbers.length];
  }
  const tested=draws.length,won=missing?null:confirmed;
  return {cost,confirmed,hits,missing,frames,unknownRounds,expected,distribution,matched,tested,
    rate:tested?hits/tested:null,won,net:cost===null||won===null?null:won-cost};
}
function verifyLedger(actual,expected){
  const {expected:p,...rest}=actual,{expected:q,...want}=expected;
  assert.deepEqual(rest,want);
  close(p,q,1e-8);
}
function verifyBacktest(draws,window,limit){
  const r=backtest(draws,{window,limit}),eligible=[];
  let run=0;
  for(let i=0;i<draws.length;i++){
    run=i>0&&draws[i].id===draws[i-1].id+1?run+1:1;
    if(run>window)eligible.push(i);
  }
  const ids=eligible.slice(-limit),targets=ids.map(i=>draws[i]);
  assert.deepEqual([r.eligible,r.tested,r.firstId,r.lastId],
    [eligible.length,ids.length,targets[0]?.id??null,targets.at(-1)?.id??null]);
  // Цель i не входит в окно, которое заканчивается на i-1.
  const picks=ids.map(i=>referenceForecast(draws.slice(i-window,i)));
  for(const key of methods)verifyLedger(r[key],referenceScore(targets,picks.map(p=>p[key])));
  const next=forecast(draws,{window});
  assert.deepEqual([next.ready,next.available],[run>=window,run]);
  if(run>=window)assert.deepEqual(next,{ready:true,available:run,...referenceForecast(draws.slice(-window))});
  return r;
}

const synthetic=seq(135).map(i=>{
  const pool=seq(75),style=sample[i%sample.length];
  let seed=i*163;
  for(let k=0;k<75;k++){
    seed=(seed*48271)%2147483647;
    const j=k+seed%(75-k);
    [pool[k],pool[j]]=[pool[j],pool[k]];
  }
  return {...style,id:i,numbers:pool.slice(0,style.numbers.length)};
});

test('Статистика числа, номер хода и паузы на границах разрывов',()=>{
  const a=pattern(board[0],5,11),b=pattern(board[1],5,12);
  const draws=[a,b,{...a,id:13},{...b,id:17},{...b,id:18,rounds:null}];
  const r=analyze(draws);
  assert.deepEqual([r.count,r.firstId,r.lastId,r.missing,r.absent,r.meanMoves],[5,11,18,3,1,35]);
  assert.deepEqual(r.lengths,[{value:35,hits:5}]);
  const x=r.numbers[0];
  assert.deepEqual([x.value,x.hits,x.current,x.currentCensored,x.record,x.lastId,x.average,x.early,x.rate],[1,2,2,true,1,13,1,2,.4]);
  assert.deepEqual([r.numbers[1].record,r.numbers[1].current,r.numbers[1].currentCensored],[0,0,false]);
  assert.deepEqual([r.numbers[2].hits,r.numbers[2].current,r.numbers[2].currentCensored],[0,2,true]);
  assert.deepEqual(forecast(draws,{window:3}),{ready:false,available:2});
  const empty=analyze([]);
  assert.deepEqual([empty.count,empty.firstId,empty.lastId,empty.meanMoves,empty.meanLine],[0,null,null,null,null]);
  assert.deepEqual([empty.numbers[0].rate,empty.numbers[0].average,empty.numbers[0].record],[null,null,null]);
  assert.equal(historical([],ticket).rate,null);
});

test('Порядок чисел внутри столбцов, разрешение ничьих, пропуски и лимит',()=>{
  const gap=synthetic.map((r,i)=>({...r,id:r.id+7*Math.floor(i/45)}));
  for(const window of [1,3,17,44,45])for(const limit of [0,1,25]){
    verifyBacktest(gap,window,limit);
  }
  const tied=[{id:1,numbers:seq(75),price:100,rounds:[28,5,10,25,75],payouts:zero(5)}];
  const f=forecast(tied,{window:1});
  for(const key of methods)assert.deepEqual(f[key],ticket);
  assert.deepEqual(forecast([]),{ready:false,available:0});
  assert.equal(backtest([]).frequent.rate,null);
  for(const key of methods){
    const p=forecast(synthetic,{window:50})[key];
    assert.ok(validTicket(p));
    for(let j=0;j<5;j++)for(const ix of board[j+5])assert.equal(Math.floor((p[ix]-1)/15),j);
  }
});

test('Изменение будущего тиража меняет результат, но не билет для проверки',()=>{
  const history=synthetic.slice(0,20);
  for(const method of methods){
    const pick=referenceForecast(history)[method];
    const other=seq(75).filter(n=>!pick.includes(n));
    for(const [line,move,turn] of [[0,5,1],[7,10,2],[11,25,3],[2,35,4]]){
      const patternBalls=board[line].map(ix=>pick[ix]),last=patternBalls.pop(),n=move-patternBalls.length-1;
      const numbers=patternBalls.concat(other.slice(0,n),last,other.slice(n,n+35-move));
      const target={...pattern(board[0],5,21),numbers};
      const r=backtest([...history,target],{window:20});
      assert.equal(r.tested,1);
      assert.equal(r[method].distribution[turn],1);
      assert.equal(r[method].won,target.payouts[turn]);
    }
  }
});

test('Неверные билеты, номера, тиражи, длины туров, лимиты и окна',()=>{
  const sparse=[...ticket];delete sparse[9];
  for(const bad of [null,{},[],seq(23),seq(25),sparse,[0,...seq(23)],[76,...seq(23)],[1,...seq(23)],['24',...seq(23)],[3.5,...seq(23)]]){
    assert.equal(validTicket(bad),false);
    assert.equal(typicalColumns(bad),false);
    assert.throws(()=>outcome(sample[0],bad));
    assert.throws(()=>historical([],bad));
  }
  for(const m of [-1,76,NaN,null,1.5,'1',Infinity]){
    assert.throws(()=>lineProbability(m));
    assert.throws(()=>frameProbability(m));
  }
  assert.equal(lineProbability(0),0);
  assert.equal(frameProbability(0),0);
  const d=pattern(board[0],6);
  const invalid=[{id:0},{id:'1'},{id:Number.MAX_SAFE_INTEGER+1},{numbers:[]},{numbers:[0,...seq(34)]},
    {numbers:[76,...seq(34)]},{numbers:[1,...seq(34)]},{price:0},{price:Infinity},
    {rounds:[23,6,15,28]},{rounds:[23,6,6,28,35]},{rounds:[23,6,15,28,34]},{rounds:[36,6,15,28,35]},
    {rounds:[23,6,,28,35]}];
  for(const rows of [[null],[d,d],[sample[1],d],...invalid.map(bad=>[{...d,...bad}])]){
    for(const fn of [analyze,forecast,backtest,a=>historical(a,ticket)])assert.throws(()=>fn(rows));
  }
  for(const window of [0,-1,'1',1.5,10001,NaN])for(const fn of [forecast,backtest])assert.throws(()=>fn([],{window}));
  for(const limit of [-1,'1',0.5,Infinity])assert.throws(()=>backtest([],{limit}));
});

test('Статистика 4 725 ходов и частот за первые пять ходов в каждом тираже',()=>{
  const stats=analyze(sample);
  assert.deepEqual([stats.count,stats.missing,stats.absent,stats.formats.length],[135,0,0,1]);
  assert.deepEqual(stats.lengths,[{value:35,hits:135}]);
  assert.equal(stats.meanMoves,35);
  close(stats.meanLine,lineP(35));
  assert.deepEqual(stats.formats[0],{rounds:[28,5,10,25,35],count:135,firstId:1,lastId:135});
  for(const v of stats.numbers) {
    const positions=sample.map(d=>d.numbers.indexOf(v.value)+1).filter(p=>p>0);
    assert.equal(v.hits,positions.length);
    assert.equal(v.early,positions.filter(p=>p<=5).length);
    assert.equal(v.average,positions.reduce((a,b)=>a+b,0)/positions.length);
    assert.equal(v.current,134-sample.findLastIndex(d=>d.numbers.includes(v.value)));
  }
  assert.equal(stats.numbers.reduce((k,r)=>k+r.early,0),675);
  const firstSix=analyze([sample[0]]).numbers;
  assert.equal(firstSix[sample[0].numbers[4]-1].early,1);
  assert.equal(firstSix[sample[0].numbers[5]-1].early,0);
  verifyLedger(historical(sample,ticket),referenceScore(sample,sample.map(()=>ticket)));
});

test('Без подглядывания. Все 85 целей №51–135 по трём методам и независимое воспроизведение каждой линии',()=>{
  const full=verifyBacktest(sample,50,0);
  assert.deepEqual([full.eligible,full.tested,full.firstId,full.lastId],[85,85,51,135]);
  const modeled=verifyBacktest(sample.map(tariff),50,0);
  assert.deepEqual(methods.map(m=>[full[m].hits,full[m].cost,full[m].won,full[m].net,full[m].missing]),
    [[23,8500,2400,-6100,0],[25,8500,9800,1300,0],[28,8500,3600,-4900,0]]);
  assert.deepEqual(methods.map(m=>full[m].distribution),[[62,0,0,1,22],[60,0,1,4,20],[57,0,0,8,20]]);
  for(const m of methods)assert.deepEqual(full[m],modeled[m]);
  for(let i=50;i<sample.length;i++) {
    const ref=referenceForecast(sample.slice(i-50,i));
    const actual=forecast(sample.slice(0,i));
    const single=backtest(sample.slice(i-50,i+1));
    for(const m of methods) {
      assert.deepEqual(actual[m],ref[m]);
      assert.equal(typicalColumns(actual[m]),true);
      verifyOutcome(sample[i],ref[m]);
      verifyLedger(single[m],referenceScore([sample[i]],[ref[m]]));
    }
  }
});

test('Цена с копейками сохраняется за билет, тираж и всю серию',()=>{
  for(const [n,price,sum] of [[1,75.01,75.01],[7,10.01,70.07],[3,99.99,299.97]]){
    assert.deepEqual(quote(n,1,1,price),{one:sum,cost:sum});
  }
  for(const k of [1,7,29,101,1001,7501,9999,10105]){
    for(const m of MULTIPLIERS)for(const n of [1,7,100])for(const d of [1,7]){
      assert.deepEqual(quote(n,m,d,k/100),{one:k*m*n/100,cost:k*m*n*d/100});
    }
  }
  for(const price of [0,0.001,75.013,-1,Infinity,NaN,Number.MAX_SAFE_INTEGER]){
    assert.throws(()=>quote(1,1,1,price));
  }
});
