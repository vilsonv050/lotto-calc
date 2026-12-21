import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAW, PRICE, budget, drawState } from './stolotorussian-milliard.mjs';

test('Новогодний Миллиард · стоимость выбранных билетов на № 1911',()=>{
  assert.equal(DRAW,1911);
  assert.equal(PRICE,200);
  for(const n of [1,3,10,99,100,999,1000])assert.equal(budget(String(n)),200*n);
});

test('Новогодний Миллиард · неполные и ошибочные значения не округляются',()=>{
  for(const v of ['',null,undefined,0,'0','-2','3.5','1e2',' 3','1001','1 000','2б'])assert.equal(budget(v),null);
});

test('Новогодний Миллиард · граница прогноза в 15:30 МСК и пропуск номера в архиве',()=>{
  const start=Date.parse('2027-01-01T12:30:00Z');
  assert.equal(drawState(1901,false,start-1),'upcoming');
  assert.equal(drawState(1910,false,start),'waiting');
  assert.equal(drawState(1910,false,start+1),'waiting');
  assert.equal(drawState(1912,false,start-1),'waiting');
  assert.equal(drawState(1911,true,start-1),'result');
  assert.equal(drawState(1912,true,start+1),'result');
});
