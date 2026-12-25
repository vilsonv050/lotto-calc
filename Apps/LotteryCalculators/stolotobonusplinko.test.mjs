import test from 'node:test';
import assert from 'node:assert/strict';
import {binOdds,sampleDeviation,displayAmounts,distribution,evaluate,parseValue,simulate,restoreDraft,outcomeRates} from './stolotobonusplinko.mjs';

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
  const rates=outcomeRates;
  for(const p of [0,.000001,.0001,.3,.999999,1]){
    const probs=distribution(8,p);
    const flat=evaluate(probs,Array(9).fill(1),10);
    assert.deepEqual(flat,{mean:1,above:0,below:0,net:0});
    const odds=binOdds(8,100*p);
    assert.deepEqual(rates(odds,Array(9).fill(2)),{above:'100%',below:'0%'});
    assert.deepEqual(rates(odds,Array(9).fill(0)),{above:'0%',below:'100%'});
  }
  const rare=binOdds(8,.01),common=Array(8);
  assert.deepEqual(rates(rare,[...common.fill(2),0]),{above:'>99,9999%',below:'<0,0001%'});
  assert.deepEqual(rates(rare,[...common.fill(0),2]),{above:'<0,0001%',below:'>99,9999%'});
  assert.deepEqual(rates(rare,[...common.fill(2),1]),{above:'>99,9999%',below:'0%'});
  assert.deepEqual(rates(binOdds(1,100),[0,2]),{above:'100%',below:'0%'});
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

test('Плинко · десятичная половина округляется от нуля после расчёта',()=>{
  assert.deepEqual(displayAmounts(1,50,[1,1.0001],1),{mean:'1,0001',payout:'1,0001',net:'0,0001'});
  assert.deepEqual(displayAmounts(1,50,[1,.9999],1),{mean:'1',payout:'1',net:'-0,0001'});
  assert.deepEqual(displayAmounts(1,50,[1,.9999],5),{mean:'1',payout:'4,9998',net:'-0,0003'});
  assert.equal(displayAmounts(1,50,[1,.9999],.9999).net,'0');
  const top=999999.9999;
  const large=displayAmounts(16,50,Array(17).fill(top),top);
  assert.equal(large.payout.replace(/\s/g,''),'999999999800');
  assert.equal(large.net.replace(/\s/g,''),'999998999800,0001');
  for(const p of [0,.0001,.01,49.9999,50,99.9999,100]){
    assert.deepEqual(displayAmounts(16,p,Array(17).fill(1),12.3456),{mean:'1',payout:'12,3456',net:'0'});
  }
});
test('Плинко · даже редкая ячейка влияет на округление на границе',()=>{
  const rates=[1.0001,1,1];
  // At 50%, the left cell has 1/4 probability and the net at cost 2 is 0.00005.
  assert.equal(displayAmounts(2,50,rates,2).net,'0,0001');
  assert.equal(displayAmounts(2,50.0001,rates,2).net,'0');
});

test('Плинко · обе стороны точной середины и отклонение серии',()=>{
  for(const [right,above,below] of [
    [.1499,'0,2994%','99,7006%'],[.15,'0,2996%','99,7005%'],[.1501,'0,2997%','99,7003%']
  ]){
    const odds=binOdds(2,right);
    assert.deepEqual(outcomeRates(odds,[0,2,0]),{above,below});
    assert.deepEqual(outcomeRates(odds,[2,0,2]),{above:below,below:above});
  }
  assert.equal(sampleDeviation(binOdds(1,50.0005),[50,50],100),'<0,001 п. п.');
  assert.equal(sampleDeviation(binOdds(1,50.0015),[50,50],100),'0,002 п. п.');
  assert.equal(sampleDeviation(binOdds(1,50),[50,50],100),'0 п. п.');
});
