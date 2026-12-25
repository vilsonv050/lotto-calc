import test from 'node:test';
import assert from 'node:assert/strict';
import {blindDraft,analyzeBoard,countRisk,CLOSED,FLAG} from './stolotobonusmines.mjs';

const board=(rows,cols,total,cells=Array(rows*cols).fill(CLOSED))=>({rows,cols,total,cells});
const small=(total,...cells)=>board(1,cells.length,total,cells);

test('Сапёр · поле без подсказок и крайние случаи',()=>{
  const t=analyzeBoard(board(5,5,3));
  assert.equal(t.ways,'2300');
  assert.deepEqual(t.probabilities,Array(25).fill(3/25));
  assert.deepEqual(analyzeBoard(board(1,3,0)).safe,[0,1,2]);
  assert.deepEqual(analyzeBoard(board(1,3,3)).danger,[0,1,2]);
  const done=analyzeBoard(small(1,FLAG,1));
  assert.equal(done.status,'ok');
  assert.equal(done.covered,0);
  assert.equal(done.ways,'1');
});

test('Сапёр · отмеченные мины, углы и диагонали',()=>{
  const b=board(5,5,3);
  b.cells[0]=0;
  const t=analyzeBoard(b);
  assert.deepEqual(t.safe,[1,5,6]);
  assert.equal(t.probabilities[7],3/21);
  b.cells[0]=3;
  assert.deepEqual(analyzeBoard(b).danger,[1,5,6]);
  b.cells[1]=FLAG;
  assert.deepEqual(analyzeBoard(b).danger,[5,6]);
  b.cells[0]=1;
  assert.deepEqual(analyzeBoard(b).safe,[5,6]);
  assert.equal(analyzeBoard(b).remaining,2);
});

test('Сапёр · общее число мин влияет сразу на две раздельные группы',()=>{
  // С каждой стороны возможны 010 и 101. У двух групп одна общая свободная клетка.
  const s=[-1,1,-1,1,-1,-1,-1,1,-1,1,-1];
  const t=analyzeBoard(small(3,...s));
  assert.equal(t.ways,'3');
  assert.equal(t.probabilities[2],2/3);
  assert.equal(t.probabilities[5],1/3);
  assert.deepEqual(analyzeBoard(small(2,...s)).danger,[2,8]);
  assert.deepEqual(analyzeBoard(small(5,...s)).danger,[0,4,5,6,10]);
  assert.equal(analyzeBoard(small(1,...s)).status,'invalid');
});

test('Сапёр · свободные клетки взвешиваются числом способов размещения мин',()=>{
  const t=analyzeBoard(small(2,-1,1,-1,1,-1,-1,-1,-1));
  assert.equal(t.ways,'4');
  assert.equal(t.probabilities[2],.75);
  assert.equal(t.probabilities[0],.25);
  assert.equal(t.probabilities[5],.25);
});

test('Сапёр · отклоняются неверные поля, противоречивые числа и лишние отметки',()=>{
  for(const b of [null,{},board(21,1,1),board(3,3,10),board(2,2,1,[0]),small(0,FLAG),
    small(1,FLAG,FLAG),small(2,0,-1,-1),small(1,-1,2),small(1,1,FLAG,0),small(0,-3),small(1,9),
    small(1,'1',-1),small(1,1.2,-1),small(1,null,-1),board(1,3,1,Array(3))]){
    const t=analyzeBoard(b);
    assert.equal(t.status,'invalid');
    assert.equal(t.probabilities,undefined);
  }
});

test('Сапёр · точная арифметика большого поля и остановка сложного перебора',()=>{
  const many=analyzeBoard(board(20,20,200));
  assert.equal(many.ways.length,120);
  assert.equal(many.probabilities[0],.5);
  const hard=board(3,20,20);
  for(let i=20;i<40;i++)hard.cells[i]=i===20||i===39?2:3;
  assert.equal(analyzeBoard(hard).status,'limit');
  assert.equal(analyzeBoard(hard).probabilities,undefined);
});

