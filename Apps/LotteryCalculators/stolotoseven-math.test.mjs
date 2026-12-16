import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOTAL, HIT_WAYS, SUM_WAYS, PRICE, PAYOUTS, JACKPOT_P, PRIZE_P, THREE_PLUS_P,
  normalize, matches, analyze, systemTicket, model, prizeThreshold, isPrize,
  drawPayout, historical, forecast, backtest,
} from './stolotoseven-math.mjs';

const sum=a=>a.reduce((x,y)=>x+y,0);
const range=(n,first=1)=>Array.from({length:n},(_,i)=>first+i);
const ticket=range(7);

test('Число совпадений должно быть целым от нуля до семи',()=>{
  for(const k of [-1,8,2.1,NaN,'4',null]){
    assert.throws(()=>isPrize(k,{}),RangeError);
    assert.throws(()=>drawPayout(k,{}),RangeError);
  }
});
const methods=['frequent','rare','overdue','saved'];
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-12,[actual,expected].join(' != '));
const hits=group=>group.map(e=>e.hits);

// 300 тиражей №24226–24525, https://www.lotonews.ru/draws/archive/7x49.
// Семь двузначных номеров в порядке выпадения и двузначный индекс таблицы выплат.
// В периоде встречаются оба призовых порога. Все цены в выборке равны 40 ₽.
const rates=[
  [0,0,2400,280,120,40],
  [0,0,0,280,120,40],
  [0,120000,2400,280,120,40],
  [0,0,2640,640,320],
  [0,0,0,640,320],
  [0,120000,2640,640,320],
];
const sample=`
2507203322211900 4039254623353801 3420252836334000 4526051106244100 1008311240032600 0938190246010700 3417203102481500
3826350741221800 2638212918421400 4148284520322200 3306083244152800 4334174809140301 2421094833412200 2129234533491900
4520281214073301 4241444748102100 2216171449422700 4313184547061201 0217103711361800 3214414227350900 3827492816412300
2715241130320400 0928123740252000 4849064509123900 0523242932494102 0901162143113700 2343304031120401 0406014224210300
1517234610264100 0424261139274000 1410284421044700 2933321938374700 0449050822270300 0135284709344501 3519494618362801
3408252444154200 4235491731102800 1537460121384800 3720102602313500 3620131725374700 2906163230032200 4142312733443401
2339192642281001 0507311045463003 3146072548342403 3534181713442203 2048322549353404 2539343611444703 1137282543143903
0319144704283403 0936451416253903 1538350439172603 2318423246121603 0425091401404503 3248431744313001 4042111338293301
2722234801261501 1940031505303300 2248210115071300 3603081710293900 3504012307242800 3328212326344700 2621273732012500
3503372342364700 2011161702093300 1136170238060700 2726040923193400 1619213448174700 2046243708093000 1732094824452600
1746350116034400 2818133336093801 4046411315424700 3234164745480801 2107320803361200 2730173739184100 0641201205371800
4223462418490504 4932130737021404 4039244916343103 1308064442101803 3638130537452903 3308132412214703 1824141020413803
3728361909042903 3122211644250504 1521392047483104 2647173904412403 2644373414284903 1209263906364804 2210244021451203
2304321525430704 2331120441153004 0827021748334704 2115230333102603 3801092723340503 4012162607143503 0742183314112603
4937134531022803 2320452818410103 2549083634040304 1302301438202403 2803333902342003 4517090204192504 3321021101190703
4127313440143303 3212041126294604 4517304020163303 3616463823452604 3623092805303703 1929042824272504 1523274816060704
1548412639163104 1708394721221903 2730293541453204 3532070219473904 1143104805301903 3715103806142403 3614243934350604
4732402621054104 0711442829330103 4539381737344703 2922322740123503 2037330629301403 2610190508130403 2538432911484203
0920234740111704 3829011117320804 0419382127321004 4531301840320204 1215054921020303 3706231342460105 2412403116193204
2016343147183703 0545192627092804 3411240906464303 1524344838192604 1426182432012903 3815084105421803 0803221129231803
4623261225010604 2537384117111504 0306302110270504 2029121524333503 1337242245033504 2636371725091304 1306070934052404
0141272449154303 1245093144254604 0140302117062204 0701282144411203 1624062331151103 0524142101032503 3247022138013303
4125064030203604 2115022901054403 1843084411013003 1837471123054003 2634431013281504 3846131506354004 1340182923340104
4402082120293604 1045121641192203 2720481002453303 1001232546210203 3729473601160804 1813013002391004 3848371446291903
4534401822243804 0709401710224303 2305283008384103 3749472031290704 1002092219260703 3201111014051703 2441124410233003
1804131534192503 3833402547321503 2931454342381004 3307391824284803 2709462140261004 2919243034072603 1632051704423104
2046293505121404 2647440742140204 1709144304303303 2106432027124403 2744041046152104 0742334019392203 1747132244011004
1018110127263004 4823104616344204 1942173214164003 0542381416081203 2228343048490604 0319131547231803 0612024132193004
1928332146474504 0902444549043204 0747141832111503 2014401629474803 2034481915081003 0904103818262703 1637260108291501
3336073219244300 4127081542010300 1405441032070801 1233410921083900 2035380146484401 0345164322492001 4317100514484401
4644222049141900 1114192018214601 1302361512403100 0802301628180401 2617040709254701 1723473102422601 4539161802251001
2419132305361100 4311484609391401 0213242236253001 2701253130423301 3935300402381101 1548063645054301 1028241903141601
1043290115220900 2013224015461601 2812211613253501 2031342319111701 2018494623321001 0614373215110501 2301104249074601
1301494628070800 0133022813354100 2319212011440400 3345383514321901 3416373239491901 2012232129273501 2733094508131900
1923113516052700 1115164342370501 1224214828011700 4118432104482601 4908222403201501 1715493546240700 0938142126184000
4612293843370201 2849043833322301 4143484034030901 3349120214233701 2101130204183801 1626021223322801 4925451004372400
3404352943080101 2243204910023801 0138483336092101 1304483210264701 2803202907242701 2824260217474101 4020110708220400
1627081338184900 0236451742191001 3405431142491901 1239220919014800 1748011322381601 0932394106011900 0830154140113301
1545412517314701 2213172036121901 4717141535053001 2609334206050801 3544461905400101 4914120705420100 2642294118333800
0418354817314101 3202110704250502 0324344902203100 1346064437422101 4101064733163000 2901140744190601 4031480427093200
2035384132491101 1005474021083100 1827300824313401 2412250206190500 3427083035283300 3802413245154401 2842343703160801
2706302029124101 3432161836202101 2010312827124601 0438490328071001 3708070517140600 3115281722184401 1609420845381800
4231211610013301 3815430334222902 4902402334440301 0211163609283200 0240083009184500 0532411642150800
`.trim().split(/\s+/).map((token,i)=>{
  const fields=token.match(/\d\d/g).map(Number);
  return Object.freeze({id:24226+i,numbers:Object.freeze(fields.slice(0,7)),
    price:40,payouts:Object.freeze(rates[fields[7]])});
});

