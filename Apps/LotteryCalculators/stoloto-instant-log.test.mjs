import test from 'node:test';
import assert from 'node:assert/strict';
import {bindInstantDate, bindManualTicket, inspectInstantLog, missingTickets} from './stoloto-instant-log.mjs';
import {bindBlockActions} from './stoloto-instant-check.mjs';
import {openProtected} from './stoloto-common.mjs';

const today='2026-12-22';
const keys=['ice','lemons','symbols','golf','newyear','sevens','bowling','postcard','luckday',
  'tear','colors','threelemons','gto','goldseekers','spacewalk','pattern','fivebyten','maynine'];

test('Повтор отправки сохраняет результат, редактирование и повтор после отказа разрешены',()=>{
  const form=new EventTarget(), field={value:'0'}, attempts=[];
  const send=()=>form.dispatchEvent(new Event('submit',{cancelable:true}));
  const controller=new AbortController();
  let fail=false;
  bindManualTicket(form,field,value=>{attempts.push(value);return value!==null&&!fail;},controller.signal);
  assert.equal(send(),false);
  send();
  assert.deepEqual(attempts,[0]);
  assert.equal(field.value,'');
  form.dispatchEvent(new Event('input'));
  send();
  assert.deepEqual(attempts,[0,null]);
  field.value='0';
  form.dispatchEvent(new Event('change'));
  send();
  send();
  assert.deepEqual(attempts,[0,null,0]);
  fail=true;
  field.value='200';
  send();
  assert.equal(field.value,'200');
  fail=false;
  send();
  send();
  controller.abort();
  field.value='400';
  send();
  assert.deepEqual(attempts,[0,null,0,200,200]);
});

test('Удаление проверенного билета отличает старую и ручную строки с той же суммой',()=>{
  const old={date:today,price:100,amount:0};
  const ticket={...old,ticketId:'first'}, other={...old,ticketId:'second'};
  assert.deepEqual(missingTickets([other,old,{...ticket}],[ticket]),[]);
  assert.deepEqual(missingTickets([other,old],[ticket]),[ticket]);
});

for (const length of [3,4]) test('Блок из '+length+' билетов восстанавливает только удалённые позиции',()=>{
  const nodes=new Map(), fields=Array.from({length},(_,i)=>Object.assign(new EventTarget(),{value:i?'0':'100'}));
  for (const name of ['add','reset','result','message']) nodes.set('#block-'+name,Object.assign(new EventTarget(),{dataset:{}}));
  const get=name=>nodes.get('#block-'+name);
  const panel={querySelectorAll:()=>fields,querySelector:selector=>nodes.get(selector)};
  const click=()=>get('add').dispatchEvent(new Event('click'));
  let entries=[],refresh,reject=false;
  const journal={
    onChange:fn=>{refresh=fn;},
    missing:receipt=>missingTickets(entries,receipt).length,
    recordBlock(values,previous){
      if(reject)return false;
      const receipt=previous||values.map((amount,i)=>({ticketId:String(i),date:today,price:100,amount}));
      entries.push(...missingTickets(entries,receipt));
      refresh();
      return receipt;
    }
  };
  bindBlockActions(panel,journal,()=>({status:'ready'}),()=>{});
  click();click();
  assert.equal(entries.length,length);
  assert.equal(get('add').disabled,true);
  entries.splice(1,1);
  refresh();
  assert.equal(get('result').dataset.status,'partial');
  assert.equal(get('add').disabled,false);
  assert.ok(fields.every(f=>f.disabled));
  reject=true;
  click();
  assert.equal(get('result').dataset.status,'partial');
  assert.equal(entries.length,length-1);
  reject=false;
  click();click();
  assert.equal(entries.length,length);
  assert.equal(new Set(entries.map(r=>r.ticketId)).size,length);
  assert.equal(entries.at(-1).ticketId,'1');
  entries=[];
  refresh();
  assert.equal(get('result').dataset.status,'ready');
  assert.equal(get('add').disabled,false);
  assert.ok(fields.every(f=>!f.disabled));
  click();click();
  assert.equal(entries.length,length);
});

test('Автоматическая дата следует за местным днём, включая перевод часов назад',()=>{
  const field=new EventTarget();
  const sync=bindInstantDate(field,new AbortController().signal);
  for (const date of ['2026-12-31','2027-01-01','2026-12-31','2027-01-03']) {
    assert.equal(sync(date),true);
    assert.equal(field.value,date);
    assert.equal(field.max,date);
    assert.equal(sync(date),false);
  }
});

test('Смена дня сохраняет явно заданную или очищенную дату билета',()=>{
  for (const value of ['2024-02-28','2024-02-29','']) {
    const field=new EventTarget();
    const sync=bindInstantDate(field,new AbortController().signal);
    sync('2024-02-29');
    field.value=value;
    field.dispatchEvent(new Event('input'));
    sync('2024-03-01');
    assert.equal(field.value,value);
    assert.equal(field.max,'2024-03-01');
  }
});

for (const key of keys) {
  const {default:game}=await import('./stoloto'+key+'.mjs');
  test(game.title+' • цены, выплаты, даты и сохранность исходного журнала',()=>{
    const inspect=data=>inspectInstantLog(game,data,today);
    const ticket={date:today,price:game.price,amount:0};
    const future={...ticket,date:'2026-12-23'};
    assert.ok(inspect([future]).error);
    assert.deepEqual(inspectInstantLog(game,[future],future.date),{rows:[future],error:''});
    const good=[ticket,ticket,...game.prizes.map(({amount})=>({...ticket,date:'2024-02-29',amount}))];
    assert.deepEqual(inspect(good),{rows:good,error:''});
    const bad=[
      future, {...ticket,date:'2025-02-29'},
      {...ticket,price:1}, {...ticket,amount:1}, {...ticket,amount:-1},
      {...ticket,price:String(game.price)}, {...ticket,amount:null}, null, {}
    ];
    for (const entry of bad) {
      const checked=inspect([ticket,entry]);
      assert.ok(checked.error);
      assert.deepEqual(checked.rows,[ticket]);
    }
    const mixed=JSON.stringify([...good,...bad]), backup=JSON.stringify(good);
    const data=new Map([['journal',mixed],['journal.backup',backup]]);
    const store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
    const open=()=>openProtected(store,'journal',value=>!inspect(value).error);
    const journal=open();
    assert.ok(journal.error);
    assert.equal(journal.backupCount,good.length);
    assert.equal(journal.original,mixed);
    assert.ok(journal.write(good));
    assert.equal(data.get('journal'),mixed);
    assert.equal(journal.restore(),'');
    assert.ok([...data].some(([k,v])=>k.startsWith('journal.damaged.') && v===mixed));
    assert.deepEqual(open().rows,good);
    data.set('journal',mixed);
    data.set('journal.backup',mixed);
    assert.equal(open().backupCount,undefined);
    assert.ok(open().restore());
    assert.equal(data.get('journal'),mixed);
  });
}

test('Неподходящая структура и сумма за пределами точного расчёта блокируют запись',()=>{
  const price=Number.MAX_SAFE_INTEGER;
  const row={date:today,price,amount:0};
  for (const value of [null,{},'[]',[row,row]]) {
    const result=inspectInstantLog({price,prizes:[]},value,today);
    assert.ok(result.error);
    assert.deepEqual(result.rows,[]);
  }
});
