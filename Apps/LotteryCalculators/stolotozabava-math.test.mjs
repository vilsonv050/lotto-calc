import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {compareTickets,game} from './stolotozabava-math.mjs';

const a=Array.from({length:12},(_,i)=>i+1),b=game.complement(a);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-12,`${x} ≠ ${y}`);
test('Забава · 12 из 24, зеркальные призы и стоимость',()=>{
  assert.equal(game.TOTAL,2704156);
  assert.deepEqual(game.PAYOUTS,[null,30000,3000,600,150,0,0,0,150,600,3000,30000,null]);
  assert.equal(game.ticketSeries(3,5,30).cost,67500);
  assert.throws(()=>game.ticketSeries(3,2,7));
  assert.equal(game.drawPayout(1,{payouts:[0,0,3000,600,150]}),null);
  assert.equal(game.drawPayout(8,{payouts:[0,0,2200,440,110]}),110);
  assert.equal(game.drawPayout(6,{payouts:[0,0,2200,440,110]}),0);
});
test('Забава · совпадающие и противоположные наборы имеют общую категорию',()=>{
  for(const other of [a,b])for(const draws of [1,3,5]){
    const p=compareTickets(a,other,draws,2);
    near(p.either,p.both);
    near(p.either,1-(1-game.PRIZE_P)**draws);
    near(p.jackpot,1-(1-game.JACKPOT_P)**draws);
    assert.equal(p.cost,600*draws);
  }
  assert.throws(()=>compareTickets([...a.slice(1),2],b));
  assert.throws(()=>compareTickets(a,b,0));
});
test('Забава · для всех 13 пересечений совместная вероятность совпадает с прямым перебором',()=>{
  // Все C(24,12) масок в порядке возрастания. Категории считаем независимо.
  const bits=new Uint8Array(4096);
  for(let i=1;i<bits.length;i++)bits[i]=bits[i>>1]+(i&1);
  const win=k=>k<=4||k>=8;
  const checks=Array.from({length:13},(_,k)=>{
    const y=[...a.slice(0,k),...b.slice(k)];
    return {p:compareTickets(a,y),mask:y.reduce((m,x)=>m|(1<<(x-1)),0),both:0,either:0,jackpot:0};
  });
  let n=0;
  for(let m=4095;m<1<<24;){
    const hits=bits[m&4095];
    for(const c of checks){
      const other=m&c.mask,second=bits[other&4095]+bits[other>>>12];
      if(win(hits)&&win(second))c.both++;
      if(win(hits)||win(second))c.either++;
      if(hits===12||hits===0||second===12||second===0)c.jackpot++;
    }
    const low=m&-m,r=m+low;
    m=r|(((m^r)>>>2)/low);n++;
  }
  assert.equal(n,2704156);
  for(const {p,both,either,jackpot} of checks)assert.deepEqual(p.counts,{both,either,jackpot});
});
const url=new URL('../../Scripts/DrawArchives/stoloto-all/archive.txt',import.meta.url);
test('Забава · проверка на историческом отрезке общего архива без будущих данных',{skip:!existsSync(url)},()=>{
  const rows=readFileSync(url,'utf8').trim().split(/\r?\n/).map(s=>{
    const [id,,nums,price,pays]=s.split('|');
    return {id:+id,numbers:nums.split(',').map(Number),price:+price,payouts:pays?.split(',').map(Number)};
  }).filter(d=>d.id>=188725&&d.id<=193774);
  assert.equal(rows.length,5050);
  const slice=rows.slice(-300);
  const test=game.backtest(slice,{window:50,limit:0});
  assert.equal(test.tested,250);
  const methods=['frequent','rare','overdue'];
  assert.deepEqual(methods.map(k=>[test[k].historical.hits,test[k].historical.cost,test[k].historical.won]),[[52,30080,14520],[51,30080,11510],[45,30080,9690]]);
  assert.deepEqual(game.forecast(slice,50).frequent,[3,4,6,7,9,10,11,12,13,19,20,21]);
  const all=game.backtest(rows,{window:50});
  assert.deepEqual(methods.map(k=>[all[k].historical.hits,all[k].historical.knownWon,all[k].historical.missingPayouts,all[k].historical.net]),[[1139,561310,4,null],[1165,569908,2,null],[1149,530175,2,null]]);
});
