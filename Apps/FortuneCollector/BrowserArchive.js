(() => {
    'use strict';

    const configuration = __FORTUNE_JOB_CONFIGURATION__;
    const origin = 'https://sportslottery.ru';
    const pageSize = 100;
    const maxPages = 240;
    const requestInterval = 850;
    const requestTimeout = 20000;
    const startupTimeout = 25000;
    const jobTimeout = 600000;
    const stateKey = '__fortuneBrowserArchiveJob';

    function initialError(reason) {
        return { status: 'error', reason, rateLimited: false, requests: 0, rowCount: 0 };
    }

    let pageUrl;
    try {
        pageUrl = new URL(configuration.pageUrl);
    } catch {
        return initialError('Некорректный адрес страницы архива.');
    }

    const productId = String(configuration.productId);
    const checkpoint = configuration.checkpoint;
    const historyPath = configuration.historyPath;
    const pagePath = '/draw-history/' + productId;
    if (productId !== '110052' || pageUrl.origin !== origin || pageUrl.pathname !== pagePath
        || pageUrl.username || pageUrl.password || pageUrl.search || pageUrl.hash
        || historyPath !== '/napi/v2/products/' + productId + '/draws/history'
        || !validDrawNumber(checkpoint)
        || (configuration.jobId !== undefined && typeof configuration.jobId !== 'string')) {
        return initialError('Некорректные параметры сбора архива.');
    }

    function validDrawNumber(number) {
        return Number.isInteger(number) && number > 0 && number <= 2147483647;
    }

    function archiveIsOpen() {
        return location.origin === origin && location.pathname.replace(/\/$/, '') === pagePath;
    }

    if (!archiveIsOpen()) return initialError('Открылась неожиданная страница вместо архива.');

    const now = Date.now();
    const signature = JSON.stringify([pageUrl.href, historyPath, checkpoint, configuration.jobId]);
    let state = window[stateKey];
    if (!state || state.signature !== signature) {
        if (state?.pending) state.pending.controller.abort();
        state = {
            signature,
            startedAt: now,
            ready: false,
            requests: 0,
            lastRequestAt: null,
            pending: null,
            latestDraw: null,
            oldestDraw: null,
            unchangedPages: 0,
            records: new Map(),
            result: null
        };
        window[stateKey] = state;
    }

    function progress() {
        return { requests: state.requests, rowCount: state.records.size - Number(state.records.has(checkpoint)) };
    }

    function working(reason) {
        return { status: 'working', reason, ...progress() };
    }

    function fail(reason, rateLimited = false) {
        if (state.pending) state.pending.controller.abort();
        state.pending = null;
        state.result = { status: 'error', reason, rateLimited, ...progress() };
        return state.result;
    }

    function visible(element) {
        if (!element.getClientRects().length) return false;
        const style = getComputedStyle(element);
        return style.visibility !== 'hidden' && style.display !== 'none';
    }

    function pageError() {
        const challenge = [...document.querySelectorAll(
            '#challenge-form, #cf-challenge-running, iframe[src*="challenges.cloudflare.com"], iframe[src*="/captcha"], iframe[src*="recaptcha"][src*="/bframe"], [id*="captcha" i] input'
        )].some(visible);
        const notices = [...document.querySelectorAll('h1, h2, [role="alert"], [role="alertdialog"], dialog[open], pre')]
            .filter(visible)
            .map(element => element.textContent.slice(0, 1000));
        const text = [document.title, ...notices];
        if (!state.ready) text.push(document.body?.innerText.slice(0, 1000) || '');

        if (text.some(value => /\b(?:HTTP\s*)?429\b|too many requests|слишком много запросов/i.test(value))) {
            return { reason: 'Оператор временно ограничил запросы (HTTP 429).', rateLimited: true };
        }
        const blocked = /(?:\b(?:HTTP\s*)?403\b|forbidden|access denied|request blocked|attention required|checking your browser|just a moment|verify (?:that )?you are human|вы человек|капч[аиу]|доступ (?:ограничен|запрещ[её]н)|запрос заблокирован|проверяем ваш браузер|игры временно недоступны|сайт временно недоступен|технические работы|scheduled maintenance)/iu;
        if (challenge || text.some(value => blocked.test(value))) {
            return { reason: 'Страница архива недоступна или требует проверку.', rateLimited: false };
        }
        return null;
    }

    function regularArchiveRequest() {
        for (const timing of performance.getEntriesByType('resource')) {
            if (!timing.name.startsWith(origin + historyPath + '?')) continue;
            const url = new URL(timing.name);
            if (url.pathname !== historyPath) continue;
            if (timing.responseStatus === 429 || timing.responseStatus === 403) {
                return { error: timing.responseStatus };
            }
            if (url.searchParams.get('page') === '0' && url.searchParams.get('size') === '20'
                && [200, 0, undefined].includes(timing.responseStatus)) {
                return { ready: true };
            }
        }
        return { ready: false };
    }

    function drawNumber(entry) {
        const raw = entry?.drawNum;
        const number = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
        if (String(entry?.productId) !== productId || !validDrawNumber(number)) {
            throw new Error('В источнике найден неверный номер тиража или код лотереи.');
        }
        return number;
    }

    function validDrawDate(value) {
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value)) {
            return false;
        }
        const calendarCheck = new Date(value + 'Z');
        return Number.isFinite(calendarCheck.valueOf()) && calendarCheck.toISOString().slice(0, 19) === value;
    }

    function drawRecord(entry, number) {
        const dice = entry.combination?.main;
        const totals = Array.isArray(entry.complexGames)
            ? entry.complexGames.filter(game => game?.type === 'GUESS_SUM')
            : [];
        const sum = totals.length === 1 ? totals[0].sum : null;

        if (!Array.isArray(dice) || dice.length !== 6
            || dice.some(face => !Number.isInteger(face) || face < 1 || face > 6)
            || !Number.isInteger(sum) || dice.reduce((a, b) => a + b, 0) !== sum
            || !validDrawDate(entry.drawDate)) {
            throw new Error('Тираж №' + number + ' содержит некорректное время, числа или сумму.');
        }

        return { Number: number, DrawDate: entry.drawDate, Dice: dice, Sum: sum };
    }

    function acceptRecord(entry, number) {
        if (number < checkpoint || number > state.latestDraw) return;
        const candidate = drawRecord(entry, number);
        const previous = state.records.get(number);
        if (!previous) {
            state.records.set(number, candidate);
        } else if (previous.DrawDate !== candidate.DrawDate || previous.Sum !== candidate.Sum
            || previous.Dice.some((face, index) => face !== candidate.Dice[index])) {
            throw new Error('Источник вернул разные результаты тиража №' + number + '.');
        }
    }

    function complete() {
        const ordered = [...state.records.values()].sort((a, b) => a.Number - b.Number);
        if (ordered[0]?.Number !== checkpoint) {
            return fail('В источнике не найден контрольный тираж №' + checkpoint + '.');
        }

        for (const [index, row] of ordered.entries()) {
            const expected = checkpoint + index;
            if (row.Number !== expected) return fail('В источнике пропущен тираж №' + expected + '.');
            if (index && row.DrawDate <= ordered[index - 1].DrawDate) {
                return fail('Время тиража №' + row.Number + ' нарушает порядок архива.');
            }
        }
        if (ordered.at(-1).Number !== state.latestDraw) {
            return fail('Не подтверждён весь диапазон новых тиражей.');
        }

        const [anchor, ...rows] = ordered;
        state.result = { status: 'complete', anchor, rows, latestDraw: state.latestDraw, ...progress() };
        return state.result;
    }

    function active(request) {
        return window[stateKey] === state && state.pending === request && !state.result;
    }

    async function readPage(request) {
        const url = new URL(historyPath, origin);
        url.searchParams.set('page', String(request.page));
        url.searchParams.set('size', String(pageSize));

        try {
            const response = await fetch(url.href, { mode: 'same-origin', signal: request.controller.signal });
            if (!active(request)) return;

            if (!archiveIsOpen()) return fail('Страница архива сменилась во время запроса.');
            const actualUrl = new URL(response.url);
            if (actualUrl.origin !== origin || actualUrl.pathname !== historyPath) {
                return fail('Источник перенаправил запрос на неожиданный адрес.');
            }
            if (response.status !== 200) {
                return fail('Источник вернул HTTP ' + response.status + '.', response.status === 429);
            }
            const contentType = response.headers.get('content-type') || '';
            if (!/^(?:application|text)\/(?:json|[\w.-]+\+json)(?:\s*;|$)/i.test(contentType)) {
                return fail('Источник вернул страницу вместо данных архива.');
            }
            if (Number(response.headers.get('content-length')) > 2000000) {
                return fail('Ответ источника превышает допустимый размер страницы.');
            }

            const text = await response.text();
            if (!active(request)) return;
            if (!archiveIsOpen()) return fail('Страница архива сменилась во время чтения данных.');
            const blocked = pageError();
            if (blocked) return fail(blocked.reason, blocked.rateLimited);
            if (text.length > 2000000 || /^\s*</.test(text)) {
                return fail('Источник вернул неожиданную страницу или слишком большой ответ.');
            }

            const payload = JSON.parse(text);
            const count = payload?.totalElements;
            const expectedLength = Math.min(pageSize, count - request.page * pageSize);
            if (payload?.number !== request.page || payload.size !== pageSize || !Number.isInteger(count)
                || expectedLength < 1 || payload.totalPages !== Math.ceil(count / pageSize)
                || !Array.isArray(payload.content) || payload.content.length !== expectedLength) {
                return fail('Источник вернул неподтверждённую страницу архива.');
            }

            const numbers = payload.content.map(drawNumber);
            if (numbers.some((number, index) => index > 0 && number > numbers[index - 1])) {
                return fail('Источник вернул записи в неверном порядке.');
            }
            if (state.latestDraw === null) {
                state.latestDraw = numbers[0];
                if (state.latestDraw < checkpoint) {
                    return fail('Источник пока показывает тираж ниже контрольного №' + checkpoint + '.');
                }
            }

            const oldest = numbers.at(-1);
            if (state.oldestDraw === null || oldest < state.oldestDraw) {
                state.oldestDraw = oldest;
                state.unchangedPages = 0;
            } else {
                state.unchangedPages += 1;
            }

            payload.content.forEach((entry, index) => acceptRecord(entry, numbers[index]));
            state.pending = null;
            if (state.records.has(checkpoint) || state.oldestDraw <= checkpoint) {
                complete();
            } else if (state.unchangedPages >= 2 || request.page + 1 >= payload.totalPages) {
                fail('Листание архива не дошло до контрольного тиража №' + checkpoint + '.');
            }
        } catch (error) {
            if (active(request)) {
                fail('Не удалось прочитать архив: ' + (error instanceof Error ? error.message : String(error)));
            }
        }
    }

    try {
        if (state.result) return state.result;
        const blocked = pageError();
        if (blocked) return fail(blocked.reason, blocked.rateLimited);
        if (now - state.startedAt > jobTimeout) return fail('Истекло время проверки архива.');
        if (!state.ready) {
            const archive = regularArchiveRequest();
            if (archive.error) {
                return fail('Штатный запрос архива вернул HTTP ' + archive.error + '.', archive.error === 429);
            }
            if (!archive.ready) {
                return now - state.startedAt > startupTimeout
                    ? fail('Штатный запрос архива на открытой странице не подтверждён.')
                    : working('Ожидание штатного ответа страницы архива.');
            }
            state.ready = true;
        }

        if (state.pending) {
            return now - state.pending.startedAt > requestTimeout
                ? fail('Источник не ответил за отведённое время.')
                : working('Ожидание страницы архива.');
        }
        if (state.requests >= maxPages) return fail('Достигнут предел страниц архива за один цикл.');
        if (state.lastRequestAt !== null && now - state.lastRequestAt < requestInterval) {
            return working('Пауза между запросами архива.');
        }

        const request = { page: state.requests, startedAt: now, controller: new AbortController() };
        state.requests += 1;
        state.pending = request;
        state.lastRequestAt = now;
        void readPage(request);
        return working('Запрошена страница архива №' + (request.page + 1) + '.');
    } catch (error) {
        return fail(error instanceof Error ? error.message : String(error));
    }
})()