test('Комбинаторика, чётность суммы, соседние пары и границы распределения сумм',()=>{
  const stats=analyze([],{numbers:ticket});
  assert.equal(TOTAL,85900584);
  assert.deepEqual(HIT_WAYS,[26978328,36720502,17864028,3917550,401800,18081,294,1]);
  assert.equal(sum(HIT_WAYS),TOTAL);
  assert.equal(JACKPOT_P,1/TOTAL);
  assert.equal(PRIZE_P,sum(HIT_WAYS.slice(2))/TOTAL);
  assert.equal(THREE_PLUS_P,sum(HIT_WAYS.slice(3))/TOTAL);
  assert.ok(stats.numbers.every(e=>e.p===1/7));
  assert.deepEqual(stats.odd.map(e=>e.ways),[346104,3364900,12751200,24439800,25603600,14663880,4250400,480700]);
  assert.deepEqual(stats.adjacent.map(e=>e.ways),[32224114,36578724,14438970,2468200,185115,5418,43]);
  for(const group of [stats.odd,stats.adjacent,stats.repeats,stats.sums,stats.saved.distribution]){
    assert.equal(sum(group.map(e=>e.ways)),TOTAL);
    assert.ok(group.every(e=>e.frequency===null&&e.current===null&&e.average===null&&e.record===null));
  }
  assert.equal(stats.parity.even.ways,sum(stats.sums.filter(e=>e.value%2===0).map(e=>e.ways)));
  assert.equal(stats.parity.odd.ways+stats.parity.even.ways,TOTAL);
  assert.deepEqual([stats.sums[0].value,stats.sums.at(-1).value],[28,322]);
  assert.equal(SUM_WAYS.length,295);
  assert.deepEqual(SUM_WAYS.slice(0,8),[1,1,2,3,5,7,11,15]);
  assert.deepEqual(SUM_WAYS,[...SUM_WAYS].reverse());
  assert.equal(sum(stats.sums.map(e=>e.value*e.ways)),175*TOTAL);
  assert.deepEqual([stats.firstId,stats.lastId,stats.count,stats.saved.score.rate],[null,null,0,null]);
});

