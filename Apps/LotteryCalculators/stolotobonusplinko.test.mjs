import test from 'node:test';
import assert from 'node:assert/strict';
import {distribution,evaluate,parseValue,simulate,restoreDraft,outcomeRates} from './stolotobonusplinko.mjs';

test('Плинко · длинный ввод не превращается в другие числа в черновике',()=>{
  const raw={rows:1,right:' 100,0001',cost:' 999999,9999 ',rates:{1:[' 999999,9999','999999,99999']}};
  const saved=restoreDraft(raw);
  assert.ok(parseValue(saved.right)>100);
  assert.equal(parseValue(saved.cost),999999.9999);
  assert.deepEqual(saved.rates[1],raw.rates[1]);
  assert.deepEqual(saved.rates[1].map(parseValue),[999999.9999,null]);
  assert.equal(restoreDraft({right:'50,123456789'}).right,'50,123456789');
});
test('Плинко · точные границы зависят от достижимых ячеек',()=>{
  const rates=(probs,mults)=>outcomeRates(probs,mults,evaluate(probs,mults,10));
  for(const p of [0,.000001,.0001,.3,.999999,1]){
    const probs=distribution(8,p);
    const flat=evaluate(probs,Array(9).fill(1),10);
    assert.deepEqual(flat,{mean:1,above:0,below:0,net:0});
    assert.deepEqual(rates(probs,Array(9).fill(2)),{above:'100%',below:'0%'});
    assert.deepEqual(rates(probs,Array(9).fill(0)),{above:'0%',below:'100%'});
  }
  const rare=distribution(8,.0001),common=Array(8);
  assert.deepEqual(rates(rare,[...common.fill(2),0]),{above:'>99,9999%',below:'<0,0001%'});
  assert.deepEqual(rates(rare,[...common.fill(0),2]),{above:'<0,0001%',below:'>99,9999%'});
  assert.deepEqual(rates(rare,[...common.fill(2),1]),{above:'>99,9999%',below:'0%'});
  assert.deepEqual(rates([0,1],[0,2]),{above:'100%',below:'0%'});
});

test('Плинко · размер серии в сохранённых и прежних черновиках',()=>{
  const older={rows:4,right:'25',cost:'13,75',rates:{4:['0','2','4','6','8']}};
  for(const trials of [100,1000,10000,100000]){
    const saved=restoreDraft({...older,trials});
    assert.equal(saved.trials,trials);
    assert.deepEqual(restoreDraft(JSON.parse(JSON.stringify(saved))),saved);
  }
  for(const trials of [undefined,null,'10000',0,1.5,5000,100001,[],{}]){
    const saved=restoreDraft({...older,trials});
    assert.equal(saved.trials,1000);
    for(const key of ['rows','right','cost'])assert.equal(saved[key],older[key]);
    assert.deepEqual(saved.rates[4],older.rates[4]);
  }
  assert.equal(restoreDraft(null).trials,1000);
});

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
