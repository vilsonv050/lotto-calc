// Анализ одного снимка поля. Расчёт не меняет исходную раскладку и не добавляет символы.
const directions = {left:'← Влево', right:'→ Вправо', up:'↑ Вверх', down:'↓ Вниз'};
const range = (n, fn) => Array.from({length:n}, (_, i) => fn(i));
const blank = n => range(n, () => Array(n).fill(0));
const defaultLevels = () => range(8, i => String(i + 1));
const initial = () => ({levels:defaultLevels(), board:blank(4)});

export function parseLevels(text) {
  const levels = text.split(/[,\n]/).map(v => v.trim());
  if (levels.length < 2 || levels.length > 16 || levels.some(v => !v || v.length > 24)) {
    throw new RangeError('Укажите от 2 до 16 названий без пустых мест, каждое до 24 знаков.');
  }
  if (new Set(levels.map(v => v.normalize().toLowerCase())).size !== levels.length) {
    throw new RangeError('У каждого уровня должно быть своё название.');
  }
  return levels;
}

function validate(board, max) {
  if (!Number.isInteger(max) || max < 2 || max > 16 ||
      !Array.isArray(board) || board.length < 2 || board.length > 6) {
    throw new RangeError('Нужны квадратное поле от 2 × 2 до 6 × 6 и от 2 до 16 уровней.');
  }
  for (const row of board) {
    if (!Array.isArray(row) || row.length !== board.length) throw new RangeError('Проверьте форму поля.');
    for (const v of row) {
      if (!Number.isInteger(v) || v < 0 || v > max) throw new RangeError('На поле есть уровень вне списка.');
    }
  }
}

export function restoreDraft(value) {
  if (value == null) return initial();
  if (!Array.isArray(value.levels) || value.levels.length > 16 ||
      value.levels.some(v => typeof v !== 'string' || v.length > 24 || /[,\r\n]/.test(v))) {
    throw new RangeError('Не удалось прочитать список символов.');
  }
  const levels = parseLevels(value.levels.join(','));
  validate(value.board, levels.length);
  return {levels, board:value.board.map(row => row.slice())};
}

// Идём от края сдвига. Каждый исходный символ участвует максимум в одной паре.
export function preview(board, max, dir) {
  validate(board, max);
  if (!Object.hasOwn(directions, dir)) throw new RangeError('Неизвестное направление.');
  const n = board.length, result = blank(n), merges = [];
  const reverse = dir === 'right' || dir === 'down';
  const horizontal = dir === 'left' || dir === 'right';
  for (let lane = 0; lane < n; lane++) {
    const position = i => {
      const offset = reverse ? n - 1 - i : i;
      return horizontal ? lane * n + offset : offset * n + lane;
    };
    const items = range(n, position).map(index => ({
      index, level:board[Math.floor(index / n)][index % n]
    })).filter(item => item.level);
    let write = 0;
    for (let read = 0; read < items.length; read++) {
      const to = position(write++), item = items[read];
      let level = item.level;
      if (level < max && items[read + 1]?.level === level) {
        level++;
        merges.push({from:[item.index, items[++read].index], to, level});
      }
      result[Math.floor(to / n)][to % n] = level;
    }
  }
  let adjacent = 0, empty = 0, moved = false;
  result.forEach((row, r) => row.forEach((v, c) => {
    if (v !== board[r][c]) moved = true;
    if (!v) empty++;
    if (v && v < max) {
      if (row[c+1] === v) adjacent++;
      if (result[r+1]?.[c] === v) adjacent++;
    }
  }));
  const created = Math.max(0, ...merges.map(pair => pair.level));
  return {dir, board:result, moved, merges, created, adjacent, empty};
}

export function analyze(board, max) {
  const options = Object.keys(directions).map(dir => preview(board, max, dir));
  const rank = (a, b) => b.merges.length - a.merges.length ||
    b.created - a.created || b.adjacent - a.adjacent;
  const moves = options.filter(o => o.moved).sort(rank);
  const best = moves.filter(o => rank(o, moves[0]) === 0).map(o => o.dir);
  return {options, best};
}

