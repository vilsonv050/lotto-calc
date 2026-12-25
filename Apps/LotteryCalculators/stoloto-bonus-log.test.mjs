import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { bonusPercent,units,validEntry,totals,openBonusJournal,bindEntry } from './stoloto-bonus-log.mjs';
const item={kind:'round',time:Date.now(),cost:units('0,10'),reward:units('0.2'),note:''};

test('Бонусы · суммы с точностью до сотых',()=>{
  for(const x of ['',' ','-1','0.001','1e2','1 2','+1','10000000'])assert.equal(units(x),null);
  assert.equal(units('0,1'),10);
  assert.equal(units('9999999.99'),999999999);
  assert.equal(units('0'),0);
});
test('Бонусы · поля передают валидатору полное число до конца вставки',()=>{
  // maxlength truncates the value before the input or submit handler sees it.
  for(const name of ['stoloto-bonus-log','stolotobonuscharge','stolotobonusplinko','stolotobonustreasure']){
    const markup=readFileSync(new URL('./'+name+'.mjs',import.meta.url),'utf8');
    const fields=markup.match(/<input\b[^>]*inputmode="(?:numeric|decimal)"[^>]*>/gi);
    assert.ok(fields?.length,name);
    for(const tag of fields)assert.doesNotMatch(tag,/\bmaxlength\b/i,name);
  }
  assert.equal(units(' 1234567,89'),123456789);
  assert.equal(units('1234567,899'),null);
  assert.equal(units('9999999.990'),null);
});
test('Бонусы · награды за пазлы не увеличивают количество партий',()=>{
  const puzzle={...item,kind:'puzzle',cost:0,reward:300};
  assert.ok(validEntry(item)&&validEntry(puzzle));
  for(const x of [{...puzzle,reward:0},{...puzzle,cost:1},{...item,reward:null},{...item,kind:'trial'},null])assert.equal(validEntry(x),false);
  assert.deepEqual(totals([item,item,item,puzzle]),{rounds:3,puzzles:1,cost:30,reward:360,balance:330});
});

function profile(raw){
  const values=new Map(raw===undefined?[]:[['journal',raw]]);
  const store={
    getItem:key=>values.get(key)??null,
    setItem:(key,value)=>values.set(key,value),
    removeItem:key=>values.delete(key)
  };
  return {values,store,open:()=>openBonusJournal(store,'journal')};
}

test('Бонусы · прежние записи сохраняются целиком, при конфликте чужие правки остаются',()=>{
  const raw=JSON.stringify([item]),p=profile(raw),a=p.open(),b=p.open();
  const second={...item,note:'вторая партия'};
  assert.equal(a.write([second,...a.rows]),'');
  assert.equal(p.values.get('journal.backup'),raw);
  assert.ok(b.write([]));
  assert.ok(b.error);
  assert.deepEqual(p.open().rows,[second,item]);
  assert.equal(a.write([second]),'');
  assert.deepEqual(JSON.parse(p.values.get('journal.backup')),[second,item]);
});

test('Бонусы · повреждённая запись, переполнение и ошибка чтения блокируют изменения',()=>{
  for(const raw of ['null','{}','[',JSON.stringify([item,null]),JSON.stringify(Array(5001).fill(item))]){
    const p=profile(raw),a=p.open();
    assert.ok(a.error);
    assert.ok(a.write([item]));
    assert.equal(p.values.get('journal'),raw);
    assert.equal(a.backupCount,undefined);
  }
  const p=profile(JSON.stringify([item]));
  p.store.getItem=()=>{throw Error('read');};
  assert.ok(p.open().write([]));
  assert.equal(p.values.get('journal'),JSON.stringify([item]));
});

test('Бонусы · восстановление требует целой копии и сохраняет повреждённый оригинал',()=>{
  const p=profile('[');
  p.values.set('journal.backup',JSON.stringify([item]));
  const damaged=p.open();
  assert.equal(damaged.backupCount,1);
  assert.equal(damaged.restore(),'');
  assert.deepEqual(p.open().rows,[item]);
  assert.ok([...p.values].some(([k,v])=>k.startsWith('journal.damaged.')&&v==='['));
});

test('Бонусы · двойное нажатие не стирает подтверждение, ввод открывает следующую партию',()=>{
  const form=new EventTarget();
  const field={value:'12',defaultValue:''};
  form.querySelectorAll=()=>[field];
  form.reset=()=>{field.value='';};
  let commits=0;
  bindEntry(form,()=>{commits++;return true;});
  const submit=()=>form.onsubmit(new Event('submit'));
  submit();submit();
  assert.equal(commits,1);
  field.value='12';
  form.dispatchEvent(new Event('input'));
  submit();
  assert.equal(commits,2);
});

test('Бонусы · точная середина и соседние дроби различаются даже за пределами Number',()=>{
  const scale=10n**85n;
  for(const [n,d,digits,low,rounded] of [
    [29n,200n,0,'14 %','15 %'],
    [23n,160n,2,'14,37 %','14,38 %'],
    [23n,640n,4,'3,5937 %','3,5938 %']
  ]){
    assert.equal(bonusPercent(n*scale-1n,d*scale,digits),low);
    assert.equal(bonusPercent(n*scale,d*scale,digits),rounded);
    assert.equal(bonusPercent(n*scale+1n,d*scale,digits),rounded);
  }
});

test('Бонусы · округление не превращает редкое событие в невозможное или достоверное',()=>{
  for(const [n,d,want] of [[0,1,'0 %'],[1,1,'100 %'],[1,10001,'<0,01 %'],[1,10000,'0,01 %'],
    [9999,10000,'99,99 %'],[10000,10001,'>99,99 %'],[10002,10001,'>100 %'],[10001,10000,'100,01 %']]){
    assert.equal(bonusPercent(n,d),want);
  }
  assert.throws(()=>bonusPercent(1,0),RangeError);
});
