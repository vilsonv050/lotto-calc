import test from 'node:test';
import assert from 'node:assert/strict';
import {undoPrefix,calculate,openVillage,journalPage} from './stolotobonusvillage.mjs';

test('Новогодняя деревня · удаление оставляет текущую или последнюю доступную страницу',()=>{
  assert.equal(journalPage(624,5000,4999),624);
  assert.equal(journalPage(3,25,24),2);
  assert.equal(journalPage(1,25,24),1);
  assert.equal(journalPage(1,9,8),0);
  assert.equal(journalPage(0,1,0),0);
  assert.equal(journalPage(2,25,25),2);
  assert.equal(journalPage(624,4999,5000),0);
});

const MAX=999999999;
const plan=(cost,name='Мастерская')=>({cost,name});
const entry=(cost,reward,note='')=>({cost,reward,note,time:1797843600000});
const state=patch=>({rank:0,opening:0,daily:'',plans:[],entries:[],...patch});
const reject=patch=>assert.throws(()=>calculate(state(patch)));

test('Новогодняя деревня · пустой план не требует времени и ресурсов',()=>{
  const r=calculate(state());
  assert.equal(r.remaining,25);
  for(const key of ['balance','spent','earned','planned','deficit','days','affordable'])
    assert.equal(r[key],0,key);
});

test('Новогодняя деревня · цель 25 не ограничивает ввод уже достигнутого уровня',()=>{
  for(const [rank,value] of [[0,25],['1',24],[24,1],['25',0],[26,0],['999',0]])
    assert.equal(calculate(state({rank})).remaining,value);
  for(const rank of [-1,1000,'1000',1.5,'',null,true,NaN])reject({rank});
});

test('Новогодняя деревня · начальный остаток, операции и будущий план считаются раздельно',()=>{
  const data=state({
    opening:'100',rank:'17',daily:'8',
    entries:[entry(15,0,'Постройка'),entry(0,26,'Награда'),entry(17,5)],
    plans:[plan(60),plan(40,'Ёлка'),plan(5,'Фонарь'),plan(11,'Мост')]
  });
  const original=structuredClone(data);
  const r=calculate(data);
  assert.equal(r.remaining,8);
  assert.equal(r.spent,32);
  assert.equal(r.earned,31);
  assert.equal(r.balance,99);
  assert.equal(r.planned,116);
  assert.equal(r.deficit,17);
  assert.equal(r.days,3);
  assert.equal(r.affordable,1);
  assert.deepEqual(data,original);
  assert.deepEqual(calculate(data),r);
});

test('Новогодняя деревня · доступна только непрерывная часть плана с начала',()=>{
  const plans=[plan(40),plan(70),plan(5),plan(1)];
  for(const [opening,count] of [[0,0],[39,0],[40,1],[109,1],[110,2],[114,2],[115,3],[116,4],[500,4]]){
    const r=calculate(state({opening,plans}));
    assert.equal(r.affordable,count);
    assert.equal(r.balance,opening);
    assert.equal(r.planned,116);
  }
  const reversed=calculate(state({opening:40,plans:plans.slice().reverse()}));
  assert.equal(reversed.affordable,2);
  assert.equal(reversed.deficit,76);
});

test('Новогодняя деревня · оценка дней округляется вверх, неизвестная скорость не заменяется единицей',()=>{
  for(const [daily,days] of [['',null],[0,null],['0',null],[1,16],[8,2],['7',3],[16,1],[MAX,1]]){
    const r=calculate(state({plans:[plan(20)],opening:4,daily}));
    assert.equal(r.days,days);
    for(const opening of [20,21])
      assert.equal(calculate(state({plans:[plan(20)],opening,daily})).days,0);
  }
});

test('Новогодняя деревня · отрицательный баланс виден и учитывается в недостающей сумме',()=>{
  const entries=[entry(27,3),entry(0,4)];
  const r=calculate(state({opening:5,entries,daily:4,plans:[plan(1),plan(8)]}));
  assert.equal(r.balance,-15);
  assert.equal(r.affordable,0);
  assert.equal(r.deficit,24);
  assert.equal(r.days,6);
  const empty=calculate(state({opening:5,entries}));
  assert.equal(empty.deficit,15);
  assert.equal(empty.days,null);
});

test('Новогодняя деревня · проверка всех малых планов с тремя шагами по накопленной стоимости',()=>{
  for(let a=1;a<=5;a++)for(let b=1;b<=5;b++)for(let c=1;c<=5;c++){
    const plans=[plan(a),plan(b),plan(c)];
    for(let opening=0;opening<=16;opening++){
      const r=calculate(state({opening,daily:3,plans}));
      const cost=[a,a+b,a+b+c];
      assert.equal(r.affordable,cost.filter(x=>x<=opening).length);
      assert.equal(r.planned,cost[2]);
      assert.equal(r.deficit,Math.max(0,cost[2]-opening));
      let days=0;
      while(opening+3*days<cost[2])days++;
      assert.equal(r.days,days);
    }
  }
});