test('Развёрнутая ставка учитывает пересечение комбинаций при обоих порогах',()=>{
  // Формула через дополнение. Считаем тиражи с нулём, одним или двумя совпадениями.
  const c=(n,k)=>{
    let value=1n;
    for(let i=1;i<=k;i++)value=value*BigInt(n+1-i)/BigInt(i);
    return Number(value);
  };
  for(let size=7;size<=19;size++)for(const threshold of [2,3]){
    const lines=c(size,7);
    const losses=sum(range(threshold,0).map(k=>c(size,k)*c(49-size,7-k)));
    const system=systemTicket(size,threshold,20.05);
    assert.deepEqual(system,{lines,cost:lines*2005/100,prize:(TOTAL-losses)/TOTAL,jackpot:lines/TOTAL});
  }
  assert.deepEqual(systemTicket(7),{lines:1,cost:40,prize:PRIZE_P,jackpot:JACKPOT_P});
  assert.equal(systemTicket(7,3).prize,THREE_PLUS_P);
  assert.equal(systemTicket(19).lines,50388);
  assert.equal(systemTicket(19).cost,2015520);
  assert.ok(systemTicket(8).prize<8*PRIZE_P);
});

test('Совпадения не зависят от порядка, все восемь исходов и отдельный учёт суперприза',()=>{
  const original=Object.freeze([49,32,1,33,45,2,11]);
  assert.deepEqual(normalize(original),[1,2,11,32,33,45,49]);
  assert.equal(matches(original,[3,4,5,6,7,8,9]),0);
  assert.equal(matches(original,[1,3,4,5,6,7,8]),1);
  assert.equal(matches(original,[33,3,4,5,6,7,8]),1);
  const draws=range(8,0).map(k=>({id:k+1,numbers:[...range(k),...range(7-k,43)].reverse()}));
  for(const [k,d] of draws.entries())assert.equal(matches(ticket,d.numbers),k);
  const stats=analyze(draws,{numbers:ticket,horizon:5});
  assert.deepEqual(hits(stats.saved.distribution),Array(8).fill(1));
  assert.deepEqual([stats.saved.prize.hits,stats.saved.jackpot.hits],[6,1]);
  assert.equal(stats.sums[0].hits,1);
  assert.equal(stats.sums.at(-1).hits,1);
  assert.equal(stats.adjacent[6].hits,2);
  close(stats.saved.prize.chance,1-(1-PRIZE_P)**5);
  close(stats.saved.jackpot.chance,1-(1-JACKPOT_P)**5);
  assert.equal(PRICE,40);
  assert.deepEqual(PAYOUTS,[0,0,40,120,280,2400,120000,null]);
  const m=stats.saved.score;
  assert.deepEqual([m.tested,m.cost,m.hits,m.average,m.fixedPayout,m.jackpots,m.payout,m.net,m.roi],
    [8,320,6,3.5,122840,1,null,null,null]);
  const noJackpot=model([1,1,1,1,1,1,1,0]);
  assert.deepEqual([noJackpot.payout,noJackpot.net,noJackpot.roi],[122840,122560,122560/280]);
});

