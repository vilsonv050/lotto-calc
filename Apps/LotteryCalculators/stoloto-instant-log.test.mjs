import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectInstantLog} from './stoloto-instant-log.mjs';
import {openProtected} from './stoloto-common.mjs';

const today='2026-12-22';
const keys=['ice','lemons','symbols','golf','newyear','sevens','bowling','postcard','luckday',
  'tear','colors','threelemons','gto','goldseekers','spacewalk','pattern','fivebyten','maynine'];

for (const key of keys) {
  const {default:game}=await import('./stoloto'+key+'.mjs');
  test(game.title+' • цены, выплаты, даты и сохранность исходного журнала',()=>{
    const inspect=data=>inspectInstantLog(game,data,today);
    const ticket={date:today,price:game.price,amount:0};
    const good=[ticket,ticket,...game.prizes.map(({amount})=>({...ticket,date:'2024-02-29',amount}))];
    assert.deepEqual(inspect(good),{rows:good,error:''});
    const bad=[
      {...ticket,date:'2026-12-23'}, {...ticket,date:'2025-02-29'},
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
