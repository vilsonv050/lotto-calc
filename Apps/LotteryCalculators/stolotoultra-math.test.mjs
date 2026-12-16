import test from 'node:test';
import assert from 'node:assert/strict';
import * as ultra from './stolotoultra-math.mjs';
import * as drive from './stolotodrive-math.mjs';
import * as start from './stolotorapido-math.mjs';

const all = Array.from({length:20}, (_,i) => i+1);
const ticket = {numbers:all.slice(0,8), bonus:1};
const sum = a => a.reduce((r,n) => r+n,0);

// Реальные 300 тиражей «Рапидо Ультра» №47250…47549, 13–16 декабря 2026 г.
// https://www.lotonews.ru/draws/archive/rapidoultra
// Словарь строк архива: цена и выплаты категорий 1…9, 0 при отсутствии победителей.
const tariffs = [
  [380,0,0,0,0,2660,2280,1900,760,760],
  [380,0,190000,0,0,2660,2280,1900,760,760],
  [380,0,0,0,0,0,2280,1900,760,760],
  [380,0,0,0,0,2660,0,1900,760,760],
  [380,0,0,0,7600,2660,2280,1900,760,760],
  [380,0,0,0,7600,0,2280,1900,760,760],
  [380,0,0,57000,0,2660,2280,1900,760,760],
  [380,0,0,57000,0,0,2280,1900,760,760],
  [380,0,0,57000,7600,2660,2280,1900,760,760],
  [380,0,0,0,7600,0,0,1900,760,760],
  [380,0,0,0,0,0,2280,0,760,760],
  [380,0,0,0,0,0,0,1900,760,760],
  [500,0,0,0,0,3000,2000,2000,2000,2000],
  [500,0,0,0,10000,3000,2000,2000,2000,2000],
  [500,0,0,50000,0,3000,2000,2000,2000,2000],
  [500,0,0,0,0,0,2000,2000,2000,2000],
  [380,0,0,0,0,0,0,0,760,760],
  [380,0,0,0,0,2660,2280,0,760,760],
  [390,0,0,0,0,2730,2340,1950,780,780],
  [390,0,0,58500,7800,0,2340,1950,780,780],
  [390,0,0,58500,0,2730,2340,1950,780,780],
  [390,0,0,58500,0,0,2340,1950,780,780],
  [390,0,0,0,7800,2730,2340,1950,780,780],
  [390,0,195000,0,7800,2730,2340,1950,780,780],
  [390,0,0,0,0,0,0,1950,780,780],
  [390,0,0,0,0,0,2340,1950,780,780],
  [390,0,0,0,7800,0,2340,1950,780,780],
  [390,0,0,0,0,2730,0,1950,780,780],
  [390,0,0,0,0,0,2340,0,780,780],
  [390,0,0,0,0,0,0,0,780,780],
];
// 5 шестнадцатеричных цифр маски 20 чисел, второе поле и номер строки словаря по основанию 36.
const sample = `
3a14a20 9943220 a909541 0f44532 5e40c30 26c3420 46a5243 109e320 439e012 a045712 3038d22 b428510
f804530 b340320 0da8944 02d7110 308c735 c792040 0637830 43e1212 a1a5826 c39c024 045b534 b591030
628c520 7161430 b704210 3cd8030 8678210 6522547 48ac346 2667040 a443c10 c44aa40 b412c35 1cb2246
2ba2815 e065242 284ce38 a00ed30 42c1e10 8e85410 6238c30 ec41215 0d9c430 989a210 0c4ab40 8a41d10
4d98424 8c8aa10 0372527 88f8222 8e4c829 5a8c140 1682b30 1b42a4a 134cc42 1d11510 c1a5142 2895a43
d582142 3a8c210 0a1754b 264e845 d086c32 262a94b 087b430 c9a8440 5389832 3154933 2432d42 12b1a40
e118632 1cc8632 e501512 0525b22 402eb40 160e513 2269a10 ac0b843 44a3a40 6384910 29ca440 7088b32
9088f20 e80564b e925012 a815a26 68a9820 8547430 27a1113 80e5c12 3e22442 8509d12 3c2d012 38ea033
31c5410 1790630 1a14d10 0ea4a4c 632163c a0d344d 05caa4c 682ac4c 232271c 976012c 561294c 10b473c
2a9154d 298991d 6a0c33c 2e14c4d 4211f2e 199494c c85c12d a832a3d 8065b1d f01343c d59801d 541e81e
2562c3c c36304d ec4054c b83224c 105f81c 5b4602c 506273d 22a723c 85c8a4e 564a84d 2b2312c 00cf92c
8c4721c 1c60e2c 403e93c 814da3d 485661c 9a80e3c 4462b4f 4cf013c e32212c 8fc203c 2f6103e 20e873d
41cb830 814a720 1c69210 7608534 84c7422 0a5ac10 2231e47 528d830 1e85840 c61541b 88c4b1g 56a0c30
4619540 1873822 3c4c12b c344932 ea44422 4217c32 231532b cf09020 c5a884b d84b04h 0d32522 858c940
6c12c4b 82b8512 5959023 0e70333 04f9433 8c2ca32 b2c8430 1748c40 d182a10 496b032 0f18332 323e040
3d00e32 5544a24 2722640 552c114 740c322 02ea920 6264326 da44832 e083525 02ecc32 2b63040 601ce30
0976430 b2c1434 9521a10 da1a040 c214d20 9490b14 0f43410 613d044 ee20430 b005e45 052d920 0f04e15
34e0640 ac14922 2ca5430 1a29322 1c47210 666c034 402e742 55a8838 c20b644 4c09b40 4515312 49a1634
46f8010 8ce9040 1579030 3942920 ae44130 2c08f20 0a25e40 4a1351i 937102i 945912i 05b8c1j 741893i
5f3003k 044eb3i 385851l 283552i c92343m 906561i c4b823i 247c23i 41c551n 2d82a3i e940c1o 862633m
d81851i 650273i 952193p 5950a4q 904f23i 930e82i 0607e2p 714c82i 60a714i 3e4444p a70e03p 319b01i
c250d1i 6b6044o 951701i e088e1p 923543r 6074a3p 99a062o 883173r 4ed803i a131a2p 5094e1i 14ca61p
03af03o 113c63r 4e90a2s 836911i cf8043i 445a33i d62441p 483632t 48a174i 8c6151m 21d511p 01b274p
85e841i b86821p 886b84p 11d264p 513614i a05e14i d6c044i c74844i d045c1i 6ce203i 705583i a89c23i
430f13i b22261m 4681d3i da0b02r c41392q 3085b2i 6089e4p 8b0f02m 01b563i 108bd4q 988f01i 254331m
`.trim().split(/\s+/).map((item,i) => {
  const [price,...payouts]=tariffs[Number.parseInt(item[6],36)];
  return {id:47250+i, numbers:all.filter(n=>Number.parseInt(item.slice(0,5),16)&(1<<(n-1))),
    bonus:Number(item[5]), price, payouts};
});

