import { archiveStats, categories, evaluate, games, generate, lineCount, makeTicket, parseNumbers,
  possibleLines, prepareArchive, ticketKey } from '/eights-math.mjs';

const game = new URLSearchParams(location.search).get('game');
const $ = id => document.getElementById(id);
const format = new Intl.NumberFormat('ru-RU');
const clock = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const pageSize = 25;
const tabs = ['archive', 'sets', 'generator', 'stats', 'help'];
const storageKey = `fortune.eights.v1.${game}`;
const idLabel = id => Number.isSafeInteger(id) && id > 0 ? `№ ${String(id).padStart(6, '0')}` : '—';
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

const archive = { rows: [], selected: null, byId: new Map(), stats: null, loaded: false, page: 0 };
let live = {};
let busy = false;
let liveQueued = false;
let liveRetry = false;
let tickets = [];
let editing = null;
let generated = [];
let report = null;
let openDraw = null;
let helpTopic = '';

function cents(value) { return BigInt(Math.round(value * 100)); }

function rub(value) {
  if (value === null) return '—';
  const absolute = value < 0n ? -value : value;
  const remainder = absolute % 100n;
  return `${value < 0n ? '−' : ''}${format.format(absolute / 100n)}${remainder ? `,${String(remainder).padStart(2, '0')}` : ''} ₽`;
}

function dateLabel(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return '—';
  return `${date.split('-').reverse().join('.')}${time ? ` ${escape(time)}` : ''}`;
}

function balls(values, extra = false) {
  return `<span class="numbers${extra ? ' extra' : ''}">${values.map(value => `<span class="ball">${value}</span>`).join('')}</span>`;
}

function announce(message, error = false) {
  const node = $('action-message');
  node.hidden = !message;
  node.textContent = message;
  node.classList.toggle('error', error);
}

function showSettlementStatus(message, error = false) {
  const node = $('draw-detail-status');
  node.hidden = !message;
  node.textContent = message;
  node.classList.toggle('error', error);
}

function changeStatus(state, message) {
  const node = $('archive-status');
  node.dataset.state = state;
  node.textContent = message;
  node.classList.toggle('error', state === 'error');
}

function metric(title, value) {
  return `<div class="metric">${title}<strong>${value}</strong></div>`;
}

function activeTab() {
  const name = location.hash.slice(1);
  return tabs.includes(name) ? name : 'archive';
}

function showTab() {
  const name = activeTab();
  for (const tab of tabs) {
    $(`panel-${tab}`).hidden = tab !== name;
    if (tab === name) $(`tab-${tab}`).setAttribute('aria-current', 'page');
    else $(`tab-${tab}`).removeAttribute('aria-current');
  }
  $('period-toolbar').hidden = name === 'help' || name === 'generator';
  if (name === 'stats') renderStats();
  if (name === 'help' && helpTopic) {
    const details = document.querySelector(`[data-help-topic="${helpTopic}"]`);
    helpTopic = '';
    details.open = true;
    details.querySelector('summary').focus();
  }
}

function selectedRows() {
  if (archive.selected) return archive.selected;
  const range = $('archive-period').value;
  const lastDate = archive.rows.at(-1)?.date ?? '';
  const after = $('period-from').value;
  const before = $('period-to').value;
  const length = { day: 10, month: 7, year: 4 }[range];
  if (range === 'all') archive.selected = archive.rows;
  else if (range === 'range') archive.selected = archive.rows.filter(row => row.date &&
    (!after || row.date >= after) && (!before || row.date <= before));
  else if (length) archive.selected = lastDate ? archive.rows.filter(row => row.date?.slice(0, length) === lastDate.slice(0, length)) : [];
  else archive.selected = archive.rows.slice(-Number(range));
  return archive.selected;
}

function refreshRange() {
  archive.selected = null;
  archive.stats = null;
  const rows = selectedRows();
  $('date-range').hidden = $('archive-period').value !== 'range';
  $('period-count').textContent = archive.loaded ? `${format.format(rows.length)} тиражей в периоде` : '';
  $('run-check').disabled = !rows.length || !tickets.some(({ active }) => active);
  renderArchive();
  if (activeTab() === 'stats') renderStats();
}