test('Смена порога в архиве, неизвестный приз, нулевые суммы и опубликованный суперприз',()=>{
  const three=sample[24357-24226],two=sample[24521-24226];
  assert.deepEqual([prizeThreshold(three),prizeThreshold(two)],[3,2]);
  assert.deepEqual([drawPayout(2,three),drawPayout(2,two),drawPayout(3,three),drawPayout(3,two)],[0,40,320,120]);
  assert.deepEqual(range(8,0).map(k=>drawPayout(k,three)),[0,0,0,320,640,2640,120000,null]);
  assert.deepEqual(range(8,0).map(k=>drawPayout(k,two)),[0,0,40,120,280,2400,120000,null]);
  const both=[1,6,3,15,7,8,9];
  assert.deepEqual([matches(both,three.numbers),matches(both,two.numbers)],[2,2]);
  assert.deepEqual(historical([three,two],both),{cost:80,knownCost:80,won:40,knownWon:40,
    net:-40,hits:1,jackpots:0,missingPrices:0,missingPayouts:0,unknownCategories:0});
  assert.equal(analyze([three,two],{numbers:both}).saved.score.hits,2);
  const unknown={...two,payouts:null,price:null};
  for(const p of [undefined,null,[],[1,2,3,4],Array(7).fill(0)]){
    const row={...unknown,payouts:p};
    assert.equal(prizeThreshold(row),null);
    assert.deepEqual([isPrize(1,row),isPrize(2,row),isPrize(3,row)],[false,null,true]);
    assert.deepEqual([drawPayout(1,row),drawPayout(2,row),drawPayout(3,row)],[0,null,null]);
  }
  assert.deepEqual(historical([three,unknown],both),{cost:null,knownCost:40,won:null,knownWon:0,
    net:null,missingPrices:1,missingPayouts:1,unknownCategories:1,hits:0,jackpots:0});
  const real={id:11530,numbers:[45,47,37,22,3,24,40],price:25,payouts:[132370192,75000,1500,175,50,25]};
  assert.equal(historical([real],real.numbers).net,132370167);
  const missing=historical([two],two.numbers);
  assert.deepEqual([missing.jackpots,missing.hits,missing.won,missing.net,missing.missingPayouts],[1,1,null,null,1]);
  const cents={...two,price:0.29,payouts:[0,0,0,0,0,0.31]};
  assert.equal(historical([cents],both).net,0.02);
  for(const value of [0,-1,'40',40.001,Infinity,NaN,null]){
    const row={...two,price:value,payouts:[0,0,0,0,0,value]};
    const res=historical([row],both);
    assert.deepEqual([res.cost,res.won,res.net,res.hits,res.missingPrices,res.missingPayouts],[null,null,null,1,1,1]);
  }
});

test('Статистика и проверка 250 прогнозов на 300 реальных тиражах с двумя порогами',()=>{
  // Ожидаемые величины рассчитаны независимо по каждой цели без скользящих счётчиков.
  const stats=analyze(sample,{numbers:ticket,horizon:1});
  assert.deepEqual([stats.count,stats.firstId,stats.lastId,stats.transitions,stats.gaps],[300,24226,24525,299,0]);
  assert.deepEqual(hits(stats.numbers).slice(0,10),[53,47,31,42,44,36,41,44,47,51]);
  assert.equal(sum(hits(stats.numbers)),2100);
  assert.deepEqual(hits(stats.odd),[1,10,48,86,99,46,8,2]);
  assert.deepEqual(hits(stats.adjacent),[107,141,43,9,0,0,0]);
  assert.deepEqual(hits(stats.repeats),[98,115,68,16,2,0,0,0]);
  assert.deepEqual(hits(stats.saved.distribution),[96,134,52,16,2,0,0,0]);
  assert.equal(stats.numbers[0].chance,stats.numbers[0].p);
  const f=forecast(sample);
  assert.deepEqual([f.frequent,f.rare,f.overdue],[[1,2,5,8,16,32,41],[14,23,25,37,39,43,46],[13,19,24,26,39,47,48]]);
  const b=backtest(sample,{numbers:ticket});
  assert.deepEqual([b.firstId,b.lastId,b.tested,b.eligible],[24276,24525,250,250]);
  for(const [method,distribution,prizes,paid] of [
    ['frequent',[90,91,58,11,0,0,0,0],42,3160],
    ['rare',[81,104,55,7,3,0,0,0],35,3280],
    ['overdue',[85,112,42,11,0,0,0,0],30,3480],
    ['saved',[73,114,48,14,1,0,0,0],39,4120],
  ]){
    const score=b[method];
    assert.deepEqual(score.distribution,distribution);
    assert.deepEqual([score.historical.hits,score.historical.won,score.historical.net],[prizes,paid,paid-10000]);
    assert.equal(score.net,sum(distribution.slice(0,7).map((v,k)=>v*PAYOUTS[k]))-10000);
  }
});

