import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze, parseLevels, preview, restoreDraft} from './stolotobonusbarrels.mjs';

const line = row => row.map((_, i) => i ? row.map(() => 0) : row);
const transpose = board => board.map((_, i) => board.map(row => row[i]));

test('Пустая раскладка не получает подсказки и не порождает символы', () => {
  const {board, levels} = restoreDraft(null);
  assert.equal(board.length, 4);
  const {options, best} = analyze(board, levels.length);
  assert.deepEqual(best, []);
  assert.equal(options.length, 4);
  options.forEach(o => {
    assert.equal(o.empty, 16);
    assert.equal(o.moved, false);
    assert.deepEqual(o.board, board);
  });
});

test('Пропуски схлопываются, результат пары не объединяется повторно', () => {
  const board = line([1,0,1,2]);
  const snapshot = structuredClone(board);
  const left = preview(board, 8, 'left');
  assert.deepEqual(left.board[0], [2,2,0,0]);
  assert.deepEqual(left.merges, [{from:[0,2], to:0, level:2}]);
  assert.equal(left.created, 2);
  assert.equal(left.adjacent, 1);
  assert.equal(left.empty, 14);
  assert.deepEqual(preview(board, 8, 'right').board[0], [0,0,2,2]);
  assert.deepEqual(board, snapshot);
});

test('В тройке первой объединяется пара у края сдвига', () => {
  const board = line([1,1,1,0]);
  assert.deepEqual(preview(board, 3, 'left').board[0], [2,1,0,0]);
  assert.deepEqual(preview(board, 3, 'right').board[0], [0,0,1,2]);
  const down = preview(transpose(board), 3, 'down');
  assert.deepEqual(down.merges, [{from:[8,4], to:12, level:2}]);
  assert.deepEqual(transpose(down.board)[0], [0,0,1,2]);
});

test('На максимальном уровне пары не сливаются и не входят в счёт соседств', () => {
  const result = preview(line([2,2,2,2,3,3]), 3, 'left');
  assert.deepEqual(result.board[0], [3,3,3,3,0,0]);
  assert.equal(result.merges.length, 2);
  assert.equal(result.adjacent, 0);
  assert.deepEqual(analyze([[3,3],[3,3]],3).best, []);
});

test('Переполненное поле допускает сдвиг лишь при возможном слиянии', () => {
  assert.deepEqual(analyze([[1,2],[2,1]],3).best, []);
  const full = analyze([[1,1],[2,3]],3);
  assert.deepEqual(full.options.filter(o => o.moved).map(o => o.dir), ['left','right']);
  assert.deepEqual(full.best, ['left']);
  assert.deepEqual(analyze([[1,0],[0,0]],3).best, ['right','down']);
});

test('Приоритеты сравнения — число слияний, старший созданный уровень, соседства', () => {
  const example = [[1,0,1,2],[2,2,3,3],[0,4,4,0],[0,1,3,0]];
  const {options,best} = analyze(example, 8);
  assert.deepEqual(best, ['left','right']);
  assert.deepEqual(options.map(o => o.merges.length), [4,4,0,0]);
  assert.equal(options[0].created, 5);
  assert.equal(options[0].empty, 9);
  assert.deepEqual(analyze([[1,1,2],[0,0,2],[0,0,0]], 4).best, ['up','down']);
  assert.deepEqual(analyze([[1,2,0],[2,1,3],[0,2,1]], 4).best, ['left','down']);
  assert.deepEqual(analyze([[1,0],[0,1]], 4).best, ['left','right','up','down']);
});

test('Все 256 строк из пустых клеток и трёх уровней сохраняют вес и симметрию', () => {
  const weight = values => values.reduce((s,v) => s + (v ? 2**(v-1) : 0), 0);
  for (let code = 0; code < 256; code++) {
    const row = Array.from({length:4}, (_,i) => code >> (2*i) & 3);
    const board = line(row);
    const left = preview(board, 3, 'left');
    assert.equal(weight(left.board[0]), weight(row));
    assert.equal(left.empty, 16 - row.filter(Boolean).length + left.merges.length);
    assert.equal(new Set(left.merges.flatMap(p => p.from)).size, left.merges.length * 2);
    assert.deepEqual(left.board, transpose(preview(transpose(board), 3, 'up').board));
    assert.deepEqual(left.board[0], preview(line([...row].reverse()), 3, 'right').board[0].reverse());
  }
});

test('Имена задают порядок и максимум, пустые или повторные имена отклоняются', () => {
  assert.deepEqual(parseLevels(' Лист, Цветок\n Плод '), ['Лист','Цветок','Плод']);
  for (const bad of ['Один','А, а','А,,Б','А,','А,'+'я'.repeat(25),Array.from({length:17},(_,i) => i).join(',')]) {
    assert.throws(() => parseLevels(bad), RangeError);
  }
});

test('Сохранённая раскладка проверяется перед использованием', () => {
  const draft = {levels:['Круг','Звезда'], board:[[0,1],[2,2]]};
  const read = restoreDraft(draft);
  assert.deepEqual(read, draft);
  read.board[0][0] = 2;
  assert.equal(draft.board[0][0], 0);
  for (const bad of [null, [], [[1]], [['1',0],[0,0]], [[NaN,1],[0,0]], [[1,2],[1]], [[3,1],[0,1]], [[0,-1],[0,1]], line(Array(7).fill(0))]) {
    assert.throws(() => restoreDraft({...draft, board:bad}), RangeError);
  }
  for (const levels of [null,['А,Б','В'],['', 'В'],['А',{}]]) {
    assert.throws(() => restoreDraft({...draft, levels}), RangeError);
  }
  assert.throws(() => preview(draft.board, 17, 'left'), RangeError);
  assert.throws(() => preview(draft.board, 2, 'constructor'), RangeError);
});
