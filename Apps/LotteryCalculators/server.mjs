import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appDirectory = dirname(fileURLToPath(import.meta.url));
const settingsDirectory = join(process.env.LOCALAPPDATA ?? homedir(), "LotteryCalculators");
const cacheDirectory = process.env.LOTTERY_CALCULATORS_DATA_DIR ?? settingsDirectory;
const sourcesPath = process.env.LOTTERY_CALCULATORS_SOURCES ?? join(settingsDirectory, "sources.json");
const maximumDrawId = 999_999;
const settlementLimit = 20;
const refreshLimit = 8;
const officialHost = "https://nloto.ru";
const games = {
  top: {
    key: "top",
    productId: "107011",
    slug: "digital-12x24",
    sizes: [12],
    maximums: [24],
    archives: [
      { name: "Топ 12х24 · ранняя история", setting: "topHistory" },
      { name: "Топ 12х24 · основной архив", setting: "topCurrent" },
    ],
  },
  trilogy: {
    key: "trilogy",
    productId: "102141",
    slug: "digital-trilogy",
    sizes: [4, 2, 1],
    maximums: [24, 8, 3],
    archives: [
      { name: "Трилогия · основной архив", setting: "trilogy" },
    ],
  },
};

const staticFiles = new Map([
  ["/", ["top.html", "text/html; charset=utf-8"]],
  ["/top.html", ["top.html", "text/html; charset=utf-8"]],
  ["/trilogy.html", ["trilogy.html", "text/html; charset=utf-8"]],
  ["/ui.mjs", ["ui.mjs", "text/javascript; charset=utf-8"]],
  ["/math.mjs", ["math.mjs", "text/javascript; charset=utf-8"]],
  ["/help.mjs", ["help.mjs", "text/javascript; charset=utf-8"]],
  ["/generator.mjs", ["generator.mjs", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
]);

const apiMethods = new Map([
  ["/api/archive", "GET"],
  ["/api/refresh", "POST"],
  ["/api/settlements", "POST"],
]);
const inProgress = new Set();
const stateByGame = new Map();

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function isDrawId(value) {
  return Number.isInteger(value) && value > 0 && value <= maximumDrawId;
}

function isDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validFields(fields, game) {
  return Array.isArray(fields) && fields.length === game.sizes.length &&
    fields.every((field, index) => Array.isArray(field) &&
      field.length === game.sizes[index] && new Set(field).size === field.length &&
      field.every((number) => Number.isInteger(number) && number >= 1 && number <= game.maximums[index]));
}

function sameDraw(left, right) {
  return left.date === right.date && left.fields.every((field, index) =>
    field.length === right.fields[index]?.length && field.every((value, position) =>
      value === right.fields[index][position]));
}

function parseIni(text, game, filename) {
  const rows = new Map();
  const header = new Map();
  let badRows = 0;
  let section = "";
  let foundData = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("[") && line.endsWith("]")) {
      section = line.toLowerCase();
      foundData ||= section === "[data]";
      continue;
    }
    if (section === "[lottery]") {
      const property = /^(GUID|Pools)\s*=\s*(.+)$/i.exec(line);
      if (property) header.set(property[1].toLowerCase(), property[2]);
    }
    if (section !== "[data]" || !line || line.startsWith(";") || line.startsWith("#")) continue;
    const match = /^(\d{4})(\d{2})(\d{2})\d{3}\s*=\s*(\d{1,6})\s*,\s*(.*)$/.exec(line);
    if (!match) {
      badRows += 1;
      continue;
    }
    const date = `${match[1]}-${match[2]}-${match[3]}`;
    const id = Number(match[4]);
    const values = match[5].split(",").map((value) => /^\d{1,2}$/.test(value.trim()) ? Number(value) : NaN);
    let offset = 0;
    const fields = game.sizes.map((size) => {
      const field = values.slice(offset, offset + size);
      offset += size;
      return field;
    });
    if (offset !== values.length || !isDate(date) || !isDrawId(id) || !validFields(fields, game)) {
      badRows += 1;
      continue;
    }
    const row = { id, date, fields };
    const existing = rows.get(id);
    if (existing && !sameDraw(existing, row)) {
      badRows += 1;
      continue;
    }
    rows.set(id, row);
  }
  if (!foundData) throw new Error("отсутствует раздел [Data]");
  const configuredPools = game.sizes.map((size, index) => `1,${game.maximums[index]},${size},0`).join(":");
  if (header.get("guid")?.toUpperCase() !== filename.slice(0, -4).toUpperCase() ||
    header.get("pools") !== configuredPools) {
    throw new Error("идентификатор или поля INI не соответствуют этой лотерее");
  }
  return { rows, badRows };
}