function changePeriod() {
  archive.page = 0;
  refreshRange();
}

function setPagination(prefix, page, pages) {
  $(`${prefix}-pagination`).textContent = pages ? `${page + 1} из ${format.format(pages)}` : '';
  for (const name of ['first', 'newer', 'older', 'last']) {
    document.querySelector(`[data-page="${prefix}-${name}"]`).disabled =
      name === 'first' || name === 'newer' ? page <= 0 : page + 1 >= pages;
  }
}

function recentPage(rows, page) {
  const end = rows.length - page * pageSize;
  return rows.slice(Math.max(0, end - pageSize), end).reverse();
}

function renderArchive() {
  const rows = selectedRows();
  const pages = Math.ceil(rows.length / pageSize);
  archive.page = Math.min(archive.page, Math.max(0, pages - 1));
  $('archive-rows').innerHTML = recentPage(rows, archive.page).map(row =>
    `<tr data-draw-id="${row.id}"><td><button class="link" type="button" data-draw="${row.id}">${idLabel(row.id)}</button></td>
    <td>${dateLabel(row.date, row.time)}</td><td>${balls(row.fields[0])}</td><td>${balls(row.fields[1], true)}</td>
    <td><span class="payout-state${row.verified ? ' checked' : ''}">${row.verified ? 'Сверены' : 'Требуют сверки'}</span></td></tr>`).join('') ||
    `<tr><td colspan="5">${archive.loaded ? 'За выбранный период тиражей нет.' : 'Архив ещё не загружен.'}</td></tr>`;
  setPagination('archive', archive.page, pages);
}

function receiveSnapshot(data) {
  if (data.game !== game || !Array.isArray(data.rows)) throw new Error('Получен архив другой игры или неверный ответ.');
  const rows = prepareArchive(data.rows);
  archive.rows = rows;
  archive.byId = new Map(rows.map(row => [row.id, row]));
  archive.loaded = true;
  const latest = rows.at(-1)?.id;
  $('archive-count').dataset.value = rows.length;
  $('archive-count').textContent = format.format(rows.length);
  $('archive-state').dataset.latest = latest ?? '';
  $('archive-state').dataset.count = String(rows.length);
  $('latest-draw').dataset.drawId = latest ?? '';
  $('latest-draw').textContent = idLabel(latest);
  $('archive-sources').textContent = (data.sources ?? []).map(source =>
    `${source.name} · ${format.format(source.count)} тиражей`).join(' / ');
  const warnings = data.warnings ?? [];
  $('archive-warnings').replaceChildren(...warnings.map(warning => {
    const node = document.createElement('p');
    node.className = 'warning';
    node.textContent = warning;
    return node;
  }));
  const missing = data.missingCount > 0 ? `Не хватает тиражей: ${format.format(data.missingCount)}. Они догружаются при сверке.` : '';
  changeStatus('ready', rows.length ? missing : 'Архив пуст. Попробуйте сверку с НЛОТО.');
  refreshRange();
}

function renderLive() {
  const status = $('lottery-live-status');
  const checkedAt = new Date(live.checkedAt || NaN);
  const checked = Number.isFinite(checkedAt.getTime());
  status.dataset.checked = String(checked);
  status.dataset.enabled = String(live.enabled !== false);
  status.dataset.cycle = String(live.cycle ?? 0);
  const fragments = [live.enabled === false ? 'Автообновление приостановлено.' : 'Автообновление включено.'];
  if (checked) fragments.push(`Последняя проверка в ${clock.format(checkedAt)}.`);
  if (checked && live.websiteLatest) fragments.push('На НЛОТО ' + idLabel(live.websiteLatest) + '.');
  if (live.added) fragments.push('Добавлено тиражей за проверку — ' + format.format(live.added) + '.');
  if (live.message) fragments.push(live.message);
  if (liveRetry) fragments.push('Архив будет перечитан при следующей проверке.');
  status.textContent = fragments.join(' ');
  $('shared-archive-status').textContent = live.sharedMessage ?? '';
  $('shared-archive-status').hidden = !live.sharedMessage;
}

