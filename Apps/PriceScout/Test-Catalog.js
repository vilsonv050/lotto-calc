'use strict';

// Run with Node.js 18+. Add --live to fetch the public catalog on both refreshes.
// The first opening always simulates the list from before PriceScout was added.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');

const root = resolve(__dirname, '../..');
const read = path => readFileSync(resolve(root, path), 'utf8').replace(/^\uFEFF/, '');
const base = 'https://raw.githubusercontent.com/vilsonv050/lotto-calc/';
const setup = 'Apps/PriceScout/Setup.exe';

function element(tagName) {
    return {
        tagName, children: [], style: {},
        setAttribute(key, value) { this[key] = value; },
        appendChild(child) { this.children.push(child); return child; },
        replaceChildren(fragment) { this.children = fragment.children.slice(); }
    };
}

function loaderCode() {
    // Only execute the catalog UI, never the script manager or its auto-updater.
    const source = read('Loader/loader.js');
    const lines = source.split(/\r?\n/);
    const constants = ['GH_OWNER', 'GH_REPO', 'GH_BRANCH'].map(name => {
        const match = source.match(new RegExp("var " + name + "\\s*=\\s*'[^']+';"));
        assert.ok(match, 'Missing loader constant ' + name);
        return match[0];
    });
    const names = ['repoRawUrl', 'versionParts', 'validateAppCatalog', 'addAppRow', 'createApplicationsTab'];
    const functions = names.map(name => {
        const start = lines.findIndex(line => line.startsWith('function ' + name + '('));
        const end = lines.findIndex((line, i) => i > start && line.trimEnd() === '}');
        assert.ok(start >= 0 && end > start, 'Missing loader function ' + name);
        return lines.slice(start, end + 1).join('\n');
    });
    // These helpers share a single minified line with other loader code.
    const start = source.indexOf('function githubError(');
    const end = source.indexOf('function repoApiUrl(', start);
    assert.ok(start >= 0 && end > start, 'Missing GitHub request helpers');
    return [...constants, source.slice(start, end), ...functions].join('\n');
}

async function main() {
    const catalog = JSON.parse(read('Apps/catalog.json'));
    const previous = { ...catalog, apps: catalog.apps.filter(app => app.name !== 'PriceScout') };
    const live = process.argv.includes('--live');
    const version = read('Apps/PriceScout/VERSION').trim();
    const hash = createHash('sha256').update(readFileSync(resolve(root, setup))).digest('hex');
    let requests = 0;
    const context = {
        document: { createElement: element, createDocumentFragment: () => element('fragment') },
        fetch: async (url, options) => {
            const request = new URL(url);
            request.search = ''; // Allow a cache-busting query supplied by the loader.
            assert.equal(request.href, base + 'main/Apps/catalog.json');
            assert.equal(options.cache, 'no-store');
            assert.equal(options.credentials, 'omit');
            if (++requests === 1) return { ok: true, json: async () => previous };
            if (!live) return { ok: true, json: async () => catalog };
            return fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(20000) });
        }
    };
    vm.runInNewContext(loaderCode(), context, { filename: 'Loader/loader.js', timeout: 1000 });
    const tab = context.createApplicationsTab();
    const [heading, refresh, status, list] = tab.element.children[0].children;
    assert.equal(heading.textContent, 'Приложения');
    assert.equal(refresh.textContent, 'Обновить список');
    tab.show();
    await new Promise(setImmediate); // show() starts the initial load without returning its promise.
    assert.equal(status.textContent, '', status.textContent);
    assert.equal(requests, 1);
    assert.deepEqual(list.children.map(row => row.children[0].textContent),
        previous.apps.map(app => app.name + ' ' + app.version));
    tab.show();
    assert.equal(requests, 1, 'Expected the already opened tab to retain the old list');
    for (let click = 1; click <= 2; click++) {
        assert.equal(refresh.disabled, false);
        await refresh.onclick();
        assert.equal(status.textContent, '', 'NLOTO rejected the catalog: ' + status.textContent);
        assert.equal(requests, 1 + click, 'Each refresh must reload the catalog');
        assert.equal(list.children.length, catalog.apps.length);
        checkRows(list, catalog, version, hash, click === 2);
        console.log('PASS', live ? 'live' : 'local', refresh.textContent, click, 'no duplicates');
    }
    console.log('PASS PriceScout Setup.exe SHA-256', hash);
}

function checkRows(list, catalog, version, hash, printLinks) {
    for (const name of ['FortuneCollector', 'PriceScout']) {
        const entries = catalog.apps.filter(app => app.name === name);
        assert.equal(entries.length, 1, 'Expected exactly one entry for ' + name);
        const [app] = entries;
        if (name === 'PriceScout') {
            assert.equal(app.version, version, 'PriceScout version differs from VERSION');
            assert.equal(app.platform, 'Windows x64');
            assert.equal(app.path, setup);
            assert.equal(app.sha256.toLowerCase(), hash, 'PriceScout installer SHA-256 mismatch');
        }
        const title = name + ' ' + app.version;
        const rows = list.children.filter(row => row.children[0].textContent === title);
        assert.equal(rows.length, 1, 'Expected exactly one NLOTO row for ' + title);
        const [details, link] = rows[0].children;
        assert.equal(details.children[0].textContent, app.platform);
        assert.equal(link.tagName, 'a');
        assert.equal(link.textContent, 'Скачать');
        assert.equal(link.download, app.path.split('/').pop());
        assert.equal(link.href, base + app.commit + '/' + app.path);
        assert.equal(link.title, 'SHA-256: ' + app.sha256);
        if (printLinks) console.log('PASS', title, link.href);
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
