import test from 'node:test';
import assert from 'node:assert/strict';
import {findSwaps, findGroups, restoreDraft} from './stolotobonuscarnival.mjs';

const example = [
  [1,2,3,4,5], [2,3,1,2,4], [1,1,2,1,1], [2,3,1,4,5], [2,2,3,5,5]
];

test('Пустой черновик не содержит фиктивных вариантов', () => {
  const {board} = restoreDraft(null);
  assert.equal(board.length,5);
  assert.deepEqual(findSwaps(board), []);
  assert.deepEqual(findGroups(board), []);
});

test('Пример содержит пять обменов, при пересечении клетка считается один раз', () => {
  const before = structuredClone(example);
  const swaps = findSwaps(example);
  assert.deepEqual(swaps.map(r => r.cells.length), [5,5,5,5,3]);
  assert.deepEqual(swaps[1], {
    swap:[11,12],
    lines:[{value:1, cells:[12,13,14]}, {value:1, cells:[7,12,17]}],
    cells:[7,12,13,14,17]
  });
  assert.deepEqual(findGroups(example), [{value:2,cells:[15,20,21]}, {value:5,cells:[19,23,24]}]);
  assert.deepEqual(findGroups(example,4), []);
  assert.deepEqual(example, before);
});

test('Обмен может создать две линии разных символов', () => {
  const board = [[1,2,1],[2,1,2],[0,0,0]];
  const both = findSwaps(board).find(item => item.swap[0]===1 && item.swap[1]===4);
  assert.deepEqual(both.cells,[0,1,2,3,4,5]);
  assert.deepEqual(both.lines.map(x => x.value), [1,2]);
});

test('Исходные линии и их уцелевшие фрагменты не считаются новыми', () => {
  const board = [[1,1,1,1],[2,0,0,0],[0,0,0,0]];
  assert.deepEqual(findSwaps(board),[]);
  const unchanged = [[3,3,3],[0,1,0],[1,2,1]];
  const result = findSwaps(unchanged);
  assert.equal(result.length,1);
  assert.deepEqual(result[0].cells,[6,7,8]);
});

test('Удлинение считается одной линией во всю длину, пустая клетка разрывает линию', () => {
  const board = [[1,1,1,2,1,0,1],[0,0,0,1,0,0,0],[0,0,0,0,0,0,0]];
  const swap = findSwaps(board).find(r => r.swap[0]===3 && r.swap[1]===10);
  assert.deepEqual(swap.lines,[{value:1,cells:[0,1,2,3,4]}]);
  assert.deepEqual(findSwaps([[1,1,0],[0,0,1],[0,0,0]]),[]);
});

test('Группы не переходят через край, по диагонали или через пустую клетку', () => {
  const board = [[0,0,8,8],[8,8,0,0],[0,0,8,8]];
  assert.deepEqual(findGroups(board,2).map(g => g.cells),[[2,3],[4,5],[10,11]]);
  assert.deepEqual(findGroups(board,3),[]);
  assert.deepEqual(findGroups([[2,2,2],[2,0,2],[2,2,2]],8)[0].cells,[0,1,2,3,5,6,7,8]);
  const max = Array.from({length:9}, () => Array(9).fill(8));
  assert.equal(findGroups(max,81)[0].cells.length,81);
  assert.deepEqual(findSwaps(max),[]);
});

test('Чужой или повреждённый черновик не восстанавливается', () => {
  const valid = restoreDraft(null);
  valid.labels[0] = 'Вишня';
  valid.board[0][0] = 1;
  const copy = restoreDraft(valid);
  assert.deepEqual(valid,copy);
  copy.board[0][0] = 2;
  copy.labels[0] = 'Мята';
  assert.equal(valid.board[0][0],1);
  assert.equal(valid.labels[0],'Вишня');
  for (const patch of [{mode:'other'},{labels:[]},{labels:Array(8).fill('я'.repeat(21))},
    {threshold:1},{threshold:26},{threshold:'2'},{board:[]},{board:[[1],[1],[1]]}]) {
    assert.throws(() => restoreDraft({...valid,...patch}), RangeError);
  }
  for (const value of [-1,9,1.5,'1',null,undefined,NaN]) {
    valid.board[0][0] = value;
    assert.throws(() => findSwaps(valid.board), RangeError);
    assert.throws(() => findGroups(valid.board,3), RangeError);
  }
  assert.throws(() => findGroups(example,26), RangeError);
  assert.throws(() => findGroups(example,1), RangeError);
});

// Независимый эталон для 3 × 3. Учитываются только целые строки и столбцы,
// появившиеся после замены. Исходные тройки исключаются сравнением с копией.
const triples = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8]];
const neighbors = [[0,1],[0,3],[1,2],[1,4],[2,5],[3,4],[3,6],[4,5],[4,7],[5,8],[6,7],[7,8]];
function referenceSwaps(before) {
  const expected = [];
  for (const [a,b] of neighbors) {
    if (!before[a] || !before[b] || before[a] === before[b]) continue;
    const after = before.slice();
    [after[a],after[b]] = [after[b],after[a]];
    const lines = triples.filter(([x,y,z]) =>
      after[x] && after[x]===after[y] && after[x]===after[z] &&
      !(before[x]===before[y] && before[x]===before[z]));
    if (lines.length) expected.push([a,b,[...new Set(lines.flat())].sort()]);
  }
  return expected.sort();
}

function referenceGroups(before) {
  const ids = before.map((_, i) => i);
  for (const [a,b] of neighbors) {
    if (!before[a] || before[a]!==before[b]) continue;
    const old = ids[b];
    for (let j=0;j<ids.length;j++) if (ids[j]===old) ids[j] = ids[a];
  }
  const groups = [...new Set(ids)].map(id => ids.flatMap((v,i) => v===id ? [i] : []));
  return groups.filter(group => group.length>=3).sort();
}

test('Все 19 683 поля 3 × 3 с пустотами и двумя цветами совпадают с независимым перебором', () => {
  for (let code=0;code<3**9;code++) {
    const values = Array.from({length:9}, (_,i) => Math.floor(code / 3**i) % 3);
    const board = [values.slice(0,3),values.slice(3,6),values.slice(6)];
    const actual = findSwaps(board).map(result => [...result.swap,result.cells]).sort();
    assert.deepEqual(actual,referenceSwaps(values), `Обмены поля ${code}`);
    assert.deepEqual(findGroups(board).map(group => group.cells).sort(),referenceGroups(values), `Группы поля ${code}`);
  }
});
