import { bonusPercent } from './stoloto-bonus-log.mjs';

// Ручная модель классического поля. Никаких сведений о закрытых клетках с сайта.
export const CLOSED = -1, FLAG = -2;
const integer = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const invalid = message => ({status:'invalid', message});
const limit = () => ({status:'limit',message:'Слишком много связанных клеток для точного перебора. Перенесите ещё открытые подсказки. Расчёт остановлен, выводов о клетках нет.'});
const empty = n => Array(n).fill(0n);

function validBoard(b) {
  return b && integer(b.rows,1,20) && integer(b.cols,1,20) && integer(b.total,0,b.rows*b.cols)
    && Array.isArray(b.cells) && b.cells.length===b.rows*b.cols && [...b.cells].every(v=>integer(v,FLAG,8));
}

export function countRisk(covered, remaining, steps=1) {
  if (!integer(covered,1,1000) || !integer(remaining,0,covered) || !integer(steps,1,covered))
    return invalid('Укажите от 1 до 1 000 закрытых клеток. Число мин и число ходов не могут превышать число клеток. Нужен хотя бы один ход.');
  // Both counts fit in a finite Number up to C(1000,500). Only the numerical
  // model uses their quotient. Labels use the original integers.
  const safe=covered-remaining;
  const ways=binomials(covered,steps).at(-1);
  const safeWays=steps>safe?0n:binomials(safe,steps).at(-1);
  return {status:'ok',risk:remaining/covered,allSafe:Number(safeWays)/Number(ways),
    riskText:bonusPercent(remaining,covered),survivalText:bonusPercent(safeWays,ways)};
}

function neighbours(i,rows,cols) {
  const r=Math.floor(i/cols), c=i%cols, ids=[];
  for(let y=Math.max(0,r-1);y<=Math.min(rows-1,r+1);y++)
    for(let x=Math.max(0,c-1);x<=Math.min(cols-1,c+1);x++)
      if(y!==r || x!==c) ids.push(y*cols+x);
  return ids;
}

// Соседние подсказки связаны, если у них есть общая неизвестная клетка.
function components(rules) {
  const byCell=new Map(), groups=[], seen=new Set();
  for(const rule of rules)for(const i of rule.ids) {
    if(!byCell.has(i))byCell.set(i,[]);
    byCell.get(i).push(rule);
  }
  for(const start of byCell.keys()) {
    if(seen.has(start))continue;
    const ids=[start], constraints=new Set();
    seen.add(start);
    for(const i of ids)for(const rule of byCell.get(i)) {
      if(constraints.has(rule))continue;
      constraints.add(rule);
      for(const j of rule.ids)if(!seen.has(j)){seen.add(j);ids.push(j);}
    }
    ids.sort((a,b)=>byCell.get(b).length-byCell.get(a).length);
    groups.push({ids,rules:[...constraints]});
  }
  return groups;
}

// Количество совместимых расстановок по числу мин внутри компонента.
// Общий лимит операций на доску ограничивает также заведомо трудные случаи.
function enumerate({ids,rules},budget,minimum,maximum) {
  const n=ids.length;
  if(n>32)return null;
  const touched=new Map(ids.map(i=>[i,[]]));
  const active=rules.map(({ids,need})=>({need,left:ids.length}));
  rules.forEach((rule,k)=>rule.ids.forEach(i=>touched.get(i).push(active[k])));
  const links=ids.map(i=>touched.get(i)),ways=empty(n+1), hits=ids.map(()=>empty(n+1)), picked=[];
  function visit(depth,mines) {
    if(--budget.left<0)return false;
    if(mines>maximum || mines+n-depth<minimum)return true;
    if(depth===n) {
      ways[mines]++;
      for(const k of picked)hits[k][mines]++;
      return true;
    }
    for(const value of [0,1]) {
      let possible=true;
      for(const r of links[depth]) {
        r.need-=value;r.left--;
        if(r.need<0||r.need>r.left)possible=false;
      }
      if(possible) {
        if(value)picked.push(depth);
        if(!visit(depth+1,mines+value))return false;
        if(value)picked.pop();
      }
      for(const r of links[depth]){r.need+=value;r.left++;}
    }
    return true;
  }
  return visit(0,0)?{ids,ways,hits}:null;
}

function product(a,b) {
  const out=empty(a.length+b.length-1);
  for(let i=0;i<a.length;i++)if(a[i])
    for(let j=0;j<b.length;j++)if(b[j])out[i+j]+=a[i]*b[j];
  return out;
}
function binomials(n,last=n) {
  const out=[1n];
  for(let k=1;k<=last;k++)out.push(out[k-1]*BigInt(n-k+1)/BigInt(k));
  return out;
}
function joint(a,b,m) {
  let count=0n;
  for(let k=0;k<a.length && k<=m;k++)count+=a[k]*(b[m-k]??0n);
  return count;
}

