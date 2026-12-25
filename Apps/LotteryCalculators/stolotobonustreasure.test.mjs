import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingCounts,analyzeMap,drawChances,exampleMap,parseCount} from './stolotobonustreasure.mjs';

test('Поиск сокровищ · длинные числа передаются в расчёт целиком',()=>{
  const board={rows:5,cols:5,cells:Array(25).fill('closed'),steps:1};
  for(const good of ['00005',' 00005 ','5'])assert.equal(analyzeMap({...board,total:parseCount(good)}).next,.2);
  for(const bad of ['00251','00005.1','00005x','-1','2e1']){
    assert.equal(analyzeMap({...board,total:parseCount(bad)}).status,'invalid');
  }
});

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-13,actual+' vs '+expected);

test('Поиск сокровищ · карта с неизвестным числом целей хранит только факты',()=>{
  const map=exampleMap();
  map.total=null;
  const stats=analyzeMap(map);
  assert.deepEqual(stats,{found:1,empty:5,opened:6,closed:10,status:'facts'});
  assert.equal(stats.atLeastOne,undefined);
  assert.equal(stats.expected,undefined);
});

test('Поиск сокровищ · пример вычитает находки и исключает открытые места',()=>{
  const map=exampleMap(),before=structuredClone(map);
  const result=analyzeMap(map);
  assert.equal(result.status,'ok');
  assert.equal(result.remaining,2);
  assert.equal(result.next,.2);
  close(result.none,28/45);
  close(result.atLeastOne,17/45);
  close(result.expected,.4);
  assert.deepEqual(map,before);
  assert.notEqual(map.cells,exampleMap().cells);
});

test('Поиск сокровищ · известный ноль, все цели найдены и полностью открытая карта',()=>{
  const map={rows:1,cols:2,cells:['empty','closed'],total:0,steps:1};
  assert.equal(analyzeMap(map).atLeastOne,0);
  map.total=1;
  assert.equal(analyzeMap(map).atLeastOne,1);
  map.cells[0]='found';
  assert.equal(analyzeMap(map).remaining,0);
  map.cells[1]='empty';
  assert.equal(analyzeMap(map).status,'complete');
  assert.equal(analyzeMap({...map,total:null}).status,'complete');
  assert.equal(analyzeMap({...map,total:2}).status,'invalid');
  assert.equal(analyzeMap(map).atLeastOne,undefined);
});

test('Поиск сокровищ · противоречия и невозможные параметры блокируют вывод',()=>{
  const b=exampleMap();
  for(const patch of [{total:0},{total:12},{total:-1},{total:2.5},{total:'2'},{total:NaN},{total:Infinity},
    {steps:0},{steps:11},{steps:1.5},{steps:null},{steps:'1'},{rows:0},{cols:21},{cells:[]},{cells:Array(16)},
    {cells:Array(16).fill(2)}]){
    const result=analyzeMap({...b,...patch});
    assert.equal(result.status,'invalid');
    assert.equal(result.distribution,undefined);
  }
  for(const args of [[0,0,1],[401,1,1],[2,3,1],[3,0,-1],[2,1,3]])
    assert.equal(drawChances(...args).status,'invalid');
  assert.equal(analyzeMap(null).status,'invalid');
});

test('Поиск сокровищ · вероятность не зависит от координат при равномерном размещении',()=>{
  const a=exampleMap(),b=exampleMap();
  b.cells.reverse();
  assert.deepEqual(analyzeMap(a),analyzeMap(b));
});

test('Поиск сокровищ · полный перебор вариантов открытия без повторений на картах до 10 мест',()=>{
  for(let size=1;size<=10;size++){
    for(let goals=0;goals<=size;goals++){
      const rows=Array.from({length:size+1},()=>Array(size+1).fill(0));
      for(let mask=1;mask<1<<size;mask++){
        let opened=0,found=0;
        for(let cell=0;cell<size;cell++)if(mask&(1<<cell)){
          opened++;
          if(cell<goals)found++;
        }
        rows[opened][found]++;
      }
      for(let steps=1;steps<=size;steps++){
        const result=drawChances(size,goals,steps);
        const counts=rows[steps], sum=counts.reduce((s,x)=>s+x,0);
        assert.equal(result.status,'ok');
        close(result.next,goals/size);
        close(result.atLeastOne,1-counts[0]/sum);
        close(result.none,counts[0]/sum);
        close(result.expected,counts.reduce((s,x,i)=>s+x*i,0)/sum);
        assert.deepEqual(result.distribution,counts.flatMap((x,n)=>x?[{n,p:x/sum}]:[]));
      }
    }
  }
});

test('Поиск сокровищ · границы большой карты и малая вероятность пустой серии',()=>{
  const result=drawChances(400,200,200);
  assert.equal(result.distribution.length,201);
  assert.ok(result.none>0&&result.none<1e-110);
  close(result.distribution.reduce((s,v)=>s+v.p,0),1);
  assert.equal(result.min,0);
  assert.equal(result.max,200);
  assert.equal(drawChances(400,200,201).min,1);
  assert.deepEqual(drawChances(400,200,400).distribution,[{n:200,p:1}]);
});

test('Поиск сокровищ · незавершённый ввод не подменяется промежуточным числом',()=>{
  for(const raw of [{total:'405'},{steps:'401'},{steps:'',total:'1/2'},{total:'-5',steps:'2×5'}]){
    assert.deepEqual(pendingCounts(raw),raw);
    assert.deepEqual(pendingCounts(JSON.parse(JSON.stringify(raw))),raw);
  }
  for(const valid of [undefined,{},null,{total:'',steps:'1'},{total:'00005',steps:'400'},{total:'400'}])
    assert.deepEqual(pendingCounts(valid),{});
});

test('Поиск сокровищ · следующее открытие, вся серия и распределение округляются по точным сочетаниям',()=>{
  assert.deepEqual(drawChances(160,23,1).labels,{
    next:'14,38 %',atLeastOne:'14,38 %',none:'85,63 %',distribution:['85,63 %','14,38 %']
  });
  assert.deepEqual(drawChances(64,1,2).labels,{
    next:'1,56 %',atLeastOne:'3,13 %',none:'96,88 %',distribution:['96,88 %','3,13 %']
  });
  const rare=drawChances(400,200,200).labels;
  assert.equal(rare.none,'<0,01 %');
  assert.equal(rare.atLeastOne,'>99,99 %');
  assert.equal(drawChances(400,200,201).labels.atLeastOne,'100 %');
});
