import {checkSpaceBlock} from './stolotospacewalk.mjs';
import {checkBlock} from './stolotonewyear-block.mjs';
import {localStore, openProtected} from './stoloto-common.mjs';

// Checked tickets also carry a local random reference, never a ticket code.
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

// A different issue may have had a different ticket price. Never rewrite
// such rows at today's price or persist a filtered subset of the journal.
export function inspectInstantLog(game, entries, today=day()) {
  if (!Array.isArray(entries)) return {rows:[],error:'Неверный формат журнала.'};
  const payouts=new Set([0,...game.prizes.map(p=>p.amount)]);
  const rows=[], reasons=new Set();
  for (const e of entries) {
    if (!e || !validDay(e.date) || !rubles(e.price) || !e.price || !rubles(e.amount)) {
      reasons.add('Некорректная запись.');
    } else if (e.date>today) {
      reasons.add('Есть даты позже сегодняшней.');
    } else if (e.price!==game.price || !payouts.has(e.amount)) {
      reasons.add('Цена или выплата отличается от таблицы текущего выпуска. Возможно, это билет другого выпуска.');
    } else rows.push(e);
  }
  try { totals(rows); }
  catch { return {rows:[],error:'Не удалось точно подсчитать суммы журнала.'}; }
  const error=reasons.size ? 'Не учтено записей: '+(entries.length-rows.length)+'. '+[...reasons].join(' ') : '';
  return {rows,error};
}

// Follow the local calendar only while the date is still the form default.
export function bindInstantDate(field, signal) {
  let manual=false;
  for (const event of ['input','change']) {
    field.addEventListener(event,()=>{manual=true;},{signal});
  }
  return today=>{
    if (field.max===today) return false;
    if (!manual) field.value=today;
    field.max=today;
    return true;
  };
}

// Distinguish equal payouts, including several zeroes in a single block.
// Existing and manually entered rows need no migration or reference.
export function missingTickets(entries, tickets) {
  const ids=new Set(entries.map(row=>row.ticketId));
  return tickets.filter(row=>!ids.has(row.ticketId));
}