const styles = `<style>
.barrel-page .barrel-bar {justify-content:space-between;margin-bottom:10px}
.barrel-page > .notice {margin-top:16px}
.barrel-page > .notice p {margin:6px 0 0}
.barrel-page .barrel-bar h2 {margin:0}
.barrel-page .barrel-tools {margin:12px 0;align-items:center}
.barrel-page .barrel-tools select {width:auto;max-width:100%}
.barrel-page .barrel-settings {margin:12px 0}
.barrel-settings summary {cursor:pointer;font-weight:600}
.barrel-settings textarea {display:block;box-sizing:border-box;width:100%;margin:10px 0;padding:10px;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:9px;font:inherit;resize:vertical}
.barrel-page .barrel-legend {display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}
.barrel-page .barrel-legend button {padding:7px 10px;min-width:38px;min-height:38px;max-width:100%;overflow-wrap:anywhere}
.barrel-page .barrel-legend [aria-pressed=true] {background:var(--accent);color:var(--on-accent);border-color:var(--accent)}
.barrel-page .barrel-board {display:grid;grid-template-columns:repeat(var(--barrel-n), minmax(0,1fr));gap:5px;max-width:360px;margin:16px auto}
.barrel-board .barrel-cell {display:grid;place-items:center;min-width:0;min-height:0;width:100%;aspect-ratio:1;padding:0;margin:0;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--muted);font-size:clamp(16px,2vw,23px);font-weight:700}
.barrel-board .barrel-filled {color:var(--ink);background:var(--soft);background:color-mix(in srgb,var(--accent) var(--barrel-tint),var(--panel))}
.barrel-board .barrel-cell.barrel-pair,.barrel-board .barrel-cell.barrel-merged {border:2px solid var(--good);text-decoration:underline;text-underline-offset:3px}
.barrel-page .barrel-result {max-width:230px;margin:12px auto;gap:4px}
.barrel-result .barrel-cell {font-size:16px;border-radius:7px}
.barrel-page .barrel-line {display:grid;grid-template-columns:1.7fr 1fr 1fr 1fr;gap:4px;align-items:center;justify-items:center;width:100%;box-sizing:border-box;padding:8px 6px;font-size:14px;line-height:1.35}
.barrel-line > :first-child {justify-self:start}
.barrel-page .barrel-line + .barrel-line {margin-top:4px}
.barrel-page #barrel-options {margin-bottom:10px}
.barrel-page .barrel-head {color:var(--muted);font-size:12px;padding-bottom:3px}
.barrel-page .barrel-line[aria-pressed=true] {background:var(--soft);border-color:var(--accent);box-shadow:inset 3px 0 0 var(--accent);color:var(--ink)}
.barrel-page .barrel-star {color:var(--good);margin-left:3px}
.barrel-page .barrel-hint {font-size:1.15rem;font-weight:700;overflow-wrap:anywhere;margin:.5em 0}
.barrel-page .barrel-feedback {color:var(--bad);overflow-wrap:anywhere}
.barrel-page .barrel-list {padding-left:1.3em;overflow-wrap:anywhere;font-size:.9rem}
.barrel-page .barrel-cell:focus-visible,.barrel-page button:focus-visible {outline:3px solid var(--accent);outline-offset:2px}
.barrel-page .barrel-hidden:empty {display:none}
@media(max-width:460px){
  .barrel-page .barrel-line {font-size:13px;gap:2px;padding:9px 4px}
  .barrel-page .barrel-head {font-size:11px}
  .barrel-page .barrel-tools {gap:6px}
  .barrel-page .barrel-tools button {padding:8px}
}
</style>`;

const template = `<div class="barrel-page"><div class="grid">
  <section class="panel">
    <div class="row barrel-bar">
      <h2>Моя раскладка</h2>
      <button type="button" id="barrel-example">Пример</button>
    </div>
    <p class="muted">Выберите уровень, затем нажмите на клетки с таким символом. Чтобы убрать символ, выберите «Ластик».</p>
    <div class="row barrel-tools">
      <label>Поле <select id="barrel-size">${range(5, i => `<option value="${i+2}">${i+2} × ${i+2}</option>`).join('')}</select></label>
      <button id="barrel-undo" type="button">Отменить</button>
      <button id="barrel-clear" type="button">Очистить</button>
    </div>
    <details id="barrel-settings" class="barrel-settings">
      <summary>Названия и порядок уровней</summary>
      <p class="muted" id="barrel-order">От 2 до 16 названий через запятую, от младшего к старшему. Последний уровень предельный. Номера в клетках сохранятся.</p>
      <label>Символы по порядку
        <textarea id="barrel-levels" rows="2" maxlength="430" aria-describedby="barrel-order"></textarea>
      </label>
      <div class="row">
        <button type="button" id="barrel-apply" class="primary">Применить</button>
        <button type="button" id="barrel-reset">Сбросить поле и настройки</button>
      </div>
      <p class="barrel-feedback barrel-hidden" id="barrel-error" role="alert"></p>
    </details>
    <div id="barrel-palette" class="barrel-legend" role="group" aria-label="Уровень символа"></div>
    <div id="barrel-board" class="barrel-board" role="group" aria-label="Ручной ввод раскладки"></div>
    <p id="barrel-count" class="muted"></p>
    <p class="barrel-feedback barrel-hidden" id="barrel-warning" role="status"></p>
    <p class="muted">Подчёркнуты клетки, которые объединятся при выбранном направлении. Это предварительный расчёт. Исходное поле меняете только вы.</p>
  </section>
  <section class="panel">
    <h2>Сравнение направлений</h2>
    <div id="barrel-hint" class="barrel-hint" role="status"></div>
    <div class="barrel-line barrel-head" aria-hidden="true"><span>Сдвиг</span><span>Слияния</span><span>Новый</span><span>Рядом</span></div>
    <div id="barrel-options" role="group" aria-label="Выберите направление для просмотра"></div>
    <p class="muted">★ Сначала больше слияний, затем выше новый уровень, затем больше соседних пар. Выберите строку для просмотра.</p>
    <div id="barrel-view" hidden>
      <strong id="barrel-caption"></strong>
      <div id="barrel-preview" class="barrel-board barrel-result" role="group" aria-label="Результат до появления нового символа"></div>
      <p class="muted" id="barrel-outcome"></p>
      <ul class="barrel-list barrel-hidden" id="barrel-combinations"></ul>
    </div>
  </section>
</div>
<div class="notice">
  <strong>Как устроена модель</strong>
  <p>Размер и уровни для примера условные. Сверьте их с вашей игрой. Символы сдвигаются к краю без пропусков. Два одинаковых уровня образуют следующий, каждый символ используется один раз. Максимальные уровни не объединяются.</p>
  <p>«Рядом» считает общие стороны одинаковых символов ниже максимума. Один символ может соседствовать с несколькими. Расчёт заканчивается до появления нового символа. Подсказка не гарантирует выигрыш.</p>
</div></div>`;

