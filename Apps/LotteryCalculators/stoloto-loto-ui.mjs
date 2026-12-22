import { $,money,n,percent,pretty,chance,pauses,escapeHtml,table,choice,countText,metrics,
  message,formatClock,horizons,storage,bindHorizon,startArchive,initRange,filterDraws } from './stoloto-common.mjs';
import { METHODS,LINES,positions,column,quote,analyze,forecast,backtest,historical,
  validTicket,sampleTicket,outcome,probabilities,ticketProbability } from './stoloto-loto-math.mjs';

export function startLoto({game,kind,code,name,storageKey=kind,ticketAnalysis,mountEvent}){
const {read,persist,readJournal}=storage('fc.stoloto.'+storageKey+'.v1.');
const home=kind==='home';
const special=home?'Две любые строки на 10-м ходу':'Одно из полей на 15-м ходу';
const specialP=home?probabilities(10).pair:probabilities(15).field;
const remaining=d=>d.notPlayed??Array.from({length:90},(_,i)=>i+1).filter(n=>!d.numbers.includes(n));
const ends=d=>d.rounds?d.rounds.slice(0,3).join(' · '):'—';
const priceNow=()=>draws.at(-1)?.price??null;
const showMove=n=>n??'—';
const odds=p=>'1 из '+(1/p).toLocaleString('ru-RU',{maximumSignificantDigits:4});
const titles={frequent:'Частые',rare:'Редкие',overdue:'Длинные паузы'};
const range=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,Math.round(Number(v)||lo)));
const equal=(a,b)=>a.join()===b.join();
const empty=()=>Array(30).fill(null);
const rate=p=>p&&p<.001?p.toLocaleString('ru-RU',{style:'percent',maximumSignificantDigits:4}):percent(p);
const ids=x=>x.start+(x.horizon>1?'–'+(x.start+x.horizon-1):'');
let sets=read('sets').filter(validTicket).slice(0,100);
let journal=readJournal(x=>x&&validTicket(x.numbers)&&METHODS.includes(x.method)&&range(x.window,1,10000)&&
  range(x.start,1,1e8)&&range(x.horizon,1,1000)&&range(x.created,1,8640000000000000),300);
