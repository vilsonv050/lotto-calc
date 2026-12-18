import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {fieldSpeed} from './stolotodriver.mjs';

const range=(start,n)=>Array.from({length:n},(_,i)=>start+i);
const ticket=range(1,30);
test('Учитываются оба поля, ровно одно первое закрытие и незакрытые билеты',()=>{
  const rows=[ticket,range(16,15),range(1,14),[...range(16,15),...range(1,15)],[90,...range(1,15)]].map((numbers,i)=>({id:i+1,numbers}));
  assert.deepEqual(fieldSpeed(rows,ticket),{fields:[{closed:3,first:2,sum:61,earliest:15},{closed:3,first:2,sum:60,earliest:15}],neither:1});
  assert.deepEqual(fieldSpeed(rows.slice(2,3),ticket),{fields:Array(2).fill({closed:0,first:0,sum:0,earliest:null}),neither:1});
  assert.throws(()=>fieldSpeed(rows,Array(30).fill(15)),RangeError);
  assert.throws(()=>fieldSpeed([{id:1,numbers:[1,1]}],ticket),RangeError);
});
test('Сверка с прямым поиском по архиву Жилищной лотереи',()=>{
  const source=new URL('../../Scripts/DrawArchives/stoloto-gzhl/archive.txt',import.meta.url);
  // При отдельном запуске без стартового архива используем розыгрыши № 731–733.
  const data=existsSync(source)?readFileSync(source,'utf8'):`731|2026-11-28 16:45:00|54,74,58,10,16,48,19,50,8,89,45,37,83,25,1,14,12,5,52,9,72,70,32,60,20,79,75,71,47,26,42,33,15,84,81,68,51,76,36,39,40,90,66,63,18,67,2,4,82,22,29,69,38,31,27,28,41,73,57,85,3,56,65,77,49,55,11,30,34,46,23,17,80,35,59,64,13,53,62,88,43,21,86,44,6,7
732|2026-12-05 16:45:00|65,38,59,41,86,90,6,42,67,7,85,37,36,78,49,46,68,51,34,45,27,72,89,35,87,10,2,39,1,18,9,28,31,80,33,61,71,3,26,62,54,73,8,63,4,21,14,22,60,43,55,24,5,79,15,48,70,69,12,17,84,19,83,16,56,23,30,50,66,88,57,47,64,29,82,40,25,74,53,11,44,20,75,76,81,32,13
733|2026-12-12 16:45:00|15,57,75,12,50,47,40,7,84,89,68,29,30,82,25,38,26,32,81,2,53,14,33,69,48,36,83,44,72,42,35,74,4,41,39,78,70,10,22,19,63,59,9,11,23,88,61,73,6,1,52,76,46,49,45,34,16,58,71,77,3,67,86,31,37,80,18,60,17,85,20,27,28,54,8,64,56,90,5,24,62,13,65,55,66,51`;
  const draws=data.trim().split(/\r?\n/).map(line=>{
    const [id,,numbers]=line.split('|');return {id:Number(id),numbers:numbers.split(',').map(Number)};
  });
  const a=[1,21,41,61,81,11,31,51,71,82,2,12,32,52,72,3,13,33,53,73,4,22,42,62,83,14,23,43,63,84];
  for(const rows of [draws,draws.slice(-300),draws.slice(-1)]){
    const moves=rows.map(({numbers})=>[a.slice(0,15),a.slice(15)].map(field=>{
      const idx=field.map(n=>numbers.indexOf(n));return idx.includes(-1)?Infinity:Math.max(...idx)+1;
    }));
    const actual=fieldSpeed(rows,a);
    assert.equal(actual.neither,moves.filter(([l,r])=>!Number.isFinite(l)&&!Number.isFinite(r)).length);
    for(const i of [0,1]){
      const done=moves.map(p=>p[i]).filter(Number.isFinite);
      assert.deepEqual(actual.fields[i],{first:moves.filter(p=>p[i]<p[1-i]).length,closed:done.length,sum:done.reduce((s,n)=>s+n,0),earliest:done.length?Math.min(...done):null});
    }
    assert.equal(actual.fields[0].first+actual.fields[1].first+actual.neither,rows.length);
  }
});
