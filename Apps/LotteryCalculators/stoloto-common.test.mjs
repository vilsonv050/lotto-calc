import test from 'node:test';
import assert from 'node:assert/strict';
import {chance,percent,seriesPercent,horizons,protectRepeatedClicks,openProtected,openSets,openJournal,verifiedArchive,kenoStatus,journalStatus,bindHorizon,captureHorizon,drawRange,filterDraws} from './stoloto-common.mjs';

test('a rounded series probability never advertises a guaranteed win',()=>{
  assert.equal(chance(.075,1000),1); // Binary rounding in the old display path.
  for(const p of [.075,.5,.99995,1-Number.EPSILON]){
    assert.equal(seriesPercent(p,1000),'>99,99%');
    assert.equal(seriesPercent(p,1000,v=>String(v*100)+'%'),'>99,99%');
    assert.ok(horizons(p,1000).includes('<b>>99,99%</b>'));
  }
  assert.equal(seriesPercent(1,1000),'100%');
  assert.equal(seriesPercent(0,1000),'0%');
  assert.equal(seriesPercent(null,3),'—');
  assert.equal(seriesPercent(.075,1),'7,5%');
  assert.equal(seriesPercent(.5,3),'87,5%');
  assert.equal(seriesPercent(.99995,1),'>99,99%');
  assert.equal(seriesPercent(.000001,1,v=>v.toString()),'0.000001');
  assert.equal(percent(1),'100%'); // An observed frequency can really be 100%.
});

test('a physical double click cannot remove the next row or confirm a new prompt',()=>{
  let handle;
  const root={addEventListener(type,fn,capture){
    assert.equal(type,'click');assert.equal(capture,true);handle=fn;
  }};
  protectRepeatedClicks(root,'[data-delete]');
  function click(timeStamp,detail,clientX,action){
    let stopped=false,prevented=false;
    handle({timeStamp,detail,clientX,clientY:100,target:{closest:s=>s==='[data-delete]'&&action},
      preventDefault(){prevented=true;},stopImmediatePropagation(){stopped=true;}});
    assert.equal(stopped,prevented);
    return !stopped;
  }
  assert.ok(click(0,1,15,'first'));
  assert.ok(!click(130,2,15,'second'));
  assert.ok(!click(210,3,15,'third'));
  assert.ok(click(920,1,15,'second'));
  assert.ok(!click(1040,1,16,'confirm')); // Replaced nodes can reset detail to 1.
  assert.ok(click(1080,1,120,'elsewhere'));
  assert.ok(click(1090,0,120,'keyboard'));
  assert.ok(click(1100,1,120,null));
  assert.ok(click(1110,2,120,null));
});

const key='test.journal';
const backup=key+'.backup';
const row={start:123,created:1700000000000,horizon:3,window:50,method:'example'};
const newer={...row,start:124};
const raw=JSON.stringify([row]);
const validate=x=>x.method==='example';
function memory(initial) {
  const items=new Map();
  if(initial!==undefined)items.set(key,initial);
  return {items,getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,v),removeItem:k=>items.delete(k)};
}

test('journal retains an exact, game-specific copy on add and delete',()=>{
  const store=memory();
  const log=openJournal(store,key,validate);
  assert.deepEqual(log.rows,[]);
  assert.equal(log.write([row]),'');
  assert.equal(store.getItem(backup),raw);
  assert.equal(log.write([newer,row]),'');
  assert.equal(store.getItem(backup),raw);
  assert.equal(log.write([row]),'');
  assert.deepEqual(JSON.parse(store.getItem(backup)),[newer,row]);
  assert.equal(store.getItem(key),raw);
  assert.deepEqual(openJournal(store,'other.journal',validate).rows,[]);
});