async function requestArchive(operation, body) {
  const options = body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  };
  const response = await fetch(`/api/${operation}?game=${game}`, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Сервис архива недоступен.');
  return data;
}

async function loadArchive(operation, body, automatic = false) {
  if (busy) {
    if (automatic) liveQueued = true;
    else announce('Дождитесь окончания текущей сверки.');
    return;
  }
  busy = true;
  $('archive-refresh').disabled = true;
  if (!automatic && operation !== 'archive') announce('Сверяю данные с НЛОТО…');
  if (operation === 'settlements') showSettlementStatus('Загружаю карточку тиража…');
  try {
    const data = await requestArchive(operation, body);
    receiveSnapshot(data);
    liveRetry = false;
    if (operation === 'refresh') announce(data.refreshFailed ? 'Сайт не подтвердил обновление. Архив доступен.' :
      `Сверка завершена. Добавлено тиражей: ${format.format(data.newCount ?? 0)}.`, Boolean(data.refreshFailed));
    if (operation === 'settlements') {
      const missing = data.unresolvedIds ?? [];
      const message = missing.length ? `Карточка тиража ${idLabel(missing[0])} пока недоступна.` : 'Карточка тиража сверена.';
      announce(message);
      if (openDraw === body.ids[0]) {
        renderDraw(archive.byId.get(openDraw));
        showSettlementStatus(message);
      }
    }
  } catch (error) {
    if (automatic) liveRetry = true;
    else if (!archive.loaded) changeStatus('error', error.message);
    else {
      announce(error.message, true);
      if (operation === 'settlements' && openDraw === body.ids[0]) showSettlementStatus(error.message, true);
    }
  } finally {
    busy = false;
    $('archive-refresh').disabled = false;
    renderLive();
    if (liveQueued) {
      liveQueued = false;
      void loadArchive('archive', undefined, true);
    }
  }
}

function renderDraw(row) {
  if (!row) return;
  $('draw-detail-title').textContent = `Тираж ${idLabel(row.id)}`;
  const price = typeof row.price === 'number' && row.price > 0 ? rub(cents(row.price)) : 'цена не подтверждена';
  const prize = key => row.verified && typeof row.payouts?.[key] === 'number'
    ? rub(cents(row.payouts[key])) : 'Нет данных';
  $('draw-detail-content').innerHTML = `<p>${dateLabel(row.date, row.time)} · ${price}</p>
    <div class="actions">${balls(row.fields[0])} ${balls(row.fields[1], true)}</div>
    <table><thead><tr><th scope="col">Категория</th><th scope="col">Выплата за линию</th></tr></thead>
    <tbody>${categories.map(key => `<tr><td>${key}</td><td>${prize(key)}</td></tr>`).join('')}</tbody></table>
    <button type="button" class="secondary" data-settlement="${row.id}"${row.verified ? ' disabled' : ''}>Сверить выплаты тиража</button>`;
}

function showDraw(id) {
  const row = archive.byId.get(id);
  if (!row) { announce('Тиража с таким номером нет в загруженном архиве.', true); return; }
  openDraw = id;
  showSettlementStatus('');
  renderDraw(row);
  if (!$('draw-detail').open) $('draw-detail').showModal();
}

function readTickets() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (!Array.isArray(value)) return [];
    return value.slice(0, 100).flatMap(item => {
      try {
        if (typeof item.id !== 'string' || typeof item.name !== 'string') return [];
        return [{ ...makeTicket(item.main, item.extra), id: item.id, name: item.name, active: item.active !== false }];
      } catch { return []; }
    });
  } catch { announce('Сохранённые наборы не удалось прочитать.', true); return []; }
}

function writeTickets(next) {
  localStorage.setItem(storageKey, JSON.stringify(next));
  tickets = next;
  renderTickets();
  renderGenerated();
}

