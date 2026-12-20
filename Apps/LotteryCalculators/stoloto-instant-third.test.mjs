import test from 'node:test';
import assert from 'node:assert/strict';
import bowling from './stolotobowling.mjs';
import postcard from './stolotopostcard.mjs';
import luckday from './stolotoluckday.mjs';
import {analyze, series, checkTicket, ticketShape} from './stoloto-instant-math.mjs';

// Контрольные таблицы из каталога https://www.stoloto.ru/ml от 18.12.2026.
const releases = [
  [bowling, 20, 302556, 102556,
    [[20,200000],[40,80000],[80,20000],[200,2000],[400,500],[2000,50],[20000,5],[400000,1]]],
  [postcard, 100, 301265, 51265,
    [[100,250000],[200,50000],[500,1000],[1000,200],[5000,60],[1000000,4],[10000000,1]]],
  [luckday, 20, 332003, 32003,
    [[20,300000],[50,24000],[100,5000],[500,2000],[1000,1000],[50000,2],[200000,1]]]
];
for (const [game, price, wins, profit, rows] of releases) {
  test(game.title + ' · выпуск, номиналы и доля выплат выше цены', () => {
    const s = analyze(game);
    assert.deepEqual([s.price,s.total,s.ratePct,s.any.count,s.profit.count,s.expectedNet,game.derived],
      [price,1000000,50,wins,profit,-price/2,true]);
    assert.deepEqual(s.categories.map(({amount,count})=>[amount,count]),rows);
    assert.equal(s.partial.count,0);
    assert.equal(s.refund.count,wins-profit);
    assert.equal(s.none.count,1000000-wins);
    assert.equal(s.jackpot,rows.at(-1)[0]);
  });
  test(game.title + ' · выборка без возвращения и один главный приз', () => {
    const two = 1 - (1000000-wins)/1000000 * (999999-wins)/999999;
    assert.ok(Math.abs(series(game,2).any-two)<1e-14);
    for (const n of [1,10,1000]) {
      const r=series(game,n);
      assert.equal(r.cost,n*price);
      assert.equal(r.expectedNet,-n*price/2);
      assert.equal(r.top,n/1000000);
    }
  });
}

test('Открытка · все 343 упорядоченных комбинации и порядок семи призов', () => {
  const values = [100,200,500,1000,5000,1000000,10000000];
  assert.deepEqual(ticketShape(postcard),{triples:true,size:3,alphabet:7});
  for (let a=0;a<7;a++) for (let b=0;b<7;b++) for (let c=0;c<7;c++) {
    const r=checkTicket(postcard,[a,b,c]);
    const same=a===b && b===c;
    assert.equal(r.status,same?'win':'lose');
    assert.equal(r.amount,same?values[a]:0);
    assert.equal(r.net,r.amount-100);
    assert.equal(r.symbol,same?a:null);
  }
  assert.equal(checkTicket(postcard,[0,0,1]).amount,0);
});

test('Открытка · неполное поле и неизвестные знаки не дают суммы для журнала', () => {
  for (const field of [[],[0],[1,1],[1,null,1],Array(3),[2,2,'']]) {
    const r=checkTicket(postcard,field);
    assert.equal(r.status,'incomplete');
    assert.equal(r.amount,null);
  }
  for (const field of [[-1,2,2],[1,2,7],[0,0,0,0],[false,1,1],['2',2,2],100]) {
    const r=checkTicket(postcard,field);
    assert.equal(r.status,'invalid');
    assert.equal(r.amount,null);
  }
});

test('Боулинг и Удачный день · своя таблица для каждого билета за 20 ₽', () => {
  for (const [game,price,,,rows] of [releases[0],releases[2]]) {
    assert.equal(ticketShape(game).numberGame,true);
    for (const [v] of rows) assert.equal(checkTicket(game,v).net,v-price);
    for (const x of [undefined,null,'']) assert.equal(checkTicket(game,x).status,'incomplete');
    for (const x of [true,'20',-1,20.5,NaN]) assert.equal(checkTicket(game,x).status,'invalid');
    assert.equal(checkTicket(game,0).net,-price);
  }
  assert.equal(checkTicket(luckday,400000).amount,null);
  assert.equal(checkTicket(bowling,200000).amount,null);
  assert.throws(()=>ticketShape({key:'unknown'}),RangeError);
});