test('damaged, partially valid or oversized journals stay byte-for-byte intact',()=>{
  for(const invalid of ['', 'null','{}','[', '[null]', '[123]', '[{"start":1}]',
    JSON.stringify([row,{...row,method:'other'}]),JSON.stringify([row,newer]),
    ...['start','horizon','window','created'].map(k=>JSON.stringify([{...row,[k]:'1'}]))]){
    const store=memory(invalid);
    const log=openJournal(store,key,validate,1);
    assert.ok(log.error);
    assert.ok(log.write([]));
    assert.ok(log.write([row]));
    assert.equal(store.getItem(key),invalid);
    assert.equal(store.getItem(backup),null);
    assert.equal(log.backupCount,undefined);
  }
});

test('recovery requires a validated backup and preserves the original before replacing it',()=>{
  const store=memory('{');
  store.setItem(backup,raw);
  const log=openJournal(store,key,validate);
  assert.equal(log.backupCount,1);
  assert.ok(log.write([]));
  assert.equal(store.getItem(key),'{');
  assert.equal(log.restore(),'');
  assert.deepEqual(openJournal(store,key,validate).rows,[row]);
  const damaged=[...store.items.keys()].find(k=>k.startsWith(key+'.damaged.'));
  assert.equal(store.getItem(damaged),'{');
  store.items.delete(key);
  const missing=openJournal(store,key,validate);
  assert.ok(missing.error);
  assert.equal(missing.restore(),'');
  assert.equal(store.getItem(key),raw);
});

test('a stale window cannot roll back edits, including during recovery',()=>{
  const store=memory(raw);
  const first=openJournal(store,key,validate);
  const second=openJournal(store,key,validate);
  assert.equal(first.write([newer,row]),'');
  assert.match(second.write([]),/другом окне/);
  assert.deepEqual(JSON.parse(store.getItem(key)),[newer,row]);
  store.setItem(key,'broken');
  const repair=openJournal(store,key,validate);
  store.setItem(key,raw);
  assert.ok(repair.restore());
  assert.equal(store.getItem(key),raw);
});

test('rejected rows, inaccessible storage and failed writes never truncate the journal',()=>{
  const fail=()=>{throw new Error('storage denied');};
  const blocked=openJournal({getItem:fail,setItem:fail},key,validate);
  assert.ok(blocked.error);
  assert.ok(blocked.write([row]));
  const store=memory(raw);
  assert.ok(openJournal(store,key,validate).write([{...row,method:'other'}]));
  assert.equal(store.items.size,1);
  for(const stop of [key,backup]){
    const broken={...store,setItem(k,v){if(k===stop)fail();store.setItem(k,v);}};
    assert.ok(openJournal(broken,key,validate).write([newer,row]));
    assert.equal(store.getItem(key),raw);
  }
  store.setItem(key,'broken');
  store.setItem(backup,raw);
  assert.ok(openJournal({...store,setItem:fail},key,validate).restore());
  assert.equal(store.getItem(key),'broken');
});

test('a failed first save leaves no orphaned backup or false recovery prompt',()=>{
  const store=memory();
  const broken={...store,setItem(k,v){if(k===key)throw new Error('quota');store.setItem(k,v);}};
  assert.ok(openJournal(broken,key,validate).write([row]));
  assert.equal(store.items.size,0);
  assert.equal(openJournal(store,key,validate).error,'');
});