function renderTickets() {
  const view = $('saved-sets');
  view.innerHTML = tickets.map(ticket => `<div class="set" data-ticket-id="${escape(ticket.id)}">
    <label class="set-label"><input type="checkbox" data-active="${escape(ticket.id)}"${ticket.active ? ' checked' : ''}>${escape(ticket.name)}</label>
    ${balls(ticket.main)} ${balls(ticket.extra, true)} <span class="muted">Линий: ${format.format(lineCount(ticket))}</span>
    <div class="actions"><button type="button" class="secondary" data-edit="${escape(ticket.id)}">Править</button>
    <button type="button" class="secondary" data-delete="${escape(ticket.id)}">Удалить</button></div></div>`).join('') ||
    '<p class="muted">Пока нет сохранённых наборов.</p>';
  $('run-check').disabled = !selectedRows().length || !tickets.some(ticket => ticket.active);
}

function endEdit() {
  editing = null;
  $('set-form').reset();
  $('set-heading').textContent = 'Добавить набор';
  $('cancel-edit').hidden = true;
}

function startEdit(ticket) {
  const form = $('set-form');
  editing = ticket.id;
  form.elements.name.value = ticket.name;
  form.elements.main.value = ticket.main.join(' ');
  form.elements.extra.value = ticket.extra.join(' ');
  $('set-heading').textContent = 'Редактировать набор';
  $('cancel-edit').hidden = false;
  form.elements.name.focus();
}

function addTickets(toAdd) {
  const existing = new Set(tickets.map(ticketKey));
  const next = [...tickets];
  for (const ticket of toAdd) {
    const key = ticketKey(ticket);
    if (existing.has(key) || next.length >= 100) continue;
    next.push({ ...ticket, id: crypto.randomUUID(), name: `Набор ${next.length + 1}`, active: true });
    existing.add(key);
  }
  const added = next.length - tickets.length;
  if (added) writeTickets(next);
  announce(added ? `Сохранено наборов: ${added}.` : 'Все выбранные наборы уже сохранены или достигнут предел 100 наборов.');
}

function renderGenerated() {
  const saved = new Set(tickets.map(ticketKey));
  $('generation-results').hidden = !generated.length;
  $('generated-sets').innerHTML = generated.map((ticket, index) => {
    const stored = saved.has(ticketKey(ticket));
    return `<div class="set">${balls(ticket.main)} ${balls(ticket.extra, true)}
      <span class="muted">Линий: ${format.format(lineCount(ticket))}</span><div class="actions">
      <button type="button" class="secondary" data-save-generated="${index}"${stored ? ' disabled' : ''}>${stored ? 'Сохранён' : 'Сохранить'}</button></div></div>`;
  }).join('');
  $('save-generated').disabled = tickets.length >= 100 || generated.every(ticket => saved.has(ticketKey(ticket)));
}

function renderReport() {
  if (!report) return;
  const { result, period, numberOfSets, page } = report;
  const count = result.perDraw.length;
  const pageCount = Math.ceil(count / pageSize);
  const costLabel = result.knownCosts ? rub(result.cost) : 'Нет данных';
  const payoutLabel = result.knownPayouts || result.payout > 0n ? rub(result.payout) : 'Нет данных';
  const profitLabel = result.profit === null ? 'Нет полных данных' : rub(result.profit);
  const rows = recentPage(result.perDraw, page).map(row => `<tr>
    <td><button type="button" class="link" data-draw="${row.id}">${idLabel(row.id)}</button></td>
    <td>${row.best || 'Промах'}</td><td>${rub(row.cost)}</td>
    <td>${row.complete ? rub(row.payout) : row.payout ? `${rub(row.payout)} · часть` : 'Нет данных'}</td></tr>`).join('');
  $('report').hidden = false;
  $('report').innerHTML = `<h2>Проверка по архиву</h2><p class="muted">${numberOfSets} наборов · ${period}</p><div class="metrics">
      ${metric('Линий на тираж', format.format(result.linesPerDraw))}${metric('Тиражей с призовой категорией', format.format(result.prizeDraws))}
      ${metric(`Затраты · известно ${result.knownCosts} из ${count}`, costLabel)}${metric(`Выплаты · полные данные ${result.knownPayouts} из ${count}`, payoutLabel)}
      ${metric('Разница выплат и затрат', profitLabel)}</div>
    <div class="table-scroll prize-counts"><table><thead><tr><th scope="col">Категория</th>${categories.map(key => `<th scope="col">${key}</th>`).join('')}</tr></thead>
    <tbody><tr><th scope="row">Линий</th>${result.counts.map(total => `<td>${format.format(total)}</td>`).join('')}</tr></tbody></table></div>
    <div class="table-scroll"><table><thead><tr><th scope="col">Тираж</th><th scope="col">Лучшая категория</th><th scope="col">Затраты</th><th scope="col">Выплаты</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="pagination" aria-label="Страницы проверки">
      <button type="button" class="secondary" data-page="report-newer">Предыдущая</button><span id="report-pagination">${page + 1} из ${format.format(pageCount)}</span>
      <button type="button" class="secondary" data-page="report-older">Следующая</button></div>`;
  document.querySelector('[data-page="report-newer"]').disabled = page === 0;
  document.querySelector('[data-page="report-older"]').disabled = page + 1 >= pageCount;
}