test('У «Ультры» свой тариф, общие функции не меняют другие игры',()=>{
  assert.deepEqual(Object.keys(ultra),Object.keys(drive));
  assert.deepEqual([start.PRICE,drive.PRICE,ultra.PRICE],[60,75,390]);
  assert.deepEqual(ultra.PAYOUTS,[null,195000,58500,7800,2730,2340,1950,780,780,0,0,0,0,0,0,0,0,0]);
  assert.ok(Object.isFrozen(ultra.PAYOUTS));
  for (const key of ['normalize','matches','forecast','historical','LABELS','HIT_WAYS','SUM_WAYS']) {
    assert.equal(ultra[key],start[key]);
  }
  const input=Object.freeze(Array.from({length:18},(_,i)=>Number(i===2)));
  assert.deepEqual([ultra,drive,start,ultra].map(game=>game.model(input).net),[58110,7425,1140,58110]);
});

test('Все 18 исходов, девять категорий выигрыша и неизвестная сумма суперприза',()=>{
  assert.equal(ultra.TOTAL,503880);
  assert.equal(ultra.JACKPOT_P,1/503880);
  assert.equal(sum(ultra.HIT_WAYS),503880);
  assert.equal(ultra.PRIZE_P,sum(ultra.HIT_WAYS.slice(0,9))/503880);
  for (let k=0;k<=8;k++) for (const b of [0,1]) {
    const row={id:1,numbers:[...ticket.numbers.slice(0,k),...all.slice(8,16-k)],bonus:b?1:2};
    const i=17-2*k-b;
    assert.deepEqual(ultra.matches(ticket,row),{main:k,bonus:b,index:i,label:k+'+'+b,prize:i<9,jackpot:i===0});
    const result=ultra.analyze([row],{ticket}).saved;
    assert.equal(result.distribution[i].hits,1);
    assert.deepEqual([result.score.average,result.score.bonusHits,result.score.cost],[k,b,390]);
    assert.equal(result.score.payout,ultra.PAYOUTS[i]);
    assert.equal(result.score.net,i===0?null:ultra.PAYOUTS[i]-390);
    assert.equal(result.score.roi,i===0?null:(ultra.PAYOUTS[i]-390)/390);
  }
  const mixed=ultra.model(Array(18).fill(1));
  assert.equal(mixed.fixedPayout,sum(ultra.PAYOUTS.slice(1,9)));
  assert.deepEqual([mixed.hits,mixed.jackpots,mixed.payout,mixed.net,mixed.roi],[9,1,null,null,null]);
});

