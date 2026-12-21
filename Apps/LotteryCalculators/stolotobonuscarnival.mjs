// Условные модели для ручного разбора одной раскладки. Ноль — пустое место.
const letters = 'АБВГДЕЖЗ';
const colors = ['#ff969f','#ffd278','#8ce2be','#97c9ff','#ceafff','#ffa574','#7ee0eb','#f6a6dd'];
const range = (n, fn) => Array.from({length:n}, (_, i) => fn(i));
const blank = (rows, cols) => range(rows, () => Array(cols).fill(0));
const initial = () => ({board:blank(5,5), mode:'swap', threshold:3, labels:Array(8).fill('')});
const between = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const coord = (i, width) => `(${Math.floor(i/width)+1}, ${i%width+1})`;

function dimensions(board) {
  if (!Array.isArray(board) || !between(board.length,3,9) ||
      !Array.isArray(board[0]) || !between(board[0].length,3,9)) {
    throw new RangeError('Число строк и столбцов должно быть от 3 до 9.');
  }
  const width = board[0].length;
  for (const row of board) {
    if (!Array.isArray(row) || row.length !== width) throw new RangeError('Строки должны быть одной длины.');
    for (const v of row) if (!between(v,0,letters.length)) throw new RangeError('Неизвестный символ.');
  }
  return {width, height:board.length};
}

export function restoreDraft(data) {
  if (data == null) return initial();
  const {board, mode, threshold, labels} = data;
  const {width, height} = dimensions(board);
  if (!['swap','groups'].includes(mode) || !between(threshold,2,width*height) ||
      !Array.isArray(labels) || labels.length !== letters.length ||
      [...labels].some(v => typeof v !== 'string' || v.length > 20)) {
    throw new RangeError('Проверьте настройки раскладки.');
  }
  return {board:board.map(row => row.slice()), mode, threshold, labels:labels.slice()};
}

function step(i, dr, dc, width, height) {
  const r = Math.floor(i/width) + dr, c = i%width + dc;
  return r < 0 || c < 0 || r >= height || c >= width ? -1 : r*width+c;
}

function runThrough(values, pos, dr, dc, width, height) {
  const cells = [pos], value = values[pos];
  for (const sign of [-1,1]) {
    let i = pos;
    while (true) {
      i = step(i, sign*dr, sign*dc, width, height);
      if (i < 0 || values[i] !== value) break;
      if (sign === -1) cells.unshift(i);
      else cells.push(i);
    }
  }
  return cells;
}

const axes = [[0,1],[1,0]];
const sortBySize = (a,b) => b.cells.length - a.cells.length;

export function findSwaps(board) {
  const {width, height} = dimensions(board);
  const values = board.flat(), results = [];
  // Каждую соседнюю пару рассматриваем один раз. Новая линия обязана
  // проходить через изменённую клетку. Два разных символа не делят одну линию.
  for (let a = 0; a < values.length; a++) {
    if (!values[a]) continue;
    for (const [dr,dc] of axes) {
      const b = step(a, dr, dc, width, height);
      if (b < 0 || !values[b] || values[a] === values[b]) continue;
      [values[a],values[b]] = [values[b],values[a]];
      const lines = [];
      for (const pos of [a,b]) {
        for (const [dy,dx] of axes) {
          const cells = runThrough(values,pos,dy,dx,width,height);
          if (cells.length >= 3) lines.push({value:values[pos], cells});
        }
      }
      if (lines.length) {
        const cells = [...new Set(lines.flatMap(line => line.cells))].sort((x,y) => x-y);
        results.push({swap:[a,b], lines, cells});
      }
      [values[a],values[b]] = [values[b],values[a]];
    }
  }
  return results.sort(sortBySize);
}