function limitedStorage(limit, initial) {
  const store=memory(initial);
  return {...store,setItem(k,value){
    const entries=new Map(store.items).set(k,value);
    let used=0;
    for(const [name,data] of entries)used+=name.length+data.length;
    if(used>limit)throw new DOMException('Full','QuotaExceededError');
    store.setItem(k,value);
  }};
}
test('a full journal can shrink without sacrificing its independent recovery copy',()=>{
  const items=Array.from({length:5000},(_,i)=>({...row,start:1000+i,note:'Билет №'+i+' 🥇 / 𐐀 // \n "текст"'}));
  const input='  '+JSON.stringify(items)+'\n';
  const store=limitedStorage(input.length+90000,input);
  store.setItem('other.journal','untouched');
  const open=()=>openJournal(store,key,validate,5000);
  assert.equal(open().write(items.slice(1)),'');
  assert.equal(store.getItem(key),JSON.stringify(items.slice(1)));
  const packed=store.getItem(backup);
  assert.ok(packed.length<90000);
  store.setItem(key,'broken');
  const broken=open();
  assert.equal(broken.backupCount,5000);
  store.setItem(backup,packed.slice(0,-1)+'!');
  assert.match(broken.restore(),/другом окне/);
  assert.equal(open().backupCount,undefined);
  for(const bad of [packed.slice(0,-1),'FC1:5:123:1:a!', 'FC1:9999999:0:1:a ']){
    store.setItem(backup,bad);
    assert.equal(open().backupCount,undefined);
    assert.ok(open().restore());
    assert.equal(store.getItem(key),'broken');
  }
  store.setItem(backup,packed);
  assert.equal(open().restore(),'');
  assert.equal(store.getItem(key),input);
  assert.equal(store.getItem('other.journal'),'untouched');
  assert.ok([...store.items].some(([k,v])=>k.startsWith(key+'.damaged.')&&v==='broken'));
});
test('quota failure at either write leaves the original and previous backup intact',()=>{
  const original=JSON.stringify([newer,row]);
  for(const spare of [0,original.length]){
    const store=limitedStorage(key.length+original.length+backup.length+raw.length+spare,original);
    store.setItem(backup,raw);
    const before=[...store.items];
    const log=openJournal(store,key,validate);
    assert.match(log.write(Array(100).fill(row)),/заполнено/);
    assert.deepEqual([...store.items],before);
    if(!spare){
      assert.match(log.write([row]),/заполнено/);
      assert.deepEqual([...store.items],before);
    }
  }
  const first=limitedStorage(backup.length+raw.length);
  assert.match(openJournal(first,key,validate).write([row]),/заполнено/);
  assert.equal(first.items.size,0);
});
test('a backup can be compacted when only the primary write runs out of space',()=>{
  const list=Array(120).fill(row), current=JSON.stringify(list);
  const store=limitedStorage(2*current.length+key.length+backup.length,current);
  const log=openJournal(store,key,validate);
  assert.equal(log.write([newer,...list]),'');
  assert.ok(store.getItem(backup).length<current.length);
  store.removeItem(key);
  assert.equal(openJournal(store,key,validate).restore(),'');
  assert.equal(store.getItem(key),current);
});
test('repeated recovery failures do not fill storage with duplicate damaged originals',()=>{
  const store=limitedStorage(backup.length+raw.length+65,'bad');
  store.setItem(backup,raw);
  const before=[...store.items], log=openJournal(store,key,validate);
  for(let i=0;i<3;i++){
    assert.match(log.restore(),/заполнено/);
    assert.deepEqual([...store.items],before);
  }
});

test('nonconsecutive draws can use the chronological ХочуСхвачу record format',()=>{
  const {start,...entry}=row;
  entry.after='2026-01-01 10:00:00';
  const store=memory();
  assert.equal(openJournal(store,key,x=>typeof x.after==='string').write([entry]),'');
  assert.deepEqual(openJournal(store,key,validate).rows,[entry]);
});

test('only the current successful request can approve a forecast',()=>{
  const t=Date.UTC(2026,0,1);
  const iso=offset=>new Date(t+offset).toISOString();
  const response={verified:true,updatedAt:iso(200)};
  const fresh=(props,now=t+500)=>verifiedArchive({...response,...props},t,now);
  assert.ok(fresh({}));
  for(const verified of [undefined,false,1,'true'])assert.ok(!fresh({verified}));
  for(const updatedAt of [null,undefined,'bad',iso(-1200),iso(1800)])assert.ok(!fresh({updatedAt}));
  assert.ok(!fresh({},t+61000));
  for(const nextDrawAt of ['bad',iso(499),iso(500)])assert.ok(!fresh({nextDrawAt}));
  assert.ok(fresh({nextDrawAt:iso(501)}));
  assert.ok(verifiedArchive({...response,nextDrawAt:iso(400)},t,t+500,false));
});