test('Архив за 300 тиражей, частоты и модель для сохранённого билета',()=>{
  assert.equal(sample.length,300);
  assert.equal(sum(sample.map(d=>d.id%1000*(sum(d.numbers.map(n=>n**3))+d.bonus))),2096709510);
  const a=ultra.analyze(sample,{ticket,horizon:5});
  assert.deepEqual([a.firstId,a.lastId,a.gaps,a.missing,a.transitions],[47250,47549,0,0,299]);
  assert.deepEqual(a.bonuses.map(x=>x.hits),[73,59,91,77]);
  assert.deepEqual(a.odd.map(x=>x.hits),[0,3,21,65,112,77,19,3,0]);
  assert.deepEqual(a.repeats.map(x=>x.hits),[0,14,61,97,89,32,6,0,0]);
  assert.equal(a.bonusRepeats[1].hits,78);
  assert.equal(a.sums[84-36].hits,9);
  assert.equal(a.saved.prize.hits,63);
  assert.equal(a.saved.score.cost,117000);
  assert.equal(a.saved.score.payout,7*2340+5*1950+24*780+27*780);
  assert.deepEqual(a.saved.score,ultra.model(a.saved.distribution.map(s=>s.hits)));
  assert.ok(Math.abs(a.saved.prize.chance-(1-(1-ultra.PRIZE_P)**5))<1e-12);
  assert.equal(sum(a.numbers.map(x=>x.hits)),2400);
});

test('Исторические суммы используют тариф каждого тиража и не подменяют пропуски',()=>{
  assert.deepEqual([380,390,500].map(p=>sample.filter(d=>d.price===p).length),[178,77,45]);
  const a=sample[47486-47250], b=sample[47480-47250];
  assert.deepEqual(ultra.PAYOUTS.slice(0,9),[null,a.payouts[1],b.payouts[2],...a.payouts.slice(3)]);
  assert.equal(ultra.historical([a],{...a,bonus:4}).won,195000);
  assert.equal(ultra.historical([b],{...b,numbers:[17,11,18,9,3,8,16,2]}).won,58500);
  assert.deepEqual(ultra.historical(sample,ticket),{cost:120170,knownCost:120170,won:74500,
    knownWon:74500,net:-45670,missingPrices:0,missingPayouts:0,hits:63,jackpots:0});
  assert.equal(ultra.historical([a],a).won,null);
  assert.equal(ultra.historical([a],a).missingPayouts,1);
  const old={id:42580,numbers:[13,3,8,20,10,7,16,5],bonus:3,price:500,payouts:[2500000,0,0,0,3500,3000,2500,1000,1000]};
  assert.equal(ultra.historical([old],old).won,2500000);
  assert.equal(ultra.analyze([old],{ticket:old}).saved.score.payout,null);
  const unknown=ultra.historical([{...old,price:null,payouts:null}],old);
  assert.deepEqual([unknown.cost,unknown.won,unknown.net,unknown.missingPrices,unknown.missingPayouts],[null,null,null,1,1]);
});