export function mount(root, api) {
  root.innerHTML = styles + template;
  const el = id => root.querySelector('#barrel-' + id);
  const create = (tag, text) => {
    const node = document.createElement(tag);
    if (tag === 'button') node.type = 'button';
    node.textContent = text;
    return node;
  };
  const history = [];
  let draft, selected = 1, comparison;
  try {
    draft = restoreDraft(api.load());
  } catch {
    draft = initial();
    el('warning').textContent = 'Черновик не удалось прочитать. Открыта пустая раскладка.';
  }
  const name = v => {
    const label = draft.levels[v-1];
    return label === String(v) ? label : `${v} · ${label}`;
  };
  const side = () => draft.board.length;
  const coordinate = i => `${Math.floor(i / side())+1}, ${i % side()+1}`;

  function save(next, undo = false) {
    if (!undo) {
      history.push(draft);
      if (history.length > 100) history.shift();
    }
    const changedLevels = draft.levels !== next.levels;
    const changedLayout = side() !== next.board.length;
    draft = next;
    if (changedLevels) levelsView();
    if (changedLayout) makeBoard();
    compare();
    el('warning').textContent = '';
    try {
      api.save(draft);
    } catch {
      el('warning').textContent = 'Не удалось сохранить черновик на этом устройстве.';
    }
  }

  function choose(level) {
    selected = level;
    for (const button of el('palette').children) {
      button.setAttribute('aria-pressed', Number(button.dataset.barrelLevel) === selected);
    }
  }

  function levelsView() {
    el('levels').value = draft.levels.join(', ');
    el('error').textContent = '';
    el('palette').replaceChildren(...range(draft.levels.length+1, i => {
      const button = create('button', i ? name(i) : 'Ластик');
      button.dataset.barrelLevel = i;
      button.setAttribute('aria-label', i ? 'Уровень ' + name(i) : 'Ластик');
      button.addEventListener('click', () => choose(i));
      return button;
    }));
    choose(Math.min(selected, draft.levels.length));
  }

  function makeBoard() {
    el('size').value = side();
    for (const id of ['board','preview']) el(id).style.setProperty('--barrel-n', side());
    el('board').replaceChildren(...range(side() ** 2, i => {
      const button = create('button', '');
      button.dataset.barrelCell = i;
      button.addEventListener('click', () => {
        const r = Math.floor(i / side()), c = i % side();
        if (draft.board[r][c] === selected) return;
        const board = draft.board.map(row => row.slice());
        board[r][c] = selected;
        save({...draft, board});
      });
      return button;
    }));
  }

  function paint(cell, i, v, highlight) {
    cell.className = 'barrel-cell' + (v ? ' barrel-filled' : '') + (highlight ? ' ' + highlight : '');
    cell.style.setProperty('--barrel-tint', (5 + Math.round(16*v/draft.levels.length)) + '%');
    cell.textContent = v || '·';
    const point = `Строка ${Math.floor(i/side())+1}, столбец ${i%side()+1}`;
    cell.title = point + '. ' + (v ? 'Уровень ' + name(v) : 'Пусто') +
      (highlight === 'barrel-pair' ? '. Входит в пару' : highlight ? '. После объединения' : '');
    cell.setAttribute('aria-label', cell.title);
  }

  function show(dir) {
    const option = comparison.options.find(o => o.dir === dir);
    const pairs = option?.merges || [];
    const start = new Set(pairs.flatMap(p => p.from));
    const finish = new Set(pairs.map(p => p.to));
    draft.board.flat().forEach((v,i) => paint(el('board').children[i], i, v, start.has(i) && 'barrel-pair'));
    for (const button of el('options').children) {
      button.setAttribute('aria-pressed', button.dataset.barrelDir === dir);
    }
    el('view').hidden = !option;
    if (!option) {
      el('preview').replaceChildren();
      el('combinations').replaceChildren();
      return;
    }
    el('caption').textContent = directions[dir] + (option.moved ? ' · До нового символа' : ' · Без изменений');
    el('preview').replaceChildren(...option.board.flat().map((v,i) => {
      const cell = create('span', '');
      cell.setAttribute('role','img');
      paint(cell, i, v, finish.has(i) && 'barrel-merged');
      return cell;
    }));
    el('outcome').textContent = `Свободных клеток после сдвига — ${option.empty}. Слияний — ${pairs.length}.`;
    el('combinations').replaceChildren(...pairs.map(pair =>
      create('li', `[${coordinate(pair.from[0])}] + [${coordinate(pair.from[1])}] → ${name(pair.level)}`)
    ));
  }

  function compare() {
    const {board, levels} = draft;
    comparison = analyze(board, levels.length);
    const {options, best} = comparison;
    const filled = board.flat().filter(Boolean).length;
    const headline = !filled ? 'Заполните поле или откройте пример.' :
      !best.length ? 'Ни один сдвиг не меняет поле.' :
      (best.length > 1 ? 'Равные варианты' : 'Подсказка') + ' — ' + best.map(d => directions[d].slice(2).toLowerCase()).join(', ');
    el('undo').disabled = !history.length;
    el('clear').disabled = !filled;
    el('count').textContent = `Занято ${filled} из ${side() ** 2} · Свободно ${side() ** 2 - filled}`;
    el('hint').textContent = headline;
    el('options').replaceChildren(...options.map(o => {
      const button = create('button', '');
      button.className = 'barrel-line';
      button.dataset.barrelDir = o.dir;
      button.disabled = !filled;
      const label = create('span', directions[o.dir]);
      const top = best.includes(o.dir);
      if (top) {
        const star = create('span','★');
        star.className = 'barrel-star';
        label.append(star);
      }
      button.setAttribute('aria-label', `${directions[o.dir]}. ${top ? 'Подсказка. ' : ''}` +
        (o.moved ? `Слияний ${o.merges.length}. Старший новый уровень ${o.created || 'отсутствует'}. Соседних пар ${o.adjacent}.` :
          'Без изменений.'));
      button.append(label, create('span', o.merges.length), create('span', o.created || '—'), create('span', o.adjacent));
      button.addEventListener('click', () => show(o.dir));
      return button;
    }));
    show(filled ? best[0] || 'left' : null);
  }

  el('size').addEventListener('change', event => {
    const n = Number(event.target.value);
    if (n === side()) return;
    const board = range(n, r => range(n, c => draft.board[r]?.[c] ?? 0));
    const cropped = draft.board.flat().filter(Boolean).length - board.flat().filter(Boolean).length;
    save({...draft, board});
    if (cropped && !el('warning').textContent) {
      el('warning').textContent = 'Часть символов осталась за краем поля. Чтобы вернуть их, нажмите «Отменить».';
    }
  });
  el('apply').addEventListener('click', () => {
    let levels;
    try {
      levels = parseLevels(el('levels').value);
    } catch (error) {
      el('error').textContent = error.message;
      return;
    }
    if (draft.board.flat().some(v => v > levels.length)) {
      el('error').textContent = 'Сначала уберите с поля уровни выше ' + levels.length + '.';
      return;
    }
    if (levels.join(',') !== draft.levels.join(',')) save({...draft, levels});
    el('error').textContent = '';
    el('settings').open = false;
    el('settings').querySelector('summary').focus();
  });
  el('undo').addEventListener('click', () => {
    if (history.length) save(history.pop(), true);
  });
  el('clear').addEventListener('click', () => save({...draft, board:blank(side())}));
  el('reset').addEventListener('click', () => {
    save(initial());
    choose(1);
  });
  el('example').addEventListener('click', () => {
    save({levels:defaultLevels(), board:[
      [1,0,1,2], [2,2,3,3], [0,4,4,0], [0,1,3,0]
    ]});
    choose(1);
  });
  levelsView();
  makeBoard();
  compare();
}