test('Разрыв архива обрывает паузы и исключает переход через пропущенные тиражи',()=>{
  const rows=[1,2,3,7,8,9,10].map(id=>({id,numbers:[1,3,7,8].includes(id)?ticket:range(7,8)}));
  const stats=analyze(rows),one=stats.numbers[0],none=stats.numbers[48];
  assert.deepEqual([stats.gaps,stats.missing,stats.transitions],[1,3,5]);
  assert.deepEqual([one.hits,one.closed,one.record,one.average,one.current,one.currentCensored],[4,2,1,0.5,2,false]);
  assert.deepEqual([none.closed,none.record,none.average,none.current,none.currentCensored],[0,null,null,4,true]);
  assert.deepEqual(hits(stats.repeats),[3,0,0,0,0,0,0,2]);
  assert.equal(stats.repeats[7].observations,5);
  assert.equal(stats.repeats[7].current,0);
  assert.equal(stats.repeats[1].current,3);
  assert.equal(analyze(rows.slice(0,4)).repeats[0].current,null);
  const next=forecast(rows,5);
  assert.deepEqual([next.ready,next.available,next.frequent,next.rare,next.overdue],[false,4,null,null,null]);
  assert.equal(sum(next.counts),28);
  assert.deepEqual([next.pauses[0],next.pauses[7],next.pauses[48]],[2,0,4]);
  const short=forecast(rows,1);
  assert.deepEqual([short.available,short.frequent,short.rare,short.overdue],[4,range(7,8),ticket,ticket]);
  assert.equal(sum(short.counts),7);
});

// Медленный эталон заново строит счётчики по срезу ДО целевого тиража.
function reference(rows,window,limit){
  const outputs=[];
  for(let i=window;i<rows.length;i++){
    const history=rows.slice(i-window,i);
    if(history.some((d,j)=>d.id!==rows[i].id-window+j))continue;
    const counts=new Map(),latest=new Map();
    for(const d of history)for(const n of d.numbers){
      counts.set(n,(counts.get(n)??0)+1);
      latest.set(n,d.id);
    }
    const pick=score=>range(49).sort((a,b)=>score(a)-score(b)||a-b).slice(0,7);
    const guesses=[pick(n=>-(counts.get(n)??0)),pick(n=>counts.get(n)??0),pick(n=>latest.get(n)??0),ticket];
    outputs.push(guesses.map(g=>g.filter(n=>rows[i].numbers.includes(n)).length));
  }
  return methods.map((_,j)=>{
    const histogram=Array(8).fill(0);
    for(const scores of outputs.slice(-limit))histogram[scores[j]]++;
    return histogram;
  });
}

