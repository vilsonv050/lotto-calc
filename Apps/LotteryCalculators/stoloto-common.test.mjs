import test from 'node:test';
import assert from 'node:assert/strict';
import {openProtected,openSets,openJournal,verifiedArchive,kenoStatus,bindHorizon} from './stoloto-common.mjs';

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
    field.validity={valid:true};field.valueAsNumber=3;
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('change'));
    assert.equal(length,3);
    assert.equal(renders,1);
    field.validity.valid=false;field.valueAsNumber=0;
    field.dispatchEvent(new Event('change'));
    assert.equal(length,3);
    assert.equal(renders,1);
  } finally { delete globalThis.document; }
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
