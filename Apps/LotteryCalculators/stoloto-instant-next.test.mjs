import test from 'node:test';
import assert from 'node:assert/strict';
import golf from './stolotogolf.mjs';
import newyear from './stolotonewyear.mjs';
import sevens from './stolotosevens.mjs';
import symbols from './stolotosymbols.mjs';
import {analyze, series, checkTicket} from './stoloto-instant-math.mjs';
import {checkBlock} from './stolotonewyear-block.mjs';

// Контрольный снимок опубликованных выплат «Столото» на 18.12.2026.
const releases = [
  [golf, 20, 1000000, 50, 363370, 63370, -10,
    [[20,300000],[40,50000],[60,12500],[80,500],[100,200],[400,100],[1000,50],[10000,10],[100000,10]]],
  [newyear, 250, 2000000, 65, 740405, 240405, -87.5,
    [[250,500000],[500,180000],[1000,40000],[2500,20000],[7500,400],[500000,4],[15000000,1]]],
  [sevens, 50, 1000000, 60, 462611, 62611, -20,
    [[50,400000],[100,50000],[150,10000],[500,2000],[1000,500],[5000,100],[50000,10],[1000000,1]]]
];
for (const [game, price, total, rate, wins, profit, net, rows] of releases) {
  test(game.title + ' · выпуск, таблица выплат и серия', () => {
    const s = analyze(game);
    assert.deepEqual([s.price,s.total,s.ratePct,s.any.count,s.profit.count,s.expectedNet,game.derived],
      [price,total,rate,wins,profit,net,true]);
    assert.deepEqual(s.categories.map(({amount,count}) => [amount,count]), rows);
    assert.equal(series(game, 1000).expectedNet, net*1000);
    const p = 1 - (total-wins)/total * (total-wins-1)/(total-1);
    assert.ok(Math.abs(series(game, 2).any - p) < 1e-14);
  });
}

test('Гольф · все тройки из шести, все девять призов', () => {
  for (let bits=0; bits<64; bits++) {
    if (bits.toString(2).split('1').length!==4) continue;
    for (const [v,[amount]] of releases[0][7].entries()) {
      const field=Array.from({length:6},(_,i) => bits & (1<<i) ? v : (v+i+1)%9);
      assert.equal(checkTicket(golf,field).amount, amount);
    }
  }
  assert.equal(checkTicket(golf,[0,1,2,3,4,5]).amount,0);
  for (const field of [[0,0,0,0,1,2],[0,0,0,2,2,2]]) {
    assert.equal(checkTicket(golf,field).status,'ambiguous');
    assert.equal(checkTicket(golf,field).amount,null);
  }
  assert.equal(checkTicket(golf,[0,0,0,1,2]).status,'incomplete');
  for (const field of [[0,0,0,1,2,9],[0,0,0,1,2,3,4]]) assert.equal(checkTicket(golf,field).status,'invalid');
});

test('777 · суммы на восьми стрелках и разные диагонали двух игр', () => {
  const prizes=[50,100,150,5000,1000,500,1000000,50000];
  for (const [i,indices] of ['012','345','678','036','147','258','048','246'].entries()) {
    const field=Array.from({length:9},(_,i)=>i);
    for(const n of indices) field[n]=field[indices[0]];
    assert.equal(checkTicket(sevens,field).amount,prizes[i]);
    assert.equal(checkTicket(symbols,field).amount,prizes[i<6?i:13-i]);
  }
  assert.equal(checkTicket(sevens,[0,1,2,0,1,3,3,2,1]).amount,0);
  assert.equal(checkTicket(sevens,[0,0,0,1,1,1,2,3,1]).status,'ambiguous');
  assert.equal(checkTicket(sevens,[0,0,0,1,2,3,3,4,null]).amount,null);
});

test('С Новым Годом! · один билет и один блок', () => {
  for(const [amount] of releases[1][7]) assert.equal(checkTicket(newyear,amount).net, amount-250);
  assert.equal(checkTicket(newyear,0).net,-250);
  assert.equal(checkTicket(newyear,null).amount,null);
  assert.equal(checkTicket(newyear,200).status,'invalid');
  assert.deepEqual(checkBlock(newyear,[0,250,0,0]),{status:'ready',paid:250,net:-750});
  assert.equal(checkBlock(newyear,[0,250,250,500]).net,0);
  assert.equal(checkBlock(newyear,[500000,500000,500000,500000]).net,1999000);
  assert.equal(checkBlock(newyear,[0,0,0,null]).status,'incomplete');
  for(const invalid of [[0,0,0,0],[0,0,15000000,15000000],[0,0,1,250],[250,250,250]]) {
    assert.equal(checkBlock(newyear,invalid).status,'invalid');
  }
  assert.equal(checkBlock(golf,[20,0,0,0]).status,'invalid');
});
