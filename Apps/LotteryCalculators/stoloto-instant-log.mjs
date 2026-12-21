import {checkSpaceBlock} from './stolotospacewalk.mjs';
import {checkBlock} from './stolotonewyear-block.mjs';

// The journal holds only the local purchase date, ticket cost and actual payout.
const mounts = new WeakMap();
const fmt = new Intl.NumberFormat('ru-RU', {maximumFractionDigits:2});
const money = value => fmt.format(value) + ' ₽';
const signed = value => (value > 0 ? '+' : '') + money(value);
const day = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
};
function validDay(date) {
  if (typeof date !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) || date < '0001-01-01') return false;
  const d = new Date(date+'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === date;
}
const rubles = value => Number.isSafeInteger(value) && value >= 0;
const sign = value => value < 0 ? 'loss' : value > 0 ? 'gain' : 'even';

function totals(entries) {
  let cost=0, paid=0;
  for (const entry of entries) {
    cost += entry.price;
    paid += entry.amount;
  }
  if (!rubles(cost) || !rubles(paid)) throw new RangeError();
  return {count:entries.length, cost, paid, net:paid-cost};
}

// Never overwrite an unreadable journal or silently drop a malformed row.
function decode(raw) {
  if (raw === null) return [];
  const entries = JSON.parse(raw);
  if (!Array.isArray(entries) || !entries.every(e => e && validDay(e.date) &&
      rubles(e.price) && e.price > 0 && rubles(e.amount))) throw new TypeError();
  totals(entries);
  return entries.map(({date,price,amount}) => ({date,price,amount}));
}

const layout = `
  <div class="il-panel">
    <h2>Добавить билет</h2>
    <form id="log-form" novalidate>
      <label>Дата билета<input id="log-date" type="date" required></label>
      <label>Выплата<select id="log-amount" required></select></label>
      <button id="log-add" type="submit">Добавить в журнал</button>
    </form>
    <p class="il-note">Цена билета <strong id="log-price"></strong>. Журнал хранится только на этом устройстве.</p>
    <p id="log-status" role="status" aria-live="polite"></p>
  </div>
  <div class="il-panel">
    <div class="il-toolbar">
      <h2>Мои билеты</h2>
      <label>Период<select id="log-period">
        <option value="all">Всё время</option><option value="1">Сегодня</option>
        <option value="7">За 7 дней</option><option value="30">За 30 дней</option>
      </select></label>
      <label>Результат<select id="log-filter">
        <option value="all">Все билеты</option><option value="paid">С выплатой</option>
        <option value="profit">С прибылью</option><option value="zero">Без приза</option>
      </select></label>
    </div>
    <dl id="log-summary" aria-label="Итоги с учётом фильтров">
      <div><dt>Билеты</dt><dd id="log-visible-count"></dd></div>
      <div><dt>Расходы</dt><dd id="log-cost"></dd></div>
      <div><dt>Выплаты</dt><dd id="log-paid"></dd></div>
      <div><dt>Результат</dt><dd id="log-net"></dd></div>
      <div><dt>Возврат</dt><dd id="log-return"></dd></div>
    </dl>
    <p class="il-note">Возврат показывает, какую долю расходов покрыли выплаты.</p>
    <p id="log-empty"></p>
    <table id="log-table" aria-label="Записи журнала">
      <thead><tr><th>Дата</th><th>Цена</th><th>Выплата</th><th>Результат</th><th>Действие</th></tr></thead>
      <tbody id="log-rows"></tbody>
    </table>
    <button id="log-more" type="button" hidden>Показать ещё</button>
  </div>`;

