import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,existsSync } from 'node:fs';
import { METHODS,validTicket,standardTicket,probabilities,quote,outcome,analyze,historical,
  sampleTicket,forecast,backtest } from './stolotoshoe-math.mjs';

const seq=(n,start=1)=>Array.from({length:n},(_,i)=>i+start);
const sample=[1,16,23,35,40,4,12,22,38,42,2,14,21,36,45];
const draw=(id,numbers,rounds=null,price=100)=>({id,numbers,rounds,price,notPlayed:seq(45).filter(x=>!numbers.includes(x))});
function parse(line){
  const [id,stamp,ns,price,pay,ends,left]=line.split('|');
  const nums=v=>v?v.split(',').map(Number):[];
  return {id:+id,date:stamp.split(' ')[0],time:stamp.split(' ')[1],numbers:nums(ns),price:+price,
    payouts:nums(pay),rounds:nums(ends),notPlayed:nums(left)};
}
function choose(n,k){
  if(k<0||k>n)return 0;
  let c=1;
  for(let i=1;i<=Math.min(k,n-k);i++)c=c*(n-i+1)/i;
  return c;
}
test('Проверка всех 46 позиций прямым перебором количества совпадений в каждой строке',()=>{
  for(const m of seq(46,0)){
    const sums=[0,0,0];
    for(let a=0;a<=5;a++)for(let b=0;b<=5;b++)for(let c=0;c<=5;c++){
      const count=[a,b,c].filter(x=>x===5).length;
      const weight=choose(5,a)*choose(5,b)*choose(5,c)*choose(30,m-a-b-c);
      for(let i=0;i<count;i++)sums[i]+=weight;
    }
    const p=probabilities(m);
    for(const [i,k] of ['row','pair','ticket'].entries()){
      const exact=sums[i]/choose(45,m);
      assert.ok(Math.abs(p[k]-exact)<2e-15,`${m} ${k}`);
      if(m)assert.ok(p[k]>=probabilities(m-1)[k]);
    }
  }
  assert.equal(choose(45,15)/choose(20,15),22243771);
  assert.ok(Math.abs(probabilities(20).ticket*22243771-1)<1e-14);
  assert.throws(()=>probabilities(46),RangeError);
});
test('Любые две строки. Условие суперприза включительно до 20-го хода',()=>{
  for(const t of [15,19,20,21]){
    const ns=[...seq(5,11),...seq(5),...seq(t-15,16),...seq(5,6)];
    const r=outcome(draw(1,ns,[5,10,t]),seq(15));
    assert.deepEqual(r.lineMoves,[10,t,5]);
    assert.deepEqual([r.lineMove,r.pairMove,r.ticketMove],[5,10,t]);
    assert.deepEqual([r.lineMatch,r.pairMatch,r.ticketRound],[true,true,3]);
    assert.equal(r.special,t<=20);
  }
  assert.equal(outcome(draw(2,seq(14)),seq(15)).special,false);
});
test('Границы туров и полное закрытие учитываются отдельно от цены и выплат',()=>{
  const d=draw(1,seq(42),[7,19,25,42],150);
  d.payouts=[100,1000,2500000,150];
  const r=outcome(d,seq(15));
  assert.deepEqual([r.lineMatch,r.pairMatch,r.ticketRound],[false,false,0]);
  const h=historical([d,draw(2,seq(45))],seq(15));
  assert.equal(h.hits,2);assert.equal(h.unknownRounds,1);
  assert.equal(h.cost,250);assert.equal(h.won,null);assert.equal(h.net,null);
  assert.equal(historical([{...d,price:null}],seq(15)).cost,null);
  assert.deepEqual(quote(3,8,100),{one:300,cost:2400});
  assert.deepEqual(quote(100,2,null),{one:null,cost:null});
  assert.throws(()=>quote(101,1,100),RangeError);
});
test('Ошибки билета, остатка и источника',()=>{
  assert.equal(standardTicket(sample),true);
  assert.equal(standardTicket(seq(15)),false);
  for(const t of [[],[...seq(14),1],seq(15,0),[...seq(14),46],Array(15),seq(16),[...seq(14),1.2]]){
    assert.equal(validTicket(t),false);assert.throws(()=>historical([],t),RangeError);
  }
  const d=draw(2,seq(42));
  assert.throws(()=>analyze([d,d]),RangeError);
  assert.throws(()=>analyze([{...d,notPlayed:[1,44,45]}]),RangeError);
  assert.throws(()=>analyze([{...d,rounds:[6,19,43]}]),RangeError);
  assert.throws(()=>analyze([{...d,rounds:[6,5,42]}]),RangeError);
  assert.throws(()=>analyze([draw(1,[1,1,5,6])]),RangeError);
  assert.throws(()=>backtest([],{window:0}),RangeError);
});
test('Паузы обрываются при разрыве в номерах. Неполные интервалы исключаются из среднего',()=>{
  const a=analyze([draw(1,[1,2]),draw(2,[2]),draw(3,[2,1]),draw(5,[2]),draw(6,[3])]);
  assert.equal(a.missing,1);
  assert.equal(a.numbers[0].meanGap,1);
  assert.equal(a.numbers[0].record,1);
  assert.equal(a.numbers[0].current,2);
  assert.equal(a.numbers[0].currentCensored,true);
  assert.equal(a.numbers[1].current,1);
  assert.equal(a.numbers[1].currentCensored,false);
  assert.equal(a.numbers[0].average,1.5);
});
test('Прогноз и примеры сохраняют столбцы и пять разных чисел в каждой строке',()=>{
  const pred=forecast([draw(1,seq(45))],{window:1});
  assert.deepEqual(pred.frequent,[1,10,20,30,40,2,11,21,31,41,3,12,22,32,42]);
  assert.deepEqual(pred.frequent,pred.rare);
  for(const t of [...METHODS.map(m=>pred[m]),...seq(30).map(()=>sampleTicket())])assert.ok(standardTicket(t));
});
test('На каждом шаге используются только предыдущие непрерывные тиражи',()=>{
  const rows=seq(40).map(id=>draw(id>20?id+1:id,seq(45).filter(v=>(v*7+id)%11!==0),null,id+1));
  const result=backtest(rows,{window:5});
  assert.equal(result.tested,30);
  assert.equal(forecast(rows.slice(0,22),{window:5}).ready,false);
  for(const method of METHODS){
    const hits=Array(16).fill(0);
    for(let i=5;i<rows.length;i++){
      const prior=rows.slice(i-5,i);
      if(rows[i].id!==prior[0].id+5)continue;
      const t=forecast(prior,{window:5})[method];
      hits[outcome(rows[i],t).matched]++;
    }
    assert.deepEqual(hits,result[method].matched);
  }
  const last=backtest(rows,{window:5,limit:1});
  assert.equal(last.tested,1);
  assert.equal(last.lastId,41);
});
test('Реальные № 587 и 589 с разным числом туров и разными границами',()=>{
  const a=parse('587|2026-11-28 16:30:00|17,6,9,18,33,27,36,30,11,3,28,5,12,21,15,4,26,24,29,16,35,25,19,34,7,23,43,40,38,20,10,31,13,1,37,41,22,2,42,8,39,14|100|100,785,195,120,120,120,100,100,100|27,28,36,37,38,39,40,41,42|32,44,45'),b=parse('589|2026-12-12 16:30:00|14,37,40,8,32,2,43,12,31,13,6,3,22,44,18,42,23,7,11,34,9,27,1,41,4,36,21,28,45,24,10,30,26,16,38,17,19,15,39,35,33,25|100|1244,100000,10000,2500,1000,500,250,170,170,150,150,150,120,120,120,100,100,100|13,17,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42|5,20,29');
  const x=outcome(a,sample),y=outcome(b,sample);
  assert.deepEqual(a.rounds,[27,28,36,37,38,39,40,41,42]);
  assert.deepEqual(x.lineMoves,[34,39,null]);
  assert.equal(x.matched,14);assert.equal(x.ticketMove,null);
  assert.deepEqual(b.rounds.slice(0,3),[13,17,27]);
  assert.deepEqual(y.lineMoves,[40,35,29]);
  assert.equal(y.ticketRound,16);assert.equal(y.matched,15);
});

