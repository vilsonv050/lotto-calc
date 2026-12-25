import test from 'node:test';
import assert from 'node:assert/strict';
import {rate,scenario,series,parseCount} from './stolotobonuscharge.mjs';

test('Заряд удачи · количество партий проверяется по всей строке',()=>{
  assert.equal(parseCount(' 01000 '),1000);
  assert.equal(parseCount('000003'),3);
  assert.equal(parseCount('0'),0);
  for(const bad of [null,'',' ','10000','00001001','1000x','1e3','1.5','-1'])assert.equal(parseCount(bad),null);
  const input={count:parseCount('01000'),fee:500,paid:3,prize:1200};
  assert.equal(scenario(input).net,-496400);
  assert.equal(scenario({...input,paid:parseCount('10000')}),null);
});

const round=(cost,reward)=>({kind:'round',cost,reward,time:123,note:''});

test('Заряд удачи · пустая история не даёт оценки шансов',()=>{
  const v=series([]);
  assert.equal(v.paidRate,null);
  assert.equal(v.returnRate,null);
  assert.deepEqual(v.path,[0]);
  assert.equal(series([round(0,110)]).returnRate,null);
});
test('Заряд удачи · лимит журнала учитывает пазлы и все записи за пределами периода',()=>{
  const puzzle={...round(0,100),kind:'puzzle'};
  const log=Array(4999).fill(round(100,102)).concat(puzzle);
  assert.equal(series(log).count,4999);
  assert.equal(series(log,5).net,10);
  for(const limit of [0,5,10,20,50,100]){
    assert.equal(series([...log,puzzle],limit),null);
    assert.equal(series([...log,round(0,100)],limit),null);
    assert.equal(series([...log.slice(1),{}],limit),null);
    assert.equal(series(null,limit),null);
  }
});
test('Заряд удачи · последние партии в правильном порядке без наград за пазлы',()=>{
  const list=[round(500,0),{...round(0,300),kind:'puzzle'},round(500,1500),round(500,500),round(400,0)];
  assert.deepEqual(series(list,3),{count:3,cost:1500,reward:2000,net:500,paid:2,gain:1,loss:1,flat:1,
    path:[0,0,1000,500],emptyRun:1,longest:1,returnRate:4/3,paidRate:2/3});
  assert.equal(series(list).count,4);
  assert.equal(list[0].reward,0);
});
test('Заряд удачи · отличает начисление от прибыли, считает текущую и максимальную паузы',()=>{
  const result=series([round(100,0),round(100,1),round(100,0),round(100,0)]);
  assert.equal(result.longest,2);assert.equal(result.emptyRun,1);
  assert.equal(result.gain,0);assert.equal(result.paid,1);
  assert.equal(result.net,-399);
});
test('Заряд удачи · сценарии в сотых бонуса',()=>{
  const x={count:10,fee:500,paid:3,prize:1200};
  assert.deepEqual(scenario(x),{cost:5000,reward:3600,net:-1400,minimum:5});
  assert.equal(scenario({...x,paid:0,prize:0}).minimum,null);
  assert.equal(scenario({...x,fee:0}).minimum,0);
  assert.equal(scenario({...x,fee:2,prize:4}).minimum,5);
  assert.equal(scenario({...x,count:1000,paid:1000,prize:999999999}).reward,999999999000);
});
test('Заряд удачи · отклоняет противоречивые записи и настройки',()=>{
  for(const bad of [{count:0},{count:1001},{paid:11},{paid:-1},{fee:-50},{prize:0},{prize:NaN},{fee:2.5}])
    assert.equal(scenario({count:10,paid:3,fee:50,prize:100,...bad}),null);
  assert.equal(series([round(0,-1)]),null);
  assert.equal(series([{}]),null);
  assert.equal(series(new Array(1)),null);
  assert.equal(series([],1.5),null);
});

test('Заряд удачи · близкий к полному возврат сохраняет направление разницы',()=>{
  for(const [ratio,text] of [[null,'—'],[0,'0%'],[1,'100%'],[99999/100000,'99,999%'],[100001/100000,'100,001%'],
    [1/100000000,'<0,0001%'],[1-1/1e12,'>99,9999%'],[1+1/1e12,'>100%']]){
    assert.equal(rate(ratio),text);
  }
});

test('Заряд удачи · точный возврат по исходным сотым бонуса без изменения баланса',()=>{
  const stats=series([round(640,23)]);
  assert.equal(rate(stats.reward,stats.cost),'3,5938%');
  assert.equal(rate(stats.returnRate),'3,5938%');
  assert.equal(stats.net,-617);
  assert.equal(rate(0,0),'—');
  assert.equal(rate(23,0),'—');
  assert.equal(rate(23,641),'3,5881%');
  assert.equal(rate(23,639),'3,5994%');
  assert.equal(rate(1_000_000_000_001,1_000_000_000_000),'>100%');
  assert.equal(rate(999_999_999_999,1_000_000_000_000),'>99,9999%');
});