function renderStats() {
  const rows = selectedRows();
  const node = $('statistics');
  const heading = '<div class="section-heading"><h2>Частоты и паузы</h2><button type="button" class="secondary help-short" data-help="stats" aria-label="Справка о статистике">?</button></div>';
  if (!rows.length) { node.innerHTML = `${heading}<p>Для статистики выберите период с тиражами.</p>`; return; }
  const stats = archive.stats ??= archiveStats(rows);
  const counts = (title, items) => `<section><h3>${title}</h3><table><thead><tr><th scope="col">Число</th><th scope="col">Выпало</th><th scope="col">Доля</th><th scope="col">Пауза</th></tr></thead>
    <tbody>${items.map(item => `<tr><th scope="row">${item.number}</th><td>${format.format(item.count)}</td>
    <td>${format.format(Math.round(item.count / rows.length * 1000) / 10)}%</td><td>${item.gap === null ? '—' : format.format(item.gap)}</td></tr>`).join('')}</tbody></table></section>`;
  node.innerHTML = `${heading}<div class="stats-grid">${counts('Поле 1', stats.main)}${counts('Поле 2', stats.extra)}
    <section><h3>Частые пары поля 1</h3><table><thead><tr><th scope="col">Пара</th><th scope="col">Тиражей</th></tr></thead>
    <tbody>${stats.pairs.map(({ a, b, count }) => `<tr><td>${a} и ${b}</td><td>${format.format(count)}</td></tr>`).join('')}</tbody></table></section></div>`;
}

