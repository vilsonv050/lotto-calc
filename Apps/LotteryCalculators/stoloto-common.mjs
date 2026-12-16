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
  function read(key) {
    try { const a=JSON.parse(localStorage.getItem(storagePrefix+key)||'[]');return Array.isArray(a)?a:[]; }
    catch { return []; }
  }
  function persist(key,rows) {
    try { localStorage.setItem(storagePrefix+key,JSON.stringify(rows));return true; }
    catch { message('Нет доступа к локальному хранилищу. Изменения не сохранены.',true);return false; }
  }
  return {read,persist};
}

export function startArchive(game,onSnapshot) {
  let draws=[], running=false, followup=false, latestCheck=null;
  const latest=()=>draws.at(-1);
  $('refresh').addEventListener('click',()=>void loadArchive(true));
  function archiveStatus() {
    $('archive-status').textContent=latestCheck?`Архив проверен ${formatClock(latestCheck)} МСК`:'Архив из установщика';
  }
  async function loadArchive(post=false) {
    if(running){followup=true;return;}
    running=true;$('refresh').disabled=true;
    const status=$('archive-status');
    status.textContent=post?'Сверяю с сайтом…':'Читаю архив…';
    status.dataset.state='loading';
    try {
      const response=await fetch(`/api/${post?'refresh':'archive'}?game=${game}`,
        post?{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}:{cache:'no-store'});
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
      onSnapshot(draws,latestCheck,changed||!$('content').childElementCount||status.dataset.failed==='true');
      delete status.dataset.failed;
      archiveStatus();setWarning(data.warning||'');
      if(post)message(data.added?`Загружено ${countText(data.added)}.`:'');
      status.dataset.state='ready';
    }catch(error){
      status.textContent=draws.length?'Показан сохранённый архив':'Не удалось прочитать архив';
      status.dataset.state='error';status.dataset.failed='true';setWarning(error.message);
      if(!draws.length)onSnapshot([],null,true);
    }finally{
      running=false;$('refresh').disabled=false;
      if(followup){followup=false;void loadArchive();}
    }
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