export function analyzeBoard(board) {
  if(!validBoard(board))return invalid('Проверьте размер поля, число мин и значения клеток.');
  const {rows,cols,total,cells}=board;
  const coords=i=>'строка '+(1+Math.floor(i/cols))+', столбец '+(1+i%cols);
  const flags=cells.filter(v=>v===FLAG).length, remaining=total-flags;
  const closed=cells.flatMap((v,i)=>v===CLOSED?[i]:[]);
  if(remaining<0)return invalid('Отмечено больше мин, чем указано для всего поля.');
  if(remaining>closed.length)return invalid('Закрытых клеток меньше, чем оставшихся мин. Проверьте числа и отметки.');
  const hints=cells.flatMap((v,i)=>v<0?[]:[{i,value:v,near:neighbours(i,rows,cols)}]);
  const fixed=new Map();
  let rules,unknown,left;
  for(;;) {
    unknown=closed.filter(i=>!fixed.has(i));
    left=remaining-[...fixed.values()].reduce((s,v)=>s+v,0);
    if(left<0 || left>unknown.length)return invalid('Подсказки не согласуются с общим числом мин.');
    const before=fixed.size;
    if(left===0 || left===unknown.length)for(const i of unknown)fixed.set(i,Number(left>0));
    rules=[];
    for(const h of hints) {
      const ids=h.near.filter(i=>cells[i]===CLOSED&&!fixed.has(i));
      const need=h.value-h.near.reduce((s,i)=>s+(cells[i]===FLAG?1:(fixed.get(i)??0)),0);
      if(need<0 || need>ids.length)return invalid('Проверьте подсказку '+h.value+' и её соседей ('+coords(h.i)+').');
      if(need===0 || need===ids.length)for(const i of ids)fixed.set(i,Number(need>0));
      else rules.push({ids,need});
    }
    if(before===fixed.size)break;
  }

  const budget={left:150000}, groups=[],free=new Set(unknown);
  for(const part of components(rules)) {
    const group=enumerate(part,budget,left-unknown.length+part.ids.length,left);
    if(!group)return limit();
    if(!group.ways.some(Boolean))return invalid('Нет расстановки, совместимой с подсказками и отметками.');
    for(const i of group.ids)free.delete(i);
    groups.push(group);
  }
  // Сводим компоненты и клетки вдали от цифр при едином числе мин.
  const prefix=[[1n]],suffix=[];
  for(const group of groups)prefix.push(product(prefix.at(-1),group.ways));
  suffix[groups.length]=binomials(free.size);
  for(let i=groups.length-1;i>=0;i--)suffix[i]=product(groups[i].ways,suffix[i+1]);
  const ways=suffix[0][left]??0n;
  if(!ways)return invalid('Невозможно одновременно выполнить все подсказки при таком числе мин.');
  const probabilities=Array(cells.length).fill(null),riskLabels=Array(cells.length).fill(null),safe=[],danger=[];
  function assign(i,n) {
    probabilities[i]=Number(n)/Number(ways);
    if(n===0n)safe.push(i);
    else if(n===ways)danger.push(i);
    else riskLabels[i]={short:bonusPercent(n,ways,0,'%'),detail:bonusPercent(n,ways)};
  }
  for(const [i,v] of fixed)assign(i,v?ways:0n);
  if(free.size) {
    const n=joint(prefix.at(-1),binomials(free.size-1),left-1);
    for(const i of free)assign(i,n);
  }
  groups.forEach((g,k)=>{
    const others=product(prefix[k],suffix[k+1]);
    g.ids.forEach((i,j)=>assign(i,joint(g.hits[j],others,left)));
  });
  safe.sort((a,b)=>a-b);danger.sort((a,b)=>a-b);
  return {status:'ok',probabilities,riskLabels,safe,danger,flags,remaining,covered:closed.length,ways:String(ways)};
}

const field=(rows,cols,total)=>({rows,cols,total,cells:Array(rows*cols).fill(CLOSED)});
const blindFields=['covered','remaining','steps'];
// Legacy drafts have numeric values. Keep incomplete edits as text so the
// same validation runs after restart instead of using the previous prefix.
export function blindDraft(saved){
  if(saved && blindFields.every(k=>typeof saved[k]==='string') ||
     saved && countRisk(saved.covered,saved.remaining,saved.steps).status==='ok' && saved.steps!==undefined)
    return Object.fromEntries(blindFields.map(k=>[k,saved[k]]));
  return {covered:25,remaining:3,steps:1};
}
const inputNumber=el=>/^\d+$/.test(el.value)?Number(el.value):NaN;

