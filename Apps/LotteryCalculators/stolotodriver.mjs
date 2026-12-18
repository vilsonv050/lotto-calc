import { startLoto } from './stoloto-loto-ui.mjs';
import { outcome } from './stoloto-loto-math.mjs';
import { n, countText, table } from './stoloto-common.mjs';

// Для двух непересекающихся полей первые закрытия не могут совпасть по ходу.
export function fieldSpeed(draws,ticket){
  const fields=[0,1].map(()=>({closed:0,first:0,sum:0,earliest:null}));
  let neither=0;
  for(const draw of draws){
    const {fieldMoves,fieldMove}=outcome(draw,ticket);
    if(fieldMove===null)neither++;
    fieldMoves.forEach((move,i)=>{
      if(move===null)return;
      const field=fields[i];
      field.closed++;
      if(move===fieldMove)field.first++;
      field.sum+=move;
      field.earliest=Math.min(move,field.earliest??move);
    });
  }
  return {fields,neither};
}

function ticketAnalysis(draws,ticket){
  const {fields,neither}=fieldSpeed(draws,ticket);
  const rows=fields.map((f,i)=>`<tr><td>${i?'Нижнее':'Верхнее'}</td><td>${n(f.closed)}</td><td>${n(f.first)}</td>
    <td>${n(f.closed?f.sum/f.closed:null)}</td><td>${n(f.earliest)}</td></tr>`).join('');
  return `<section class="panel" id="field-speed">
    <div class="head"><h2>Как закрывались поля моего билета</h2><span class="tag">Первая строка · ${ticket.slice(0,5).join(' · ')}</span></div>
    ${table(['Поле','Закрылось','Было первым','Средний ход','Самый ранний ход'],rows)}
    <p class="sub">Без закрытых полей — ${countText(neither)} из ${n(draws.length)}. Средний ход учитывает только полные закрытия каждого поля. Сравниваем два поля одного билета, без учёта других участников.</p>
  </section>`;
}

if(typeof document!=='undefined'){
  startLoto({game:'stolotodriver',kind:'home',storageKey:'driver',code:'draiver-udachi',name:'Драйвер удачи',ticketAnalysis});
}
