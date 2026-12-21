import test from 'node:test';
import assert from 'node:assert/strict';
import {distribution,evaluate,parseValue,simulate} from './stolotobonusplinko.mjs';

test('Плинко · центр, края и точное распределение',()=>{
  assert.deepEqual(distribution(4,.5),[1,4,6,4,1].map(x=>x/16));
  assert.deepEqual(distribution(3,0),[1,0,0,0]);
  assert.deepEqual(distribution(2,1),[0,0,1]);
  for(let n=1;n<=16;n++)for(const p of [0,.01,.17,.5,.82,.99,1]){
    const a=distribution(n,p);
    assert.ok(Math.abs(a.reduce((s,x)=>s+x,0)-1)<1e-12);
    assert.ok(Math.abs(a.reduce((s,x,i)=>s+i*x,0)-n*p)<1e-12);
  }
});
test('Плинко · стоимость учитывается ровно один раз, пропуск не равен нулю',()=>{
  const v=distribution(2,.5);
  assert.deepEqual(evaluate(v,[0,1,3],10),{mean:1.25,above:.25,below:.25,net:2.5});
  assert.equal(evaluate(v,[0,null,3],10),null);
  assert.equal(evaluate(v,[1,1],10),null);
  assert.equal(evaluate(v,[0,0,0],.25).net,-.25);
});
test('Плинко · ограничения и ввод с запятой',()=>{
  for(const [n,p] of [[17,.5],[0,.3],[1.5,0],[2,-1],[5,NaN],[6,1.2]])assert.throws(()=>distribution(n,p));
  for(const x of ['','-1','1,2.1','1e3','1000000','0,00001'])assert.equal(parseValue(x),null);
  assert.equal(parseValue('0,8125'),.8125);
});
test('Плинко · независимая симуляция и границы',()=>{
  let i=0;
  assert.deepEqual(simulate(2,.5,4,()=>[.9,.8,.3,.7,.5,.2,.2,.1][i++]),[1,2,1]);
  assert.deepEqual(simulate(2,0,10),[10,0,0]);
  assert.deepEqual(simulate(2,1,100),[0,0,100]);
  assert.throws(()=>simulate(2,.5,100001));
});
