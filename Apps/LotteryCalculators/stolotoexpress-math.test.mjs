import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {
  PRICE, MULTIPLIERS, quote, validTicket, outcome, lineProbability, frameProbability,
  analyze, historical, forecast, backtest,
} from './stolotoexpress-math.mjs';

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
// По одной реальной записи на каждое сочетание границ плюс тираж с джекпотом.
// Источник https://www.lotonews.ru/draws/archive/rocketbingo
const sample=archiveRows(`
58414|2024-05-25 07:47:30|36,63,59,2,8,18,56,34,74,45,67,60,40,22,71,19,10,61,21,5,3,50,47,54,64,48,65,38,41,53,35,14,70,7,12|60|0,0,1200,120,90|30,6,15,28,35
59252|2024-06-11 22:47:30|46,61,1,12,8,69,73,23,63,70,74,60,38,16,3,5,40,34,9,52,10,65,4,28,59,68,30,49,75,53,22,2,41,58,11|60|29179932,0,1200,120,120|30,6,15,28,35
59495|2024-06-17 00:17:30|75,28,41,33,3,39,65,25,67,59,27,69,11,7,5,35,12,62,16,66,15,14,74,17,21,8,45,36,2,23,26,38,34,50,42|60|0,0,1200,120,90|28,6,15,28,35
63614|2025-06-06 20:47:30|53,7,67,20,54,8,14,56,33,57,13,50,35,48,29,62,52,5,72,32,21,10,61,74,26,40,63,38,16,68,49,42,27,28,59,11,34,69,12,65|100|0,25000,2622,340,245|25,6,15,28,40
63849|2025-07-06 20:47:30|8,20,13,1,11,4,36,48,12,74,45,21,10,42,29,14,51,23,55,44,60,53,25,5,37,43,33,67,39,27,65,2,16,64,15,3,57,46,6,56,18,73,52,58,66,40,28,31,68,22,35,62,63,9,38,59,71,26,34,19,41,69,70,72,49,17,47,32,50,30,24|100|0,20000,600,200,50|25,6,15,28,71
64306|2025-08-28 11:47:30|69,32,52,6,50,75,19,37,26,45,38,33,28,67,51,55,56,12,23,1,3,4,70,47,8,5,53,65,2,21,66,71,48,49,15|100|0,0,1000,300,300|23,6,15,28,35
64496|2025-09-21 20:47:30|45,6,55,66,12,32,52,44,60,2,56,72,26,13,40,20,63,47,41,74,5,57,7,8,19,29,42,36,70,9,10,1,18,50,71,35,43,53,31,67,68,64,62,51,59,49,33,65,69,28,73,46,75,37,61,17,27,38,24,11,14,22,48,25,16,4,54,21,23,15,3|100|0,0,600,200,50|23,6,15,28,71
67861|2026-04-27 08:47:30|41,51,4,49,17,67,26,32,75,23,69,20,31,25,68,38,66,13,19,27,54,11,15,30,59,45,21,61,9,50,33,8,24,6,2,58,64,71,1,39,62|75|0,0,1500,150,75|23,6,15,28,41
68647|2026-06-15 11:47:30|47,27,37,16,5,31,38,3,56,4,42,72,60,15,35,13,67,45,44,34,53,49,65,48,19,46,10,33,55,63,7|75|0,0,3000,300,150|23,6,15,25,31
70007|2026-08-24 13:47:30|56,32,53,46,74,29,6,36,3,18,28,13,38,62,34,54,35,15,42,73,41,68,22,11,49,48,72,33,70,71,14,67|75|0,0,1500,225,225|23,6,15,25,32
70097|2026-08-27 13:47:30|54,71,40,36,50,20,66,43,49,61,4,1,57,52,23,72,2,15,33,68,47,31,13,44,5,7,60,8,67,69,48,19,22,34,62,59,14,16,37,39,41,18|100|0,0,1500,200,100|23,6,15,28,42
70720|2026-09-17 11:17:30|15,18,72,47,22,57,50,5,29,12,68,51,36,40,20,23,14,19,2,37,44,46,43,31,6,65,30,63,26,10,55,58,66|75|0,15000,1500,225,225|23,6,15,25,33
`);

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
  return {id,numbers,price:75,rounds:[23,6,15,28,35],payouts:[500000000,15000,1500,150,120]};
}