test('Окно 50 и независимые распределения по 250 следующим тиражам',()=>{
  const f=ultra.forecast(sample);
  assert.deepEqual(f.frequent,{numbers:[2,3,5,6,9,12,19,20],bonus:1});
  assert.deepEqual(f.rare,{numbers:[1,4,7,14,15,16,17,18],bonus:2});
  assert.deepEqual(f.overdue,{numbers:[3,4,7,8,9,10,14,19],bonus:2});
  const r=ultra.backtest(sample,{ticket});
  assert.deepEqual([r.eligible,r.tested,r.firstId,r.lastId],[250,250,47300,47549]);
  assert.deepEqual(r.frequent.distribution,[0,0,0,0,0,2,10,17,22,43,28,61,10,39,4,13,0,1]);
  assert.deepEqual(r.rare.distribution,[0,0,0,0,0,2,7,26,13,53,21,74,6,37,2,9,0,0]);
  assert.deepEqual(r.overdue.distribution,[0,0,0,0,0,0,3,15,14,68,23,70,13,33,1,9,0,1]);
  assert.deepEqual(r.saved.distribution,[0,0,0,0,0,6,4,19,22,54,24,67,6,34,2,11,0,1]);
  for (const [name,hits,won] of [['frequent',51,54600],['rare',48,48750],['overdue',32,28470],['saved',51,53820]]) {
    const s=r[name];
    assert.deepEqual([s.hits,s.cost,s.fixedPayout,s.payout,s.net,s.roi],[hits,97500,won,won,won-97500,(won-97500)/97500]);
    assert.deepEqual(s,ultra.model(s.distribution));
  }
});

test('Прогноз до каждого результата, без перехода через пропущенные тиражи',()=>{
  const d=sample.map((row,i)=>({...row,id:row.id+9*Math.floor(i/75)}));
  const stats=ultra.analyze(d);
  assert.deepEqual([stats.gaps,stats.missing,stats.transitions],[3,27,296]);
  for (const window of [1,2,8,50,74,75]) {
    const goals=[];
    for (let i=window;i<d.length;i++) {
      if (d[i].id!==d[i-window].id+window) continue;
      goals.push({f:ultra.forecast(d.slice(i-window,i),window),draw:d[i]});
    }
    for (const limit of [0,1,50,300]) {
      const r=ultra.backtest(d,{window,limit});
      assert.equal(r.eligible,goals.length);
      assert.equal(r.saved,null);
      for (const method of ['frequent','rare','overdue']) {
        const distribution=Array(18).fill(0);
        for (const {f,draw} of goals.slice(-limit)) distribution[ultra.matches(f[method],draw).index]++;
        assert.deepEqual(r[method],ultra.model(distribution));
      }
    }
  }
});

test('Пустой архив, неверные комбинации и точность расчёта тарифа «Ультра»',()=>{
  assert.equal(ultra.analyze([]).saved,null);
  assert.equal(ultra.backtest([]).frequent.rate,null);
  assert.equal(ultra.backtest([]).frequent.roi,null);
  assert.throws(()=>ultra.normalize({numbers:[1,1,2,3,4,5,6,7],bonus:4}));
  assert.throws(()=>ultra.analyze(sample,{ticket:{...ticket,bonus:0}}));
  assert.throws(()=>ultra.backtest(sample,{window:0}));
  assert.throws(()=>ultra.model(Array(18).fill(-1)));
  const big=Array(18).fill(0);
  big[1]=Math.floor(Number.MAX_SAFE_INTEGER/195000)+1;
  assert.ok(Number.isSafeInteger(drive.model(big).payout));
  assert.throws(()=>ultra.model(big),RangeError);
});

test('Развёрнутый набор учитывает пересечение комбинаций и цену каждой линии',()=>{
  assert.deepEqual(ultra.systemTicket(8,1),{lines:1,cost:390,prize:ultra.PRIZE_P,jackpot:ultra.JACKPOT_P});
  const expanded=ultra.systemTicket(9,2);
  assert.equal(expanded.lines,18);
  assert.equal(expanded.cost,7020);
  assert.equal(expanded.jackpot,18/ultra.TOTAL);
  // Независимый перебор выпадений 8/20 с учётом четырёх вариантов второго поля.
  let ways=0;
  function walk(next,left,hits) {
    if(!left){ways+=hits>=5?4:hits===4?2:0;return;}
    for(let n=next;n<=21-left;n++)walk(n+1,left-1,hits+Number(n<=9));
  }
  walk(1,8,0);
  assert.equal(expanded.prize,ways/ultra.TOTAL);
  assert.deepEqual(ultra.systemTicket(20,4),{lines:ultra.TOTAL,cost:ultra.TOTAL*390,prize:1,jackpot:1});
  for(const [a,b] of [[7,1],[9,0],[20,5],[21,4],[12.5,2],[9,1.2]])assert.throws(()=>ultra.systemTicket(a,b),RangeError);
});