test('Сапёр · без подсказок серия выбирается без повторений',()=>{
  assert.equal(countRisk(10,2,2).risk,.2);
  assert.ok(Math.abs(countRisk(10,2,2).allSafe-56/90)<1e-14);
  assert.equal(countRisk(10,2,9).allSafe,0);
  assert.equal(countRisk(5,5,1).allSafe,0);
  assert.equal(countRisk(1000,0,1000).allSafe,1);
  for(const args of [[0,0],[10,11],[10,-1],[3,2,0],[4,2,5],[4,1,.5],[1001,3,1],['8',1,2]])
    assert.equal(countRisk(...args).status,'invalid');
});

// Полный независимый перебор всех масок 3×3. Дальность по Чебышёву, без решателя.
const masks=Array.from({length:512},(_,i)=>Array.from({length:9},(_,k)=>(i>>k)&1));
const boardFacts=masks.map(bits=>({bits,total:bits.reduce((s,v)=>s+v,0),clues:bits.map((value,i)=>{
  if(value)return FLAG;
  return bits.reduce((sum,v,j)=>sum+(Math.max(Math.abs(i%3-j%3),Math.abs(Math.floor(i/3)-Math.floor(j/3)))===1?v:0),0);
})}));

test('Сапёр · прямой перебор всех 512 раскладок и сравнение каждого неизвестного',()=>{
  let seen=0;
  for(const [k,source] of boardFacts.entries()){
    const cells=source.clues.map((v,i)=>(k*5+i*7)%11<4?v:CLOSED);
    for(const total of [source.total,(source.total+1)%10]){
      const valid=boardFacts.filter(row=>row.total===total&&cells.every((v,i)=>v===CLOSED||v===row.clues[i]));
      const t=analyzeBoard(board(3,3,total,cells));
      if(!valid.length){assert.equal(t.status,'invalid');continue;}
      assert.equal(t.status,'ok');
      assert.equal(t.ways,String(valid.length));
      for(let i=0;i<9;i++){
        const p=cells[i]!==CLOSED?null:valid.reduce((s,v)=>s+v.bits[i],0)/valid.length;
        assert.equal(t.probabilities[i],p);
        assert.equal(t.safe.includes(i),p===0);
        assert.equal(t.danger.includes(i),p===1);
        seen++;
      }
    }
  }
  assert.ok(seen>=512*9);
});

test('Сапёр · ошибка в черновике сохраняется целиком вместо расчёта по началу числа',()=>{
  const old={covered:25,remaining:3,steps:1};
  assert.deepEqual(blindDraft(old),old);
  for(const covered of ['10005','','1/2','-10']){
    const raw={covered,remaining:'3',steps:'1'};
    assert.deepEqual(blindDraft(raw),raw);
    assert.equal(countRisk(Number(covered),3,1).status,'invalid');
  }
  for(const broken of [null,{},false,{covered:5,remaining:2},{...old,steps:-2}])
    assert.deepEqual(blindDraft(broken),old);
});

test('Сапёр · точные проценты риска, безопасной серии и подписи клетки',()=>{
  assert.equal(countRisk(160,23).riskText,'14,38 %');
  assert.equal(countRisk(160,137).survivalText,'14,38 %');
  assert.equal(countRisk(64,1,2).survivalText,'96,88 %');
  assert.equal(countRisk(1000,500,500).survivalText,'<0,01 %');
  assert.equal(countRisk(1000,500,501).survivalText,'0 %');
  assert.equal(countRisk(1000,0,1000).survivalText,'100 %');
  assert.deepEqual(analyzeBoard(board(10,16,23)).riskLabels[0],{short:'14%',detail:'14,38 %'});
  assert.deepEqual(analyzeBoard(board(10,20,29)).riskLabels[0],{short:'15%',detail:'14,5 %'});
});
