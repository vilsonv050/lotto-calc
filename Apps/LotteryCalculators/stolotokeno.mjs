import { $,money,n,percent,pretty,seriesPercent,pauses,balls,escapeHtml,table,choice,countText,metrics,
  message,formatClock,horizons,storage,kenoStatus,bindBudget,bindHorizon,startArchive,initRange,filterDraws } from './stoloto-common.mjs';
import { PRICE,PARITY,MODES,METHODS,validPick,ticketDigits,quote,analyze,historical,matches,
  prizeCode,hitProbabilities,prizeProbability,forecast,backtest } from './stolotokeno-math.mjs';

const {readSets,persist,readJournal}=storage('fc.stoloto.keno.v1.');
const modeLabels={numbers:'Числа',parity:'Чётность',column:'Столбец'};
const methods={frequent:'Частые',rare:'Редкие',overdue:'Длинные паузы'};
const labels={EVEN:'Больше чётных',ODD:'Больше нечётных',FIFTY_FIFTY:'Поровну'};
const units=(k,from=1)=>Array.from({length:k},(_,i)=>i+from);
const options=a=>a.map(v=>[v,v]);
const text=(mode,v)=>mode==='numbers'?v.join(' '):mode==='column'?'Столбец '+v:labels[v];
const exact=p=>p&&p<.00005?(100*p).toLocaleString('ru-RU',{maximumSignificantDigits:4})+'%':percent(p);
const valid=x=>x&&validPick(x.mode,x.pick);
const same=(a,b)=>a.mode===b.mode&&String(a.pick)===String(b.pick);
const bounded=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Math.round(Number(v)||a)));
let sets=readSets(valid);
let journal=readJournal(x=>valid(x)&&METHODS.includes(x.method)&&bounded(x.start,1,1e8)&&
  bounded(x.horizon,1,1000)&&bounded(x.window,1,10000)&&bounded(x.created,1,8640000000000000),300);
