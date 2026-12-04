(function () {
    if (window._NLOTO || window._NLOTO_bootstrap) return;
    window._NLOTO_bootstrap = true;
    var description = 'https://raw.githubusercontent.com/vilsonv050/lotto-calc/main/Loader/current.json';
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, 12000);

    async function launch() {
        var response;
        var release;
        try {
            response = await fetch(description, {cache:'no-store', credentials:'omit', signal:controller.signal});
            if (!response.ok) throw new Error('GitHub вернул HTTP ' + response.status);
            release = await response.json();
        } finally {
            clearTimeout(timeout);
        }
        if (!release || typeof release.version !== 'string'
            || !/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/.test(release.version)
            || typeof release.commit !== 'string' || !/^[a-f0-9]{40}$/i.test(release.commit)
            || typeof release.integrity !== 'string' || !/^sha256-[A-Za-z0-9+/]{43}=$/.test(release.integrity)) {
            throw new Error('Некорректное описание выпуска NLOTO');
        }
        if (window._NLOTO) return;
        await new Promise(function (resolve, reject) {
            var script = document.createElement('script');
            var loadTimeout = setTimeout(function () { finish(new Error('Загрузчик не ответил вовремя')); }, 15000);
            function finish(error) {
                clearTimeout(loadTimeout);
                script.remove();
                if (error) reject(error);
                else resolve();
            }
            script.src = 'https://cdn.jsdelivr.net/gh/vilsonv050/lotto-calc@'
                + release.commit + '/Loader/loader.js';
            script.crossOrigin = 'anonymous';
            script.integrity = release.integrity;
            script.onerror = function () { finish(new Error('Браузер не загрузил файл NLOTO или файл не прошёл проверку')); };
            script.onload = function () {
                if (window._NLOTO && window._NLOTO.version === release.version) finish();
                else finish(new Error('Загрузчик не подтвердил запуск'));
            };
            try { document.head.appendChild(script); }
            catch (error) { finish(error); }
        });
    }

    launch().catch(function (error) {
        alert('Не удалось запустить NLOTO. ' + (error.name === 'AbortError' ? 'GitHub не ответил вовремя.' : error.message));
    }).finally(function () { window._NLOTO_bootstrap = false; });
})();
