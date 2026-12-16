import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as pro from './stolotopro-math.mjs';
import * as ultra from './stolotoultra-math.mjs';

const ticket={numbers:[1,2,3,4,5,6,7,8],bonus:1};
const counts=(...values)=>Array.from({length:18},(_,i)=>values[i]||0);
test('Рапидо Про — цена, девять категорий и отсутствие подстановки старого приза',()=>{
  assert.equal(pro.PRICE,250);
  const x=pro.model(counts(0,0,1,1,1,1,1,1,1));
  assert.equal(x.cost,1750);
  assert.equal(x.payout,62500+12500+2500+1250+750+500+250);
  assert.equal(x.net,x.payout-1750);
  for(const vector of [counts(1),counts(0,1)]){
    const y=pro.model(vector);
    assert.equal(y.hits,1);
    assert.equal(y.net,null);
    assert.equal(y.payout,null);
    assert.equal(y.roi,null);
  }
  assert.equal(ultra.model(counts(0,1)).payout,195000);
});
test('Рапидо Про — за прошлый тираж сумма категории 8+0 берётся из его таблицы',()=>{
  const results=pro.historical([{id:1,numbers:ticket.numbers,bonus:3,price:250,payouts:[0,250000,0,0,0,0,0,0,0]}],ticket);
  assert.equal(results.net,249750);
  assert.equal(pro.matches(ticket,{...ticket,bonus:4}).index,1);
});
test('Рапидо Про — стоимость развёрнутой ставки для всех размеров',()=>{
  for(let n=8,ways=1;n<=20;n++){
    if(n>8)ways=ways*n/(n-8);
    for(let b=1;b<=4;b++){
      const s=pro.systemTicket(n,b);
      assert.equal(s.lines,ways*b);assert.equal(s.cost,250*ways*b);
      assert.equal(s.jackpot,ways*b/503880);
      assert(s.prize>=s.jackpot && s.prize<=1);
    }
  }
});
test('Рапидо Про — реальный архив, проверка 250 прогнозов без будущих данных',()=>{
  const data=readFileSync(new URL('../../Scripts/DrawArchives/stoloto-rapido-pro/archive.txt',import.meta.url),'utf8').trim().split(/\r?\n/).filter(row=>{
    const id=Number(row.split('|',1)[0]);return id>=379203&&id<=379502;
  }).map(line=>{
    const [id,stamp,numbers,bonus,price,payouts]=line.split('|');
    return {id:+id,stamp,numbers:numbers.split(',').map(Number),bonus:+bonus,price:+price,payouts:payouts?payouts.split(',').map(Number):null};
  });
  assert.equal(data.length,300);
  assert.equal(data.at(-1).price,250);
  assert.deepEqual(data.at(-1).payouts.slice(4),[2500,1250,750,500,250]);
  const output=pro.backtest(data,{window:50,limit:0});
  assert.equal(output.tested,250);
  for(const method of ['frequent','rare','overdue']){
    const ref=counts();
    for(let i=50;i<data.length;i++){
      const selected=pro.forecast(data.slice(i-50,i),50)[method];
      const n=selected.numbers.filter(v=>data[i].numbers.includes(v)).length;
      ref[(8-n)*2+Number(selected.bonus!==data[i].bonus)]++;
    }
    assert.deepEqual(output[method].distribution,ref);
    assert.equal(output[method].cost,62500);
  }
});