let tab='stats',draws=[],index=new Map(),sample=[],stats=null,statKey='',horizon=5,group='numbers',selected=0,position=0,sort='default';
let mode='numbers',size=10,method='frequent',windowSize=50,cached=null,active=sets[0]??{mode:'numbers',pick:[]};
let page=0,search='',column=0,parity='',sortDraw=false,onlyWins=false,record=null,openId=null,multiplier=1;
let stakeNumbers=true,stakeParity=[],stakeColumns=[],ticketInput='',ticketResult='';
const latest=()=>draws.at(-1);
const groups={numbers:'Числа',columns:'Столбцы',parity:'Чётность',even:'Чётных из 20',repeats:'Повторы',digits:'Цифры тура 1'};
const groupItems=()=>group==='digits'?stats.digits[position]:stats[group];
const eventName=v=>({numbers:'Число '+v,columns:'Столбец '+v,parity:labels[v],even:'Чётных чисел · '+v,repeats:'Повторилось · '+v,digits:'Позиция '+(position+1)+' · цифра '+v})[group];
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
  if($('period').value==='latest-price'){
    let i=draws.length-1;
    while(i&&draws[i-1].price===latest().price&&draws[i-1].id===draws[i].id-1)i--;
    sample=draws.slice(i);$('ranges').hidden=true;
  }else sample=filterDraws(draws);
  if(!sample.length){$('selection').textContent='Нет тиражей в этом диапазоне';$('content').innerHTML='<p class="empty">Проверьте границы периода.</p>';return;}
  const key=[sample[0].id,sample.at(-1).id,sample.length].join('/');
  if(statKey!==key){stats=analyze(sample);statKey=key;cached=null;page=0;ticketResult='';}
  $('selection').textContent=`№ ${stats.firstId}–${stats.lastId} · ${countText(stats.count)}${stats.missing?' · пропущено '+stats.missing:''}`;
  $('content').innerHTML=({stats:analysisView,forecast:forecastView,sets:setsView,archive:archiveView})[tab]();
}
function analysisView(){
  const rows=groupItems(),e=rows[selected]??rows[0];
  const tiles=stats.numbers.map((x,i)=>`<button class="cell" data-tile="${i}" aria-pressed="${group==='numbers'&&selected===i}" title="Число ${x.value} · ${x.hits} из ${stats.count} · пауза ${pauses(x)}"><b>${x.value}</b><span>${percent(x.frequency)}</span><i style="width:${100*x.frequency}%"></i></button>`).join('');
  const ranked=rows.map((x,i)=>[x,i]);
  if(sort!=='default')ranked.sort(([a],[b])=>(b[sort]??-1)-(a[sort]??-1));
  const body=ranked.map(([x,i])=>`<tr class="${i===selected?'active':''}"><td><button class="link" data-event="${i}">${eventName(x.value)}</button></td><td>${n(x.hits)}</td><td>${percent(x.frequency)}</td><td>${exact(x.p)}</td><td>${pauses(x)}</td><td>${n(x.average)}</td><td>${n(x.record)}</td><td>${x.lastId??'—'}</td></tr>`).join('');
  const buttons=Object.entries(groups).map(([id,label])=>`<button data-group="${id}" class="${group===id?'selected':''}" aria-pressed="${group===id}">${label}</button>`).join('');
  const d=sample.at(-1);
  return `<div class="keno-grid"><section class="panel"><div class="head"><h2>Частота чисел</h2><span class="tag">20 из 80 · 25%</span></div>
    <div class="heat">${tiles}</div><p class="sub">Сетка повторяет столбцы билета. Процент под числом показывает, в какой доле тиражей оно выпало.</p></section>
    <section class="panel accent" id="detail"><div class="head"><h2>${eventName(e.value)}</h2><span class="tag">${n(e.hits)} из ${n(group==='repeats'?stats.transitions:stats.count)}</span></div>
    <p class="quiet">${e.lastId?'Последний раз в тираже № '+e.lastId:'Нет совпадений за период'}</p>
    ${metrics([['Частота',percent(e.frequency)],['Теория',exact(e.p)],['Пауза сейчас',pauses(e)],['Рекорд паузы',n(e.record)]])}
    <div class="band flow">Хотя бы раз за ${countText(horizon)} <strong>${seriesPercent(e.p,horizon,exact)}</strong></div>
    <div class="keno-divider"><div class="head"><h3>Тираж № ${d.id}</h3><button data-action="to-archive" class="link">В архив →</button></div>
    <div class="side-label">Тур 1 · номер билета</div><div class="combination">${d.digits}</div>
    <div class="side-label">Тур 2 · ${labels[d.parity]}</div><h3>Столбец ${d.column}</h3>
    <p class="sub">Средняя сумма двадцати чисел за период — ${n(stats.meanSum)}. Теоретическое среднее — 810.</p></div></section></div>
    <section class="panel"><div class="head"><h2>События и паузы</h2><label class="inline">Сортировка <select id="sort">${choice([['default','По порядку'],['hits','По частоте'],['current','По текущей паузе'],['record','По рекорду']],sort)}</select></label></div>
    <div class="choices flow">${buttons}</div>
    ${group==='digits'?`<label class="inline">Позиция слева <select id="position">${choice(units(9).map(v=>[v-1,v]),position)}</select></label>`:''}
    ${group==='repeats'?'<p class="sub">Сравниваем только соседние тиражи без пропусков. Число сравнений — '+n(stats.transitions)+'.</p>':''}
    ${table(['Событие','Тиражей','Частота','Теория','Пауза','Средняя','Рекорд','Последний'],body,'id="events"')}
    <p class="note">Знак ≥ означает нижнюю границу при неполной истории. Рекорд и среднее учитывают только завершённые паузы.</p></section>`;
}
function forecastView(){
  const key=[mode,size,windowSize].join('/');
  if(cached?.key!==key){
    const args={mode,size,window:windowSize};
    cached={key,pred:forecast(sample,args),test:backtest(sample,args)};
  }
  const {pred,test}=cached,pick=pred[method],ready=pred.ready,replay=latest().id!==stats.lastId;
  const p=ready?prizeProbability(mode,mode==='numbers'?size:pick):null;
  const scores=METHODS.map(m=>{
    const sc=test[m];
    return `<tr class="${m===method?'active':''}"><td><button class="link" data-method="${m}">${methods[m]}</button></td><td>${n(sc.hits)}</td><td>${percent(sc.rate)}</td><td>${n(sc.expected)}</td><td>${money(sc.cost)}</td><td>${money(sc.won)}</td><td>${money(sc.net)}</td><td>${n(sc.missing)}</td></tr>`;
  }).join('');
  const distribution=mode==='numbers'?hitProbabilities(size).map((w,k)=>`<tr><td>${k} из ${size}</td><td>${exact(w)}</td><td>${prizeCode(size,k)?'Приз':'Без приза'}</td><td>${n(test[method].distribution[k])}</td></tr>`).join(''):'';
  return `<div class="keno-grid"><section class="panel"><div class="head"><h2>${replay?'Исторический расчёт':'Прогноз'} № ${stats.lastId+1}${horizon>1?'–'+(stats.lastId+horizon):''}</h2></div>
    <div class="row"><label class="inline">Способ <select id="mode">${choice(Object.entries(modeLabels),mode)}</select></label>
    ${mode==='numbers'?`<label class="inline">Чисел <select id="size">${choice(options(units(10)),size)}</select></label>`:''}</div>
    <div class="row"><label class="inline">Метод <select id="method">${choice(Object.entries(methods),method)}</select></label>
    <label class="inline">История <select id="window-size">${choice([10,20,30,50,100,200,500].map(v=>[v,countText(v)]),windowSize)}</select></label></div>
    ${ready?`<div id="prediction" class="keno-balls">${mode==='numbers'?balls(pick):text(mode,pick)}</div>
    <p class="sub">${method==='frequent'?'Выбраны самые частые результаты':method==='rare'?'Выбраны самые редкие результаты':'Выбраны результаты с самой длинной текущей паузой'} за последние ${countText(windowSize)}. При равенстве учитываем порядок вариантов.</p>
    <div class="choices flow">${replay?'<span>Для записи выберите период по последний тираж.</span>':'<button class="primary" id="save-prediction" data-action="save-prediction">Записать в журнал</button>'}<button data-action="use-pick">Проверить набор</button></div>`:`<p class="notice">Для метода нужно ${countText(windowSize)} подряд. Сейчас доступно ${pred.available}.</p>`}
    </section><section class="panel accent"><div class="super">Тур 2 · ${modeLabels[mode]}</div><div class="hero">${exact(p)}</div><p class="muted">Шанс на приз за один тираж</p>
    <div class="band flow">Один вариант ×1 <strong>${money(sample.at(-1).price)}</strong></div>
    <p class="note">${mode==='numbers'?'За ноль совпадений тоже бывает приз при выборе от 7 до 10 чисел.':mode==='column'?'Выигрывает столбец с наибольшим количеством выпавших чисел. При равенстве важен порядок выпадения.':'У равенства и перевеса разная вероятность.'} Частоты и паузы не меняют шанс следующего тиража.</p></section></div>
    ${ready?`<section class="panel"><div class="head"><h2>Хотя бы один приз за серию</h2><span class="tag">Один вариант</span></div>${horizons(p,horizon,exact)}</section>`:''}
    <section class="panel"><div class="head"><h2>Проверка на архиве</h2><span id="test-count" class="tag" data-count="${test.tested}">${countText(test.tested)}</span></div>
    ${test.tested?`<p class="sub">Для каждого тиража № ${test.firstId}–${test.lastId} берём только предыдущие ${countText(windowSize)} без пропусков.</p>
    ${table(['Метод','Призовых','Доля','Ожидалось','Расход','Выплаты','Итог','Нет сумм'],scores,'id="backtest"')}
    <p class="note">Цена и выплаты взяты из каждого тиража для ставки ×1. Если хотя бы одна сумма неизвестна, итог не рассчитывается. Тур 1 учитывается отдельно по номеру билета.</p>`:'<p>Для проверки нужен ещё хотя бы один тираж после окна истории.</p>'}</section>
    ${distribution?`<section class="panel"><div class="head"><h2>Совпадения · ${methods[method]}</h2></div>${table(['Угадано','Теория','Категория','На истории'],distribution,'id="forecast-distribution"')}</section>`:''}`;
}
function saveForecast(){
  if(!cached?.pred.ready||latest().id!==stats.lastId)return;
  const row={mode,pick:cached.pred[method],method,window:windowSize,horizon,start:stats.lastId+1,created:Date.now()};
  if(journal.some(x=>x.start===row.start&&x.horizon===horizon&&x.method===method&&x.window===windowSize&&same(x,row))){
    changeTab('log');message('Прогноз уже записан. Исходная дата сохранена.');return;
  }
  if(journal.length>=300){message('В журнале 300 записей. Удалите ненужную запись перед добавлением.',true);return;}
  const next=[row,...journal];
  if(!persist('journal',next))return;
  journal=next;record=null;changeTab('log');message('Прогноз сохранён. Нажмите на номера тиражей для подробной проверки.');
}
function logView(){
  const rows=journal.map((x,i)=>{
    const expanded=record===x;
    let hits=0,tested=0,late=0,missing=0,details='';
    for(let id=x.start;id<x.start+x.horizon;id++){
      const d=index.get(id);
      const early=d&&Date.parse(`${d.date}T${d.time}+03:00`)<=x.created;
      const result=d&&!early?matches(d,x.mode,x.pick):null;
      if(result){tested++;hits+=Number(result.won);}
      else if(early)late++;
      else if(latest()?.id>=id)missing++;
      if(expanded){
        const label=!d?(latest()?.id>=id?'Пропуск':'Ожидание'):early?'До записи':result.won?'Приз':'Без приза';
        const actual=result?(x.mode==='numbers'?result.hits+' из '+x.pick.length:text(x.mode,d[x.mode])):'—';
        details+=`<tr><td>№ ${id}</td><td>${actual}</td><td>${label}</td><td>${money(result?.amount)}</td></tr>`;
      }
    }
    const last=x.start+x.horizon-1;
    return `<tr><td><button class="link" data-record="${i}" aria-expanded="${expanded}">${expanded?'▾':'▸'} ${x.start}${x.horizon>1?'–'+last:''}</button><small class="quiet">${formatClock(x.created)}</small></td>
      <td>${methods[x.method]}<small class="quiet">${countText(x.window)}</small></td><td><button data-journal-set="${i}" class="link">${text(x.mode,x.pick)}</button></td>
      <td>${tested} из ${x.horizon}</td><td>${hits}</td><td>${kenoStatus(tested,x.horizon,late,missing)}</td>
      <td><button class="link danger" data-delete="${i}">Удалить</button></td></tr>
      ${expanded?`<tr><td colspan="7">${table(['Тираж','Результат','Статус','Выплата ×1'],details)}</td></tr>`:''}`;
  }).join('');
  return `<section class="panel"><div class="head"><h2>Журнал прогнозов</h2><span class="tag">${journal.length} из 300</span></div>
    ${rows?table(['Тиражи · МСК','Метод','Вариант','Проверено','Призовых','Статус',''],rows,'id="journal"'):'<p class="empty">Выберите способ на вкладке «Прогноз» и нажмите «Записать в журнал».</p>'}
    <p class="note">Один вариант сохраняется на всю серию. Учитываются только тиражи, прошедшие после записи по часам компьютера. Прочерк означает, что сумма не опубликована или тираж не проверен.</p></section>`;
}
const budget=bindBudget({'draw-count':1000},render);
function systemView(){
  const drawCount=budget.read('draw-count');
  const price=latest()?.price??PRICE;
  const lines=Number(stakeNumbers)+stakeParity.length+stakeColumns.length;
  const cost=budget.warning?null:lines?quote(lines,multiplier,drawCount,price):{one:0,cost:0};
  return `<section class="panel" id="system-summary" data-cost="${cost?.cost??''}" data-lines="${lines}">
    <div class="head"><h2>Стоимость билета</h2><span class="tag">${money(price)} за вариант · № ${latest().id}</span></div>
    <p class="sub">Отметьте способы для расчёта стоимости. Один набор из 1–10 чисел считается одним вариантом. Каждый выбранный столбец и каждый исход чётности оплачиваются отдельно.</p>
    <div class="keno-grid"><div><div class="selection"><button aria-pressed="${stakeNumbers}" data-action="stake-numbers">Набор чисел</button>
    ${PARITY.map(p=>`<button aria-pressed="${stakeParity.includes(p)}" data-stake-parity="${p}">${labels[p]}</button>`).join('')}</div>
    <span class="keno-label">Столбцы</span><div class="col-buttons">${units(10).map(i=>`<button data-stake-column="${i}" aria-pressed="${stakeColumns.includes(i)}">${i}</button>`).join('')}</div>
    <div class="row"><label class="inline">Множитель <select id="multiplier">${choice(units(10).map(i=>[i,'×'+i]),multiplier)}</select></label>
    <label class="inline">Тиражей ${budget.field('draw-count')}</label></div></div>
    <div>${budget.warning||metrics([['Вариантов',n(lines)],['За тираж',money(cost.one)],['Тиражей',n(drawCount)],['За серию',money(cost.cost)]])}</div></div>
    <p class="note">Расчёт на серию предполагает неизменную цену. Доступные варианты покупки зависят от тиража. Для проверки прошлого всегда используется ×1.</p></section>`;
}
function setsView(){
  const ready=valid(active),{mode:m,pick}=active,numeric=m==='numbers';
  const picks=numeric?`<div class="pick-grid">${units(80).map(i=>`<button data-pick="${i}" aria-pressed="${pick.includes(i)}" ${pick.length===10&&!pick.includes(i)?'disabled':''}>${i}</button>`).join('')}</div>`:
    `<div class="${m==='column'?'col-buttons':'selection'}">${(m==='column'?units(10):PARITY).map(i=>`<button data-single="${i}" aria-pressed="${pick===i}">${m==='column'?i:labels[i]}</button>`).join('')}</div>`;
  const saved=sets.some(x=>same(x,active));
  let summary='<p class="empty">Выберите вариант слева, чтобы узнать его вероятность и проверить результаты на истории.</p>',distribution='';
  if(ready){
    const sc=historical(sample,m,pick),p=prizeProbability(m,numeric?pick.length:pick);
    summary=`<h3>${text(m,pick)}</h3>${metrics([['Призовых',n(sc.hits)],['Доля',percent(sc.rate)],['Расход',money(sc.cost)],['Выплаты',money(sc.won)]])}
      <div class="band flow">Итог ×1 <strong>${money(sc.net)}</strong></div>
      ${sc.missing?`<p class="notice">Нет подтверждённых сумм для ${n(sc.missing)} призовых тиражей. Известные выплаты — ${money(sc.knownWon)}.</p>`:''}
      <p class="note">Шанс на приз за один тираж — ${exact(p)}. Хотя бы один раз за ${countText(horizon)} — ${seriesPercent(p,horizon,exact)}.</p>
      <button class="link" data-action="show-hits">Смотреть призовые тиражи →</button>`;
    const prob=numeric?hitProbabilities(pick.length):[1-p,p];
    const rows=sc.distribution.map((v,k)=>`<tr><td>${numeric?k+' из '+pick.length:k?'Угадано':'Не угадано'}</td><td>${n(v)}</td><td>${percent(v/sc.tested)}</td><td>${exact(prob[k])}</td><td>${(numeric?prizeCode(pick.length,k):k)?'Приз':'Без приза'}</td></tr>`).join('');
    distribution=`<section class="panel"><div class="head"><h2>Совпадения с набором</h2></div>${table(['Результат','Тиражей','Частота','Теория','Категория'],rows,'id="distribution"')}</section>`;
  }
  const savedRows=sets.map((x,i)=>`<tr><td>${modeLabels[x.mode]}</td><td><button class="link" data-saved="${i}">${text(x.mode,x.pick)}</button></td><td><button class="link danger" data-remove="${i}">Удалить</button></td></tr>`).join('');
  return `<div class="keno-grid"><section class="panel"><div class="head"><h2>Мой вариант</h2><span class="tag" id="pick-count">${numeric?pick.length+' из 10':modeLabels[m]}</span></div>
    <div class="row"><label class="inline">Способ <select id="set-mode">${choice(Object.entries(modeLabels),m)}</select></label>
    ${numeric?'<button class="compact" data-action="random">Случайный набор</button>':''}</div>
    <div class="keno-gap">${picks}</div><div class="choices flow keno-gap"><button class="primary" data-action="save-set" ${!ready||saved?'disabled':''}>${saved?'Сохранено':'Сохранить'}</button>
    <button data-action="clear-set">Очистить</button></div></section>
    <section class="panel accent"><div class="head"><h2>Проверка по архиву</h2><span class="tag">${countText(sample.length)}</span></div>${summary}</section></div>
    ${distribution}${systemView()}
    <section class="panel"><div class="head"><h2>Сохранённые варианты</h2><span class="tag">${sets.length} из 100</span></div>
    ${savedRows?table(['Способ','Вариант',''],savedRows,'id="saved-sets"'):'<p class="empty">Сохраните набор, исход чётности или столбец.</p>'}</section>`;
}
function archiveView(){
  const ready=valid(active),t=search.trim(),request=t.replace(/^№\s*/,'').split(/[\s,;]+/).filter(Boolean).map(Number);
  const byId=request.length===1&&(t.startsWith('№')||request[0]>80);
  const rows=sample.filter(d=>{
    if(column&&d.column!==column||parity&&d.parity!==parity)return false;
    if(t&&!(byId?d.id===request[0]:request.length&&request.every(v=>d.numbers.includes(v))))return false;
    return !onlyWins||!ready||matches(d,active.mode,active.pick).won;
  }).reverse();
  const pages=Math.max(1,Math.ceil(rows.length/40));
  page=clamp(page,0,pages-1);
  const body=rows.slice(40*page,40*page+40).map(d=>{
    const checked=ready?matches(d,active.mode,active.pick):null;
    const values=sortDraw?[...d.numbers].sort((a,b)=>a-b):d.numbers;
    const marks=values.map(v=>`<b class="${ready&&active.mode==='numbers'&&active.pick.includes(v)?'match':''}">${v}</b>`).join('');
    const flag=checked?(checked.won?'Приз':'Нет')+(active.mode==='numbers'?' · '+checked.hits:''):'—';
    const extra=openId===d.id?`<tr><td colspan="7">Сумма чисел — ${n(d.numbers.reduce((a,b)=>a+b,0))}. Чётных — ${d.numbers.filter(v=>v%2===0).length}. Стоимость одного варианта — ${money(d.price)}. Выплата за чётность — ${money(matches(d,'parity',d.parity).amount)}. За столбец — ${money(matches(d,'column',d.column).amount)}.</td></tr>`:'';
    return `<tr data-draw-id="${d.id}"><td><button class="link" data-draw="${d.id}">№ ${d.id}</button><small class="quiet">${pretty(d.date)} · ${d.time.slice(0,5)}</small></td>
      <td>${d.digits}</td><td><div class="keno-archive">${marks}</div></td><td>${d.column}</td><td>${labels[d.parity]}</td><td>${flag}</td><td>${money(checked?.amount)}</td></tr>${extra}`;
  }).join('');
  const cols=units(10).map(v=>[v,'Столбец '+v]);
  return `<section class="panel"><div class="head"><h2>Тур 1 · номер билета</h2><span class="tag">9 цифр</span></div>
    <div class="keno-flex"><input id="ticket-number" type="text" inputmode="numeric" autocomplete="off" value="${escapeHtml(ticketInput)}" placeholder="Например, 97" aria-label="Номер билета"><button data-action="check-ticket">Найти совпадения</button><span id="ticket-result" role="status">${ticketResult}</span></div>
    <p class="note">Сравниваем номер с первым туром за выбранный период. Добавляем нули слева. Для проверки выигрыша важен именно тираж вашего билета.</p></section>
    <section class="panel"><div class="head"><h2>Архив тиражей</h2><span class="tag" id="search-count">${countText(rows.length)}</span></div>
    <div class="keno-flex"><input id="search" type="search" value="${escapeHtml(search)}" placeholder="№ тиража или числа через пробел" aria-label="Поиск по архиву">
    <select id="column-filter" aria-label="Столбец">${choice([[0,'Все столбцы'],...cols],column)}</select>
    <select id="parity-filter" aria-label="Чётность">${choice([['','Все исходы'],...Object.entries(labels)],parity)}</select>
    <button class="compact" data-action="clear-query">Сбросить</button></div>
    <div class="row keno-gap"><label class="keno-order"><input id="sorted" type="checkbox" ${sortDraw?'checked':''}>По возрастанию</label>
    ${ready?`<label class="keno-order"><input id="only-wins" type="checkbox" ${onlyWins?'checked':''}>Только призовые</label> <span class="sub">Мой вариант · ${text(active.mode,active.pick)}</span>`:'<span class="sub">Выберите набор для проверки второго тура.</span>'}</div>
    ${body?table(['Тираж · МСК','Тур 1','Тур 2 · 20 чисел','Столбец','Чётность','Итог','Выплата ×1'],body,'id="archive-rows"'):'<p class="empty">Нет подходящих тиражей.</p>'}
    <div class="pagination row"><button data-page="-1" ${page?'':'disabled'}>← Новее</button><span>${page+1} из ${pages}</span><button data-page="1" ${page+1<pages?'':'disabled'}>Старше →</button></div>
    <p class="note">Нажмите на номер для подробностей. Сортировка меняет только отображение чисел. Расчёт столбца всегда учитывает порядок выпадения.</p></section>`;
}
function help(){
  return `<section class="panel"><div class="head"><h2>Как читать результаты КЕНО</h2></div><div class="steps">
    <div><h3>Тур 1 · девять цифр</h3><p>В первом туре разыгрывают суперприз по номеру билета. Короткий номер дополняется нулями слева. Для номера 97 сравнивается 000000097. При равномерном выборе вероятность совпадения конкретного номера — 1 из 1 000 000 000. Проверить его можно в архиве. Прогноз относится ко второму туру.</p></div>
    <div><h3>Тур 2 · числа</h3><p>Из 80 чисел выпадают 20 разных. Вариант содержит от 1 до 10 чисел. Шанс одного числа равен 25%. Для набора из s чисел вероятность k совпадений равна C(20, k) × C(60, s − k) / C(80, s). Ноль совпадений даёт приз при выборе от 7 до 10 чисел.</p></div>
    <div><h3>Чётность и столбец</h3><p>Возможны перевес чётных, перевес нечётных или равенство 10 на 10. У десяти столбцов равные шансы. Первый содержит 1, 11, 21 и далее до 71. Побеждает столбец с наибольшим количеством чисел. Если максимум одинаковый, выигрывает тот, который первым его достиг.</p></div>
    <div><h3>Отбор и проверка</h3><p>Выберите способ, частые или редкие результаты либо длинные паузы. Учитываются 10–500 предыдущих тиражей подряд. Для каждой цели на истории вариант подбирается заново. В журнале он фиксируется на всю серию. Прошлые тиражи не повышают вероятность выигрыша.</p></div>
    <div><h3>Архив и суммы</h3><p>Стартовая история начинается с № 318643 от 28 февраля 2026 года. Время московское. Названия категорий и суммы проверяются по <a target="_blank" rel="noopener noreferrer" href="https://www.lotonews.ru/draws/archive/keno2">архиву «Лотоновостей»</a>. Берём сумму на одного победителя при ×1 до налогов. Неопубликованная выплата обозначена прочерком. В туре 1 проверяется совпадение номера без начисления денег.</p></div>
    <div><h3>Серия тиражей</h3><p>Для события с вероятностью p шанс хотя бы одного появления за t независимых тиражей равен 1 − (1 − p)ᵗ. Один результат может одновременно выиграть по разным способам. Калькулятор складывает стоимость отдельных вариантов и показывает вероятность каждого отдельно.</p></div>
    </div></section><section class="panel"><div class="head"><h2>Когда выигрывает набор чисел</h2></div>
    ${table(['Выбрано','Призовые совпадения','Шанс на приз'],units(10).map(i=>`<tr><td>${i}</td><td>${units(i+1,0).filter(k=>prizeCode(i,k)).join(', ')}</td><td>${percent(prizeProbability('numbers',i))}</td></tr>`).join(''))}</section>`;
}
function toggle(values,key){return values.includes(key)?values.filter(v=>v!==key):[...values,key];}
function selectSet(x){
  active={mode:x.mode,pick:Array.isArray(x.pick)?[...x.pick]:x.pick};onlyWins=false;page=0;changeTab('sets');
}
function resetQuery(){column=0;parity='';search='';onlyWins=false;openId=null;page=0;}
function saveSet(){
  if(!valid(active)||sets.some(x=>same(x,active)))return;
  if(sets.length>=100){message('Сохранено 100 вариантов. Удалите один, чтобы добавить новый.',true);return;}
  const next=[active,...sets];
  if(persist('sets',next)){sets=next;render();message('Вариант сохранён.');}
}
function selectNumbers(){
  const bag=units(80),count=active.pick.length||size;
  for(let i=0;i<count;i++){
    const span=bag.length-i,byte=new Uint8Array(1);
    do{crypto.getRandomValues(byte);}while(byte[0]>=256-256%span);
    const j=i+byte[0]%span;[bag[i],bag[j]]=[bag[j],bag[i]];
  }
  selectSet({mode:'numbers',pick:bag.slice(0,count).sort((a,b)=>a-b)});
}
function checkTicket(){
  try{
    const code=ticketDigits(ticketInput),ids=sample.filter(d=>d.digits===code).map(d=>d.id);
    ticketResult=code+' · '+(ids.length?'совпадения в № '+ids.join(', '):'совпадений за период нет');
  }catch(e){ticketResult=e.message;}
  $('ticket-result').textContent=ticketResult;
}
document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button||button.disabled||button.id==='theme'||button.id==='refresh')return;
  const k=button.dataset;
  if(k.tab)return changeTab(k.tab);
  message('');
  if(k.tile!==undefined){group='numbers';selected=+k.tile;}
  else if(k.event!==undefined){selected=+k.event;render();$('detail').scrollIntoView({block:'center'});return;}
  else if(k.group){group=k.group;selected=0;}
  else if(k.method){method=k.method;window.scrollTo(0,0);}
  else if(k.pick){active={mode:'numbers',pick:toggle(active.pick,+k.pick).sort((a,b)=>a-b)};onlyWins=false;}
  else if(k.single){active={mode:active.mode,pick:active.mode==='column'?+k.single:k.single};onlyWins=false;}
  else if(k.stakeParity)stakeParity=toggle(stakeParity,k.stakeParity);
  else if(k.stakeColumn)stakeColumns=toggle(stakeColumns,+k.stakeColumn);
  else if(k.saved!==undefined)return selectSet(sets[+k.saved]);
  else if(k.journalSet!==undefined)return selectSet(journal[+k.journalSet]);
  else if(k.remove!==undefined){
    const next=sets.filter((_,i)=>i!==+k.remove);if(persist('sets',next))sets=next;
  }else if(k.delete!==undefined){
    const next=journal.filter((_,i)=>i!==+k.delete);if(persist('journal',next))journal=next;
  }else if(k.record!==undefined){const x=journal[+k.record];record=record===x?null:x;}
  else if(k.page){page+=+k.page;window.scrollTo(0,0);}
  else if(k.draw)openId=openId===+k.draw?null:+k.draw;
  else switch(k.action){
    case 'clear-set':active={mode:'numbers',pick:[]};onlyWins=false;break;
    case 'save-set':return saveSet();
    case 'stake-numbers':stakeNumbers=!stakeNumbers;break;
    case 'random':return selectNumbers();
    case 'clear-query':resetQuery();break;
    case 'show-hits':resetQuery();onlyWins=true;return changeTab('archive');
    case 'to-archive':resetQuery();return changeTab('archive');
    case 'save-prediction':return verifyForecast(saveForecast);
    case 'use-pick':return selectSet({mode,pick:cached.pred[method]});
    case 'check-ticket':return checkTicket();
    default:return;
  }
  render();
});
document.addEventListener('input',event=>{
  const el=event.target;
  if(el.id==='ticket-number'){ticketInput=el.value;ticketResult='';$('ticket-result').textContent='';}
  if(el.id==='search'){
    const caret=el.selectionStart;search=el.value;page=0;render();
    $('search').focus({preventScroll:true});$('search').setSelectionRange(caret,caret);
  }
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='ticket-number')checkTicket();});
document.addEventListener('change',event=>{
  const el=event.target,v=el.value;
  switch(el.id){
    case 'period':if(['ids','dates'].includes(v)&&draws.length)initRange(draws);page=0;break;
    case 'from':case 'to':page=0;break;
    case 'sort':sort=v;break;
    case 'position':position=+v;break;
    case 'mode':mode=v;break;
    case 'method':method=v;break;
    case 'size':size=+v;break;
    case 'window-size':windowSize=+v;break;
    case 'set-mode':active={mode:v,pick:v==='numbers'?[]:v==='column'?1:'EVEN'};onlyWins=false;break;
    case 'multiplier':multiplier=+v;break;
    case 'column-filter':column=+v;page=0;break;
    case 'parity-filter':parity=v;page=0;break;
    case 'sorted':sortDraw=el.checked;break;
    case 'only-wins':onlyWins=el.checked;page=0;break;
    default:return;
  }
  render();
});
bindHorizon(()=>horizon,value=>{horizon=value;message('');render();});
const verifyForecast=startArchive('stolotokeno',(rows,checked,changed)=>{
  if(!changed)return;
  draws=rows;index=new Map(rows.map(d=>[d.id,d]));statKey='';cached=null;
  render();
});