test('typing a horizon updates once, blur leaves the target button in place',()=>{
  const field=new EventTarget();
  let length=5,renders=0;
  globalThis.document={getElementById:id=>id==='horizon'?field:null};
  try {
    bindHorizon(()=>length,x=>{length=x;renders++;});
    field.validity={valid:true};field.value='3';field.valueAsNumber=3;
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('change'));
    assert.equal(length,3);
    assert.equal(renders,1);
    field.validity.valid=false;field.value='0';field.valueAsNumber=0;
    field.dispatchEvent(new Event('change'));
    assert.equal(length,3);
    assert.equal(renders,1);
  } finally { delete globalThis.document; }
});

test('forecast capture requires an applied, valid horizon before and after the archive request',()=>{
  const field=new EventTarget();
  let value=3;
  globalThis.document={getElementById:id=>id==='horizon'?field:null};
  try {
    bindHorizon(()=>value,x=>{value=x;});
    function set(n,valid=true,event='input'){
      field.validity={valid};
      field.value=String(n);
      field.valueAsNumber=n;
      if(event)field.dispatchEvent(new Event(event));
    }
    for(const [n,valid] of [[0,false],[NaN,true],[2.5,false],[1001,false],[NaN,false],[-1,false]]){
      set(3);
      const approved=captureHorizon();
      assert.ok(approved());
      set(n,valid);
      assert.equal(captureHorizon(),null);
      assert.equal(value,3);
      assert.equal(approved(),false);
      set(3);
      assert.equal(approved(),false);
      assert.ok(captureHorizon()());
    }
    const old=captureHorizon();
    set(2,true,null);
    assert.equal(captureHorizon(),null);
    assert.equal(old(),false);
    set(2,true,'change');
    assert.equal(value,2);
    assert.ok(captureHorizon()());
    set(3,true,'change');
    assert.equal(old(),false);
    set(5);
    const pending=captureHorizon();
    field.validity.valid=false;
    assert.equal(pending(),false);
  } finally { delete globalThis.document; }
});

test('ticket summaries separate draws before recording from unloaded and upcoming draws',()=>{
  assert.equal(journalStatus(1,3,1,1),'Исключено 1 · Пропусков 1');
  assert.equal(journalStatus(1,3,0,1),'Пропусков 1 · Ожидание 1');
  assert.equal(journalStatus(2,3,1,0),'Исключено 1');
  assert.equal(journalStatus(0,3,0,0),'Ожидание 3');
  assert.equal(journalStatus(3,3,0,0),'Готово');
});

test('КЕНО separates missed draws, late records and future draws',()=>{
  assert.equal(kenoStatus(2,5,1,1),'Исключено 1 · Пропусков 1 · Ожидание 1');
  assert.equal(kenoStatus(3,5,1,0),'Исключено 1 · Ожидание 1');
  assert.equal(kenoStatus(0,1,0,1),'Пропусков 1');
  assert.equal(kenoStatus(5,5,0,0),'Готово');
});