export function mount(root,api) {
  const draft=api.load();
  let board=validBoard(draft?.board)?draft.board:field(5,5,3);
  let brush=integer(draft?.brush,FLAG,8)?draft.brush:0;
  const blind=blindDraft(draft?.blind);
  let classic=draft?.mode!=='blind';
  const history=[];
  root.innerHTML=`<style>
  .mine-wrap{min-width:0}
  .mine-wrap .grid>*{min-width:0}
  .mine-wrap h2{margin:0 0 12px}
  .mine-switch{margin-bottom:16px}
  .mine-switch button[aria-pressed="true"],.mine-tools button[aria-pressed="true"]{background:var(--accent);color:var(--on-accent);border-color:var(--accent)}
  .mine-settings{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px}
  .mine-settings label{flex:1 1 74px;min-width:0;display:grid;gap:5px;color:var(--muted);font-size:13px}
  .mine-settings input{width:100%;box-sizing:border-box;min-width:0}
  .mine-tools{display:flex;gap:5px;flex-wrap:wrap;margin:10px 0 14px}
  .mine-tools button{padding:6px 10px;min-width:35px;min-height:36px}
  .mine-frame{overflow:auto;max-width:100%;padding:4px;margin-bottom:10px}
  .mine-board{display:grid;gap:4px;margin:0 auto;width:max-content}
  .mine-board button.mine-square{width:clamp(43px,5vw,53px);height:clamp(43px,5vw,53px);min-height:0;min-width:0;padding:0;font-weight:600;line-height:1.1;font-size:13px;font-variant-numeric:tabular-nums;border:1px solid var(--line);border-radius:9px;background:var(--soft);color:var(--ink);display:flex;justify-content:center;align-items:center;white-space:nowrap}
  .mine-board button.mine-square:hover{border-color:var(--accent)}
  .mine-board button.mine-square:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
  .mine-board .mine-square[data-type=clue]{font-size:18px;background:var(--panel);color:var(--ink);border-style:dashed}
  .mine-board .mine-square[data-type=safe]{color:var(--good);border-color:var(--good)}
  .mine-board .mine-square[data-type=mine]{color:var(--bad);border-color:var(--bad)}
  .mine-board .mine-square[data-type=flag]{font-size:18px;background:var(--ink);color:var(--panel)}
  .mine-results{display:grid;gap:12px}
  .mine-results>div{padding:12px;border-radius:12px;background:var(--soft)}
  .mine-results strong{display:block;font-size:22px;line-height:1.3}
  .mine-safe{color:var(--good)}
  .mine-danger{color:var(--bad)}
  .mine-help{margin-top:12px;font-size:14px;line-height:1.5}
  .mine-help summary{cursor:pointer;font-weight:600}
  .mine-wrap [hidden]{display:none!important}
  .mine-wrap p{line-height:1.45}
  .mine-wrap .mine-settings+p,.mine-wrap .mine-results+p{margin-top:10px}
  .mine-wrap .warn{overflow-wrap:anywhere}
  </style>
  <div class="mine-wrap">
    <div class="row mine-switch" role="group" aria-label="Способ расчёта">
      <button id="mine-classic">Поле с цифрами</button><button id="mine-blind">Без подсказок</button>
    </div>
    <div id="mine-map" class="grid">
      <section class="panel">
        <h2>Моё поле</h2>
        <form class="mine-settings" id="mine-config" novalidate>
          <label>Строки<input id="mine-rows" type="text" inputmode="numeric"></label>
          <label>Столбцы<input id="mine-cols" type="text" inputmode="numeric"></label>
          <label>Всего мин<input id="mine-total" type="text" inputmode="numeric"></label>
          <button id="mine-apply" class="primary" type="submit">Применить</button>
        </form>
        <p class="sub" id="mine-size-info">Начальные параметры даны для примера. Задайте поле до 20 × 20. Изменение размера очистит поле, отмена вернёт его.</p>
        <p id="mine-input-error" class="warn" role="alert" hidden></p>
        <p class="sub">Выберите знак и перенесите его на поле. Ноль означает открытую клетку без мин вокруг. Отмечайте только известные мины.</p>
        <div class="mine-tools" aria-label="Знак для ввода" role="group" id="mine-tools"></div>
        <div class="mine-frame" role="region" aria-label="Поле, доступна прокрутка"><div id="mine-board" class="mine-board"></div></div>
        <div class="row"><button id="mine-undo">Отменить</button><button id="mine-reset">Очистить поле</button><span id="mine-size" class="muted"></span></div>
      </section>
      <aside class="panel">
        <h2>Риск по клеткам</h2>
        <p role="status" id="mine-status"></p>
        <div id="mine-values" class="mine-results">
          <div>Точно без мин<strong id="mine-safe" class="mine-safe"></strong></div>
          <div>Точно с миной<strong id="mine-danger" class="mine-danger"></strong></div>
          <div>Мин среди закрытых<strong id="mine-left"></strong></div>
        </div>
        <p class="sub">Проценты в клетках показывают риск мины. Только 0% и 100% означают однозначный вывод. «М» обозначает вашу отметку.</p>
        <p class="notice">Классическая модель предполагает, что открытая цифра равна числу мин в соседних клетках, включая диагонали. Проверьте правила своего режима.</p>
        <details class="mine-help"><summary>Как считаем и вводим данные</summary>
          <p>Для оценки считаем все допустимые расстановки равновероятными. Учитываем общее число мин и считаем ваши отметки достоверными. Ошибка в исходных данных может изменить все выводы.</p>
          <p>Если после простых выводов связаны более 32 неизвестных клеток или перебор превысит 150 000 шагов, расчёт остановится. Примерные проценты в этом случае не показываем.</p>
          <p>Стрелки перемещают фокус. Введите цифру от 0 до 8, «М» для мины или Delete для закрытой клетки. Любое изменение можно отменить в пределах текущего сеанса и последних 100 шагов.</p>
        </details>
      </aside>
    </div>
    <div class="grid" id="mine-plain" hidden>
      <section class="panel"><h2>Закрытые клетки</h2>
        <p class="sub">Начальные значения даны для примера. Укажите от 1 до 1 000 закрытых клеток. Исключите уже известные мины из обоих чисел.</p>
        <div class="mine-settings">
          <label>Закрыто<input id="mine-covered" type="text" inputmode="numeric"></label>
          <label>Осталось мин<input id="mine-remaining" type="text" inputmode="numeric"></label>
          <label>Ходов подряд<input id="mine-steps" type="text" inputmode="numeric"></label>
        </div>
        <p class="sub">Модель для случайного выбора разных клеток без дополнительных подсказок. Расчёт не определяет, где именно спрятаны мины.</p>
      </section>
      <aside class="panel" aria-live="polite"><h2>Риск и серия</h2>
        <p id="mine-blind-error" class="warn" hidden></p>
        <div id="mine-blind-result" class="mine-results">
          <div>Мина на следующем ходу<strong id="mine-risk"></strong></div>
          <div>Вся серия без мин<strong id="mine-survival"></strong></div>
        </div>
      </aside>
    </div>
  </div>`;
  const $=id=>root.querySelector('#mine-'+id);
  const save=()=>api.save({board,brush,blind,mode:classic?'classic':'blind'});
  function choose(value){
    brush=value;
    for(const el of $('tools').children)el.setAttribute('aria-pressed',String(+el.dataset.mineValue===value));
  }
  for(const value of [CLOSED,FLAG,0,1,2,3,4,5,6,7,8]) {
    const button=document.createElement('button');
    button.dataset.mineValue=value;
    button.textContent=value===CLOSED?'Закрыто':value===FLAG?'Мина':value;
    button.onclick=()=>{choose(value);save();};
    $('tools').append(button);
  }
  choose(brush);
  function settings(){
    for(const key of ['rows','cols','total'])$(key).value=board[key];
    $('input-error').hidden=true;
  }
  function render(){
    const out=analyzeBoard(board), ok=out.status==='ok';
    const {rows,cols,cells,total}=board;
    $('size').textContent=rows+' × '+cols+' · мин '+total;
    $('undo').disabled=!history.length;
    $('reset').disabled=cells.every(v=>v===CLOSED);
    $('status').dataset.status=out.status;
    $('status').className=ok?'sub':'warn';
    $('status').textContent=ok?(!out.covered?'Закрытых клеток не осталось.':
      out.safe.length+out.danger.length?'Есть однозначные выводы при указанных условиях.':'Нет однозначных выводов. Указан расчётный риск.') :out.message;
    $('values').hidden=!ok;
    $('safe').textContent=ok?out.safe.length:'';
    $('danger').textContent=ok?out.danger.length:'';
    $('left').textContent=ok?out.remaining+' из '+out.covered:'';
    const grid=$('board');
    grid.style.gridTemplateColumns='repeat('+cols+', max-content)';
    if(grid.children.length!==cells.length) {
      grid.replaceChildren();
      for(let i=0;i<cells.length;i++){
        const el=document.createElement('button');
        el.className='mine-square';el.dataset.mineCell=i;el.tabIndex=i===0?0:-1;
        grid.append(el);
      }
    }
    cells.forEach((value,i)=>{
      const btn=grid.children[i];
      let label,type,caption;
      if(value>=0){type='clue';label=String(value);caption='открыто, '+label;}
      else if(value===FLAG){type='flag';label='М';caption='отмеченная мина';}
      else if(!ok){type='closed';label='?';caption='закрыто';}
      else if(out.safe.includes(i)){type='safe';label='0%';caption='по модели без мины';}
      else if(out.danger.includes(i)){type='mine';label='100%';caption='по модели мина';}
      else {
        type='risk';
        label=out.riskLabels[i].short;
        caption='риск мины '+out.riskLabels[i].detail;
      }
      btn.dataset.type=type;
      btn.textContent=label;
      btn.title='Строка '+(1+Math.floor(i/cols))+', столбец '+(1+i%cols)+', '+caption;
      btn.setAttribute('aria-label',btn.title);
    });
  }
  function change(next){
    history.push(board);
    if(history.length>100)history.shift();
    board=next;render();save();
  }
  function mark(i,value) {
    if(board.cells[i]===value)return;
    const cells=board.cells.slice();cells[i]=value;
    change({...board,cells});
  }
  $('board').onfocusin=e=>{
    if(!e.target.matches('[data-mine-cell]'))return;
    const current=$('board').querySelector('[tabindex="0"]');
    if(current)current.tabIndex=-1;
    e.target.tabIndex=0;
  };
  $('board').onclick=e=>{
    const el=e.target.closest('[data-mine-cell]');
    if(el)mark(+el.dataset.mineCell,brush);
  };
  $('board').onkeydown=e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||!e.target.matches('[data-mine-cell]'))return;
    const i=+e.target.dataset.mineCell,cols=board.cols;
    if(/^[0-8]$/.test(e.key))mark(i,Number(e.key));
    else if(/^[мm]$/iu.test(e.key))mark(i,FLAG);
    else if(['Delete','Backspace'].includes(e.key))mark(i,CLOSED);
    else {
      const offset={ArrowLeft:i%cols?-1:0,ArrowRight:i%cols===cols-1?0:1,ArrowUp:-cols,ArrowDown:cols}[e.key];
      if(!Number.isInteger(offset))return;
      $('board').children[i+offset]?.focus();
    }
    e.preventDefault();
  };
  $('config').onsubmit=e=>{
    e.preventDefault();
    const [rows,cols,total]=['rows','cols','total'].map(k=>inputNumber($(k)));
    if(!integer(rows,1,20)||!integer(cols,1,20)||!integer(total,0,rows*cols)){
      $('input-error').hidden=false;
      $('input-error').textContent='Для каждой стороны укажите от 1 до 20 клеток. Число мин не должно превышать размер поля. Изменения не применены.';
      return;
    }
    if(rows!==board.rows||cols!==board.cols)change(field(rows,cols,total));
    else if(total!==board.total)change({...board,total});
    settings();
  };
  $('undo').onclick=()=>{
    if(history.length){board=history.pop();settings();render();save();}
  };
  $('reset').onclick=()=>{change(field(board.rows,board.cols,board.total));settings();};
  function counts(){
    const [covered,remaining,steps]=blindFields.map(k=>inputNumber($(k)));
    const result=countRisk(covered,remaining,steps),ok=result.status==='ok';
    $('blind-error').hidden=ok;
    $('blind-error').textContent=result.message||'';
    $('blind-result').hidden=!ok;
    $('blind-result').dataset.status=result.status;
    $('risk').textContent=ok?result.riskText:'';
    $('survival').textContent=ok?result.survivalText:'';
    if(ok)Object.assign(blind,{covered,remaining,steps});
    else for(const k of blindFields)blind[k]=$(k).value;
  }
  for(const k of blindFields){
    $(k).value=blind[k];$(k).oninput=()=>{counts();save();};
  }
  function show(isClassic){
    classic=isClassic;
    $('map').hidden=!classic;$('plain').hidden=classic;
    $('classic').setAttribute('aria-pressed',String(classic));
    $('blind').setAttribute('aria-pressed',String(!classic));
  }
  $('classic').onclick=()=>{show(true);save();};
  $('blind').onclick=()=>{show(false);save();};
  settings();render();counts();show(classic);
}