export function mountLog(root, game) {
  if (!['ice','lemons','symbols','golf','newyear','sevens','bowling','postcard','luckday','tear','colors','threelemons','gto','goldseekers','spacewalk','pattern','fivebyten','maynine'].includes(game.key) || !rubles(game.price) || !game.price) {
    throw new TypeError('Неизвестная игра или цена билета.');
  }
  const key = 'fc.stoloto.'+game.key+'.v1.journal';
  const options = [...new Set(game.prizes.map(prize => prize.amount))].filter(n => rubles(n) && n > 0).sort((a,b) => a-b);
  const payouts = new Set([0,...options]);
  const controller = new AbortController();
  mounts.get(root)?.abort();
  mounts.set(root,controller);
  const {signal} = controller;
  const listen = (target,event,fn) => target.addEventListener(event,fn,{signal});
  root.innerHTML=layout;
  const get = id => root.querySelector('#log-'+id);
  const date=get('date'), amount=get('amount'), filter=get('filter'), period=get('period');
  const summary=get('summary'), rows=get('rows'), status=get('status');
  get('price').textContent=money(game.price);
  date.max=date.value=day();
  amount.add(new Option('Выберите результат',''));
  amount.add(new Option('Без приза · 0 ₽','0'));
  for (const n of options) amount.add(new Option(money(n),String(n)));

  const pageSize=25;
  let entries=[], raw=null, limit=pageSize, pending=null;
  function notice(text, error=false) {
    status.dataset.error=String(error);
    status.textContent=text;
  }
  function row({entry,index}) {
    const tr=document.createElement('tr');
    tr.dataset.entry=String(index);
    const delta=entry.amount-entry.price, prettyDate=entry.date.split('-').reverse().join('.');
    const values=[prettyDate,money(entry.price),money(entry.amount),signed(delta)];
    const headers=['Дата','Цена','Выплата','Результат'];
    values.forEach((value,i) => {
      const td=tr.insertCell();
      td.textContent=value;
      td.dataset.label=headers[i];
      if(i===3) td.dataset.sign=sign(delta);
    });
    const actions=tr.insertCell();
    function action(name,title) {
      const button=document.createElement('button');
      button.type='button';
      button.dataset[name]='';
      button.textContent=title;
      button.setAttribute('aria-label',title+' · '+prettyDate+' · выплата '+money(entry.amount));
      actions.append(button);
    }
    if (pending===index) {
      action('confirm','Да, удалить');
      action('cancel','Отмена');
    } else action('remove','Удалить');
    return tr;
  }

  function render() {
    const all=totals(entries), from=period.value==='all' ? '' : day(Number(period.value)-1);
    root.dataset.count=String(all.count);
    root.dataset.net=String(all.net);
    const result=filter.value;
    const visible=entries.map((entry,index) => ({entry,index})).filter(({entry:e}) =>
      e.date>=from && (result==='all' || (result==='paid' && e.amount>0) ||
        (result==='profit' && e.amount>e.price) || (result==='zero' && e.amount===0)));
    visible.sort((a,b) => b.entry.date.localeCompare(a.entry.date) || b.index-a.index);
    const stats=totals(visible.map(item => item.entry));
    Object.assign(summary.dataset,stats);
    get('visible-count').textContent=fmt.format(stats.count);
    get('cost').textContent=money(stats.cost);
    get('paid').textContent=money(stats.paid);
    get('net').textContent=signed(stats.net);
    get('net').dataset.sign=sign(stats.net);
    get('return').textContent=stats.cost ? fmt.format(100*stats.paid/stats.cost)+' %' : '—';
    get('empty').hidden=Boolean(stats.count);
    get('empty').textContent=entries.length ? 'По выбранным условиям билетов нет.' : 'Записей пока нет. Добавьте первый билет вручную или после проверки.';
    get('table').hidden=!stats.count;
    rows.replaceChildren(...visible.slice(0,limit).map(row));
    get('more').hidden=limit>=stats.count;
  }
  function changed() {
    pending=null;
    render();
    root.dispatchEvent(new Event('journalchange'));
  }
  function refresh(initial=false) {
    try {
      const current=localStorage.getItem(key);
      if (current!==raw) {
        entries=decode(current);
        raw=current;
        if (!initial) {
          notice('Журнал обновлён в другом окне.');
          changed();
        }
      }
      return true;
    } catch {
      notice('Не удалось прочитать журнал. Данные не изменены. Проверьте доступ к локальному хранилищу.',true);
      return false;
    }
  }
  function save(next,message,showAll=false) {
    try {
      totals(next);
      const encoded=JSON.stringify(next);
      localStorage.setItem(key,encoded);
      raw=encoded;
    } catch {
      notice('Сохранить изменения не удалось. Проверьте свободное место и доступ к хранилищу.',true);
      return false;
    }
    entries=next;
    if (showAll) {
      limit=pageSize;
      filter.value=period.value='all';
    }
    notice(message);
    changed();
    return true;
  }
  function add(value, when) {
    if (signal.aborted) return false;
    if (!validDay(when) || when>day()) {
      notice('Укажите существующую дату не позднее сегодняшней.',true);
      return false;
    }
    if (!payouts.has(value)) {
      notice('Выберите выплату из списка или вариант «Без приза».',true);
      return false;
    }
    if (!refresh()) return false;
    return save([...entries,{date:when,price:game.price,amount:value}],'Билет добавлен. Выплата '+money(value)+'.',true);
  }
  function recordBlock(values) {
    const validate = game.key === 'spacewalk' ? checkSpaceBlock : checkBlock;
    if (signal.aborted || validate(game,values).status !== 'ready' || !refresh()) return false;
    const date=day();
    const tickets=values.map(amount => ({date,price:game.price,amount}));
    return save([...entries,...tickets],game.key === 'spacewalk' ? 'В журнал добавлены три билета из блока.' : 'В журнал добавлены четыре билета из блока.',true);
  }
  listen(get('form'),'submit',event => {
    event.preventDefault();
    if (add(amount.value==='' ? null : Number(amount.value),date.value)) amount.value='';
  });
  listen(date,'focus',() => {date.max=day();});
  for (const field of [filter,period]) listen(field,'change',() => {
    pending=null;
    limit=pageSize;
    render();
  });
  listen(get('more'),'click',() => {limit+=pageSize;pending=null;render();});
  listen(rows,'click',event => {
    const button=event.target.closest('button');
    if (!button) return;
    const index=Number(button.closest('[data-entry]').dataset.entry);
    if ('confirm' in button.dataset) {
      // Refresh first so an old index can never remove a different ticket.
      if (!refresh() || pending!==index) return;
      save(entries.filter((_,i) => i!==index),'Билет удалён.');
      return;
    }
    pending='remove' in button.dataset ? index : null;
    render();
    rows.querySelector('[data-entry="'+index+'"] '+(pending===null ? '[data-remove]' : '[data-cancel]'))?.focus({preventScroll:true});
  });
  listen(rows,'keydown',event => {
    if (event.key==='Escape' && pending!==null) rows.querySelector('[data-cancel]')?.click();
  });
  listen(window,'storage',event => {
    if (event.key===key || event.key===null) refresh();
  });
  refresh(true);
  render();
  return {record:value => add(value,day()), recordBlock, count:() => entries.length};
}