export function bindManualTicket(form, amount, submit, signal) {
  let saved=false;
  const edit=()=>{saved=false;};
  form.addEventListener('input',edit,{signal});
  form.addEventListener('change',edit,{signal});
  form.addEventListener('submit',event=>{
    event.preventDefault();
    // A second click after a successful save must leave the receipt visible.
    if (saved && !amount.value) return;
    saved=submit(amount.value==='' ? null : Number(amount.value));
    if (saved) amount.value='';
  },{signal});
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
    <button id="log-restore" type="button" hidden></button>
    <div id="log-recovery" role="group" aria-labelledby="log-recovery-note" hidden>
      <p id="log-recovery-note"></p>
      <button id="log-restore-confirm" type="button">Да, восстановить</button>
      <button id="log-restore-cancel" type="button">Отмена</button>
    </div>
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
  const recovery=get('recovery'), restore=get('restore');
  get('price').textContent=money(game.price);
  const syncDate=bindInstantDate(date,signal);
  amount.add(new Option('Выберите результат',''));
  amount.add(new Option('Без приза · 0 ₽','0'));
  for (const n of options) amount.add(new Option(money(n),String(n)));

  const pageSize=25;
  let entries=[], journal, today, limit=pageSize, pending=null;
  const validate=entries=>!inspectInstantLog(game,entries,today).error;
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
    if (journal.error) { actions.textContent='—'; return tr; }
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
      e.date>=from && e.date<=today && (result==='all' || (result==='paid' && e.amount>0) ||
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
    get('empty').textContent=entries.length ? 'По выбранным условиям билетов нет.' :
      journal.error ? 'Нет проверенных записей для подсчёта.' : 'Записей пока нет. Добавьте первый билет вручную или после проверки.';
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
    today=day();
    const newDay=syncDate(today);
    const previous=journal;
    journal=openProtected(localStore,key,validate);
    const blocked=Boolean(journal.error);
    entries=journal.rows;
    get('add').disabled=date.disabled=amount.disabled=blocked;
    recovery.hidden=true;
    restore.hidden=!blocked || journal.backupCount===undefined;
    if (!restore.hidden) restore.textContent='Восстановить из копии ('+journal.backupCount+')';
    const updated=!initial && (previous.original!==journal.original || previous.error!==journal.error);
    if (blocked) {
      let warning=journal.error;
      if (typeof journal.original==='string') {
        try {
          const view=inspectInstantLog(game,JSON.parse(journal.original),today);
          entries=view.rows;
          if (view.error) warning=view.error+' Запись и удаление заблокированы. Исходные данные сохранены.';
        } catch { /* The shared storage warning covers broken JSON. */ }
      }
      notice(warning,true);
    } else if (updated) {
      notice(newDay && previous.original===journal.original ? 'Даты билетов проверены. Журнал снова доступен.' : 'Журнал обновлён в другом окне.');
    }
    if (updated || (newDay && !initial)) changed();
    return !blocked;
  }
  function save(next,message,showAll=false) {
    const error=journal.write(next);
    if (error) {
      if (!journal.error || refresh()) notice(error,true);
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
  function add(value, fromForm=false) {
    if (signal.aborted || !refresh()) return false;
    const when=fromForm ? date.value : today;
    if (!validDay(when) || when>today) {
      notice('Укажите существующую дату не позднее сегодняшней.',true);
      return false;
    }
    if (!payouts.has(value)) {
      notice('Выберите выплату из списка или вариант «Без приза».',true);
      return false;
    }
    const ticket={date:when,price:game.price,amount:value};
    if (!fromForm) ticket.ticketId=crypto.randomUUID();
    if (!save([...entries,ticket],'Билет добавлен. Выплата '+money(value)+'.',true)) return false;
    return fromForm ? true : [ticket];
  }
  function recordBlock(values, previous) {
    const validate = game.key === 'spacewalk' ? checkSpaceBlock : checkBlock;
    if (signal.aborted || validate(game,values).status !== 'ready' || !refresh()) return false;
    const tickets=previous || values.map(amount => ({date:today,price:game.price,amount,ticketId:crypto.randomUUID()}));
    const pending=previous ? missingTickets(entries,tickets) : tickets;
    if (!pending.length) return tickets;
    const message=previous ? 'Удалённые билеты из блока восстановлены.' :
      game.key === 'spacewalk' ? 'В журнал добавлены три билета из блока.' : 'В журнал добавлены четыре билета из блока.';
    return save([...entries,...pending],message,true) ? tickets : false;
  }
  bindManualTicket(get('form'),amount,value=>add(value,true),signal);
  listen(restore,'click',()=>{
    checkDay();
    if (restore.hidden) return;
    get('recovery-note').textContent='Восстановить журнал из копии? Записей в копии — '+journal.backupCount+
      '. Исходные данные останутся отдельно. После восстановления калькулятор перезагрузится.';
    restore.hidden=true;
    recovery.hidden=false;
    get('restore-cancel').focus();
  });
  function cancelRecovery() {
    recovery.hidden=true;
    restore.hidden=false;
    restore.focus();
  }
  listen(get('restore-cancel'),'click',cancelRecovery);
  listen(recovery,'keydown',e=>{if (e.key==='Escape') cancelRecovery();});
  listen(get('restore-confirm'),'click',()=>{
    checkDay();
    if (recovery.hidden) return;
    const error=journal.restore();
    if (error) {cancelRecovery();notice(error,true);}
    else window.location.reload();
  });
  // Timers can be suspended in the tray. Recheck on return and before writes.
  function checkDay() {
    if (today!==day()) refresh();
  }
  let timer;
  function watchClock() {
    const now=new Date();
    const midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
    // Re-evaluate the next midnight if the system clock or time zone changes.
    timer=setTimeout(watchClock,Math.min(60_000,midnight-now));
    checkDay();
  }
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  listen(window,'focus',checkDay);
  listen(window,'pageshow',checkDay);
  listen(document,'visibilitychange',checkDay);
  listen(document.getElementById('tab-log'),'click',checkDay);
  listen(date,'focus',checkDay);
  for (const field of [filter,period]) listen(field,'change',() => {
    checkDay();
    pending=null;
    limit=pageSize;
    render();
  });
  listen(get('more'),'click',() => {checkDay();limit+=pageSize;pending=null;render();});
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
    if (event.key===key || event.key===null || (event.key===key+'.backup' && journal.error)) refresh();
  });
  refresh(true);
  render();
  watchClock();
  return {
    record:value=>add(value), recordBlock, count:()=>entries.length,
    onChange:handler=>listen(root,'journalchange',handler),
    // A locked journal may expose only part of the original snapshot.
    missing:tickets=>journal.error ? 0 : missingTickets(entries,tickets).length
  };
}