test('Новогодняя деревня · предельные размеры и большие суммы сохраняют точность',()=>{
  const plans=Array.from({length:50},()=>plan(MAX,'Я'.repeat(60)));
  const entries=Array.from({length:5000},()=>entry(MAX,0,'А'.repeat(120)));
  const r=calculate(state({opening:0,daily:'999999999',entries,plans}));
  assert.equal(r.spent,4999999995000);
  assert.equal(r.balance,-4999999995000);
  assert.equal(r.planned,49999999950);
  assert.equal(r.deficit,5049999994950);
  assert.equal(r.days,5050);
  assert.equal(r.affordable,0);
  const plus=calculate(state({opening:String(MAX),plans,entries:entries.map(()=>entry(0,MAX))}));
  assert.equal(plus.earned,4999999995000);
  assert.equal(plus.balance,5000999994999);
  assert.equal(plus.affordable,50);
  assert.equal(plus.days,0);
  reject({plans:[...plans,plan(1)]});
  reject({entries:[...entries,entry(0,1)]});
});

test('Новогодняя деревня · входные суммы не допускают дроби, отрицательные и нечисловые значения',()=>{
  for(const bad of [-1,'-1',1.25,'3.5','1e3','0x10',MAX+1,String(MAX+1),Infinity,NaN,null,true,{}]){
    reject({opening:bad});
    reject({daily:bad});
    reject({plans:[plan(bad)]});
    reject({entries:[entry(bad,1)]});
    reject({entries:[entry(1,bad)]});
  }
  reject({opening:''});
  reject({plans:[plan(0)]});
  reject({entries:[entry(0,0)]});
});

test('Новогодняя деревня · неверная структура, имена, примечания и время отклоняются',()=>{
  for(const bad of [null,{},'ошибка',[null],[{}]]){
    reject({plans:bad});
    reject({entries:bad});
  }
  for(const name of ['', ' \t ', 'ю'.repeat(61),null,17])reject({plans:[plan(1,name)]});
  for(const note of ['я'.repeat(121),{},null])reject({entries:[entry(1,0,note)]});
  for(const time of [-1,0.5,Infinity,NaN,null])reject({entries:[{...entry(1,0),time}]});
});

test('Новогодняя деревня · план, журнал и баланс восстанавливаются вместе',()=>{
  const initial=state({opening:75,daily:3,rank:24,entries:[entry(5,10)],plans:[plan(40)]});
  const bytes=JSON.stringify(initial);
  const values=new Map([['draft',bytes]]);
  const store={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const active=openVillage(store,'draft'),stale=openVillage(store,'draft');
  assert.deepEqual(active.rows,initial);
  const updated={...initial,entries:[entry(40,0),...initial.entries],plans:[]};
  assert.equal(active.write(updated),'');
  assert.ok(stale.write({...initial,rank:25}));
  assert.equal(calculate(openVillage(store,'draft').rows).balance,40);
  assert.equal(values.get('draft.backup'),bytes);
  values.set('draft','null');
  const broken=openVillage(store,'draft');
  assert.ok(broken.error);
  assert.ok(broken.write(updated));
  assert.equal(values.get('draft'),'null');
  assert.equal(broken.backupCount,1);
  assert.equal(broken.restore(),'');
  const recovered=openVillage(store,'draft');
  assert.deepEqual(recovered.rows,initial);
  assert.equal(calculate(recovered.rows).balance,80);
});

test('Новогодняя деревня · отказ записи не расходует монеты и не удаляет дом',()=>{
  const original=state({opening:25,plans:[plan(20)]});
  const raw=JSON.stringify(original);
  const store={getItem:k=>k==='draft'?raw:null,setItem:()=>{throw Error('quota');}};
  const model=openVillage(store,'draft');
  assert.ok(model.write({...original,plans:[],entries:[entry(20,0)]}));
  assert.deepEqual(model.rows,original);
  assert.equal(calculate(model.rows).balance,25);
});

test('Новогодняя деревня · ошибка в конце числа отменяет только вводимое поле',()=>{
  const current=state({rank:100,opening:20,daily:1,entries:[entry(5,7)]});
  for(const [field,original] of [['rank',19],['opening',0],['daily','']]){
    const restored=undoPrefix(current,field,original);
    assert.deepEqual(restored,{...current,[field]:original});
    assert.equal(restored.entries,current.entries);
    assert.equal(undoPrefix(restored,field,original),restored);
    assert.doesNotThrow(()=>calculate(restored));
  }
});