test('Прогноз не использует целевой тираж, распределения совпадают при пропусках и лимитах',()=>{
  const history=sample.slice(0,50);
  const before=forecast(history).frequent;
  const misses=range(49).filter(n=>!before.includes(n)).slice(-7);
  for(const [numbers,k] of [[before,7],[misses,0]]){
    const target={...sample[50],numbers};
    const b=backtest([...history,target]);
    assert.deepEqual([b.tested,b.firstId,b.lastId,b.frequent.distribution[k]],[1,target.id,target.id,1]);
  }
  const draws=sample.map((row,i)=>({...row,id:row.id+9*Math.floor(i/75)}));
  for(const window of [1,2,8,50,74,75])for(const limit of [0,1,23,300]){
    const b=backtest(draws,{window,limit,numbers:ticket});
    const expected=reference(draws,window,limit);
    const eligible=4*(75-window);
    assert.deepEqual([b.eligible,b.tested],[eligible,limit?Math.min(limit,eligible):eligible]);
    for(const [j,key] of methods.entries())assert.deepEqual(b[key].distribution,expected[j]);
    if(limit===1&&eligible)assert.equal(b.firstId,draws.at(-1).id);
    if(!eligible)assert.deepEqual([b.firstId,b.lastId],[null,null]);
  }
});

test('Полная проверка не обрезается до 5000 целей и не теряет денежную историю',()=>{
  // Повторяем блок со сквозной нумерацией. Для эталона достаточно проверить два цикла.
  const draws=range(15000,0).map(i=>({...sample[i%300],id:i+1}));
  const full=backtest(draws,{limit:0,numbers:ticket});
  const capped=backtest(draws);
  assert.deepEqual([full.eligible,full.tested,full.firstId,full.lastId],[14950,14950,51,15000]);
  assert.deepEqual([capped.eligible,capped.tested,capped.firstId,capped.lastId,capped.saved],[14950,5000,10001,15000,null]);
  const head=reference(draws.slice(0,300),50,0);
  const cycle=reference(draws.slice(250,600),50,0);
  for(const [j,key] of methods.entries()){
    const expected=head[j].map((n,k)=>n+49*cycle[j][k]);
    assert.deepEqual(full[key].distribution,expected);
    assert.equal(full[key].cost,598000);
    assert.equal(full[key].historical.knownCost,598000);
  }
  assert.deepEqual(full.saved.historical,historical(draws.slice(50),ticket));
});

test('Ошибки номеров, окон, лимитов, порядка тиражей и денежной точности',()=>{
  for(const invalid of [null,{},range(6),range(8),[1,2,3,4,5,6,6],[0,2,3,4,5,6,7],
    [1,2,3,4,5,6,50],[1,2,3,4,5,6,7.5],[1,2,3,4,5,6,'7'],Array(7)]){
    assert.throws(()=>normalize(invalid));
    assert.throws(()=>matches(ticket,invalid));
    assert.throws(()=>historical([],invalid));
  }
  for(const bad of [0,-1,1.5,Number.MAX_SAFE_INTEGER+1,null,NaN]){
    assert.throws(()=>backtest([],{window:bad}),RangeError);
    assert.throws(()=>forecast([],bad),RangeError);
    assert.throws(()=>analyze([],{horizon:bad}),RangeError);
    if(bad!==0)assert.throws(()=>backtest([],{limit:bad}),RangeError);
  }
  for(const rows of [[sample[1],sample[0]],[sample[0],sample[0]],[{...sample[0],id:0}],[null]]){
    for(const fn of [analyze,forecast,backtest,d=>historical(d,ticket)])assert.throws(()=>fn(rows),RangeError);
  }
  for(const invalid of [6,20,7.5,'7',NaN])assert.throws(()=>systemTicket(invalid),RangeError);
  for(const invalid of [1,4,2.1,'2'])assert.throws(()=>systemTicket(7,invalid),RangeError);
  for(const invalid of [0,-1,0.001,Infinity,1e12])assert.throws(()=>systemTicket(19,2,invalid),RangeError);
  assert.throws(()=>model(range(7)),TypeError);
  for(const invalid of [-1,0.1,Number.MAX_SAFE_INTEGER,Infinity])assert.throws(()=>model([0,0,0,0,0,0,invalid,0]),RangeError);
  assert.throws(()=>historical(sample.slice(0,2).map(d=>({...d,price:5e13})),ticket),RangeError);
  assert.deepEqual([backtest([]).frequent.rate,backtest([]).frequent.roi,forecast([]).ready],[null,null,false]);
});