// В поставке контрольная выборка берётся из начального архива.
const archive=['../../Scripts/DrawArchives/stoloto-fzp/archive.txt','../archives/shoe.txt'].map(p=>new URL(p,import.meta.url)).find(p=>existsSync(p));
if(archive)test('Контрольный период № 471–589 и независимый прогноз на 69 тиражах',()=>{
  const rows=readFileSync(archive,'utf8').trim().split(/\r?\n/).map(parse).filter(d=>d.id>=471&&d.id<=589);
  assert.equal(rows.length,119);
  const a=analyze(rows),h=historical(rows,sample),pred=forecast(rows),r=backtest(rows);
  assert.deepEqual(a.lengths.map(v=>[v.value,v.hits]),[[42,107],[43,10],[44,2]]);
  assert.deepEqual([h.lines,h.pairs,h.hits,h.cost],[119,112,37,11900]);
  assert.equal(r.tested,69);
  assert.deepEqual(METHODS.map(m=>[r[m].lines,r[m].pairs,r[m].hits,r[m].cost]),[[69,56,16,6900],[69,53,14,6900],[69,61,23,6900]]);
  assert.deepEqual(pred.frequent,[7,12,21,36,40,2,17,28,30,45,4,11,24,33,44]);
  assert.deepEqual(pred.rare,[5,10,26,37,43,3,16,27,38,41,6,14,22,39,42]);
  assert.deepEqual(pred.overdue,[5,10,20,30,40,1,11,29,31,41,2,12,21,32,42]);
});