export function findGroups(board, threshold = 3) {
  const {width, height} = dimensions(board);
  const values = board.flat(), results = [], seen = new Set();
  if (!between(threshold,2,values.length)) throw new RangeError('Недопустимый размер группы.');
  for (let start = 0; start < values.length; start++) {
    const value = values[start];
    if (!value || seen.has(start)) continue;
    const cells = [start];
    seen.add(start);
    for (let i = 0; i < cells.length; i++) {
      for (const [dr,dc] of [[0,1],[1,0],[-1,0],[0,-1]]) {
        const next = step(cells[i],dr,dc,width,height);
        if (next >= 0 && values[next] === value && !seen.has(next)) {
          seen.add(next);
          cells.push(next);
        }
      }
    }
    if (cells.length >= threshold) results.push({value, cells:cells.sort((x,y) => x-y)});
  }
  return results.sort(sortBySize);
}

const template = `<style>
body[data-game=stolotobonuscarnival] {--ribbon:#752389;--deep:#30144f;--accent:#f0a8ff}
[data-theme=light] body[data-game=stolotobonuscarnival] {--accent:#7d208d}
.carnival-page #carnival-minimum {display:block;margin-bottom:12px}
.carnival-page .carnival-top {justify-content:space-between;gap:8px;margin-bottom:10px}
.carnival-page h2,.carnival-page p:last-child {margin:0}
.carnival-page .carnival-tools {gap:8px;margin:12px 0}
.carnival-tools label {display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.carnival-page select {padding:7px 8px}
.carnival-page .carnival-picker {display:flex;flex-wrap:wrap;gap:7px;margin:14px 0}
.carnival-page .carnival-token {background:var(--carnival-color);color:#23182f;border:1px solid #21162740;font-weight:750}
.carnival-picker button {min-width:36px;padding:8px;overflow-wrap:anywhere}
.carnival-picker button[aria-pressed=true] {outline:3px solid var(--accent);outline-offset:1px}
.carnival-page .carnival-fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}
.carnival-fields label {display:flex;align-items:center;gap:8px}
.carnival-fields input {width:100%;padding:7px}
.carnival-board {display:grid;grid-template-columns:18px repeat(var(--carnival-width),minmax(0,1fr));gap:4px;max-width:min(100%,var(--carnival-span));margin:16px auto}
.carnival-board .carnival-cell {display:grid;place-items:center;width:100%;aspect-ratio:1;min-height:0;min-width:0;padding:0;font-size:clamp(14px,2vw,20px);border-radius:8px}
.carnival-board button:not(.carnival-token) {color:var(--muted);background:var(--bg)}
.carnival-axis {display:grid;place-items:center;font:600 12px/1.1 "Segoe UI",sans-serif;color:var(--muted)}
.carnival-board .carnival-swap,.carnival-board .carnival-hit {box-shadow:inset 0 0 0 3px #261634;outline:2px solid var(--accent);text-decoration:underline;text-underline-offset:2px}
.carnival-page button:focus-visible {outline:3px dashed var(--ink);outline-offset:2px}
.carnival-page .carnival-list {max-height:240px;overflow-y:auto;display:grid;gap:5px;margin:10px 0 14px;padding:3px}
.carnival-list button {display:flex;justify-content:space-between;align-items:center;text-align:left;gap:8px}
.carnival-list button[aria-pressed=true] {border-color:var(--accent);box-shadow:inset 3px 0 var(--accent)}
.carnival-list button span {overflow-wrap:anywhere}
.carnival-list button b {color:var(--accent)}
.carnival-page .carnival-summary {font-size:18px;font-weight:700;margin-bottom:8px}
.carnival-page .carnival-detail {overflow-wrap:anywhere}
.carnival-page .carnival-detail ul {padding-left:1.3em;margin:8px 0 0}
.carnival-page .carnival-tag {border-radius:6px;display:inline-block;padding:1px 7px;margin-right:6px}
.carnival-page .carnival-alert:empty {display:none}
.carnival-page .carnival-method {margin-top:16px}
.carnival-page .carnival-top label {max-width:100%}
@media(max-width:460px) {
  .carnival-board {gap:3px;grid-template-columns:14px repeat(var(--carnival-width),minmax(0,1fr))}
  .carnival-board .carnival-cell {border-radius:6px}
  .carnival-page .carnival-tools {gap:6px}
  .carnival-page .carnival-tools button {padding:8px}
}
</style>
<div class="carnival-page">
<div class="grid">
  <section class="panel">
    <div class="row carnival-top">
      <h2>Моё поле</h2>
      <button type="button" id="carnival-example">Пример</button>
    </div>
    <p class="muted">Выберите букву и отметьте все клетки с таким символом. Ластик убирает отметку.</p>
    <div class="row carnival-tools">
      <label>Строки <select id="carnival-rows"></select></label>
      <label>Столбцы <select id="carnival-cols"></select></label>
      <button type="button" id="carnival-undo">Отменить</button>
      <button type="button" id="carnival-clear">Очистить</button>
    </div>
    <details id="carnival-settings">
      <summary>Подписи и настройки</summary>
      <div id="carnival-labels" class="carnival-fields"></div>
      <div class="row">
        <button type="button" id="carnival-apply" class="primary">Применить</button>
        <button type="button" id="carnival-reset">Сбросить всё</button>
      </div>
    </details>
    <div id="carnival-palette" class="carnival-picker" role="group" aria-label="Символ для заполнения"></div>
    <div id="carnival-board" class="carnival-board" role="group" aria-label="Раскладка для анализа"></div>
    <p id="carnival-count" class="muted"></p>
    <p id="carnival-alert" class="carnival-alert warn" role="status"></p>
    <p class="muted">В клетке можно нажать цифру от 1 до 8 или букву из палитры. Ноль стирает символ.</p>
  </section>
  <section class="panel">
    <div class="row carnival-top">
      <h2>Разбор</h2>
      <select id="carnival-mode" aria-label="Модель анализа">
        <option value="swap">Обмен соседей</option>
        <option value="groups">Группы</option>
      </select>
    </div>
    <p class="muted" id="carnival-rule"></p>
    <label id="carnival-minimum" hidden>Минимум клеток <select id="carnival-threshold"></select></label>
    <div id="carnival-summary" class="carnival-summary" role="status"></div>
    <div id="carnival-results" hidden>
      <div class="row carnival-top muted"><span>Строка, столбец</span><span>Клеток</span></div>
      <div id="carnival-options" class="carnival-list" role="group" aria-label="Подходящие варианты"></div>
      <div id="carnival-detail" class="carnival-detail notice" aria-live="polite"></div>
    </div>
  </section>
</div>
<div class="notice carnival-method">
  <strong>Перед расчётом</strong>
  <p>Правила этой игры на сайте не подтверждены. Используйте модель, только если у вас такие правила. Пустые клетки не участвуют. Расчёт не перемещает символы на поле и не учитывает падения, цепочки или начисление бонусов.</p>
</div>
</div>`;