let draws=[],index=new Map(),sample=[],stats,tab='stats',statKey='',cached=null,selected=0,sort='hits',horizon=5;
let method='frequent',windowSize=50,active=sets[0]?.slice()||empty(),query='',roundFilter='',moveFilter=0,page=0,openId=null,step=0;
let expanded=null,tickets=1,series=1,targetMove=86,paste='',pasteOpen=false,matchedKey='',matchedStats;
const nextId=()=>draws.at(-1).id+1;
let regularHorizon=horizon;
const event=mountEvent?.({
  onSwitch(enabled){
    if(enabled)regularHorizon=horizon;
    horizon=enabled?1:regularHorizon;
    $('horizon').value=horizon;
    document.querySelector('.ahead').hidden=enabled;
    if(['stats','forecast','help'].includes(tab))render();
  },
  openResult(){
    const draw=index.get(event.id);
    if(!draw)return;
    $('period').value='all';
    resetQuery();
    query=String(event.id);
    changeTab('archive');
    openId=event.id;
    step=draw.numbers.length;
    render();
    $('archive-rows')?.scrollIntoView({block:'nearest'});
  }
});
const festive=()=>event?.active()??false;
function changeTab(next){
  tab=next;message('');render();window.scrollTo(0,0);
}
function render(){
  document.querySelectorAll('nav [data-tab]').forEach(x=>x.dataset.tab===tab?x.setAttribute('aria-current','page'):x.removeAttribute('aria-current'));
  $('log-count').textContent=journal.length;
  $('toolbar').hidden=!draws.length||['log','help'].includes(tab);
  if(tab==='help'){$('content').innerHTML=help();return;}
  if(tab==='log'){$('content').innerHTML=logView();return;}
  if(!draws.length){$('content').innerHTML='<p class="empty">Архив не загружен.</p>';return;}
  const type=$('period').value;
  if(type==='latest-price'){
    const key=d=>d.price;
    let i=draws.length-1;
    while(i&&key(draws[i-1])===key(draws[i])&&draws[i-1].id===draws[i].id-1)i--;
    sample=draws.slice(i);$('ranges').hidden=true;
  }else sample=filterDraws(draws);
  if(!sample.length){$('selection').textContent='Нет тиражей в этом диапазоне';$('content').innerHTML='<p class="empty">Проверьте границы периода.</p>';return;}
  const key=[sample[0].id,sample.at(-1).id,sample.length].join('/');
  if(statKey!==key){stats=analyze(sample);statKey=key;cached=null;matchedKey='';page=0;openId=null;moveFilter=0;}
  $('selection').textContent=`№ ${stats.firstId}–${stats.lastId} · ${countText(stats.count)}${stats.missing?' · пропусков в нумерации '+stats.missing:''}`;
  $('content').innerHTML=({stats:analysisView,forecast:forecastView,sets:setsView,archive:archiveView})[tab]();
}
function board(ticket,seen=[],id=''){
  const hits=new Set(seen);
  const completed=LINES.map(row=>row.every(i=>hits.has(ticket[i])));
  const standard=LINES.every(row=>new Set(row.map(i=>column(ticket[i]))).size===5);
  const fields=[0,1].map(f=>{
    const rows=LINES.slice(3*f,3*f+3).map((indices,r)=>{
      const row=Array(standard?9:5).fill(null);
      indices.forEach((i,j)=>{row[standard?column(ticket[i]):j]=ticket[i];});
      return row.map(v=>v==null?'<i aria-hidden="true"></i>':`<b class="${completed[3*f+r]?'line':hits.has(v)?'hit':''}">${v}</b>`).join('');
    }).join('');
    return `<section aria-label="${f?'Нижнее':'Верхнее'} поле" class="l-field ${standard?'':'compact'}">${rows}</section>`;
  }).join('');
  return `<div class="l-ticket" ${id?'id="'+id+'"':''}>${fields}</div>`;
}
function probabilityPanel(){
  const p=probabilities(targetMove);
  return `<section class="panel" id="odds">
    <div class="head"><h2>Что закроется к выбранному ходу</h2>
      <label class="inline">Ход <input type="number" id="target-move" min="1" max="90" value="${targetMove}"></label></div>
    ${table(['Условие','К ходу '+targetMove,'Хотя бы раз за '+countText(horizon)],
      [['Хотя бы одна строка',p.row],['Две строки или больше',p.pair],['Хотя бы одно поле',p.field],['Весь билет',p.ticket]].map(([label,v])=>
        `<tr><td>${label}</td><td>${rate(v)}</td><td>${rate(chance(v,horizon))}</td></tr>`).join(''))}
    <p class="sub">Считаем для одного билета на каждый независимый тираж при одинаковом числе ходов. Для выигрыша важны результаты других участников.</p>
    <div class="x-summary"><strong>${special}</strong> · <span class="x-on">${rate(specialP)}</span>
    <p class="sub">Примерно ${odds(specialP)}. Условие ${home?'суперприза':'джекпота'} по действующим правилам. Исторические и специальные тиражи могли отличаться.</p></div></section>`;
}
function analysisView(){
  const d=sample.at(-1),v=stats.numbers[selected],moves=d.numbers.length;
  const tiles=stats.numbers.map((x,i)=>`<button class="cell" data-num="${i}" aria-pressed="${i===selected}" title="Число ${x.value} · ${x.hits} из ${sample.length} · пауза ${pauses(x)}"><b>${x.value}</b><span>${String(Math.round(1000*x.rate)/10).replace('.',',')}%</span><i style="width:${100*x.rate}%"></i></button>`).join('');
  const ranked=stats.numbers.slice();
  if(sort!=='value')ranked.sort((a,b)=>(b[sort]??-1)-(a[sort]??-1)||a.value-b.value);
  const rows=ranked.map(x=>`<tr class="${x===v?'active':''}"><td><button class="link" data-event="${x.value-1}">${x.value}</button></td><td>${n(x.hits)}</td><td>${percent(x.rate)}</td><td>${n(x.early)}</td><td>${n(x.average)}</td><td>${pauses(x)}</td><td>${n(x.meanGap)}</td><td>${n(x.record)}</td><td>${x.lastId??'—'}</td></tr>`).join('');
  return `<div class="x-grid"><section class="panel"><div class="head"><h2>Частота чисел</h2><span class="tag">1–90</span></div>
    <div class="heat">${tiles}</div><p class="sub">Доля тиражей, в которых выпало число. В шапке показаны номера, которые не вышли в последнем тираже.</p>
    <div class="head x-gap"><h2>Длина розыгрыша</h2><span class="tag">В среднем ${n(stats.meanMoves)}</span></div>
    <div class="x-formats">${stats.lengths.map(a=>`<span>${a.value} ход. · ${n(a.hits)} тир.</span>`).join('')}</div>
    <p class="sub">Чем больше ходов, тем больше чисел успевает выпасть. Средняя теоретическая частота по выбранным тиражам — ${percent(stats.meanMoves/90)}.</p></section>
    <section class="panel accent" id="detail"><div class="head"><h2>Число ${v.value}</h2><span class="tag">${v.hits} из ${stats.count}</span></div>
    <p class="sub">${v.lastId?'Последний раз в тираже № '+v.lastId:'Нет появлений за период'}</p>
    ${metrics([['Частота',percent(v.rate)],['Средний ход',n(v.average)],['Пауза сейчас',pauses(v)],['Рекорд паузы',n(v.record)]])}
    <div class="x-summary"><div class="x-muted">В первых 15 ходах</div><div class="x-strong">${percent(v.early/sample.length)}</div><p class="sub">Теоретически — 16,67% при 15 ходах.</p></div>
    <strong>Хотя бы раз за серию</strong><div class="x-strong">${percent(chance(moves/90,horizon))}</div><p class="sub">При ${moves} ходах, как в № ${d.id}, если длина всех следующих розыгрышей совпадёт. Тиражей — ${horizon}.</p></section></div>
    ${ticketAnalysis&&validTicket(active)?ticketAnalysis(sample,active):''}${probabilityPanel()}
    <section class="panel"><div class="head"><h2>Числа и паузы</h2><label class="inline">Сортировка <select id="sort">${choice([['hits','Частота'],['current','Пауза'],['early','Первые 15 ходов'],['value','По номеру']],sort)}</select></label></div>
    ${table(['Число','Выпало','Доля','До 15-го','Средний ход','Пауза','Средняя пауза','Рекорд','Последний №'],rows,'id="events"')}
    <p class="sub">Знак ≥ отмечает неполную паузу у начала периода или после пропуска. Средняя и рекорд учитывают только завершённые интервалы.</p></section>
<section class="panel"><h2>Закрытие билета к концу розыгрыша</h2>
    ${table(['Ходов','Тиражей','Осталось чисел','Закрытие всех 30'],stats.lengths.map(a=>`<tr><td>${a.value}</td><td>${n(a.hits)}</td><td>${90-a.value}</td><td>${rate(ticketProbability(a.value))}</td></tr>`).join(''))}
    <p class="sub">Среднее по длинам розыгрышей периода — ${rate(stats.meanTicket)}. Это расчёт для случайного порядка при заданном числе ходов. Он не определяет, на каком ходу выиграет первый участник.</p></section>`;
}
function forecastView(){
  if(festive()&&event.state()!=='upcoming'){
    return `<section class="panel"><h2>Тираж № ${event.id}</h2>
      <p>${event.state()==='result'?'Результат загружен. Откройте ходы тиража в верхней панели и сравните с билетом.':'Прогноз для этого тиража закрыт. Обновите архив для проверки результата.'}</p></section>`;
  }
  if(!cached||cached.window!==windowSize){
    const args={window:windowSize};cached={window:windowSize,pred:forecast(sample,args),test:backtest(sample,args)};
  }
  const {pred,test}=cached,d=sample.at(-1),pick=pred[method],past=d.id+1!==nextId(),p=ticketProbability(d.numbers.length);
  const rows=METHODS.map(m=>{
    const sc=test[m];
    return `<tr class="${m===method?'active':''}"><td><button class="link" data-method="${m}">${titles[m]}</button></td><td>${n(sc.lines)}</td><td>${n(sc.fields)}</td><td>${n(sc.hits)}</td><td>${percent(sc.rate)}</td><td>${n(sc.expected)}</td><td>${money(sc.cost)}</td></tr>`;
  }).join('');
  return `<div class="x-grid balance"><section class="panel"><div class="head"><h2>${past?'Исторический расчёт':'Прогноз'} № ${ids({start:festive()&&!past?event.id:d.id+1,horizon})}</h2></div>
    ${festive()&&!past?`<p class="sub">Для специального тиража № ${event.id} использованы данные по № ${d.id} включительно. В журнал попадёт только праздничный тираж.</p>`:''}
    <div class="x-flex"><label>Метод <select id="method">${choice(Object.entries(titles),method)}</select></label>
    <label>История <select id="window-size">${choice([10,20,30,50,100,200,500].map(v=>[v,countText(v)]),windowSize)}</select></label></div>
    ${pick?board(pick,[],'prediction'):`<p class="notice x-gap">Нужны ${countText(windowSize)} подряд. В конце периода доступно ${pred.available}.</p>`}
    <p class="sub">Это образец для сравнения с готовыми билетами. Расположение чисел в строках влияет на ход закрытия.</p>
    <div class="x-flex"><button class="primary" id="save-prediction" ${past||!pick?'disabled':''}>Записать в журнал</button><button data-action="use" ${pick?'':'disabled'}>Проверить билет</button></div>
    ${past?'<p class="sub">Для записи выберите период, заканчивающийся последним тиражом.</p>':''}</section>
<section class="panel accent"><div class="head"><h2>Закрыть весь билет</h2><span class="tag">${d.numbers.length} ход.</span></div>
    <div class="x-strong">${rate(p)}</div><p class="sub">Вероятность закрыть все 30 чисел одного билета, если длина розыгрыша совпадёт с № ${d.id}.</p>
    ${d.rounds?table(['Условие','К ходу','Вероятность'],[['Строка','row'],['Поле','field'],['Билет','ticket']].map(([label,key],i)=>`<tr><td>${label}</td><td>${d.rounds[i]}</td><td>${rate(probabilities(d.rounds[i])[key])}</td></tr>`).join('')):''}
    <p class="sub">Для ориентира берём границы первых трёх туров № ${d.id}. Вероятность закрытия к фиксированному ходу не равна шансу опередить другие билеты.</p>
    <div class="x-summary"><strong>${special}</strong><p class="x-note">По действующим правилам — ${rate(specialP)}, примерно ${odds(specialP)}. Проверяйте условия конкретного тиража у оператора.</p></div>
    <p class="sub">Частота и паузы не повышают шансы в следующем тираже.</p></section></div>
    <section class="panel"><div class="head"><h2>Закрыть билет хотя бы раз за серию</h2><span class="tag">Один билет за тираж</span></div>${horizons(p,horizon,rate)}</section>
    <section class="panel"><div class="head"><h2>Проверка по истории</h2><span id="test-count" class="tag" data-count="${test.tested}">${countText(test.tested)}</span></div>
    <p class="sub">Перед каждым розыгрышем строим новый образец по ${windowSize} предыдущим тиражам без пропусков. Учитываем реальную длину и цену каждого розыгрыша.</p>
    ${table(['Метод','Есть строка','Есть поле','Весь билет','Доля билетов','По теории','Расход'],rows,'id="backtest"')}
    <p class="sub">Указано число тиражей с закрытой строкой, полем или всем билетом к концу розыгрыша. «По теории» — сколько полных закрытий ожидается для случайного порядка с такими же длинами. Это не число выигрышей.</p>
    <p class="sub">Для каждого столбца сравниваем числа из своего диапазона. Первыми ставим частые, редкие или дольше всего не выпадавшие. При равенстве идёт меньшее число.</p></section>`;
}
function saveForecast(){
  if(festive()&&event.state()!=='upcoming'){render();return;}
  if(!cached?.pred.ready||sample.at(-1).id+1!==nextId())return;
  const row={numbers:cached.pred[method].slice(),method,window:windowSize,horizon,start:festive()?event.id:nextId(),created:Date.now()};
  if(journal.some(x=>x.start===row.start&&x.horizon===horizon&&x.method===method&&x.window===windowSize&&equal(x.numbers,row.numbers))){
    changeTab('log');message('Такой прогноз уже есть. Сохранили исходную дату.');return;
  }
  if(journal.length>=300){message('Журнал заполнен. Удалите ненужную запись.',true);return;}
  const next=[row,...journal];
  if(!persist('journal',next))return;
  journal=next;expanded=null;changeTab('log');message('Прогноз сохранён. Нажмите на номер для просмотра билета и результатов.');
}
function hitText(r){
  return `Строка ${showMove(r.lineMove)} · поле ${showMove(r.fieldMove)} · билет ${showMove(r.ticketMove)}`;
}
function logView(){
  const rows=journal.map((x,i)=>{
    const show=expanded===x;
    let tested=0,hits=0,skipped=0,details='';
    for(let id=x.start;id<x.start+x.horizon;id++){
      const d=index.get(id),early=d&&Date.parse(`${d.date}T${d.time}+03:00`)<=x.created;
      const r=d&&!early?outcome(d,x.numbers):null;
      if(r){tested++;hits+=Number(r.ticketMove!==null);}
      else if(early||draws.at(-1)?.id>=id)skipped++;
      if(show){
        const label=!d?(draws.at(-1)?.id>=id?'Пропуск':'Ожидание'):early?'До записи':hitText(r);
        details+=`<tr><td>№ ${id}</td><td>${r?.matched??'—'}</td><td>${label}</td><td>${money(r?d.price:null)}</td></tr>`;
      }
    }
    return `<tr><td><button class="link" data-record="${i}" aria-expanded="${show}">${show?'▾':'▸'} ${ids(x)}</button><small class="quiet">${formatClock(x.created)}</small></td>
      <td>${titles[x.method]}<small class="quiet">${countText(x.window)}</small></td><td>${tested} из ${x.horizon}</td><td>${hits}</td>
      <td>${skipped?'Исключено '+skipped:tested===x.horizon?'Готово':'Ожидание'}</td>
      <td><button class="link" data-journal-set="${i}">Открыть билет</button></td><td><button class="link danger" data-delete="${i}">Удалить</button></td></tr>
      ${show?`<tr><td colspan="7">${board(x.numbers)}${table(['Тираж','Совпало','Ходы закрытия','Цена билета'],details)}</td></tr>`:''}`;
  }).join('');
  return `<section class="panel"><div class="head"><h2>Журнал прогнозов</h2><span class="tag">${journal.length} из 300</span></div>
    ${rows?table(['Тиражи · МСК','Метод','Проверено','Закрыто целиком','Статус','Билет',''],rows,'id="journal"'):'<p class="sub" id="journal">Здесь появятся сохранённые прогнозы.</p>'}
    <p class="sub">Для серии сохраняется один билет. Учитываются только тиражи после записи. Пропущенные результаты проверяются при догрузке. Нажмите на номер тиража, чтобы увидеть подробности.</p></section>`;
}
function costView(){
  const price=priceNow(),cost=quote(tickets,series,price);
  return `<section class="panel" id="system-summary" data-cost="${cost.cost??''}"><div class="head"><h2>Бюджет серии</h2><span class="tag">${money(price)} за билет · № ${draws.at(-1).id}</span></div>
    <div class="x-flex">
    <label>Билетов в тираже <input type="number" min="1" max="1000" id="ticket-count" value="${tickets}"></label>
    <label>Тиражей <input type="number" min="1" max="1000" id="draw-count" value="${series}"></label></div>
    <p class="x-gap">За тираж <strong>${money(cost.one)}</strong> · за серию <strong class="x-on">${money(cost.cost)}</strong></p>
    <p class="sub">Оценка по цене последнего тиража. Перед покупкой проверьте цену и доступные билеты у оператора. Программа не оформляет заказ.</p></section>`;
}
function setReview(){
  if(!validTicket(active))return `<h2>Проверка по архиву</h2><p class="x-note">Введите 30 разных чисел от 1 до 90. Сначала три строки верхнего поля, затем три строки нижнего. В каждой строке пять чисел.</p>
    <p class="x-note">Здесь появятся данные о закрытии каждой строки, полей и всего билета. В архиве можно проследить розыгрыш по ходам.</p>`;
  const key=statKey+'|'+active.join();
  if(matchedKey!==key){matchedStats=historical(sample,active);matchedKey=key;}
  const sc=matchedStats;
  return `<div class="head"><h2>Проверка по архиву</h2><span class="tag">${countText(sample.length)}</span></div>
    ${metrics([['Закрыт весь билет',n(sc.hits)],['Доля',percent(sc.rate)],['Есть поле',n(sc.fields)],['Расход',money(sc.cost)]])}
    ${table(['Закрытие','Тиражей','Средний ход'],[['Строка',sc.lines,sc.meanLine],['Поле',sc.fields,sc.meanField],['Билет',sc.hits,sc.meanTicket]].map(([label,count,move])=>`<tr><td>${label}</td><td>${n(count)}</td><td>${n(move)}</td></tr>`).join(''))}
    <p class="sub">Средний ход рассчитан по первому закрытию в тех тиражах, где оно состоялось.</p>
    <details class="x-gap"><summary>Строки, поля и границы туров</summary>
      ${table(['Поле','Строка 1','Строка 2','Строка 3','Полностью'],sc.halves.map((v,i)=>`<tr><td>${i?'Нижнее':'Верхнее'}</td>${sc.rows.slice(i*3,i*3+3).map(c=>`<td>${n(c)}</td>`).join('')}<td>${n(v)}</td></tr>`).join(''))}
      <p class="sub">Число тиражей с точным совпадением хода закрытия и конца соответствующего тура. Строка в I — ${sc.lineMatches}, поле во II — ${sc.fieldMatches}, билет в III или позже — ${sc.ticketMatches}. Без границ туров — ${sc.unknownRounds}.</p>
      <p class="sub">${special} по нынешним правилам — ${countText(sc[kind])}. Для подтверждения выигрыша обратитесь к оператору.</p></details>
    <button class="link x-gap" data-action="hits">Смотреть тиражи с закрытым билетом →</button>`;
}
function duplicate(v){return v!=null&&active.indexOf(v)!==active.lastIndexOf(v);}
function setsView(){
  const count=active.filter(v=>v!=null).length,ok=validTicket(active),saved=ok&&sets.some(t=>equal(t,active));
  const fields=active.map((v,i)=>{
    const {row,col}=positions[i];
    return (i%15===0?`<strong>${i?'Нижнее':'Верхнее'} поле</strong>`:'')+`<input aria-label="Строка ${row+1}, столбец ${col+1}" class="${duplicate(v)||v!==null&&!range(v,1,90)?'error':''}" inputmode="numeric" maxlength="2" autocomplete="off" data-cell="${i}" value="${v??''}" placeholder="·">`;
  }).join('');
  const list=sets.map((t,i)=>`<tr><td>№ ${i+1}</td><td><button class="link" data-saved="${i}">${t.slice(0,5).join(' · ')} …</button></td><td><button class="link" data-saved="${i}">Открыть</button></td><td><button class="link danger" data-remove="${i}">Удалить</button></td></tr>`).join('');
  return `<div class="x-grid balance"><section class="panel">
    <div class="head"><h2>Мой билет</h2><span class="tag" id="pick-count" data-count="${count}">${count} из 30</span></div>
    <p class="sub">Перенесите числа по строкам слева направо. Пропускайте пустые клетки. На каждом поле три строки по пять чисел.</p>
    <div class="x-board" id="entry">${fields}</div>
    <div class="x-flex"><button class="primary" data-action="save-set" ${!ok||saved?'disabled':''}>${saved?'Сохранено':'Сохранить'}</button>
    <button data-action="fill-sample">Пример билета</button><button class="link" data-action="clear-set">Очистить</button></div>
    <p class="sub" id="cell-note" role="status">${active.some(v=>duplicate(v)||v!==null&&!range(v,1,90))?'Проверьте выделенные числа. Нужны разные значения от 1 до 90.':''}</p>
    <details class="x-gap" id="paste-panel" ${pasteOpen?'open':''}><summary>Вставить 30 чисел сразу</summary><p class="sub">Разделите числа пробелами или запятыми. Пустые клетки пропустите.</p>
      <textarea class="x-paste" id="paste" maxlength="240" aria-label="30 чисел по строкам">${escapeHtml(paste)}</textarea>
      <button class="outline x-gap" data-action="apply">Заполнить билет</button></details>
    <div id="preview">${ok?board(active):''}</div>
    </section><section class="panel accent" id="review">${setReview()}</section></div>
    ${costView()}<section class="panel"><div class="head"><h2>Сохранённые билеты</h2><span class="tag">${sets.length} из 100</span></div>
    <div id="saved-sets">${list?table(['Билет','Первая строка','',''],list):'<p class="sub">Сохраните заполненный билет для следующих проверок.</p>'}</div></section>`;
}
function resetQuery(){query='';roundFilter='';moveFilter=0;page=0;openId=null;}
function selectSet(ticket){active=ticket.slice();paste='';pasteOpen=false;resetQuery();changeTab('sets');}
function saveSet(){
  if(!validTicket(active)||sets.some(t=>equal(t,active)))return;
  if(sets.length>=100){message('Уже сохранено 100 билетов. Удалите ненужный билет.',true);return;}
  const next=[active.slice(),...sets];
  if(persist('sets',next)){sets=next;render();message('Билет сохранён.');}
}
function moveView(d){
  const valid=validTicket(active),seen=d.numbers.slice(0,step);
  const hits=new Set(valid?active:[]);
  const strip=d.numbers.map((v,i)=>`<span class="x-ball ${hits.has(v)&&i<step?'hit':''} ${d.rounds?.includes(i+1)?'edge':''}" style="opacity:${i<step?1:.4}" title="Ход ${i+1}">${v}</span>`).join('');
  const r=valid?outcome(d,active):null;
  const visible=m=>m&&m<=step?m:'—';
  const marks=r?[r.lineMatch?'I':null,r.fieldMatch?'II':null,r.ticketRound||null].filter(Boolean):[];
  return `<div class="x-draw"><strong>Ход ${step} из ${d.numbers.length} · число ${seen.at(-1)}</strong><div class="x-flex">
    <input type="range" min="1" max="${d.numbers.length}" value="${step}" class="x-moves" id="step" aria-label="Ход">
    <button class="link" data-action="last-step">Все ходы</button></div>
    <div class="x-strip">${strip}</div><p class="sub">Контуром отмечен последний ход каждого тура. Не вышли — ${remaining(d).join(' · ')||'нет таких чисел'}.</p>
    ${valid?board(active,seen)+`<p>К ходу ${step} совпало <strong>${seen.filter(v=>hits.has(v)).length} из 30</strong>. Первые закрытия по ходам</p>
      ${table(['Поле','1-я строка','2-я строка','3-я строка','Полностью'],r.fieldMoves.map((m,i)=>`<tr><td>${i?'Нижнее':'Верхнее'}</td>${r.lineMoves.slice(3*i,3*i+3).map(v=>`<td>${visible(v)}</td>`).join('')}<td>${visible(m)}</td></tr>`).join(''))}
      <p class="x-gap">${visible(r.ticketMove)==='—'?'Весь билет ещё не закрыт.':'Билет закрыт на ходу '+r.ticketMove+'.'} Жёлтым отмечены выпавшие числа, цветом рамки — закрытые строки.</p>
      ${step===d.numbers.length?`<p class="sub">Точное совпадение хода закрытия с границей тура — ${!d.rounds?'границы неизвестны':marks.join(', ')||'нет'}. ${r[kind]?special+' по нынешним правилам. ':''}Приз подтверждает оператор.</p>`:''}`:'<p class="sub">Введите билет на вкладке «Мои билеты», чтобы проследить закрытие строк.</p>'}
    ${d.rounds?`<details class="x-gap"><summary>Ходы и опубликованные суммы по турам</summary>
      ${table(['Тур','Последний ход','Последнее число','Сумма за билет'],d.rounds.map((end,i)=>{
        const empty=i>0&&end===d.rounds[i-1];
        return `<tr><td>${i+1}</td><td>${empty?'Без новых ходов':end}</td><td>${empty?'—':d.numbers[end-1]}</td><td>${money(!empty&&d.payouts?.[i]>0?d.payouts[i]:null)}</td></tr>`;
      }).join(''))}
      <p class="sub">Суммы относятся к опубликованным результатам тиража. Прочерк означает, что выплата не подтверждена. Специальные призы вне числовых туров исключены.</p></details>`:''}</div>`;
}
function archiveView(){
  const ready=validTicket(active);
  const rows=[];
  for(let i=sample.length-1;i>=0;i--){
    const d=sample[i];
    if(query&&!String(d.id).includes(query.trim())||moveFilter&&moveFilter!==d.numbers.length)continue;
    const r=ready?outcome(d,active):null;
    if(ready&&roundFilter&&!({hit:r.ticketMove,field:r.fieldMove,row:r.lineMove,miss:!r.ticketMove,
      exact:r.lineMatch||r.fieldMatch||r.ticketRound,special:r[kind]}[roundFilter]))continue;
    rows.push({d,r});
  }
  const pages=Math.max(1,Math.ceil(rows.length/30));page=Math.min(pages-1,Math.max(0,page));
  const body=rows.slice(page*30,page*30+30).map(({d,r})=>`<tr data-draw-id="${d.id}"><td><button class="link" data-draw="${d.id}" data-open="${d.id}" aria-expanded="${openId===d.id}">${openId===d.id?'▾':'▸'} № ${d.id}</button><small class="quiet">${pretty(d.date)} · ${d.time.slice(0,5)}</small></td>
    <td>${ends(d)}</td><td>${d.numbers.length}</td><td>${remaining(d).join(' · ')||'Нет'}</td><td>${money(d.price)}</td><td>${r?hitText(r):'—'}</td></tr>
    ${openId===d.id?`<tr><td colspan="6" id="playback">${moveView(d)}</td></tr>`:''}`).join('');
  return `<section class="panel"><div class="head"><h2>Архив тиражей</h2><span class="tag" id="search-count">${countText(rows.length)}</span></div>
    <div class="x-flex"><label>Тираж <input id="search" inputmode="numeric" maxlength="12" value="${escapeHtml(query)}" placeholder="Номер"></label>
    <label>Ходов <select id="length-filter">${choice([[0,'Все'],...stats.lengths.map(a=>[a.value,a.value])],moveFilter)}</select></label>
    <label>Мой билет <select id="round-filter" ${ready?'':'disabled'}>${choice([['','Все'],['row','Есть строка'],['field','Есть поле'],['hit','Закрыт весь билет'],['miss','Билет не закрыт'],['exact','На границе тура'],['special','Особое условие']],roundFilter)}</select></label>
    <button class="link" data-action="clear-query">Сбросить</button></div>
    <p class="sub">Нажмите на номер для просмотра ходов. ${ready?'Результат рассчитан для открытого билета.':'Для проверки заполните билет на вкладке «Мои билеты».'}</p>
    ${table(['Тираж · МСК','Ходы I–III','Всего ходов','Не вышли','Цена','Ходы закрытия'],body,'id="archive-rows"')}
    ${!rows.length?'<p class="sub">По этим условиям тиражей нет.</p>':''}
    <div class="x-flex"><button data-page="-1" ${page?'':'disabled'}>Назад</button><span>${page+1} из ${pages}</span><button data-page="1" ${page+1<pages?'':'disabled'}>Далее</button></div></section>`;
}
function help(){
  return `<section class="panel x-note"><h2>Как проверить билет «${festive()?'Новогодний Миллиард':name}»</h2>
    <h3>1. Перенесите числа по строкам</h3><p>В продаже готовые билеты. Откройте «Мои билеты» и введите 30 разных чисел от 1 до 90. Сначала три строки по пять чисел верхнего поля, затем три строки нижнего. Пропускайте пустые места. Перенос числа из одной строки в другую может изменить результат.</p>
    <h3>2. Проследите за ходами</h3><p>В «Архиве» нажмите на номер тиража. Двигайте ползунок, чтобы увидеть выпавшие числа и закрытые строки. У каждого розыгрыша своя длина. В начале страницы показаны числа, которые не выпали в последнем тираже.</p>
    <h3>3. Сравните с границами туров</h3><p>В первом туре нужно раньше других закрыть любую горизонтальную строку из пяти чисел. Во втором — одно поле целиком, верхнее или нижнее. В третьем и следующих турах — весь билет. В таблицах показан первый ход закрытия. Для сравнения с итогом тура учитывается точное совпадение с его последним ходом.</p>
    <p>${special} — условие ${home?'суперприза':'джекпота'} по действующим правилам. В прошлых тиражах правила могли отличаться. Спецрозыгрыши, серии и номера билетов не проверяются.</p>
    <h3>4. Оцените бюджет и шансы</h3><p>В истории расход рассчитан по фактической цене одного билета на каждый тираж. Бюджет будущей серии использует последнюю известную цену. Показанные суммы по турам относятся к реальным победителям. Закрытие чисел на образце не подтверждает выигрыш, поэтому доход и прибыль не рассчитываются. За официальной проверкой обращайтесь к оператору.</p>
    <p>Шанс закрытия к заданному ходу рассчитан без возвращения чисел. Для нескольких строк и полей учтены пересечения событий. Это вероятность собрать числа при заданной длине розыгрыша. Соперники и остановка тура после появления победителей могут изменить результат.</p>
    <h3>5. Сравните методы</h3><p>Образец использует 9 столбцов с диапазонами 1–9, 10–19 и далее до 80–90. В каждом столбце берём числа по убыванию частоты, по возрастанию частоты или по длительности паузы. Учитываем все ходы в выбранном окне. При равенстве сначала берём меньшее число. Пауза ограничена длиной окна.</p>
    <p>Для исторической проверки используются только предыдущие непрерывные тиражи. После разрыва нумерации сбор истории начинается заново.${home?'':' В архиве после № 1487 следует № 1489. Окно для проверки методов и отсчёт пауз начинаются с № 1489 заново.'} Для сравнения на будущей серии в журнал записывается один образец билета. Журнал и сохранённые билеты хранятся на компьютере. Прошлые частоты не повышают шансы в новом тираже.</p>
    <p class="x-gap"><a href="https://www.stoloto.ru/${code}/rules" target="_blank" rel="noopener noreferrer">Правила игры ↗</a> · <a href="https://www.stoloto.ru/${code}/archive" target="_blank" rel="noopener noreferrer">Архив Столото ↗</a></p></section>`;
}
function updateEntry(el){
  const i=+el.dataset.cell;
  const raw=el.value.replace(/[^0-9]/g,'').slice(0,2);
  el.value=raw;active[i]=raw?Number(raw):null;
  const fields=[...document.querySelectorAll('[data-cell]')];
  let invalid=false;
  fields.forEach((f,j)=>{
    const bad=active[j]!==null&&(!range(active[j],1,90)||duplicate(active[j]));
    invalid=invalid||bad;f.classList.toggle('error',bad);f.setAttribute('aria-invalid',String(bad));
  });
  const count=active.filter(v=>v!==null).length;
  $('pick-count').textContent=count+' из 30';$('pick-count').dataset.count=count;
  $('cell-note').textContent=invalid?'Проверьте выделенные числа. Нужны разные значения от 1 до 90.':'';
  const save=document.querySelector('[data-action=save-set]'),saved=sets.some(t=>equal(t,active));
  save.disabled=invalid||count!==30||saved;save.textContent=saved?'Сохранено':'Сохранить';
  $('preview').innerHTML=validTicket(active)?board(active):'';$('review').innerHTML=setReview();resetQuery();
  if(raw.length===2&&!invalid&&fields[i+1]){fields[i+1].focus();fields[i+1].select();}
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||b.disabled||['refresh','theme'].includes(b.id))return;
  const k=b.dataset;
  if(k.tab)return changeTab(k.tab);
  message('');
  if(b.id==='save-prediction')return verifyForecast(saveForecast,!festive()||event.id===nextId());
  if(k.num!==undefined)selected=+k.num;
  else if(k.event!==undefined){selected=+k.event;render();$('detail').scrollIntoView({block:'center'});return;}
  else if(k.method){method=k.method;window.scrollTo(0,0);}
  else if(k.saved!==undefined)return selectSet(sets[+k.saved]);
  else if(k.journalSet!==undefined)return selectSet(journal[+k.journalSet].numbers);
  else if(k.remove!==undefined){
    const next=sets.filter((_,i)=>i!==+k.remove);if(persist('sets',next))sets=next;
  }else if(k.delete!==undefined){
    const next=journal.filter((_,i)=>i!==+k.delete);if(persist('journal',next))journal=next;
  }else if(k.record!==undefined){const x=journal[+k.record];expanded=expanded===x?null:x;}
  else if(k.page){page+=+k.page;openId=null;window.scrollTo(0,0);}
  else if(k.draw){openId=openId===+k.draw?null:+k.draw;step=index.get(+k.draw).numbers.length;}
  else switch(k.action){
    case 'clear-set':return selectSet(empty());
    case 'fill-sample':return selectSet(sampleTicket());
    case 'save-set':return saveSet();
    case 'apply':{
      const items=paste.trim().split(/[\s,;|]+/);
      if(!items.every(v=>/^\d{1,2}$/.test(v))||!validTicket(items.map(Number))){
        message('Укажите 30 разных числа от 1 до 90. В каждой строке по пять чисел.',true);$('paste').focus();return;
      }
      return selectSet(items.map(Number));
    }
    case 'hits':resetQuery();roundFilter='hit';return changeTab('archive');
    case 'use':return selectSet(cached.pred[method]);
    case 'clear-query':resetQuery();break;
    case 'last-step':step=index.get(openId).numbers.length;break;
    default:return;
  }
  render();
});
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.dataset.cell!==undefined)return updateEntry(el);
  if(el.id==='paste'){paste=el.value;pasteOpen=true;}
  if(el.id==='step'){
    step=+el.value;
    const tmp=document.createElement('div');tmp.innerHTML=moveView(index.get(openId));
    const prev=$('playback').firstElementChild,after=tmp.firstElementChild;
    prev.firstElementChild.textContent=after.firstElementChild.textContent;
    while(prev.children.length>2)prev.lastElementChild.remove();
    prev.append(...Array.from(after.children).slice(2));
  }
  if(el.id==='search'){
    const caret=el.selectionStart;query=el.value;page=0;openId=null;render();
    $('search').focus({preventScroll:true});$('search').setSelectionRange(caret,caret);
  }
});
document.addEventListener('change',e=>{
  const el=e.target,v=el.value;
  switch(el.id){
    case 'period':if(['ids','dates'].includes(v)&&draws.length)initRange(draws);page=0;break;
    case 'from':case 'to':page=0;break;
    case 'sort':sort=v;break;
    case 'method':method=v;break;
    case 'window-size':windowSize=+v;break;
    case 'target-move':targetMove=clamp(v,1,90);break;
    case 'ticket-count':tickets=clamp(v,1,1000);break;
    case 'draw-count':series=clamp(v,1,1000);break;
    case 'length-filter':moveFilter=+v;page=0;openId=null;break;
    case 'round-filter':roundFilter=v;page=0;openId=null;break;
    default:return;
  }
  render();
});
bindHorizon(()=>horizon,value=>{horizon=festive()?1:value;message('');render();});
const verifyForecast=startArchive(game,(rows,checked,changed)=>{
  const d=rows.at(-1);
  if(d){
    $('latest-draw').textContent=`№ ${d.id} · Не вышли`;
    $('latest-digits').innerHTML=remaining(d).map(v=>`<b>${v}</b>`).join('')||'<span>Вышли все 90</span>';
  }
  if(!changed)return;
  draws=rows;index=new Map(rows.map(d=>[d.id,d]));statKey='';cached=null;
  event?.update(draws,index);
  render();
});
}
