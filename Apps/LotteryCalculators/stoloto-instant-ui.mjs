import pattern from './stolotopattern.mjs';
import fivebyten from './stolotofivebyten.mjs';
import maynine from './stolotomaynine.mjs';
import gto from './stolotogto.mjs';
import goldseekers from './stolotogoldseekers.mjs';
import spacewalk, {mountSpaceBlock} from './stolotospacewalk.mjs';
import tear from './stolototear.mjs';
import colors from './stolotocolors.mjs';
import threelemons from './stolotothreelemons.mjs';
import bowling from './stolotobowling.mjs';
import postcard from './stolotopostcard.mjs';
import luckday from './stolotoluckday.mjs';
import golf from './stolotogolf.mjs';
import newyear from './stolotonewyear.mjs';
import sevens from './stolotosevens.mjs';
import {mountBlock} from './stolotonewyear-block.mjs';
import ice from './stolotoice.mjs';
import lemons from './stolotolemons.mjs';
import symbols from './stolotosymbols.mjs';
import {analyze, series, parseSeriesCount, chanceLabel} from './stoloto-instant-math.mjs';
import {mountCheck} from './stoloto-instant-check.mjs';
import {mountLog} from './stoloto-instant-log.mjs';

const $=id=>document.getElementById(id);
const fmt=(x,places=2)=>x.toLocaleString('ru-RU',{maximumFractionDigits:places});
const money=x=>fmt(x)+' ₽';
const signed=x=>(x>0?'+':x<0?'−':'')+money(Math.abs(x));
export const instantGames=[ice,lemons,symbols,golf,newyear,sevens,bowling,postcard,luckday,tear,colors,threelemons,gto,goldseekers,spacewalk,pattern,fivebyten,maynine];
const requestedGame=new URLSearchParams(globalThis.location?.search).get('game');
const game=instantGames.find(g=>'stoloto'+g.key===requestedGame);
const issueDate=game?.asOf || '2026-12-18';
function formatIssueDate(dateStyle){
  return new Date(issueDate+'T00:00:00Z').toLocaleDateString('ru-RU',{dateStyle,timeZone:'UTC'});
}
const tearOff=game?.opening==='tear';
const cover=game && `/stoloto${game.key}-${tearOff||game.opening==='match'?'preview':'ticket'}.png`;
const panelRules={
  pattern:'Оторвите боковые части билета. Выберите сумму из строки «Игровое поле». Если указано «0 РУБ» или «НЕТ ВЫИГРЫША», отметьте «Без выигрыша».',
  fivebyten:'Введите пять чисел из нижней полосы «Ваши числа» и десять чисел с секундомера в поле «Игра». Суммы под совпавшими числами складываются.',
  maynine:'Введите четыре выигрышных числа со звёзд и восемь чисел из двух рядов «Ваши числа». Сложите суммы под совпавшими числами.',
  gto:'Перенесите пять чисел из верхнего ряда и десять чисел из поля «Игра». Впишите суммы под совпавшими числами. Призы складываются.',
  goldseekers:'Найдите пять чисел вверху и десять игровых чисел ниже. Для совпадений введите суммы под числами. Призы складываются.',
  spacewalk:'У каждого билета свои пять чисел и десять игровых ячеек. Выплаты за совпадения складываются. Можно проверить и весь блок из трёх билетов за 300 ₽.',
  tear:'Оторвите боковые части по пунктиру. Найдите сумму в рублях на игровом поле. Если видите «0 РУБ» или «НЕТ ВЫИГРЫША», выберите «Без выигрыша».',
  colors:'Оторвите боковые части билета. Выберите сумму из верхней строки игрового поля. «0 РУБ» и «НЕТ ВЫИГРЫША» означают нулевую выплату.',
  threelemons:'Сотрите слой на лимоне справа и выберите открытую сумму. Если числа нет, отметьте «Без выигрыша». Для этой игры нужен билет за 30 ₽.',
  bowling:'Сотрите слой на шаре. Если видите число, выберите эту сумму в рублях. Если написано «Без выигрыша», отметьте нулевую выплату.',
  postcard:'На билете «Пусть тебе повезёт» перенесите три знака из поля «Игра». Приз дают три одинаковых знака. Один цветок и букет — разные символы.',
  luckday:'Сотрите слой внутри облачка. Выберите открывшуюся сумму в рублях или «Без выигрыша», если числа нет.',
  golf:'Перенесите шесть символов с поля «Игра». Три одинаковых знака в любых позициях дают приз по таблице.',
  newyear:'Одно поле стоит 250 ₽. В блоке за 1 000 ₽ четыре билета. Выберите открывшуюся сумму для одного билета или проверьте весь блок.',
  sevens:'Найдите три одинаковых знака на линии. Стрелка слева сверху указывает на диагональ ↘ за 1 000 000 ₽, справа сверху — на ↙ за 50 000 ₽.',
  ice:'Введите девять символов на открытом билете. Три одинаковых символа дают сумму по таблице на билете.',
  lemons:'Если под защитным слоем есть число, выберите эту сумму. Если числа нет, отметьте отсутствие выигрыша.',
  symbols:'Перенесите символы в сетку 3 × 3. Для выплаты нужны три одинаковых символа по линии. Сумму определяет стрелка на билете.'
};
const buttons=globalThis.document?.querySelectorAll('nav button[data-tab]')||[];
function tab(name) {
  for(const btn of buttons){
    const show=btn.dataset.tab===name;
    $(btn.dataset.tab).hidden=!show;
    if(show)btn.setAttribute('aria-current','page');
    else btn.removeAttribute('aria-current');
  }
  $('notice').hidden=true;
  $('theme-notice').hidden=true;
  window.scrollTo(0,0);
}
function setTheme(mode){
  document.documentElement.dataset.theme=mode;
  $('theme').title=mode==='light'?'Включить тёмную тему':'Включить светлую тему';
  $('theme').setAttribute('aria-label',$('theme').title);
}
export function mountTheme(game){
  const preference='fc.stoloto.'+game.key+'.v1.theme';
  const warning=$('theme-notice');
  let mode='dark';
  try{if(localStorage.getItem(preference)==='light')mode='light';}catch{}
  setTheme(mode);
  $('theme').addEventListener('click',()=>{
    setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
    try{
      localStorage.setItem(preference,document.documentElement.dataset.theme);
    }catch{
      warning.textContent='Не удалось запомнить тему на этом компьютере.';
      warning.hidden=false;
      return;
    }
    warning.hidden=true;
    warning.textContent='';
  });
}
function notice(text) {
  $('notice').textContent=text;
  $('notice').hidden=false;
}
function statsView(s) {
  const chance=event=>chanceLabel(event.p,s.total,event.count);
  const segments=[
    ['none','Без выплаты',s.none],['partial','Ниже цены билета',s.partial],
    ['refund','Возврат цены',s.refund],['profit','Выше цены билета',s.profit]
  ].filter(([, ,event])=>event.count);
  Object.assign($('stats').dataset,{total:s.total,wins:s.any.count,profit:s.profit.count});
  const rows=[...s.categories].reverse().map(c=>`<tr><th scope="row">${money(c.amount)}</th><td>${fmt(c.count)}</td><td>${chance(c)}</td><td class="${c.net<0?'negative':c.net>0?'positive':''}">${signed(c.net)}</td></tr>`).join('');
  $('stats').innerHTML=`<div class="overview">
    <article class="card analysis">
      <div class="card-top"><h2>Шансы одного билета</h2><span class="badge">Весь выпуск</span></div>
      <div class="pair">
        <div><small>Любая выплата</small><strong>${chance(s.any)}</strong></div>
        <div><small>Выплата выше цены</small><strong>${chance(s.profit)}</strong></div>
      </div>
      <div class="stack" aria-hidden="true">${segments.map(([key,,e])=>`<span class="seg-${key}" style="width:${100*e.p}%"></span>`).join('')}</div>
      <div class="breakdown">${segments.map(([key,title,e])=>`<div><span><i class="seg-${key}"></i>${title}</span><span>${fmt(e.count)}</span><b>${chance(e)}</b></div>`).join('')}</div>
      <div class="average"><span>В среднем с билета</span><strong class="negative">${signed(s.expectedNet)}</strong></div>
      <p class="note">Средняя выплата — ${money(s.expectedPayout)} при цене ${money(s.price)}. Это расчёт для всего выпуска. Остаток непроданных билетов неизвестен.</p>
    </article>
    <aside class="card ticket">
      <div class="ticket-art"><img id="ticket" src="${cover}" alt="Образец билета «${game.title}»"></div>
      <div class="ticket-copy"><h2>Как проверить билет</h2><p>${panelRules[game.key]}</p>
      <button class="primary" data-go="check">Проверить билет <span aria-hidden="true">→</span></button></div>
    </aside>
  </div>
  <article class="card payouts">
    <div class="card-top"><h2>Таблица выплат</h2><span class="badge">${fmt(s.total)} билетов</span></div>
    <p class="note">${game.derived?'Размер выпуска рассчитан по сумме призов и доле призового фонда. ':''}Призовой фонд — ${money(s.prizeTotal)} (${s.ratePct}%). Все суммы до налогов.</p>
    <div class="scroll"><table><thead><tr><th scope="col">Выплата</th><th scope="col">Билетов</th><th scope="col">Вероятность</th><th scope="col">За вычетом цены</th></tr></thead>
      <tbody>${rows}<tr><th scope="row">Без приза</th><td>${fmt(s.none.count)}</td><td>${chance(s.none)}</td><td class="negative">${signed(-s.price)}</td></tr></tbody></table></div>
  </article>`;
}
export function seriesView(game,s) {
  $('series').innerHTML=`<article class="card series-card">
    <div class="card-top"><h2>Расчёт серии</h2><span class="badge">Билет · ${money(s.price)}</span></div>
    <div class="controls"><label>Число билетов <input id="series-count" type="text" value="10" inputmode="numeric" autocomplete="off"></label>
      <div class="steps">${[1,5,10,20,50,100].map(n=>`<button data-size="${n}">${n}</button>`).join('')}</div>
    </div><div id="series-summary" aria-live="polite"></div></article>
    <article class="card explanation"><h2>Как читать результат</h2>
      ${game.key==='newyear'?'<p><strong>Единица расчёта — один билет за 250 ₽.</strong> Четыре билета, выбранные случайно из выпуска, и готовый блок за 1 000 ₽ имеют разные условия. По данным «Столото», в каждом блоке есть выигрыш. Он может быть меньше стоимости блока.</p>':''}
      ${game.key==='spacewalk'?'<p><strong>Здесь считаются отдельные билеты по 100 ₽.</strong> У готового блока за 300 ₽ есть хотя бы одна выплата, которая может быть ниже цены блока. Распределение призов по блокам неизвестно.</p>':''}
      <p>Модель предполагает случайную выборку разных билетов из полного выпуска. Для соседних билетов из одной пачки вероятность может отличаться. Состав оставшихся билетов неизвестен.</p>
      <p>Даже один билет с выплатой выше цены может не покрыть стоимость серии. Средняя выплата показывает результат по множеству подобных серий. Сумма на ваших билетах может быть другой.</p></article>`;
  const input=$('series-count'), box=$('series-summary');
  function render(){
    const n=parseSeriesCount(input.value);
    for(const b of $('series').querySelectorAll('[data-size]'))b.setAttribute('aria-pressed',String(+b.dataset.size===n));
    if(n===null){
      input.setAttribute('aria-invalid','true');
      delete box.dataset.cost;delete box.dataset.expected;
      box.innerHTML='<p class="negative">Введите целое число от 1 до 1 000.</p>';
      return;
    }
    input.removeAttribute('aria-invalid');
    const result=series(game,n);
    Object.assign(box.dataset,{cost:result.cost,expected:result.expectedPayout});
    const metric=(label,value,cls='')=>`<div><small>${label}</small><strong class="${cls}">${value}</strong></div>`;
    box.innerHTML=`<div class="metrics">${metric('Стоимость серии',money(result.cost))}${metric('Средняя выплата',money(result.expectedPayout))}${metric('Средний итог',signed(result.expectedNet),'negative')}</div>
    <h3>Вероятность хотя бы одного билета</h3>
    ${[['any','С любой выплатой'],['profit','С выплатой выше цены билета'],['top','С главным призом']].map(([key,title])=>`<div class="probability"><div><span>${title}</span><b>${chanceLabel(result[key],s.total,s[key].count,n)}</b></div><div class="meter"><div style="width:${result[key]*100}%"></div></div></div>`).join('')}`;
  }
  // При переносе в однострочное поле браузер может заменить перевод строки
  // пробелом. Проверяем исходный текст, пока «1» и «000» не стали «1 000».
  function guardLines(e){
    const text=e.clipboardData?.getData('text/plain')||e.dataTransfer?.getData('text/plain')||e.data;
    if(!text||!/[\r\n\u2028\u2029]/.test(text))return;
    e.preventDefault();
    input.setRangeText(text.replace(/\r\n?|[\n\u2028\u2029]/g,'↵'),input.selectionStart,input.selectionEnd,'end');
    render();
  }
  input.addEventListener('paste',guardLines);
  input.addEventListener('drop',guardLines);
  input.addEventListener('beforeinput',guardLines);
  input.addEventListener('input',render);
  $('series').addEventListener('click',e=>{
    const b=e.target.closest('[data-size]');
    if(b){input.value=b.dataset.size;render();}
  });
  render();
}
function helpView(s){
  $('help').innerHTML=`<article class="card explanation">
    <h2>О лотерее «${game.title}»</h2>
    <p>${panelRules[game.key]} Для проверки используйте билет с той же ценой и таблицей призов.${game.opening?'':' Если встречаются сразу несколько выигрышных сочетаний, уточните результат у оператора.'}</p>
    ${game.opening==='match'?`<div class="opened-ticket">
      <img src="/stoloto${game.key}-ticket.png" alt="Открытый образец «${game.title}»">
      <div><h3>Как складывать выплаты</h3>
      ${game.key==='maynine'?'<p>Сравните каждое из восьми ваших чисел с четырьмя выигрышными. Учитывайте сумму под каждым совпадением один раз. Например, 15 000 ₽ и 25 000 ₽ вместе дают 40 000 ₽. По таблице проверяется общая выплата за билет.</p>':
      '<p>Число из поля «Игра» должно совпасть с одним из ваших пяти чисел. Учитывайте сумму под каждой совпавшей ячейкой один раз. Например, две выплаты по 500 ₽ дают 1 000 ₽ за билет.</p>'}
      <p>Введите двузначные числа от 10 до 99. Если разметка или итоговая сумма отличаются от карточки выпуска, уточните результат у оператора.</p></div></div>`:''}
    ${game.key==='spacewalk'?'<h3>Блок за 300 ₽</h3><p>Проверьте три билета по очереди, затем выберите их выплаты в разделе «Проверить блок из 3 билетов». Записать результаты можно по одному или всем блоком. Учитывайте каждый билет только один раз. «Столото» указывает, что выигрыш есть в каждом блоке. Для возврата цены общая выплата должна быть не меньше 300 ₽.</p>':''}
    ${tearOff?`<div class="opened-ticket">
      <img src="/stoloto${game.key}-ticket.png" alt="Внутренняя сторона билета «${game.title}» с надписью «0 РУБ» и «НЕТ ВЫИГРЫША»">
      <div><h3>Где указана сумма</h3><p>На образце в верхней строке указано «0 РУБ». В этом случае выплата равна нулю. Буквы и цифры в нижней строке — служебный код. Для расчёта он не нужен.</p></div>
    </div>`:''}
    ${game.key==='threelemons'?'<h3>Как сверить выпуск</h3><p>В «Трёх лимонах» шесть призовых сумм. На открытом образце в каталоге показан 1 000 000 ₽, но в таблице выплат этой суммы нет. Если сумма на билете отсутствует в таблице, уточните её у оператора. До проверки оставьте билет вне журнала.</p><p>У «Лимонов» за 60 ₽ отдельный калькулятор и своя таблица выплат.</p>':''}
    ${game.key==='newyear'?'<h3>Как учесть блок</h3><p>Для целого блока выберите «Проверить блок из 4 билетов». Каждое поле попадёт в журнал отдельной записью. Если вы уже внесли поле по отдельности, добавьте только остальные. Шансы одного билета не описывают весь блок.</p>':''}
    ${game.key==='luckday'?'<h3>Как часто бывает выплата</h3><p>В таблице 332 003 билета с выплатой на миллион. Из них 300 000 возвращают ровно 20 ₽. Частота по всему выпуску не задаёт порядок призовых билетов в пачке.</p>':''}
    ${game.key==='postcard'?'<h3>Как различать знаки</h3><p>Ромашка — один цветок. Букет — несколько цветов на стеблях. Пустой квадрат справа от трёх знаков не участвует в проверке. Если на билете другое поле или неизвестный знак, уточните результат у оператора.</p>':''}
    <h3>Почему здесь нет прогноза тиража</h3>
    <p>Это моментальная лотерея. Результат заложен в билет при изготовлении. Архива розыгрышей у такой игры нет. Предыдущие записи журнала не показывают, что окажется на следующем билете.</p>
    <h3>Откуда взяты вероятности</h3>
    <p>Данные из карточки «Столото» на ${formatIssueDate('long').replace(/\s+г\.$/,' года')}. Размер выпуска — ${fmt(s.total)} билетов. ${game.derived?'Он рассчитан из таблицы выплат. Сумма всех призов делится на долю призового фонда и на цену билета.':'Размер выпуска указан на обороте билета.'} Шанс каждой выплаты равен доле соответствующих билетов. Для серии мы считаем вероятность выборки без возвращения.</p>
    <h3>Как вести журнал</h3>
    <p>Проверьте открытый билет и добавьте результат в журнал или внесите его вручную. У каждой игры свой журнал на этом компьютере. Суммы учитываются до налогов. Серийные номера, коды и личные данные для работы не нужны.</p>
    <p>Проверка носит справочный характер. Для подтверждения выплаты предъявите билет оператору.</p>
    <a target="_blank" rel="noopener noreferrer" href="https://www.stoloto.ru/ml">Открыть каталог «Столото» ↗</a></article>`;
}
function start() {
  if(!game)throw new Error('Неизвестная моментальная лотерея.');
  const s=analyze(game);
  document.body.dataset.game='stoloto'+game.key;
  document.title=game.title+' — Столото · FortuneCollector';
  $('game-title').textContent=game.title;
  $('source-date').textContent=`Данные выпуска на ${formatIssueDate('short')} · 18+`;
  if(game.opening){
    const brand=document.createElement('img');
    brand.className='instant-cover';
    brand.alt='';
    brand.src=cover;
    $('game-title').parentElement.prepend(brand);
  }
  $('price').textContent=money(game.price);
  $('grand').textContent=money(s.jackpot);
  mountTheme(game);
  buttons.forEach(btn=>btn.addEventListener('click',()=>tab(btn.dataset.tab)));
  $('workspace').addEventListener('click',e=>{const btn=e.target.closest('[data-go]');if(btn)tab(btn.dataset.go);});
  statsView(s);
  seriesView(game,s);
  helpView(s);
  const journal=mountLog($('log'),game);
  const showCount=()=>{$('log-count').textContent=fmt(journal.count());};
  $('log').addEventListener('journalchange',showCount);
  showCount();
  mountCheck($('check'),game,journal,$('notice'));
  if(game.key==='spacewalk')mountSpaceBlock($('check'),game,journal);
  if(game.key==='newyear')mountBlock($('check'),game,journal);
  document.body.dataset.ready='yes';
}
if(typeof document!=='undefined'){
  try{start();}catch(e){document.body.dataset.error=String(e);notice('Не удалось открыть калькулятор. '+e.message);}
}
