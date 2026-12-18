const positions = ['Сверху слева', 'Сверху справа', 'Снизу слева', 'Снизу справа'];
const money = n => n.toLocaleString('ru-RU') + ' ₽';

export function checkBlock(game, values) {
  if (game.key !== 'newyear' || !Array.isArray(values) || values.length !== positions.length) {
    return {status:'invalid', message:'Нужны четыре билета из одного блока «С Новым Годом!».'};
  }
  const limits = new Map(game.prizes.map(({amount,count}) => [amount,count]));
  let paid = 0, filled = 0;
  for (const value of values) {
    if (value == null || value === '') continue;
    if (value !== 0) {
      if (!Number.isSafeInteger(value) || !(limits.get(value) > 0)) {
        return {status:'invalid', message:'Такого набора выплат нет в таблице выпуска. Сверьте блок у оператора.'};
      }
      limits.set(value, limits.get(value)-1);
      paid += value;
    }
    filled++;
  }
  if (filled < values.length) return {status:'incomplete', message:`Заполнено полей — ${filled} из 4.`};
  if (!paid) {
    return {status:'invalid', message:'По условиям выпуска в каждом блоке есть выигрыш. Сверьте все четыре поля у оператора.'};
  }
  return {status:'ready', paid, net:paid-values.length*game.price};
}

export function mountBlock(root, game, journal) {
  root.querySelector('#newyear-block')?.remove();
  if (game.key !== 'newyear') return;
  const panel = document.createElement('details');
  panel.id = 'newyear-block';
  panel.innerHTML = `
    <summary>Проверить блок из 4 билетов</summary>
    <p>Блок стоит ${money(4*game.price)}. Выберите результат для каждого поля. Если уже внесли билеты по одному, повторно добавлять блок не нужно.</p>
    <div class="ny-body">
      <div class="ny-fields">
        ${positions.map((label,i)=>`<label>${label}<select data-block-field="${i}"></select></label>`).join('')}
      </div>
      <div class="ny-summary">
        <div id="block-result" role="status" aria-live="polite">
          <div class="ny-totals" hidden>
            <div>Выплата за блок <b id="block-paid"></b></div>
            <div>Итог с учётом цены <b id="block-net"></b></div>
          </div>
          <p id="block-message"></p>
        </div>
        <div class="ny-actions">
          <button type="button" id="block-add" disabled>Добавить 4 билета в журнал</button>
          <button type="button" id="block-reset" disabled>Очистить</button>
        </div>
      </div>
    </div>`;
  root.append(panel);
  const fields = [...panel.querySelectorAll('select')];
  const find = id => panel.querySelector('#block-'+id);
  const add = find('add'), reset = find('reset'), result = find('result'), message = find('message');
  const amounts = game.prizes.map(p => p.amount).sort((a,b) => a-b);
  let saved = false;
  function values() {
    return fields.map(field => field.value === '' ? null : Number(field.value));
  }
  function render() {
    const input = values(), state = checkBlock(game,input);
    const ready = state.status === 'ready';
    result.dataset.status = saved ? 'saved' : state.status;
    result.querySelector('.ny-totals').hidden = !ready;
    find('paid').textContent = ready ? money(state.paid) : '';
    find('net').textContent = ready ? (state.net>0?'+':'')+money(state.net) : '';
    find('net').dataset.sign = ready ? Math.sign(state.net) : '';
    message.textContent = saved ? 'Четыре билета добавлены в журнал.' : state.message || 'Каждый билет будет записан отдельно.';
    add.disabled = !ready || saved;
    reset.disabled = input.every(v => v === null);
    reset.textContent = saved ? 'Новый блок' : 'Очистить';
    for (const field of fields) field.disabled = saved;
  }
  for (const field of fields) {
    field.add(new Option('Результат',''));
    field.add(new Option('Без приза · 0 ₽','0'));
    for (const n of amounts) field.add(new Option(money(n),String(n)));
    field.addEventListener('change',render);
  }
  add.addEventListener('click',() => {
    if (saved || add.disabled) return;
    add.disabled = true;
    saved = journal.recordBlock(values());
    render();
    if (!saved) message.textContent = 'Блок не сохранён. Проверьте сообщение в журнале.';
  });
  reset.addEventListener('click',() => {
    for (const field of fields) field.value = '';
    saved = false;
    render();
    fields[0].focus();
  });
  render();
}