async function readArchiveText(path) {
  let timeout;
  try {
    return await Promise.race([
      readFile(path, { encoding: "utf8", signal: AbortSignal.timeout(8_000) }),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("NAS не ответил вовремя")), 9_000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

async function readNetworkArchive(game) {
  const rows = new Map();
  const warnings = [];
  const sources = [];
  let settings;
  try {
    settings = JSON.parse((await readFile(sourcesPath, "utf8")).replace(/^\uFEFF/, ""));
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("ожидается объект JSON");
  } catch (error) {
    const keys = game.archives.map(({ setting }) => setting).join(", ");
    warnings.push(error.code === "ENOENT"
      ? `Укажите полные пути к файлам INI в ${sourcesPath}. Поля для этой игры: ${keys}. Свежие тиражи можно сверить с сайтом.`
      : `Не удалось прочитать настройки архивов ${sourcesPath}. Проверьте формат JSON и поля ${keys}.`);
    return { rows, warnings, sources };
  }
  const inputs = await Promise.all(game.archives.map(async ({ name, setting }) => {
    const path = settings[setting];
    if ((path === undefined || path === null || path === "") && setting === "topHistory") return null;
    if (typeof path !== "string" || !isAbsolute(path) || !/\.ini$/i.test(path)) {
      warnings.push(`${name}: укажите полный путь к файлу INI в поле ${setting}.`);
      return null;
    }
    try {
      return { name, path, ...parseIni(await readArchiveText(path), game, basename(path)) };
    } catch (error) {
      return { name, path, error };
    }
  }));
  for (const input of inputs) {
    if (input === null) continue;
    const { name, path } = input;
    if (input.error) {
      warnings.push(`${name}: файл недоступен или не читается (${input.error.code ?? input.error.message}).`);
      sources.push({ name, path, count: 0, first: null, last: null });
      continue;
    }
    let conflicts = 0;
    let first = Infinity;
    let last = 0;
    for (const row of input.rows.values()) {
      const existing = rows.get(row.id);
      if (existing && !sameDraw(existing, row)) {
        conflicts += 1;
      } else {
        rows.set(row.id, row);
      }
      first = Math.min(first, row.id);
      last = Math.max(last, row.id);
    }
    if (input.badRows) warnings.push(`${name}: пропущено строк с ошибками — ${input.badRows}.`);
    if (conflicts) warnings.push(`${name}: конфликтов с другим INI-файлом — ${conflicts}.`);
    if (!last) warnings.push(`${name}: завершённых тиражей в файле нет.`);
    sources.push({ name, path, count: input.rows.size, first: last ? first : null, last: last || null });
  }
  return { rows, warnings, sources };
}

function cachePath(game) {
  return resolve(cacheDirectory, `${game.key}-official-v1.json`);
}

async function loadGameState(game) {
  const state = { official: new Map(), latestOfficial: null, lastChecked: null, warning: null };
  try {
    const stored = JSON.parse(await readFile(cachePath(game), "utf8"));
    if (stored?.version !== 1 || !Array.isArray(stored.rows)) {
      throw new Error("неизвестный формат кэша");
    }
    for (const row of stored.rows) {
      if (!isDrawId(row?.id) || !isDate(row?.date) || !validFields(row?.fields, game)) continue;
      state.official.set(row.id, row);
      state.latestOfficial = Math.max(state.latestOfficial ?? 0, row.id);
    }
    if (isDrawId(stored.latestOfficial)) state.latestOfficial = Math.max(state.latestOfficial ?? 0, stored.latestOfficial);
    if (typeof stored.lastChecked === "string") state.lastChecked = stored.lastChecked;
  } catch (error) {
    if (error.code !== "ENOENT") state.warning = "Локальный кэш сайта не прочитан. Архив NAS доступен отдельно.";
  }
  return state;
}

function currentState(game) {
  if (!stateByGame.has(game.key)) stateByGame.set(game.key, loadGameState(game));
  return stateByGame.get(game.key);
}

async function storeGameState(game, state) {
  const destination = cachePath(game);
  const temporary = `${destination}.${randomUUID()}.tmp`;
  await mkdir(dirname(destination), { recursive: true });
  const document = {
    version: 1,
    latestOfficial: state.latestOfficial,
    lastChecked: state.lastChecked,
    rows: [...state.official.values()],
  };
  try {
    await writeFile(temporary, JSON.stringify(document), { encoding: "utf8", flag: "wx" });
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function officialPage(game, drawId) {
  const path = `/lottery/${game.slug}/history${drawId ? `/${String(drawId).padStart(6, "0")}` : ""}`;
  const response = await fetch(officialHost + path, {
    headers: { Accept: "text/html" },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`официальный сайт вернул HTTP ${response.status}`);
  const document = await response.text();
  const data = /<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(document);
  if (!data) throw new Error("на официальной странице нет данных тиражей");
  return JSON.parse(data[1])?.props?.pageProps;
}

function decodeOfficialResult(record, game, isDetail = false) {
  if (!record || String(record.productId) !== game.productId) return null;
  const id = Number(isDetail ? record.drawNumber : record.drawNum);
  const date = String(record.drawDate ?? "").slice(0, 10);
  const time = String(record.drawDate ?? "").slice(11, 16);
  const combination = isDetail ? record : record.combination;
  const fields = [combination?.main, combination?.sub, combination?.third].slice(0, game.sizes.length);
  if (!isDrawId(id) || !isDate(date) || !validFields(fields, game)) return null;
  const row = { id, date, fields };
  if (/^\d{2}:\d{2}$/.test(time)) row.time = time;
  if (Number.isFinite(record.basePrice) && record.basePrice > 0) row.price = record.basePrice;
  const jackpot = isDetail ? record.jackpotAmount : record.jackpot;
  if (Number.isFinite(jackpot) && jackpot > 0) row.jackpot = jackpot;
  return row;
}

function actualPayouts(details, game) {
  const payouts = {};
  for (const category of details) {
    const amount = category?.ticketWinAmount;
    if (!Number.isFinite(amount) || amount <= 0 ||
      !Number.isInteger(category.winCombinationCount) || category.winCombinationCount <= 0) continue;
    const first = category.guessedNumberMainFieldCount;
    if (!Number.isInteger(first) || first < 0 || first > game.sizes[0]) continue;
    if (game.key === "top") {
      const other = category.secondGuessedNumberMainFieldCount;
      if (!Number.isInteger(other) || other < 0 || other > game.sizes[0] || first + other !== 12) continue;
      payouts[String(first)] = amount;
      payouts[String(other)] = amount;
    } else {
      const second = category.guessedNumberAdditionalFieldCount;
      const third = category.guessedNumberThirdFieldCount;
      if (!Number.isInteger(second) || second < 0 || second > game.sizes[1] ||
        !Number.isInteger(third) || third < 0 || third > game.sizes[2]) continue;
      payouts[[first, second, third].join("+")] = amount;
    }
  }
  return payouts;
}

async function websiteRecent(game) {
  const props = await officialPage(game);
  const query = props?.dehydratedState?.queries?.find((entry) =>
    entry.queryKey?.[0] === `/api/v2/products/${game.productId}/draws/history`);
  const pages = query?.state?.data?.pages;
  if (!Array.isArray(pages)) throw new Error("формат архива на сайте изменился");
  const reviewed = pages.flatMap((page) => page.content ?? [])
    .filter((record) => isDate(String(record.datePublicationResults ?? "").slice(0, 10)))
    .map((record) => decodeOfficialResult(record, game)).filter(Boolean);
  if (!reviewed.length) throw new Error("на сайте не найдено завершённых тиражей");
  return reviewed.sort((left, right) => left.id - right.id);
}

async function websiteDetail(game, id) {
  const props = await officialPage(game, id);
  const record = props?.drawHistory;
  const row = decodeOfficialResult(record, game, true);
  if (!row || row.id !== id || !isDate(String(record.datePublicationResults ?? "").slice(0, 10))) {
    throw new Error("карточка не подтвердила завершённый тираж");
  }
  if (row.price && Array.isArray(record.digitalDetails) && record.digitalDetails.length) {
    row.verified = true;
    row.payouts = actualPayouts(record.digitalDetails, game);
    const jackpot = record.digitalDetails.find((category) => category?.categoryNumber === 1);
    if (Number.isSafeInteger(jackpot?.winCombinationCount) && jackpot.winCombinationCount > 0 &&
      Number.isFinite(jackpot.sumWinAmount) && jackpot.sumWinAmount > 0) {
      row.jackpotSettlement = { winners: jackpot.winCombinationCount, pool: jackpot.sumWinAmount };
    }
  }
  return row;
}

function recordOfficial(state, row, networkArchive) {
  const local = networkArchive.rows.get(row.id);
  const previous = state.official.get(row.id);
  if ((local && !sameDraw(local, row)) || (previous && !sameDraw(previous, row))) return false;
  state.official.set(row.id, { ...previous, ...row });
  state.latestOfficial = Math.max(state.latestOfficial ?? 0, row.id);
  return true;
}

function firstMissingIds(rows, start, end, limit) {
  const missing = [];
  for (let id = start; id <= end && missing.length < limit; id += 1) {
    if (!rows.has(id)) missing.push(id);
  }
  return missing;
}

function pageSnapshot(game, networkArchive, state, report = {}) {
  const merged = new Map(networkArchive.rows);
  const warnings = [...networkArchive.warnings];
  if (state.warning) warnings.push(state.warning);
  let conflicts = 0;
  for (const remote of state.official.values()) {
    const local = merged.get(remote.id);
    if (local && !sameDraw(local, remote)) {
      conflicts += 1;
    } else {
      merged.set(remote.id, { ...local, ...remote });
    }
  }
  if (conflicts) warnings.push(`Числа из NAS и сайта расходятся в ${conflicts} тиражах. В выборке оставлены строки NAS.`);
  if (report.warnings) warnings.push(...report.warnings);
  const rows = [...merged.values()].sort((left, right) => left.id - right.id);
  const latestLocal = Math.max(0, ...networkArchive.sources.map((row) => row.last ?? 0)) || null;
  const earliest = latestLocal ?? rows[0]?.id ?? state.latestOfficial;
  const span = (state.latestOfficial && earliest) ? Math.max(0, state.latestOfficial - earliest) : 0;
  const known = span ? rows.filter((row) => row.id > earliest && row.id <= state.latestOfficial).length : 0;
  return {
    game: game.key, rows, sources: networkArchive.sources, warnings, latestLocal,
    latestOfficial: state.latestOfficial, lastChecked: state.lastChecked,
    missingCount: span - known, pendingSettlements: rows.filter((row) => !row.verified).length,
    ...report.meta,
  };
}

async function enrichIds(game, ids, networkArchive, state) {
  const unresolved = [];
  let enrichedCount = 0;
  let conflicts = 0;
  for (let offset = 0; offset < ids.length; offset += 3) {
    const outcomes = await Promise.allSettled(ids.slice(offset, offset + 3).map((id) => websiteDetail(game, id)));
    outcomes.forEach((outcome, index) => {
      const id = ids[offset + index];
      if (outcome.status !== "fulfilled") {
        unresolved.push(id);
        return;
      }
      if (!recordOfficial(state, outcome.value, networkArchive)) {
        conflicts += 1;
        unresolved.push(id);
        return;
      }
      if (outcome.value.verified) {
        enrichedCount += 1;
      } else {
        unresolved.push(id);
      }
    });
  }
  return { enrichedCount, conflicts, unresolved };
}

async function archiveAction(game, state, networkArchive, path, request) {
  const warnings = [];
  const meta = {};
  if (path === "/api/refresh") {
    let recent;
    try {
      recent = await websiteRecent(game);
    } catch {
      warnings.push("Свежие тиражи с официального сайта не получены. Показаны сохранённые данные.");
      return pageSnapshot(game, networkArchive, state, { warnings, meta: { newCount: 0, enrichedCount: 0, refreshFailed: true } });
    }
    state.lastChecked = new Date().toISOString();
    state.latestOfficial = Math.max(state.latestOfficial ?? 0, recent.at(-1).id);
    const knownBefore = new Set([...networkArchive.rows.keys(), ...state.official.keys()]);
    let conflicts = 0;
    for (const row of recent) {
      if (!recordOfficial(state, row, networkArchive)) conflicts += 1;
    }
    const latestLocal = Math.max(0, ...networkArchive.sources.map((source) => source.last ?? 0));
    const nextId = Math.max(latestLocal, state.latestOfficial ?? 0) + 1;
    let directEnrichment = 0;
    if (isDrawId(nextId)) {
      // The public list can lag behind a completed draw's official detail page.
      const next = await websiteDetail(game, nextId).catch(() => null);
      if (next && recordOfficial(state, next, networkArchive)) directEnrichment = Number(Boolean(next.verified));
    }
    const knownNow = new Set([...networkArchive.rows.keys(), ...state.official.keys()]);
    const firstToCheck = latestLocal ? latestLocal + 1 : recent[0].id;
    const missingIds = firstMissingIds(knownNow, firstToCheck, state.latestOfficial, refreshLimit);
    const detailIds = recent.toReversed()
      .filter((row) => !state.official.get(row.id)?.verified)
      .map((row) => row.id)
      .slice(0, Math.max(0, refreshLimit - missingIds.length - directEnrichment));
    const enriched = await enrichIds(game, [...missingIds, ...detailIds], networkArchive, state);
    if (conflicts + enriched.conflicts) warnings.push("Найдены несовпадающие результаты. Результаты NAS сохранены.");
    if (enriched.unresolved.length) warnings.push(`Нет подтверждённых карточек или выплат по ${enriched.unresolved.length} запрошенным тиражам.`);
    meta.newCount = [...state.official.keys()].filter((id) => !knownBefore.has(id)).length;
    meta.enrichedCount = enriched.enrichedCount + directEnrichment;
  } else {
    const body = await readRequestJson(request);
    if (!Array.isArray(body?.ids) || body.ids.length < 1 || body.ids.length > settlementLimit ||
      !body.ids.every(isDrawId)) {
      throw new RequestError(400, `Укажите от 1 до ${settlementLimit} номеров тиражей.`);
    }
    const ids = [...new Set(body.ids)];
    const unavailable = ids.filter((id) => !networkArchive.rows.has(id) && !state.official.has(id));
    const details = ids.filter((id) => !unavailable.includes(id) && !state.official.get(id)?.verified);
    const enriched = await enrichIds(game, details, networkArchive, state);
    meta.requestedCount = ids.length;
    meta.enrichedCount = enriched.enrichedCount;
    meta.unresolvedIds = [...unavailable, ...enriched.unresolved];
    if (enriched.conflicts) warnings.push("Несовпадающие результаты сайта пропущены при сверке.");
  }
  if (meta.newCount || meta.enrichedCount || path === "/api/refresh") {
    try {
      await storeGameState(game, state);
      state.warning = null;
    } catch {
      state.warning = "Результаты доступны до закрытия приложения. Локальный кэш не записан.";
    }
  }
  return pageSnapshot(game, networkArchive, state, { warnings, meta });
}

async function readRequestJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? "")) {
    throw new RequestError(415, "Ожидается запрос в формате JSON.");
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 8_192) throw new RequestError(413, "Слишком большой запрос.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RequestError(400, "Не удалось прочитать список номеров тиражей.");
  }
}

function allowedLoopbackHost(value, port) {
  return value === `127.0.0.1:${port}` || value === `localhost:${port}`;
}

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function checkRequestOrigin(request) {
  const origin = request.headers.origin;
  if ((origin && origin !== `http://${request.headers.host}`) ||
    (request.headers["sec-fetch-site"] && !["same-origin", "none"].includes(request.headers["sec-fetch-site"]))) {
    throw new RequestError(403, "Этот запрос разрешён только из локального калькулятора.");
  }
}

async function handleRequest(request, response, port) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  if (!allowedLoopbackHost(request.headers.host, port) || !request.url?.startsWith("/") ||
    request.url.startsWith("//")) throw new RequestError(403, "Доступен только локальный адрес.");
  const url = new URL(request.url, `http://${request.headers.host}`);
  if (url.pathname === "/favicon.ico" && ["GET", "HEAD"].includes(request.method)) {
    response.writeHead(204).end();
    return;
  }
  const file = staticFiles.get(url.pathname);
  const method = apiMethods.get(url.pathname);
  if (file) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD");
      throw new RequestError(405, "Метод не поддерживается.");
    }
    let data;
    try {
      data = await readFile(join(appDirectory, file[0]));
    } catch (error) {
      if (error.code === "ENOENT") throw new RequestError(404, "Страница ещё не собрана.");
      throw error;
    }
    response.writeHead(200, { "Content-Type": file[1], "Content-Length": data.length });
    response.end(request.method === "HEAD" ? undefined : data);
    return;
  }
  if (!method) throw new RequestError(404, "Адрес не найден.");
  if (request.method !== method) {
    response.setHeader("Allow", method);
    throw new RequestError(405, "Метод не поддерживается.");
  }
  checkRequestOrigin(request);
  const gameKey = url.searchParams.get("game");
  if (!Object.hasOwn(games, gameKey)) throw new RequestError(400, "Выберите лотерею.");
  const game = games[gameKey];
  if (method === "POST" && inProgress.has(gameKey)) {
    throw new RequestError(409, "Сверка этой лотереи уже идёт.");
  }
  if (method === "POST") inProgress.add(gameKey);
  try {
    const [state, networkArchive] = await Promise.all([currentState(game), readNetworkArchive(game)]);
    const snapshot = method === "GET"
      ? pageSnapshot(game, networkArchive, state)
      : await archiveAction(game, state, networkArchive, url.pathname, request);
    sendJson(response, 200, snapshot);
  } finally {
    if (method === "POST") inProgress.delete(gameKey);
  }
}

function portArgument() {
  const args = process.argv.slice(2);
  const argument = args.find((value) => value.startsWith("--port="));
  const optionIndex = args.indexOf("--port");
  const port = Number(argument?.slice(7) ??
    (optionIndex >= 0 ? args[optionIndex + 1] : undefined) ?? process.env.LOTTERY_CALCULATORS_PORT ?? 8765);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error("Неверный номер порта.");
  return port;
}

const port = portArgument();
const server = createServer((request, response) => {
  handleRequest(request, response, port).catch((error) => {
    if (response.headersSent) {
      response.end();
    } else if (error instanceof RequestError) {
      sendJson(response, error.status, { error: error.message });
    } else {
      console.error("Ошибка калькулятора:", error);
      sendJson(response, 500, { error: "Не удалось выполнить локальный запрос." });
    }
  });
});
server.listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}`));