const setsKey='game.sets';
const validSet=v=>typeof v==='string'&&/^\d{3}$/.test(v);
test('saved sets reject null, truncation, invalid rows and over-limit documents without dropping entries',()=>{
  for(const raw of ['null','{}','[','["007",null]','["007","7"]',JSON.stringify(Array(101).fill('123'))]){
    const store=memory();
    store.setItem(setsKey,raw);
    const doc=openSets(store,setsKey,validSet);
    assert.match(doc.error,/наборов/);
    assert.ok(doc.write([]));
    assert.ok(doc.write(['123']));
    assert.equal(store.getItem(setsKey),raw);
    assert.equal(doc.backupCount,undefined);
  }
});
test('set backups preserve leading zeroes and never change the journal',()=>{
  const store=memory(raw);
  const doc=openSets(store,setsKey,validSet);
  assert.equal(doc.write(['007']),'');
  assert.equal(doc.write(['123','007']),'');
  assert.equal(doc.write(['001','bad']).length>0,true);
  assert.deepEqual(JSON.parse(store.getItem(setsKey)),['123','007']);
  assert.equal(store.getItem(setsKey+'.backup'),'["007"]');
  store.setItem(setsKey,'[');
  const broken=openSets(store,setsKey,validSet);
  assert.equal(broken.backupCount,1);
  assert.equal(broken.restore(),'');
  assert.equal(store.getItem(setsKey),'["007"]');
  assert.equal(store.getItem(key),raw);
  assert.ok([...store.items].some(([k,v])=>k.startsWith(setsKey+'.damaged.')&&v==='['));
});
test('previously loaded set list cannot overwrite a change made elsewhere',()=>{
  const store=memory();
  const a=openSets(store,setsKey,validSet),b=openSets(store,setsKey,validSet);
  assert.equal(a.write(['007']),'');
  assert.match(b.write(['123']),/другом окне/);
  assert.equal(store.getItem(setsKey),'["007"]');
  store.setItem(setsKey,'invalid');
  const broken=openSets(store,setsKey,validSet);
  store.setItem(setsKey+'.backup','["987"]');
  assert.ok(broken.restore());
  assert.equal(store.getItem(setsKey),'invalid');
});
test('objects with nested logs reject null and preserve original contents on failed recovery',()=>{
  const store=memory('null');
  const previous='{"entries":[1],"rank":2}';
  store.setItem(backup,previous);
  const open=target=>openProtected(target,key,v=>Array.isArray(v.entries)&&v.rank>0,
    {empty:{entries:[],rank:1},size:v=>v.entries.length});
  const broken=open({...store,setItem:()=>{throw new Error('storage full');}});
  assert.equal(broken.backupCount,1);
  assert.ok(broken.restore());
  assert.equal(store.getItem(key),'null');
  assert.equal(store.getItem(backup),previous);
  assert.equal(open(store).restore(),'');
  assert.equal(open(store).rows.rank,2);
});

function bound(value,valid=true,min='10',max='20'){
  return {value:String(value),valueAsNumber:Number(value),validity:{valid},min,max};
}
test('draw ranges reject zero, fractional, malformed, out-of-archive and reversed bounds',()=>{
  for(const bad of [bound(0),bound(-1),bound(10.5),bound('1e1'),bound('',false),bound(9,false),bound(21,false)]){
    assert.equal(drawRange('ids',bad,bound('')).field,bad);
    assert.match(drawRange('ids',bound(''),bad).error,/«По».*от 10 до 20/);
  }
  assert.ok(drawRange('ids',bound(12),bound(11)).error);
  const day=(s,valid)=>bound(s,valid,'2026-01-01','2026-01-31');
  assert.match(drawRange('dates',day('',false),day('')).error,/«С».*от 01\.01\.2026 до 31\.01\.2026/);
  assert.ok(drawRange('dates',day('2026-01-03'),day('2026-01-02')).error);
  assert.equal(drawRange('all',bound(0),bound(-1)),null);
});

test('draw filtering handles open ends, single draws and days, and chronological series with unordered IDs',()=>{
  const rows=[{id:12,date:'2026-01-01'},{id:10,date:'2026-01-01'},{id:11,date:'2026-01-02'}];
  const warning={id:'range-warning'},fields={period:{},ranges:{dataset:{}},'range-warning':warning};
  globalThis.document={getElementById:id=>fields[id]};
  function select(mode,from='',to=''){
    fields.period.value=mode;fields.from=bound(from);fields.to=bound(to);
    for(const field of [fields.from,fields.to]){
      field.setAttribute=(name,v)=>{field[name]=v;};
      field.removeAttribute=name=>{delete field[name];};
    }
    return filterDraws(rows).map(d=>d.id);
  }
  try{
    assert.deepEqual(select('ids',10,0),[]);
    assert.equal(fields.to['aria-invalid'],'true');
    assert.equal(warning.hidden,false);
    assert.deepEqual(select('ids',10.5,12),[]);
    assert.equal(fields.from['aria-invalid'],'true');
    assert.deepEqual(select('ids'),[12,10,11]);
    assert.equal(warning.hidden,true);
    assert.deepEqual(select('ids','011'),[12,11]);
    assert.deepEqual(select('ids','',11),[10,11]);
    assert.deepEqual(select('ids',10,10),[10]);
    assert.deepEqual(select('dates','2026-01-01','2026-01-01'),[12,10]);
    assert.deepEqual(select('dates'),[12,10,11]);
    assert.deepEqual(select('2'),[10,11]);
    assert.equal(fields.ranges.hidden,true);
    assert.deepEqual(select('all'),[12,10,11]);
  }finally{delete globalThis.document;}
});

