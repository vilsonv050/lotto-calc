// All dates in the draw archive are local Moscow dates, not browser-local time.
const $ = id => document.getElementById(id);
const money = x => x==null?'—':`${x.toLocaleString('ru-RU',{maximumFractionDigits:2})} ₽`;
const n = v => v == null ? '—' : v.toLocaleString('ru-RU',{maximumFractionDigits:2});
const percent = v => v == null ? '—' : (v > 0 && v < .00005 ? '<0,01%' : v < 1 && v >= .99995 ? '>99,99%' : `${n(100*v)}%`);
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
// The floating-point series probability may round to one while a miss is
// still possible. Only a certain single draw can make this series certain.
export function seriesPercent(p,k,format=percent) {
  if(p==null)return format(p);
  const value=k===1?p:chance(p,k);
  return p<1&&value>=.99995?'>99,99%':format(value);
}
function horizons(p,horizon,format=percent) {
  const range=[...new Set([1,3,5,10,horizon])].sort((a,b)=>a-b);
  return `<div class="horizons">${range.map(k=>`<div class="${k===horizon?'current':''}"><small>${countText(k)}</small><b>${seriesPercent(p,k,format)}</b></div>`).join('')}</div>`;
}

export { $, money, n, percent, pretty, chance, pauses, balls, bounded, escapeHtml,
  table, choice, countText, metrics, message, formatClock, horizons };

// Access to the localStorage property may itself throw.
export const localStore={
  getItem:key=>localStorage.getItem(key),
  setItem:(key,value)=>localStorage.setItem(key,value),
  removeItem:key=>localStorage.removeItem(key)
};

