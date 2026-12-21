import test from 'node:test';
import assert from 'node:assert/strict';
import { units,validEntry,totals } from './stoloto-bonus-log.mjs';
const item={kind:'round',time:Date.now(),cost:units('0,10'),reward:units('0.2'),note:''};

test('Бонусы · суммы с точностью до сотых',()=>{
  for(const x of ['',' ','-1','0.001','1e2','1 2','+1','10000000'])assert.equal(units(x),null);
  assert.equal(units('0,1'),10);
  assert.equal(units('9999999.99'),999999999);
  assert.equal(units('0'),0);
});
test('Бонусы · награды за пазлы не увеличивают количество партий',()=>{
  const puzzle={...item,kind:'puzzle',cost:0,reward:300};
  assert.ok(validEntry(item)&&validEntry(puzzle));
  for(const x of [{...puzzle,reward:0},{...puzzle,cost:1},{...item,reward:null},{...item,kind:'trial'},null])assert.equal(validEntry(x),false);
  assert.deepEqual(totals([item,item,item,puzzle]),{rounds:3,puzzles:1,cost:30,reward:360,balance:330});
});