test('Двенадцать линий выигрывают ровно в первом подходящем туре, включая ход на границе',()=>{
  assert.equal(validTicket(ticket),true);
  for(const cells of board){
    for(const [move,turn] of [[6,1],[7,2],[15,2],[16,3],[28,3],[29,4],[35,4]]){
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
  assert.deepEqual([early.lineMove,early.turn,early.amount],[4,1,15000]);
});

test('Рамка учитывается отдельно. Своевременная рамка не доказывает первенство билета',()=>{
  for(const cutoff of [23,25,28,30]){
    for(const move of [cutoff-1,cutoff,cutoff+1]){
      const draw=pattern(border,move);
      draw.rounds[0]=cutoff;
      const r=verifyOutcome(draw,ticket);
      assert.deepEqual([r.matched,r.frameMove,r.frame,r.turn,r.amount],[16,move,move<=cutoff,1,15000]);
      const h=historical([draw],ticket);
      assert.equal(h.hits,1);
      assert.equal(h.cost,75);
      assert.equal(h.won,move<=cutoff?null:15000);
      assert.equal(h.net,move<=cutoff?null:14925);
    }
  }
  const win=sample.find(r=>r.id===59252);
  assert.equal(win.payouts[0],29179932);
  assert.deepEqual(win.rounds,[30,6,15,28,35]);
});

test('Неизвестные выплаты, ход без разметки туров и денежный результат',()=>{
  const a=pattern(board[0],15,1),b=pattern(board[1],28,2),c=pattern(board[2],35,3);
  a.price=60;b.price=70;c.price=100;
  const h=historical([a,b,c],ticket);
  assert.deepEqual([h.tested,h.hits,h.cost,h.missing,h.rate,h.net,h.won],[3,3,230,0,1,1540,1770]);
  const empty={...a,payouts:zero(5)};
  assert.equal(outcome(empty,ticket).amount,null);
  assert.equal(outcome({...a,payouts:[]},ticket).amount,null);
  const partial=historical([empty,b,c],ticket);
  assert.deepEqual([partial.hits,partial.missing,partial.won,partial.net],[3,1,null,null]);
  assert.equal(outcome({...a,payouts:[0,15000,1500,150]},ticket).amount,null);
  const noRounds={...a,rounds:null};
  const r=outcome(noRounds,ticket);
  assert.deepEqual([r.turn,r.frame,r.amount],[null,null,null]);
  assert.equal(historical([noRounds],ticket).won,null);
});

test('Разрешённые множители и границы количества билетов и тиражей',()=>{
  assert.deepEqual(MULTIPLIERS,[1,2,3,4,5,10,20,30,50,100]);
  assert.equal(PRICE,75);
  for(const m of MULTIPLIERS)for(const n of [1,100])for(const count of [1,5]){
    const q=quote(n,m,count,75);
    assert.equal(q.one,n*m*75);
    assert.equal(q.cost,n*m*75*count);
  }
  for(const args of [[0,1,1,75],[101,1,1,75],[1.5,1,1,75],[1,6,1,75],[1,1,0,75],[1,1,6,75],[1,1,1,0],[1,1,1,NaN],[100,100,5,Number.MAX_VALUE]]){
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

test('Каждый из одиннадцати архивных форматов использует свою последнюю границу тура',()=>{
  const formats=sample.filter(d=>d.id!==59252);
  assert.equal(new Set(formats.map(d=>String(d.rounds))).size,11);
  for(const d of sample){
    assert.equal(d.numbers.length,d.rounds[4]);
    verifyOutcome(d,ticket);
    const late={...d,numbers:[...d.numbers]};
    const pick=late.numbers.slice(0,24);
    // Оставляем ровно одну готовую горизонталь только последним ходом, когда это возможно.
    const absent=seq(75).filter(x=>!d.numbers.includes(x));
    if(absent.length>=19){
      pick.splice(0,24,...d.numbers.slice(0,4),d.numbers.at(-1),...absent.slice(0,19));
      const result=verifyOutcome(late,pick);
      assert.deepEqual([result.lineMove,result.turn],[d.numbers.length,4]);
    }
  }
  const r=analyze(sample);
  assert.equal(r.formats.length,11);
  assert.deepEqual(r.lengths.map(x=>x.value),[31,32,33,35,40,41,42,71]);
});

test('Порядок чисел внутри столбцов, разрешение ничьих, пропуски и лимит',()=>{
  const gap=synthetic.map((r,i)=>({...r,id:r.id+7*Math.floor(i/45)}));
  for(const window of [1,3,17,44,45])for(const limit of [0,1,25]){
    verifyBacktest(gap,window,limit);
  }
  const tied=[{id:1,numbers:seq(75),price:75,rounds:[23,6,15,28,75],payouts:zero(5)}];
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
    for(const [line,move,turn] of [[0,6,1],[7,15,2],[11,28,3],[2,35,4]]){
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

// Обязательный путь при явном задании через окружение. В остальных случаях
// автономные тесты можно запускать без файла и без сетевого доступа.
const archive=process.env.STOLOTO_EXPRESS_ARCHIVE||new URL('../../Scripts/DrawArchives/stoloto-rocketbingo/archive.txt',import.meta.url);
if(process.env.STOLOTO_EXPRESS_ARCHIVE||existsSync(archive)){
  test('Архив №58414–73413. Все 15 000 строк и 14 950 целей каждого метода',()=>{
    const draws=archiveRows(readFileSync(archive,'utf8')).filter(d=>d.id>=58414&&d.id<=73413);
    assert.deepEqual(draws.map(d=>d.id),seq(15000,58414));
    const selected=new Set(sample.map(d=>d.id));
    assert.deepEqual(draws.filter(d=>selected.has(d.id)),sample);
    const a=analyze(draws);
    assert.deepEqual([a.count,a.missing,a.absent,a.formats.length],[15000,0,0,11]);
    assert.deepEqual(a.lengths.map(x=>[x.value,x.hits]),[[31,744],[32,42],[33,202],[35,13293],[40,1],[41,209],[42,28],[71,481]]);
    assert.equal(draws.find(d=>d.id===64305).rounds[0],28);
    assert.ok(draws.filter(d=>d.id>=64306).every(d=>d.rounds[0]===23));
    const seen=zero(75),early=zero(75),positions=zero(75);
    let moves=0,p=0;
    for(const d of draws){
      assert.equal(d.numbers.length,d.rounds[4]);
      assert.equal(d.payouts.length,5);
      moves+=d.numbers.length;
      p+=probabilities[d.numbers.length];
      for(const [i,n] of d.numbers.entries()){
        seen[n-1]++;positions[n-1]+=i+1;if(i<15)early[n-1]++;
      }
    }
    for(const [i,x] of a.numbers.entries())assert.deepEqual([x.hits,x.early,x.average],[seen[i],early[i],positions[i]/seen[i]]);
    close(a.meanMoves,moves/15000);
    close(a.meanLine,p/15000);
    verifyLedger(historical(draws,ticket),referenceScore(draws,draws.map(()=>ticket)));
    const full=verifyBacktest(draws,50,0);
    assert.deepEqual([full.eligible,full.tested,full.firstId,full.lastId],[14950,14950,58464,73413]);
  });
}

test('Цена с копейками сохраняется за билет, тираж и всю серию',()=>{
  for(const [n,price,sum] of [[1,75.01,75.01],[7,10.01,70.07],[3,99.99,299.97]]){
    assert.deepEqual(quote(n,1,1,price),{one:sum,cost:sum});
  }
  for(const k of [1,7,29,101,1001,7501,9999,10105]){
    for(const m of MULTIPLIERS)for(const n of [1,7,100])for(const d of [1,5]){
      assert.deepEqual(quote(n,m,d,k/100),{one:k*m*n/100,cost:k*m*n*d/100});
    }
  }
  for(const price of [0,0.001,75.013,-1,Infinity,NaN,Number.MAX_SAFE_INTEGER]){
    assert.throws(()=>quote(1,1,1,price));
  }
});