import {ticketQuantity,ticketCell,ticketPaste} from './stoloto-common.mjs';

test('Бюджет серии проверяет весь ввод и не округляет число билетов и тиражей',()=>{
  for(const max of [5,30,100,1000,300000]){
    assert.equal(ticketQuantity(' 01 ',max),1);
    assert.equal(ticketQuantity(String(max),max),max);
    for(const value of ['',null,'0','-1','+1','1/2','2×5','2.5','2,5','2.0','1e0','2 5',String(max+1)]){
      assert.equal(ticketQuantity(value,max),null);
    }
  }
});
test('Ячейка билета сохраняет ошибочную строку целиком и не превращает её в число',()=>{
  assert.equal(ticketCell(''),null);
  assert.equal(ticketCell('09'),9);
  assert.equal(ticketCell('90'),90);
  for(const value of ['109','001','1a2','1/2','2.5','02 03']){
    assert.equal(ticketCell(value),value);
    assert.equal(Number.isInteger(ticketCell(value)),false);
  }
});

test('Перенос строки при вставке не склеивает два числа',()=>{
  for(const sep of ['\r','\n','\r\n']){
    assert.equal(ticketPaste('1'+sep+'000'),'1 000');
    assert.equal(ticketQuantity(ticketPaste('1'+sep+'2'),1000),null);
    assert.equal(ticketCell(ticketPaste('1'+sep+'2')),'1 2');
  }
  assert.equal(ticketPaste('007'),'007');
});

import {readFileSync} from 'node:fs';
import {bindDrawInput,drawNumber} from './stoloto-common.mjs';

// A tiny EventTarget fixture exercises the same delegated listeners as startArchive.
// A non-cancelled transfer would subsequently be sanitised by the browser.
function drawField(id,value,test) {
  const field=Object.assign(new EventTarget(),bound(value),{
    id,type:id==='search'?'search':'number',maxLength:-1,selectionStart:0,selectionEnd:0,
    setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},
    setCustomValidity(text){this.validationMessage=text;this.validity={valid:!text,customError:!!text};},
    after(note){elements.set(note.id,note);}
  });
  const elements=new Map([[id,field]]);
  globalThis.document={getElementById:k=>elements.get(k),createElement:()=>({
    setAttribute(){},remove(){elements.delete(this.id);}
  })};
  function insert(type,text,inputType){
    const event=new Event(type,{cancelable:true});
    if(type==='beforeinput'){event.data=text;event.inputType=inputType;}
    else event[type==='paste'?'clipboardData':'dataTransfer']={getData:key=>key==='text/plain'?text:''};
    return field.dispatchEvent(event);
  }
  try{bindDrawInput(field);test(field,insert);}
  finally{delete globalThis.document;}
}

test('Прогноз отклоняет исходную строку и отменяет незавершённую запись даже при возврате прежнего числа',()=>{
  drawField('horizon',12,(field,insert)=>{
    let applied=12;
    bindHorizon(()=>applied,n=>{applied=n;});
    for(const type of ['paste','drop','beforeinput']){
      for(const text of ['1/2','1\r\n2','1\n2','1\r2','1e1','1.2','1,2','1 2','-12','+12','12a']){
        const pending=captureHorizon();
        assert.ok(pending());
        assert.equal(insert(type,text),false);
        assert.equal(field['aria-invalid'],'true');
        assert.equal(captureHorizon(),null);
        assert.equal(insert(type,'12'),true);
        field.dispatchEvent(new Event('input'));
        assert.equal(field['aria-invalid'],undefined);
        assert.equal(pending(),false);
        assert.ok(captureHorizon()());
      }
    }
    assert.equal(applied,12);
    field.value='1e1';field.valueAsNumber=10;
    field.dispatchEvent(new Event('input'));
    assert.equal(captureHorizon(),null);
    assert.equal(applied,12);
  });
});

