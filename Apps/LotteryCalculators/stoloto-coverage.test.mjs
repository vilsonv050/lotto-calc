// Read the same registries as the tray. A fixed list of today's games would
// leave the next calculator untested even though all existing tests passed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {bindHorizon, captureHorizon} from './stoloto-common.mjs';
import {instantGames} from './stoloto-instant-ui.mjs';
import {parseSeriesCount, series} from './stoloto-instant-math.mjs';
import {games as bonusGames} from './stoloto-bonus-ui.mjs';

const files = readdirSync(new URL('.', import.meta.url));
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const windows = read('../FortuneCollector/LotteryCalculatorWindow.cs');
const build = read('../FortuneCollector/Build.ps1');
const publish = read('../FortuneCollector/Publish-Release.ps1');

function registry(name) {
  const body = windows.match(new RegExp('\\b' + name + '\\s*=\\s*\\{([^}]*)\\}\\s*;'))?.[1];
  assert.ok(body, 'Missing tray registry ' + name);
  const keys = body.split(',').map(x => x.trim()).filter(Boolean);
  assert.ok(keys.length, 'Empty registry ' + name);
  return keys.map(k => {
    assert.match(k, /^"stoloto[\w-]+"$/, 'Unrecognised key in ' + name);
    return JSON.parse(k);
  });
}

const draws = registry('StolotoKeys');
const instant = registry('InstantKeys');
const bonus = registry('BonusKeys');

function packaged(name) {
  assert.ok(files.includes(name), 'Missing file ' + name);
  for (const manifest of [build, publish]) {
    assert.ok(manifest.includes("'" + name + "'"), 'Missing build or release entry for ' + name);
  }
  return read(name);
}

test('Stoloto calculators in the tray, HTML pages and game registries agree', () => {
  for (const suite of ['stoloto-common', 'stoloto-instant-math', 'stoloto-bonus-log']) {
    assert.ok(files.includes(suite + '.test.mjs'), 'Missing shared regression tests for ' + suite);
  }
  const all = [...draws,...instant,...bonus];
  assert.equal(new Set(all).size, all.length, 'Duplicate calculator key');
  assert.deepEqual(files.filter(x => /^stoloto.*\.html$/.test(x)).sort(),
    [...draws, 'stoloto-instant', 'stoloto-bonus'].map(x => x + '.html').sort());
  assert.deepEqual(instantGames.map(g => 'stoloto' + g.key).sort(), [...instant].sort());
  assert.deepEqual(Object.keys(bonusGames).sort(), [...bonus].sort());
  for (const group of ['stoloto-instant','stoloto-bonus']) {
    assert.ok(packaged(group + '.html').includes('/' + group + '-ui.mjs'));
    packaged(group + '-ui.mjs');
  }
  assert.ok(packaged('stoloto-instant.html').includes('id="theme-notice"'));
  assert.ok(packaged('stoloto-instant-ui.mjs').includes('id="series-count"'));
});

for (const key of draws) test(key + ' uses the guarded archive and forecast inputs', () => {
  const html = packaged(key + '.html');
  assert.ok(html.includes('/' + key + '.mjs'));
  for (const id of ['from','to','horizon']) assert.ok(html.includes('id="' + id + '"'), id);
  const entry = packaged(key + '.mjs');
  // A game can delegate all form events to a family UI module.
  const delegated = [...entry.matchAll(/from\s*['"]\.\/(stoloto[\w-]*-ui\.mjs)['"]/g)];
  const controllers = [entry, ...delegated.map(m => packaged(m[1]))];
  assert.ok(controllers.some(src => /from\s*['"]\.\/stoloto-common\.mjs['"]/.test(src) &&
    /\bstartArchive\s*\(/.test(src) && /\bbindHorizon\s*\(/.test(src)), 'Missing shared guards');

  const input = html.match(/<input\b[^>]*\bid="horizon"[^>]*>/)?.[0];
  assert.match(input, /\btype="number"/);
  const max = Number(input?.match(/\bmax="(\d+)"/)?.[1]);
  assert.ok(Number.isSafeInteger(max) && max > 0);
  const field = new EventTarget();
  let applied = 1;
  globalThis.document = {getElementById: id => id === 'horizon' ? field : null};
  try {
    bindHorizon(() => applied, value => { applied = value; });
    function edit(value, valid) {
      field.value = String(value);
      field.valueAsNumber = value;
      field.validity = {valid};
      field.dispatchEvent(new Event('input'));
    }
    edit(max, true);
    const pending = captureHorizon();
    assert.equal(pending(), true);
    for (const n of [0, max + 1, 1.5, NaN]) {
      edit(n, false);
      assert.equal(captureHorizon(), null);
      assert.equal(applied, max);
    }
    edit(max, true);
    assert.equal(pending(), false, 'Edits must invalidate pending verification');
    assert.equal(captureHorizon()(), true);
  } finally { delete globalThis.document; }
});

for (const game of instantGames) test(game.key + ' rejects malformed ticket counts and prices valid series', () => {
  packaged('stoloto' + game.key + '.mjs');
  for (const raw of ['1/2','1\n000','1\r\n000','1↵000','1e3','1001']) {
    assert.equal(parseSeriesCount(raw), null);
  }
  for (const raw of ['1 000','1\u00a0000','1000']) {
    assert.equal(series(game, parseSeriesCount(raw)).cost, 1000 * game.price);
  }
});

for (const [key, game] of Object.entries(bonusGames)) test(key + ' has a tested model and a packaged entry point', async () => {
  const source = packaged(key + '.mjs');
  const module = await game.calc();
  assert.equal(typeof module.mount, 'function');
  assert.equal(module, await import('./' + key + '.mjs'));
  assert.ok(files.includes(key + '.test.mjs'), 'Provide model tests for ' + key);
  assert.ok(read(key + '.test.mjs').includes('./' + key + '.mjs'), 'Test the registered model');
  // Percent labels must not round a binary floating-point product a second time.
  assert.doesNotMatch(source, /\(\s*\w+\s*\*\s*100\s*\)\.toFixed\(\d+\)\s*\+\s*['"]\s*%/);
  assert.doesNotMatch(source, /\b(?:fmt|format|Math\.round)\([^()\n]*\*\s*100\b[^()\n]*\)\s*\+\s*['"]\s*%/);
});