// Quota fallback only. The primary stays plain JSON. An independent LZW copy
// can still be restored if the primary is lost. Code units avoid surrogates.
const dictionaryLimit=0xd800-32, maxSnapshot=5*1024*1024;
function checksum(text) {
  let hash=2166136261;
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
  return hash>>>0;
}
function packBackup(text) {
  if(!text.length||text.length>maxSnapshot)return null;
  const alphabet=[...new Set(text)], letters=alphabet.join('');
  if(alphabet.length>dictionaryLimit)return null;
  const codes=new Map(alphabet.map((char,i)=>[char,i]));
  let part='', body='';
  for(const char of text){
    const next=part+char;
    if(codes.has(next)){part=next;continue;}
    body+=String.fromCharCode(32+codes.get(part));
    if(codes.size<dictionaryLimit)codes.set(next,codes.size);
    part=char;
  }
  body+=String.fromCharCode(32+codes.get(part));
  const packed='FC1:'+text.length+':'+checksum(text)+':'+letters.length+':'+letters+body;
  return packed.length<text.length&&unpackBackup(packed)===text?packed:null;
}
function unpackBackup(raw) {
  if(!raw?.startsWith('FC1:'))return raw;
  const header=/^FC1:(\d{1,7}):(\d{1,10}):(\d{1,6}):/.exec(raw);
  if(!header)return null;
  const length=+header[1], start=header[0].length, end=start+Number(header[3]);
  if(!length||length>maxSnapshot||end>=raw.length||end-start>2*dictionaryLimit)return null;
  const words=[...raw.slice(start,end)];
  if(!words.length||words.length>dictionaryLimit)return null;
  let previous='', text='';
  for(let i=end;i<raw.length;i++){
    const code=raw.charCodeAt(i)-32;
    if(code<0||code>words.length||code>=dictionaryLimit||(!previous&&code===words.length))return null;
    const part=words[code]??(previous+String.fromCodePoint(previous.codePointAt(0)));
    if(text.length+part.length>length)return null;
    if(previous&&words.length<dictionaryLimit)words.push(previous+String.fromCodePoint(part.codePointAt(0)));
    text+=part;
    previous=part;
  }
  return text.length===length&&checksum(text)===Number(header[2])?text:null;
}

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
  const full='Хранилище заполнено. Изменения не сохранены. Для резервной копии и записи нужно больше места. Не очищайте данные приложения.';
  try {
    original=store.getItem(key);
    const previous=store.getItem(backup);
    const current=original===null&&previous===null?empty:decode(original);
    if(current!==null)rows=current;
    else {
      error=label+' повреждён или имеет неизвестный формат. Запись и удаление заблокированы. Исходные данные сохранены.';
      const restored=decode(unpackBackup(previous));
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
      const previous=store.getItem(backup), snapshot=original??value;
      if(original===null&&previous!==null)return error=conflict;
      let saved=previous;
      function commit(copy) {
        if(store.getItem(key)!==original||store.getItem(backup)!==saved)return error=conflict;
        if(saved!==copy){store.setItem(backup,copy);saved=copy;}
        if(store.getItem(key)!==original||store.getItem(backup)!==copy)return error=conflict;
        store.setItem(key,value);
        original=value;
        return '';
      }
      try {
        try { return commit(snapshot); }
        catch (e) {
          if(e.name!=='QuotaExceededError')throw e;
          const packed=packBackup(snapshot);
          if(!packed)throw e;
          return commit(packed);
        }
      } catch (e) {
        // Failed additions must not discard the last good backup, or leave
        // a recoverable orphan after the first unsuccessful save.
        if(store.getItem(key)!==original||store.getItem(backup)!==saved)return error=conflict;
        if(saved!==previous){
          if(previous===null)store.removeItem(backup);
          else store.setItem(backup,previous);
        }
        return e.name==='QuotaExceededError'?full:failed;
      }
    } catch { return failed; }
  }
  function restore() {
    if(recovery===null)return error||unavailable;
    try {
      if(store.getItem(key)!==original||store.getItem(backup)!==recovery)return conflict;
      const snapshot=unpackBackup(recovery);
      if(decode(snapshot)===null)return 'Копия не прошла проверку. Данные не изменены.';
      const damaged=key+'.damaged.'+Date.now();
      if(original!==null){
        if(store.getItem(damaged)!==null)return conflict;
        store.setItem(damaged,original);
      }
      if(store.getItem(key)!==original||store.getItem(backup)!==recovery)return conflict;
      try { store.setItem(key,snapshot); }
      catch(e) {
        if(original!==null&&store.getItem(key)===original&&store.getItem(damaged)===original)store.removeItem(damaged);
        throw e;
      }
      return '';
    } catch (e) { return e.name==='QuotaExceededError'?full:failed; }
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

// A second click can land on a new row or on the confirmation button
// that just replaced the original. Capture it before delegated handlers run.
export function protectRepeatedClicks(root,selector) {
  let last=null;
  root.addEventListener('click',event=>{
    if(event.detail===0){last=null;return;} // Keyboard and scripted activation.
    const {clientX:x,clientY:y,timeStamp:time}=event;
    if(last&&(event.detail>1||(time-last.time<=500&&Math.hypot(x-last.x,y-last.y)<=6))){
      event.preventDefault();
      event.stopImmediatePropagation();
      last={x,y,time};
      return;
    }
    last=event.target.closest(selector)?{x,y,time}:null;
  },true);
}

export function storage(storagePrefix) {
  protectRepeatedClicks(document,'button[data-delete],button[data-remove],button[data-remove-set]');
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

// All draw forms share this path. The browser strips separators like "/" from
// number inputs *before* input fires, so reject the source, not just the result.
export function drawNumber(field) {
  const value=field.valueAsNumber;
  return field.validity.valid&&/^\d+$/.test(field.value)&&Number.isSafeInteger(value)&&value>0?value:null;
}

function inputWarning(field,text) {
  const id=field.id+'-input-warning';
  let note=$(id);
  if(!text){
    if(note){
      note.remove();
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    }
    return;
  }
  if(!note){
    note=document.createElement('span');
    note.id=id;note.className='notice';note.setAttribute('role','alert');
    field.after(note);
  }
  note.textContent=text;
  field.setAttribute('aria-invalid','true');
  field.setAttribute('aria-describedby',id);
}

export function bindDrawInput(root) {
  // Propagate the failed attempt too. It invalidates an in-flight save even
  // if the same number is subsequently re-entered before verification ends.
  const rejected=new Event('input',{bubbles:true});
  const integer=field=>field.type==='number'&&['horizon','from','to','target-move'].includes(field.id);
  // Keep the remaining keystrokes of “1/2” from joining the previous 1.
  // Selecting for replacement, clearing, stepping or refocusing starts a new edit.
  const interrupted=new WeakSet();
  for(const type of ['focusout','pointerdown'])root.addEventListener(type,e=>interrupted.delete(e.target),true);
  root.addEventListener('keydown',e=>{
    const field=e.target,clear=e.key==='Backspace'||e.key==='Delete';
    if(clear||e.key==='ArrowUp'||e.key==='ArrowDown'||
      (e.ctrlKey||e.metaKey)&&(e.code==='KeyA'||e.key?.toLowerCase()==='a'))interrupted.delete(field);
    // Backspace on an already empty bound produces no native input event.
    if(clear&&integer(field)&&!field.value&&field.validity.customError)
      field.dispatchEvent(new Event('input',{bubbles:true}));
  },true);
  function guard(event){
    const field=event.target;
    if(event.defaultPrevented||!event.cancelable||field.disabled||field.readOnly)return;
    if(!integer(field)&&field.id!=='search')return;
    const text=(event.clipboardData||event.dataTransfer)?.getData('text/plain')||event.data;
    if(!text)return;
    if(field.id==='search'){
      // A drop inserts at the pointer, not necessarily over the selection.
      const selected=event.type==='drop'?0:field.selectionEnd-field.selectionStart;
      const tooLong=field.maxLength>=0&&field.value.length-selected+text.length>field.maxLength;
      if(!tooLong&&!/[\r\n]/.test(text))return;
      event.preventDefault();
      inputWarning(field,'Запрос не изменён. '+(tooLong?'Максимум символов — '+field.maxLength+'.':'Введите запрос в одну строку.'));
      return;
    }
    const typing=event.inputType==='insertText';
    if(typing&&interrupted.has(field)){event.preventDefault();return;}
    if(!/^\d+$/.test(text)){
      if(typing)interrupted.add(field);
      event.preventDefault();
      field.dispatchEvent(rejected);
    }
  }
  for(const type of ['paste','drop','beforeinput'])root.addEventListener(type,guard,true);
  root.addEventListener('input',event=>{
    const field=event.target;
    if(field.id==='search')inputWarning(field,'');
    if(!integer(field))return;
    if(event!==rejected)interrupted.delete(field);
    const notice=event===rejected?'Ввод отменён. Нажмите Ctrl+A и введите число без разделителей.':'';
    field.setCustomValidity(notice);
    // Range errors have their own notice and allow genuinely blank ends.
    if(field.id==='from'||field.id==='to')return;
    inputWarning(field,notice||(drawNumber(field)===null?'Введите целое число от '+field.min+' до '+field.max+'.':''));
  },true);
}

const horizonBindings=new WeakMap();

// The toolbar survives render(). Apply valid edits while typing so blur
// never replaces the button under the pointer between mousedown and click.
export function bindHorizon(current,apply) {
  const field=$('horizon');
  const binding={current,edits:0};
  horizonBindings.set(field,binding);
  const update=()=>{
    binding.edits++;
    const value=drawNumber(field);
    if(value!==null&&value!==current())apply(value);
  };
  field.addEventListener('input',update);
  field.addEventListener('change',update);
}

// Invalid edits leave the last calculation visible. Even editing back to
// the original value while waiting for the archive requires a new click.
export function captureHorizon() {
  const field=$('horizon'), binding=horizonBindings.get(field);
  const value=drawNumber(field);
  if(value===null||binding?.current()!==value)return null;
  const edits=binding.edits;
  return ()=>$('horizon')===field&&binding.edits===edits&&
    drawNumber(field)===value&&binding.current()===value;
}

export function verifiedArchive(data,requestedAt,now,targetIsNext=true) {
  const checked=Date.parse(data.updatedAt);
  return data.verified===true&&checked>=requestedAt-1000&&checked<=now+1000&&now-checked<=60000&&
    (!targetIsNext||data.nextDrawAt===undefined||Date.parse(data.nextDrawAt)>now);
}

export function journalStatus(tested,horizon,late,missing) {
  if(tested===horizon)return 'Готово';
  const waiting=horizon-tested-late-missing;
  return [late&&'Исключено '+late,missing&&'Пропусков '+missing,waiting&&'Ожидание '+waiting].filter(Boolean).join(' · ');
}

export {journalStatus as kenoStatus};

export function startArchive(game,onSnapshot) {
  bindDrawInput(document);
  bindTicketInput();
  let draws=[], running=false, followup=false, latestCheck=null;
  const latest=()=>draws.at(-1);
  function syncSave(){
    // A partial number or date can have an empty value and never emit change.
    const valid=rangeMatchesSelection()&&captureHorizon()!==null;
    const button=$('save-prediction');
    if(button)button.hidden=!valid;
  }
  $('ranges').addEventListener('input',syncSave);
  $('horizon').addEventListener('input',syncSave);
  $('refresh').addEventListener('click',()=>void loadArchive(true));
  function archiveStatus() {
    $('archive-status').textContent=latestCheck?`Архив проверен ${formatClock(latestCheck)} МСК`:'Архив из установщика';
  }
  async function loadArchive(post=false,save=null,targetIsNext=true,horizonUnchanged=null) {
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
        }else if(changed||followup||button!==$('save-prediction')||!horizonUnchanged()||!rangeMatchesSelection()){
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
    if(!rangeMatchesSelection()){
      message('Проверьте границы периода и дождитесь пересчёта. Прогноз не сохранён.',true);
      return;
    }
    const horizonUnchanged=captureHorizon();
    if(!horizonUnchanged){
      const field=$('horizon');
      message('Укажите целое число тиражей от 1 до '+field.max+'. Прогноз не сохранён.',true);
      field.focus();
      return;
    }
    if(running){message('Идёт проверка архива. Дождитесь её завершения.',true);return;}
    return loadArchive(true,save,targetIsNext,horizonUnchanged);
  };
}

export function initRange(draws) {

  const d=$('period').value==='dates';
  for(const key of ['from','to']) {
    const field=$(key);
    field.setCustomValidity('');
    field.type=d?'date':'number';
    field.min=d?draws[0].date:draws[0].id;
    field.max=d?draws.at(-1).date:draws.at(-1).id;
    field.value=key==='from'?field.min:field.max;
  }
}
// Blank bounds are open. Browser validity distinguishes a blank from incomplete input.
export function drawRange(type,from,to) {
  if(type!=='ids'&&type!=='dates')return null;
  const dates=type==='dates';
  for(const field of [from,to]){
    const invalidId=!dates&&field.value!==''&&drawNumber(field)===null;
    if(!field.validity.valid||invalidId){
      const name=field===from?'С':'По';
      const hint=dates?`дату от ${pretty(field.min)} до ${pretty(field.max)}`:
        `целый номер тиража от ${field.min} до ${field.max}`;
      return {field,error:(field.validity.customError?field.validationMessage+' ':'')+`В поле «${name}» укажите ${hint}.`};
    }
  }
  const value=field=>field.value===''?null:dates?field.value:field.valueAsNumber;
  const low=value(from),high=value(to);
  if(low!==null&&high!==null&&low>high)
    return {field:to,error:dates?'Начальная дата не может быть позже конечной.':
      'Номер тиража в поле «С» не может превышать номер в поле «По».'};
  return {key:dates?'date':'id',low,high};
}

function currentRange() {
  const from=$('from'),to=$('to');
  const range=drawRange($('period').value,from,to);
  let notice=$('range-warning');
  if(range?.error&&!notice){
    notice=document.createElement('span');
    notice.id='range-warning';notice.className='notice';notice.setAttribute('role','alert');
    $('ranges').append(notice);
  }
  if(notice){
    notice.hidden=!range?.error;
    const text=range?.error||'';
    if(notice.textContent!==text)notice.textContent=text;
    for(const field of [from,to]){
      if(field===range?.field){
        field.setAttribute('aria-invalid','true');
        field.setAttribute('aria-describedby',notice.id);
      }else{
        field.removeAttribute('aria-invalid');
        field.removeAttribute('aria-describedby');
      }
    }
  }
  return range;
}

function rangeMatchesSelection() {
  const range=currentRange();
  return !range||(!range.error&&$('ranges').dataset.applied===JSON.stringify(range));
}

export function filterDraws(draws) {
  const type=$('period').value,range=currentRange();
  $('ranges').hidden=!range;
  if(!range)return type==='all'?draws:draws.slice(-Number(type));
  if(range.error)return [];
  $('ranges').dataset.applied=JSON.stringify(range);
  const {key,low,high}=range;
  return draws.filter(r=>(low===null||r[key]>=low)&&(high===null||r[key]<=high));
}

// A number input can silently turn pasted "1/2" into "12". Keep the raw
// draft, including invalid text, until the user corrects the entire value.
export function ticketQuantity(text,max){
  if(typeof text!=='string'||!/^\d+$/.test(text.trim()))return null;
  const value=Number(text);
  return Number.isSafeInteger(value)&&value>=1&&value<=max?value:null;
}
export function bindBudget(limits,render){
  const raw=new Map(Object.keys(limits).map(id=>[id,'1']));
  const read=id=>ticketQuantity(raw.get(id),limits[id]);
  function field(id){
    const invalid=read(id)===null;
    return `<input id="${id}" type="text" size="5" autocomplete="off" inputmode="numeric" data-max="${limits[id]}" value="${escapeHtml(raw.get(id))}" aria-invalid="${invalid}"${invalid?' aria-describedby="budget-error"':''}>`;
  }
  function update({target}){
    const {id,value}=target;
    if(!raw.has(id)||raw.get(id)===value)return;
    raw.set(id,value);
    const focused=document.activeElement===target,start=target.selectionStart,end=target.selectionEnd;
    render();
    const next=$(id);
    if(focused&&next){
      next.focus({preventScroll:true});
      next.setSelectionRange(start,end);
    }
  }
  document.addEventListener('input',update);
  document.addEventListener('change',update);
  return {read,field,get warning(){
    const errors=[];
    for(const id of raw.keys()){
      if(read(id)===null)errors.push((id==='ticket-count'?'Билетов':'Тиражей')+' от 1 до '+n(limits[id]));
    }
    return errors.length?'<p id="budget-error" class="notice" role="status">Введите целое число. '+errors.join('. ')+'.</p>':'';
  }};
}

// An invalid cell remains a string. Ticket validators require integers, so
// neither a shortened value nor a number in a different format can pass.
export function ticketCell(text){
  return text===''?null:/^\d{1,2}$/.test(text)?Number(text):text;
}

// Single-line text controls discard line breaks during paste. Keep a visible
// separator so two rows of a copied table can never become one ticket number.
export function ticketPaste(text){
  return text.replace(/\r\n?|\n/g,' ');
}
function bindTicketInput(){
  document.addEventListener('paste',event=>{
    const field=event.target;
    if(!field.matches('input[data-max],input[data-cell],input[data-round],#ticket-number,#digits,#ticket-line'))return;
    const text=event.clipboardData?.getData('text/plain');
    if(!text||!/[\r\n]/.test(text))return;
    event.preventDefault();
    field.setRangeText(ticketPaste(text),field.selectionStart,field.selectionEnd,'end');
    field.dispatchEvent(new Event('input',{bubbles:true}));
  });
  // Leaving a cell automatically after digit two used to overwrite the next
  // number when a third digit was typed. Move only on explicit navigation.
  document.addEventListener('keydown',event=>{
    const cell=event.target.dataset?.cell;
    if(cell===undefined||event.key!=='Enter'||event.isComposing)return;
    event.preventDefault();
    const next=document.querySelector('input[data-cell="'+(+cell+1)+'"]');
    if(next){next.focus();next.select();}
  });
}