export function mount(root, api) {
  root.innerHTML = template;
  const el = key => root.querySelector('#carnival-' + key);
  const create = (tag, text = '') => {
    const node = document.createElement(tag);
    if (tag === 'button') node.type = 'button';
    node.textContent = text;
    return node;
  };
  const history = [];
  let draft, selected = 1;
  try {
    draft = restoreDraft(api.load());
  } catch {
    draft = initial();
    el('alert').textContent = 'Не удалось прочитать черновик. Открыто пустое поле.';
  }
  const label = value => [letters[value-1], draft.labels[value-1]].filter(Boolean).join(' · ');
  const color = (node, value) => {
    node.classList.toggle('carnival-token', !!value);
    node.style.setProperty('--carnival-color', colors[value-1] || 'transparent');
  };
  const width = () => draft.board[0].length;
  const height = () => draft.board.length;
  const point = i => coord(i,width());

  function save(next, undo = false) {
    if (!undo) {
      history.push(draft);
      if (history.length > 120) history.shift();
    }
    const labelsChanged = next.labels !== draft.labels;
    const sizeChanged = next.board.length !== height() || next.board[0].length !== width();
    draft = next;
    if (labelsChanged) renderPalette();
    if (sizeChanged) renderGrid();
    update();
    el('alert').textContent = '';
    try {
      api.save(draft);
    } catch {
      el('alert').textContent = 'Черновик не сохранился. Проверьте доступность хранилища.';
    }
  }

  function choose(value) {
    selected = value;
    for (const node of el('palette').children) {
      node.setAttribute('aria-pressed', Number(node.dataset.carnivalColor) === value);
    }
  }

  function renderPalette() {
    el('labels').replaceChildren(...draft.labels.map((text,i) => {
      const field = create('label',letters[i]);
      const input = create('input');
      input.type = 'text';
      input.maxLength = 20;
      input.placeholder = 'Название';
      input.setAttribute('aria-label','Подпись для ' + letters[i]);
      input.value = text;
      field.append(input);
      return field;
    }));
    el('palette').replaceChildren(...range(letters.length+1, value => {
      const button = create('button', value ? label(value) : 'Ластик');
      button.dataset.carnivalColor = value;
      color(button,value);
      button.addEventListener('click', () => choose(value));
      return button;
    }));
    choose(selected);
  }

  function mark(index,value) {
    const row = Math.floor(index/width()), col = index%width();
    if (draft.board[row][col] === value) return;
    const board = draft.board.map(line => line.slice());
    board[row][col] = value;
    save({...draft, board});
  }

  function renderGrid() {
    const h = height(), w = width();
    el('threshold').replaceChildren(...range(w*h-1,i => new Option(String(i+2))));
    const grid = el('board');
    grid.replaceChildren(create('span'));
    grid.style.setProperty('--carnival-width', w);
    grid.style.setProperty('--carnival-span', (w*63+22)+'px');
    const axis = n => {
      const node = create('span',n);
      node.className = 'carnival-axis';
      node.setAttribute('aria-hidden','true');
      grid.append(node);
    };
    for (let c=1;c<=w;c++) axis(c);
    for (let r=0;r<h;r++) {
      axis(r+1);
      for (let c=0;c<w;c++) {
        const i = r*w+c;
        const cell = create('button');
        cell.className = 'carnival-cell';
        cell.dataset.carnivalCell = i;
        cell.addEventListener('click', () => mark(i, selected));
        cell.addEventListener('keydown', e => {
          if (e.ctrlKey || e.altKey || e.metaKey) return;
          if (/^[0-8]$/.test(e.key)) mark(i, Number(e.key));
          else if (e.key==='Delete' || e.key==='Backspace') mark(i,0);
          else if (e.key.length===1 && letters.includes(e.key.toUpperCase())) mark(i,letters.indexOf(e.key.toUpperCase())+1);
          else return;
          e.preventDefault();
        });
        grid.append(cell);
      }
    }
  }

  function show(result,index) {
    const candidates = el('options').children;
    for (const button of candidates) {
      button.setAttribute('aria-pressed', Number(button.dataset.carnivalResult) === index);
    }
    const focus = new Set(result?.swap || result?.cells);
    const values = draft.board.flat();
    const cells = el('board').querySelectorAll('[data-carnival-cell]');
    cells.forEach((cell,i) => {
      const active = focus.has(i), v = values[i];
      cell.classList.toggle('carnival-swap', active && draft.mode === 'swap');
      cell.classList.toggle('carnival-hit', active && draft.mode === 'groups');
      cell.textContent = v ? letters[v-1] : '·';
      color(cell,v);
      cell.title = `Строка ${Math.floor(i/width())+1}, столбец ${i%width()+1}. ` +
        (v ? label(v) : 'Пусто') + (active ? '. Выделено' : '');
      cell.setAttribute('aria-label',cell.title);
    });
    const detail = el('detail');
    detail.replaceChildren();
    if (!result) return;
    if (!result.swap) {
      detail.append(create('strong',label(result.value)), create('p',`Клеток в группе — ${result.cells.length}. Вся группа выделена на поле.`));
      return;
    }
    const [a,b] = result.swap;
    detail.append(create('strong',`${label(values[a])} ${point(a)} ↔ ${label(values[b])} ${point(b)}`));
    detail.append(create('p',`После обмена линий — ${result.lines.length}. Разных клеток — ${result.cells.length}.`));
    const list = create('ul');
    for (const line of result.lines) {
      const item = create('li');
      const tag = create('span', letters[line.value-1]);
      tag.className = 'carnival-tag';
      color(tag, line.value);
      item.append(tag, `${point(line.cells[0])} – ${point(line.cells.at(-1))}`);
      list.append(item);
    }
    detail.append(list);
  }

  function update() {
    const {mode,board,threshold} = draft;
    const filled = board.flat().filter(Boolean).length;
    el('mode').value = mode;
    el('rows').value = height();
    el('cols').value = width();
    el('threshold').value = threshold;
    el('undo').disabled = !history.length;
    el('clear').disabled = !filled;
    el('count').textContent = `Заполнено ${filled} из ${width()*height()}`;
    const swap = mode === 'swap';
    el('minimum').hidden = swap;
    el('rule').textContent = swap ?
      'Если можно менять соседей по стороне, ищем линии от трёх одинаковых букв по горизонтали или вертикали. Считаем только линии через изменённые клетки, при удлинении берём всю линию. Пересечения считаем один раз.' :
      'Если можно собирать группы, ищем одинаковые буквы, соединённые по стороне. Касание углами не учитывается.';
    const results = swap ? findSwaps(board) : findGroups(board,threshold);
    el('summary').textContent = !filled ? 'Заполните поле или откройте пример.' :
      !results.length ? (swap ? 'Обменов с новой линией нет.' : 'Нет групп такого размера или больше.') :
      (swap ? 'Обменов' : 'Групп') + ` — ${results.length}. Максимум клеток — ${results[0].cells.length}.`;
    el('results').hidden = !results.length;
    el('options').replaceChildren(...results.map((result,i) => {
      const button = create('button');
      const title = swap ? result.swap.map(point).join(' ↔ ') : label(result.value) + ' · ' + point(result.cells[0]);
      button.dataset.carnivalResult = i;
      button.append(create('span', title), create('b',result.cells.length));
      button.setAttribute('aria-label', title + '. Клеток ' + result.cells.length);
      button.addEventListener('click', () => show(result,i));
      return button;
    }));
    el('options').scrollTop = 0;
    show(results[0],0);
  }

  function resize() {
    const rows = Number(el('rows').value), cols = Number(el('cols').value);
    const board = range(rows, r => range(cols, c => draft.board[r]?.[c] ?? 0));
    const cropped = draft.board.flat().filter(Boolean).length > board.flat().filter(Boolean).length;
    save({...draft, board, threshold:Math.min(draft.threshold,rows*cols)});
    if (cropped && !el('alert').textContent) {
      el('alert').textContent = 'Часть символов осталась за краем поля. Верните их кнопкой «Отменить».';
    }
  }

  for (const key of ['rows','cols']) {
    el(key).replaceChildren(...range(7,i => new Option(String(i+3))));
    el(key).addEventListener('change',resize);
  }
  el('mode').addEventListener('change', () => save({...draft,mode:el('mode').value}));
  el('threshold').addEventListener('change', () => save({...draft,threshold:Number(el('threshold').value)}));
  el('apply').addEventListener('click', () => {
    const labels = Array.from(el('labels').querySelectorAll('input'), input => input.value.trim());
    if (labels.some((v,i) => v !== draft.labels[i])) save({...draft,labels});
    el('settings').open = false;
    el('settings').querySelector('summary').focus();
  });
  el('example').addEventListener('click', () => save({...draft, threshold:3, board:[
    [1,2,3,4,5], [2,3,1,2,4], [1,1,2,1,1], [2,3,1,4,5], [2,2,3,5,5]
  ]}));
  el('undo').addEventListener('click', () => {
    if (history.length) save(history.pop(),true);
  });
  el('clear').addEventListener('click', () => save({...draft,board:blank(height(),width())}));
  el('reset').addEventListener('click', () => {
    save(initial());
    choose(1);
  });
  renderPalette();
  renderGrid();
  update();
}