function renderHelp(profile) {
  $('help-content').innerHTML = `<h2>Как работает калькулятор</h2>
    <p>Одна линия «${profile.title}» содержит восемь разных чисел от 1 до 20 и одно число от 1 до 4. Калькулятор хранит наборы этой игры и проверяет их на её архиве. У каждой «Восьмёрки» свой архив и условия выплат.</p>
    <p><a target="_blank" rel="noopener" href="https://nloto.ru/lottery/${profile.slug}/rules">Официальные правила игры</a> ·
    <a target="_blank" rel="noopener" href="https://nloto.ru/lottery/${profile.slug}/history">Архив на НЛОТО</a></p>
    <details data-help-topic="archive"><summary>Архив и свежие тиражи</summary><p>Выберите готовый период или задайте даты включительно. Кнопка «Найти» ищет по номеру во всём загруженном архиве. Клик по номеру открывает числа, цену и выплаты конкретного тиража.</p><p>Фоновая сверка в трее обновляет список в открытом окне. При необходимости нажмите «Сверить с НЛОТО». Начальный архив может содержать числа тиража без подтверждённой стоимости, времени или выплат.</p><p>Общий архив GitHub пополняет локальную историю. Если в FortuneCollector настроен токен публикации, приложение отправляет в общий архив только тиражи, полученные с НЛОТО. Ваши наборы сохраняются в приложении на этом компьютере.</p></details>
    <details data-help-topic="sets"><summary>Мои наборы и системные линии</summary><p>В первом поле можно сохранить 8–20 чисел, во втором 1–4. Система перебирает все подмножества первого поля по восемь чисел в сочетании с каждым числом второго поля. Например, девять чисел в первом поле и два во втором образуют 18 линий. Галочками выберите наборы для проверки.</p><p>Одинаковые линии могут пересекаться между разными системами. При проверке каждая оплачиваемая линия учитывается столько раз, сколько она входит в отмеченные наборы.</p></details>
    <details data-help-topic="check"><summary>Проверка и подтверждённые выплаты</summary><p>Категория 7+1 означает семь совпадений в основном поле и совпавшее число во втором. Отчёт показывает количество линий по каждой призовой категории и результаты отдельных тиражей. Промах даёт ноль. Если категория совпала, но выплата за неё отсутствует в официальной карточке, она отмечается как неизвестная.</p><p>Суммы берутся из карточек конкретных тиражей. Прошлая выплата за линию может отличаться от расчёта для воображаемого участника при разделении фонда. Разница выплат и затрат показывается при полной финансовой информации за период. После сверки карточки нажмите «Проверить на архиве» повторно, чтобы пересчитать отчёт.</p></details>
    <details data-help-topic="generator"><summary>Генератор и ограничения</summary><p>Задайте размеры обоих полей и число наборов. «Включить» добавляет каждое указанное число в соответствующее поле. «Исключить» убирает его из вариантов. Ограничения на сумму и нечётность применяются ко всем выбранным числам поля 1, включая расширенную систему. Одинаковый ключ повторения с теми же условиями восстанавливает наборы.</p><p>Генератор создаёт только разные наборы. Если сочетаний меньше запрошенного, появятся все доступные. Наборы можно сохранить для проверки по истории.</p></details>
    <details data-help-topic="stats"><summary>Частоты, паузы и пары</summary><p>Частота показывает, в скольких тиражах периода выпало число. Пауза — сколько тиражей выбранного периода прошло с последнего выпадения. В таблице пар указано число тиражей, где оба числа появились вместе. История описывает прошедшие тиражи. У каждой отдельной линии одна полная комбинация из ${format.format(possibleLines)}.</p></details>`;
}

function submitTicket(form) {
  const fields = new FormData(form);
  const clean = makeTicket(parseNumbers(fields.get('main'), 20), parseNumbers(fields.get('extra'), 4));
  const current = tickets.find(ticket => ticket.id === editing);
  if (!current && tickets.length >= 100) throw new Error('Доступно до 100 наборов для каждой игры.');
  if (tickets.some(ticket => ticket.id !== editing && ticketKey(ticket) === ticketKey(clean))) {
    throw new Error('Такой набор уже сохранён.');
  }
  const ticket = { ...clean, id: current?.id ?? crypto.randomUUID(), active: current?.active ?? true,
    name: fields.get('name').trim() || current?.name || `Набор ${tickets.length + 1}` };
  writeTickets(current ? tickets.map(old => old.id === ticket.id ? ticket : old) : [...tickets, ticket]);
  endEdit();
  announce('Набор сохранён.');
}

function submitGenerator(form) {
  const fields = new FormData(form);
  const int = name => fields.get(name) === '' ? null : Number(fields.get(name));
  const numbers = (name, max) => parseNumbers(fields.get(name), max);
  generated = generate({ count: int('count'), mainSize: int('mainSize'), extraSize: int('extraSize'),
    includeMain: numbers('includeMain', 20), excludeMain: numbers('excludeMain', 20),
    includeExtra: numbers('includeExtra', 4), excludeExtra: numbers('excludeExtra', 4),
    minSum: int('minSum'), maxSum: int('maxSum'), oddCount: int('oddCount'), seed: fields.get('seed').trim() });
  renderGenerated();
  announce(generated.length < int('count') ? `Условиям подходят ${generated.length} наборов.` : 'Наборы готовы.');
}

function guarded(work) {
  try { work(); } catch (error) { announce(error.message, true); }
}

