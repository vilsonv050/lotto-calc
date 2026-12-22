// All dates in the draw archive are local Moscow dates, not browser-local time.
const $ = id => document.getElementById(id);
const money = x => x==null?'—':`${x.toLocaleString('ru-RU',{maximumFractionDigits:2})} ₽`;
const n = v => v == null ? '—' : v.toLocaleString('ru-RU',{maximumFractionDigits:2});
const percent = v => v == null ? '—' : (v > 0 && v < .00005 ? '<0,01%' : v < 1 && v > .99995 ? '>99,99%' : `${n(100*v)}%`);
const pretty = d => d.split('-').reverse().join('.');
const chance = (p,k) => -Math.expm1(k*Math.log1p(-p));
const pauses = e => `${e.currentCensored?'≥ ':''}${n(e.current)}`;
const balls = s => [...s].map(d=>`<b>${d}</b>`).join('');
const bounded = (x,lo,hi) => Number.isInteger(+x) && +x >= lo && +x <= hi;
const escapeHtml = value => String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const table = (heads,rows,attrs='')=>`<div class="scroller"><table ${attrs}><thead><tr>${heads.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
const choice = (values,active)=>values.map(([k,label])=>`<option value="${k}" ${k==active?'selected':''}>${label}</option>`).join('');
const countText = k => `${n(k)} ${k%10===1 && k%100!==11?'тираж':k%10>=2 && k%10<=4 && !(k%100>=12 && k%100<=14)?'тиража':'тиражей'}`;
const metrics = pairs => `<div class="metrics">${pairs.map(([label,value])=>`<div><small>${label}</small><b>${value}</b></div>`).join('')}</div>`;
function message(t,bad=false) {
  $('flash').hidden=!t;$('flash').textContent=t;$('flash').classList.toggle('bad',bad);
}
function setWarning(t) { $('warning').textContent=t;$('warning').hidden=!t; }
function formatClock(date) {
  return new Date(date).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'});
}
function horizons(p,horizon,format=percent) {
  const range=[...new Set([1,3,5,10,horizon])].sort((a,b)=>a-b);
  return `<div class="horizons">${range.map(k=>`<div class="${k===horizon?'current':''}"><small>${countText(k)}</small><b>${format(chance(p,k))}</b></div>`).join('')}</div>`;
}

export { $, money, n, percent, pretty, chance, pauses, balls, bounded, escapeHtml,
  table, choice, countText, metrics, message, formatClock, horizons };

// Access to the localStorage property may itself throw.
export const localStore={
  getItem:key=>localStorage.getItem(key),
  setItem:(key,value)=>localStorage.setItem(key,value),
  removeItem:key=>localStorage.removeItem(key)
};

// Keep the exact original data until the entire document has been validated.
// Recheck the loaded snapshot before changing it, including on recovery.
export function openProtected(store,key,validate,{empty=[],label='Журнал',size=value=>value.length}={}) {
  const backup=key+'.backup';
  let original, rows=empty, error='', recovery=null, backupCount;
  function decode(raw) {
    if(typeof raw!=='string')return null;
    try {
      const value=JSON.parse(raw);
      return value!==null&&validate(value)?value:null;
    } catch { return null; }
  }
  const conflict=label+' изменён в другом окне. Откройте калькулятор заново.';
  const unavailable='Не удалось прочитать данные. Проверьте доступ к локальному хранилищу и откройте калькулятор заново.';
  const failed='Не удалось сохранить данные и резервную копию. Проверьте свободное место и доступ к хранилищу.';
  try {
    original=store.getItem(key);
    const previous=store.getItem(backup);
    const current=original===null&&previous===null?empty:decode(original);
    if(current!==null)rows=current;
    else {
      error=label+' повреждён или имеет неизвестный формат. Запись и удаление заблокированы. Исходные данные сохранены.';
      const restored=decode(previous);
      if(restored!==null){
        backupCount=size(restored);
        recovery=previous;
      }
    }
  } catch { error=unavailable; }
  function write(next) {
    if(error)return error;
    try {
      const value=JSON.stringify(next);
      if(decode(value)===null)return 'Запись не прошла проверку. Данные не изменены.';
      if(store.getItem(key)!==original)return error=conflict;
      store.setItem(backup,original??value);
      if(store.getItem(key)!==original)return error=conflict;
      try { store.setItem(key,value); }
      catch {
        // A failed first save must not look like recoverable data on restart.
        if(original===null&&store.getItem(key)===null&&store.getItem(backup)===value)store.removeItem(backup);
        return failed;
      }
      original=value;
      return '';
    } catch { return failed; }
  }
  function restore() {
    if(recovery===null)return error||unavailable;
    try {
      if(store.getItem(key)!==original||store.getItem(backup)!==recovery)return conflict;
      if(decode(recovery)===null)return 'Копия не прошла проверку. Данные не изменены.';
      if(original!==null)store.setItem(key+'.damaged.'+Date.now(),original);
      if(store.getItem(key)!==original||store.getItem(backup)!==recovery)return conflict;
      store.setItem(key,recovery);
      return '';
    } catch { return failed; }
  }
  return {rows,write,restore,get original(){return original;},get error(){return error;},backupCount};
}

export function openJournal(store,key,validate,limit=Infinity) {
  const positive=x=>Number.isSafeInteger(x)&&x>0;
  return openProtected(store,key,list=>Array.isArray(list)&&list.length<=limit&&list.every(x=>
    x&&positive(x.created)&&positive(x.window)&&positive(x.horizon)&&
    (!('start' in x)||positive(x.start))&&validate(x)));
}

export function openSets(store,key,validate) {
  return openProtected(store,key,list=>Array.isArray(list)&&list.length<=100&&list.every(item=>validate(item)),
    {label:'Список наборов'});
}

function showStorageWarning(key,documentStore) {
  const id=key+'-warning';
  if($(id))return;
  const notice=document.createElement('div');
  notice.id=id;notice.className='notice';notice.setAttribute('role','alert');
  notice.textContent=documentStore.error;
  $('flash').before(notice);
  if(documentStore.backupCount===undefined)return;
  const button=document.createElement('button');
  button.type='button';
  button.textContent='Восстановить из копии ('+documentStore.backupCount+')';
  notice.append(' ',button);
  const panel=document.createElement('span');
  panel.hidden=true;
  const apply=document.createElement('button'),cancel=document.createElement('button');
  apply.type=cancel.type='button';
  apply.id=key+'-restore-confirm';cancel.id=key+'-restore-cancel';
  apply.textContent='Восстановить';cancel.textContent='Отмена';
  const what=key==='sets'?'список наборов':'журнал';
  panel.append('Вернуть '+what+' из копии? Записей — '+documentStore.backupCount+
    '. Повреждённые данные останутся отдельно. ',apply,' ',cancel);
  notice.append(panel);
  function toggle(show) {
    button.hidden=show;
    panel.hidden=!show;
    (show?cancel:button).focus();
  }
  notice.addEventListener('click',e=>e.stopPropagation());
  button.addEventListener('click',()=>toggle(true));
  cancel.addEventListener('click',()=>toggle(false));
  panel.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.stopPropagation();toggle(false);}
  });
  apply.addEventListener('click',()=>{
    const error=documentStore.restore();
    if(error)message(error,true);
    else window.location.reload();
  });
}

export function storage(storagePrefix) {
  function applyTheme(light) {
    document.documentElement.dataset.theme=light?'light':'dark';
    const action=light?'Тёмная тема':'Светлая тема';
    $('theme').setAttribute('aria-label',action);
    $('theme').title=action;
  }
  let preferLight=false;
  try { preferLight=localStorage.getItem(storagePrefix+'theme')==='light'; } catch { /* use game defaults */ }
  applyTheme(preferLight);
  $('theme').addEventListener('click',()=>{
    applyTheme(document.documentElement.dataset.theme!=='light');
    try { localStorage.setItem(storagePrefix+'theme',document.documentElement.dataset.theme); } catch { /* current session only */ }
  });
  const protectedData=new Map();
  function register(key,record) {
    protectedData.set(key,record);
    if(record.error)showStorageWarning(key,record);
    return record.rows;
  }
  function readJournal(validate,limit) {
    return register('journal',openJournal(localStore,storagePrefix+'journal',validate,limit));
  }
  function readSets(validate) {
    return register('sets',openSets(localStore,storagePrefix+'sets',validate));
  }
  function read(key) {
    if(key==='journal'||key==='sets')throw new Error('Требуется проверка записей.');
    try { const a=JSON.parse(localStorage.getItem(storagePrefix+key)||'[]');return Array.isArray(a)?a:[]; }
    catch { return []; }
  }
  function persist(key,rows) {
    if(key==='journal'||key==='sets'){
      const record=protectedData.get(key);
      if(!record)throw new Error('Данные ещё не проверены.');
      const error=record.write(rows);
      if(record.error){
        showStorageWarning(key,record);
        $(key+'-warning').scrollIntoView({block:'nearest'});
        message('');
      }else if(error)message(error,true);
      return !error;
    }
    try { localStorage.setItem(storagePrefix+key,JSON.stringify(rows));return true; }
    catch { message('Нет доступа к локальному хранилищу. Изменения не сохранены.',true);return false; }
  }
  return {read,persist,readJournal,readSets};
}

// The toolbar survives render(). Apply valid edits while typing so blur
// never replaces the button under the pointer between mousedown and click.
export function bindHorizon(current,apply) {
  const field=$('horizon');
  const update=()=>{
    const value=field.valueAsNumber;
    if(field.validity.valid&&Number.isInteger(value)&&value!==current())apply(value);
  };
  field.addEventListener('input',update);
  field.addEventListener('change',update);
}

export function verifiedArchive(data,requestedAt,now,targetIsNext=true) {
  const checked=Date.parse(data.updatedAt);
  return data.verified===true&&checked>=requestedAt-1000&&checked<=now+1000&&now-checked<=60000&&
    (!targetIsNext||data.nextDrawAt===undefined||Date.parse(data.nextDrawAt)>now);
}

export function kenoStatus(tested,horizon,late,missing) {
  if(tested===horizon)return 'Готово';
  const waiting=horizon-tested-late-missing;
  return [late&&'Исключено '+late,missing&&'Пропусков '+missing,waiting&&'Ожидание '+waiting].filter(Boolean).join(' · ');
}

export function startArchive(game,onSnapshot) {
  let draws=[], running=false, followup=false, latestCheck=null;
  const latest=()=>draws.at(-1);
  $('refresh').addEventListener('click',()=>void loadArchive(true));
  function archiveStatus() {
    $('archive-status').textContent=latestCheck?`Архив проверен ${formatClock(latestCheck)} МСК`:'Архив из установщика';
  }
  async function loadArchive(post=false,save=null,targetIsNext=true) {
    if(running){followup=true;return;}
    const button=save&&$('save-prediction');
    if(save&&(!button||button.disabled))return;
    if(button){button.disabled=true;message('Проверяю актуальность архива…');}
    const requestedAt=Date.now();
    let approved=false;
    running=true;$('refresh').disabled=true;
    const status=$('archive-status');
    status.textContent=post?'Сверяю с сайтом…':'Читаю архив…';
    status.dataset.state='loading';
    try {
      const response=await fetch(`/api/${post?'refresh':'archive'}?game=${game}`,
        post?{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:'{}'}:{cache:'no-store'});
      const data=await response.json();
      if(!response.ok||!Array.isArray(data.draws)||!data.draws.length)throw new Error(data.error||'Нет данных для анализа.');
      const changed=draws.length!==data.draws.length||data.draws.some((d,i)=>draws[i].id!==d.id||JSON.stringify(draws[i])!==JSON.stringify(d));
      draws=data.draws;
      latestCheck=data.updatedAt;
      const d=latest();
      $('archive-state').dataset.count=$('archive-count').dataset.value=draws.length;
      $('archive-state').dataset.latest=$('latest-draw').dataset.drawId=d.id;
      $('archive-count').textContent=n(draws.length);
      $('latest-draw').textContent=`Тираж № ${d.id}`;
      $('latest-digits').innerHTML=balls(d.numbers||d.digits);
      $('last-time').textContent=`${pretty(d.date)} · ${d.time.slice(0,5)} МСК`;
      if(['ids','dates'].includes($('period').value)){
        const dates=$('period').value==='dates';
        for(const field of [$('from'),$('to')]){field.max=dates?d.date:d.id;field.min=dates?draws[0].date:draws[0].id;}
      }
      onSnapshot(draws,latestCheck,changed||!$('content').childElementCount||(!save&&status.dataset.failed==='true'));
      delete status.dataset.failed;
      archiveStatus();setWarning(data.warning||'');
      if(save){
        if(!verifiedArchive(data,requestedAt,Date.now(),targetIsNext)){
          status.textContent='Актуальность архива не подтверждена';
          const started=targetIsNext&&Date.parse(data.nextDrawAt)<=Date.now();
          message(started?'Прогноз не сохранён. Тираж уже начался. Дождитесь публикации результатов.':
            'Прогноз не сохранён. Не удалось подтвердить актуальность архива. Повторите проверку позже.',true);
        }else if(changed||followup||button!==$('save-prediction')){
          message('Прогноз не сохранён. Архив или параметры изменились. Проверьте расчёт и нажмите кнопку записи ещё раз.',true);
        }else approved=true;
      }else if(post)message(data.added?`Загружено ${countText(data.added)}.`:'');
      status.dataset.state='ready';
    }catch(error){
      status.textContent=draws.length?'Показан сохранённый архив':'Не удалось прочитать архив';
      status.dataset.state='error';status.dataset.failed='true';setWarning(error.message);
      if(save)message('Прогноз не сохранён. Для проверки архива нужно подключение к сайту. Повторите попытку позже.',true);
      if(!draws.length)onSnapshot([],null,true);
    }finally{
      running=false;$('refresh').disabled=false;
      if(button)button.disabled=false;
      if(followup){followup=false;void loadArchive();}
    }
    if(approved)save();
  }
  window.addEventListener('fortune-lottery-live',e=>{
    const info=e.detail, live=$('lottery-live-status');
    live.dataset.checked=String(Boolean(info.checkedAt&&info.cycle));
    live.dataset.cycle=info.cycle||0;
    live.textContent=info.enabled?'Автообновление включено':'Автообновление на паузе';
    if(info.message)setWarning(info.message);
    if(info.loadArchive||info.latest>(latest()?.id||0)||(!latestCheck&&info.checkedAt))void loadArchive();
    else if(info.checkedAt&&Date.parse(info.checkedAt)>Date.parse(latestCheck)){
      latestCheck=info.checkedAt;archiveStatus();setWarning(info.message||'');
    }
  });
  void loadArchive();
  return function verifyForecast(save,targetIsNext=true) {
    if($('journal-warning')){ $('journal-warning').scrollIntoView({block:'nearest'});return; }
    const field=$('horizon');
    if(!field.validity.valid||!Number.isInteger(field.valueAsNumber)){
      message('Укажите целое число тиражей от 1 до '+field.max+'. Прогноз не сохранён.',true);
      field.focus();
      return;
    }
    if(running){message('Идёт проверка архива. Дождитесь её завершения.',true);return;}
    return loadArchive(true,save,targetIsNext);
  };
}

export function initRange(draws) {

  const d=$('period').value==='dates';
  for(const key of ['from','to']) {
    const field=$(key);
    field.type=d?'date':'number';
    field.min=d?draws[0].date:draws[0].id;
    field.max=d?draws.at(-1).date:draws.at(-1).id;
    field.value=key==='from'?field.min:field.max;
  }
}
export function filterDraws(draws) {
  let sample;
  const type=$('period').value;
  $('ranges').hidden=!['dates','ids'].includes(type);
  if(type==='dates')sample=draws.filter(r=>r.date >= ($('from').value||draws[0].date) && r.date<=($('to').value||draws.at(-1).date));
  else if(type==='ids')sample=draws.filter(r=>r.id>=(+$('from').value||draws[0].id) && r.id<=(+$('to').value||draws.at(-1).id));
  else sample=type==='all'?draws:draws.slice(-Number(type));
  return sample;
}