test('Отмена вставки в границы периода и «Ход» не подставляет другое число и снимается при следующей правке',()=>{
  for(const id of ['from','to','target-move'])drawField(id,15,(field,insert)=>{
    for(const type of ['paste','drop','beforeinput']){
      assert.equal(insert(type,'1/3'),false);
      assert.equal(drawNumber(field),null);
      if(id!=='target-move')assert.match(drawRange('ids',field,bound('')).error,/отменён/);
      assert.equal(insert(type,'013'),true);
      field.value='013';field.valueAsNumber=13;
      field.dispatchEvent(new Event('input'));
      assert.equal(drawNumber(field),13);
    }
  });
});

test('Архив не обрезает запрос при замене выделенного текста и отклоняет переполнение до изменения поля',()=>{
  for(const max of [12,80])drawField('search','1234',(field,insert)=>{
    field.maxLength=max;
    field.selectionStart=1;field.selectionEnd=3;
    const valid='1'.repeat(max-2);
    assert.equal(insert('paste',valid+'1'),false);
    assert.equal(field['aria-invalid'],'true');
    assert.equal(insert('paste',valid),true);
    field.dispatchEvent(new Event('input'));
    assert.equal(field['aria-invalid'],undefined);
    assert.equal(insert('drop',valid),false); // The drop position can be outside the selection.
    assert.equal(insert('drop','1'.repeat(max-4)),true);
    field.selectionStart=0;field.selectionEnd=field.value.length;
    assert.equal(insert('paste','0'.repeat(max)),true);
    assert.equal(insert('beforeinput','0'.repeat(max+1)),false);
  });
});

test('Поиск «Топ-3» передаёт целиком десять цифр и отклоняет перенос строки',()=>{
  const source=readFileSync(new URL('./stoloto3.mjs',import.meta.url),'utf8');
  const tag=source.match(/<input\b[^>]*id="search"[^>]*>/)?.[0];
  assert.ok(tag);
  assert.doesNotMatch(tag,/\bmaxlength\b/i);
  drawField('search','',(field,insert)=>{
    assert.ok(insert('paste','0108997395'));
    assert.ok(insert('paste','010899739'));
    assert.equal(insert('paste','01089\n9739'),false);
    assert.equal(insert('drop','01089\r\n9739'),false);
  });
});

test('При наборе по клавишам цифры после разделителя не дописываются к старому числу',()=>{
  for(const id of ['from','to','target-move','horizon'])drawField(id,1,(field,insert)=>{
    const type=text=>insert('beforeinput',text,'insertText');
    for(const correction of [{key:'Delete'},{key:'Backspace'},{key:'ArrowUp'},{ctrlKey:true,code:'KeyA'}]){
      assert.equal(type('/'),false);
      assert.equal(type('2'),false);
      assert.equal(drawNumber(field),null);
      field.dispatchEvent(Object.assign(new Event('keydown'),correction));
      assert.equal(type('2'),true);
      field.dispatchEvent(new Event('input'));
      assert.equal(drawNumber(field),1);
    }
    assert.equal(insert('paste','1/2'),false);
    assert.equal(type('2'),true);
  });
});
test('После отклонённой вставки в пустое поле периода Backspace восстанавливает открытую границу',()=>{
  drawField('from','',(field,insert)=>{
    assert.equal(insert('paste','1/2'),false);
    assert.ok(drawRange('ids',field,bound('')).error);
    field.dispatchEvent(Object.assign(new Event('keydown'),{key:'Backspace'}));
    assert.deepEqual(drawRange('ids',field,bound('')),{key:'id',low:null,high:null});
  });
});
test('Защита целых чисел не вмешивается в ввод дробных значений в других полях',()=>{
  drawField('price',3,(field,insert)=>{
    assert.equal(insert('paste','3.5'),true);
    assert.equal(insert('beforeinput',',','insertText'),true);
    assert.equal(insert('drop','3,5'),true);
    field.setCustomValidity('Своя проверка');
    field.dispatchEvent(new Event('input'));
    assert.equal(field.validationMessage,'Своя проверка');
  });
});