function configure() {
  if (!Object.hasOwn(games, game)) {
    changeStatus('error', 'Выберите нужную лотерею в трее FortuneCollector.');
    for (const node of document.querySelectorAll('nav, #period-toolbar, [data-panel]')) node.hidden = true;
    return;
  }
  const profile = games[game];
  document.body.dataset.game = game;
  document.title = `${profile.title} — FortuneCollector`;
  $('game-title').textContent = profile.title;
  const wordmark = $('emblem-text');
  wordmark.textContent = profile.title.replace(/ 8$/, '').toLocaleUpperCase('ru-RU');
  wordmark.setAttribute('textLength', game === 'super8' ? 152 : game === 'big8' ? 165 : 198);
  tickets = readTickets();
  renderTickets();
  renderHelp(profile);
  for (const id of ['archive-period', 'period-from', 'period-to']) $(id).addEventListener('change', changePeriod);
  $('archive-refresh').addEventListener('click', () => void loadArchive('refresh', {}));
  $('close-draw').addEventListener('click', () => $('draw-detail').close());
  $('draw-detail').addEventListener('close', () => { openDraw = null; });
  $('draw-search').addEventListener('submit', event => {
    event.preventDefault();
    showDraw(Number($('draw-query').value));
  });
  $('set-form').addEventListener('submit', event => {
    event.preventDefault();
    guarded(() => submitTicket(event.currentTarget));
  });
  $('cancel-edit').addEventListener('click', endEdit);
  $('generator-form').addEventListener('submit', event => {
    event.preventDefault();
    guarded(() => submitGenerator(event.currentTarget));
  });
  $('reset-generator').addEventListener('click', () => {
    generated = [];
    renderGenerated();
    announce('');
  });
  $('save-generated').addEventListener('click', () => guarded(() => addTickets(generated)));
  $('saved-sets').addEventListener('change', event => {
    const { active } = event.target.dataset;
    if (!active) return;
    guarded(() => writeTickets(tickets.map(ticket => ticket.id === active ? { ...ticket, active: event.target.checked } : ticket)));
  });
  $('run-check').addEventListener('click', () => guarded(() => {
    const rows = selectedRows();
    const selected = tickets.filter(ticket => ticket.active);
    if (!rows.length || !selected.length) return;
    const period = `${idLabel(rows[0].id)} – ${idLabel(rows.at(-1).id)} · ${format.format(rows.length)} тиражей`;
    report = { result: evaluate(selected, rows), page: 0, numberOfSets: selected.length, period };
    renderReport();
    $('report').scrollIntoView({ block: 'nearest' });
  }));
  document.addEventListener('click', event => guarded(() => {
    const button = event.target.closest('button');
    if (!button) return;
    const { draw, settlement, page, edit, delete: remove, saveGenerated, help } = button.dataset;
    if (help) {
      helpTopic = help;
      location.hash = 'help';
    }
    if (draw) showDraw(Number(draw));
    if (settlement) void loadArchive('settlements', { ids: [Number(settlement)] });
    if (edit) startEdit(tickets.find(ticket => ticket.id === edit));
    if (remove) {
      writeTickets(tickets.filter(ticket => ticket.id !== remove));
      if (editing === remove) endEdit();
    }
    if (saveGenerated !== undefined) addTickets([generated[Number(saveGenerated)]]);
    if (!page) return;
    if (page.startsWith('archive-')) {
      if (page === 'archive-first') archive.page = 0;
      if (page === 'archive-last') archive.page = Math.ceil(selectedRows().length / pageSize) - 1;
      if (page === 'archive-newer') archive.page--;
      if (page === 'archive-older') archive.page++;
      renderArchive();
    } else {
      report.page += page === 'report-newer' ? -1 : 1;
      renderReport();
    }
  }));
  window.addEventListener('hashchange', () => { announce(''); showTab(); });
  window.addEventListener('fortune-lottery-live', event => {
    live = event.detail ?? {};
    renderLive();
    if (live.loadArchive || (live.enabled && liveRetry)) void loadArchive('archive', undefined, true);
  });
  showTab();
  void loadArchive('archive');
}

configure();
