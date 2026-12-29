const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function valueContext() {
  const S = { projects: [], choices: {}, have: {}, active: [], done: [], checked: [] };
  const ctx = vm.createContext({
    S, questLog: () => S.seasonal || S, market: { projects: {} },
    document: { addEventListener() {} }, quotes: {}, esc: String,
  });
  for (const script of ['value', 'pages']) {
    const file = __dirname + '/../ui/' + script + '.js';
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
  }
  return ctx;
}

test('Сдача предметов учитывает отмеченные цели текущего персонажа и альтернативы', () => {
  const { S, market, keepReasons } = valueContext();
  const id = '657315ddab5a49b71f098853';
  const part = { id: '65817bf31404f3565aef9fec', qty: 3, fir: true, options: ['A', 'B'] };
  market.projects[id] = { id, kind: 'Q', name: 'Первый в очереди', level: '1', parts: [part] };
  assert.match(keepReasons('B')[0], /Первый в очереди.*3.*из рейда.*вариант/i);
  S.checked.push(id + ':1');
  assert.equal(keepReasons('B').length, 0);
  S.seasonal = { active: [id], done: [], checked: [] };
  assert.match(keepReasons('A')[0], /активно/i);
  S.projects.push(id);
  S.choices[part.id] = 'B';
  S.have['B-1'] = 1;
  assert.equal(keepReasons('A').length, 0);
  assert.match(keepReasons('B')[0], /2/);
  S.seasonal.done.push(id);
  assert.equal(keepReasons('B').length, 0);
});

test('Выбранные улучшения идут первыми и не расходуют собранное дважды', () => {
  const { S, market, keepReasons } = valueContext();
  for (const id of ['other', 'first', 'second']) {
    market.projects[id] = { id, name: id, level: '1', kind: 'H',
      parts: [{ id, qty: 3, fir: false, options: ['A'] }] };
  }
  S.projects = ['first', 'second'];
  S.have['A-0'] = 4;
  const reasons = keepReasons('A');
  assert.equal(reasons.length, 2);
  assert.match(reasons[0], /second.*2/);
  assert.match(reasons[1], /other.*3/);
  assert.equal(S.have['A-0'], 4);
});

test('Личный слой ограничен активными заданиями и выбранными покупками за вычетом собранного', () => {
  const { S, market, keepIndex } = valueContext();
  for (const [id,kind] of [['task','Q'],['station','H'],['later','Q'],['other','H']])
    market.projects[id] = { id, kind, name:id, parts:[{id,qty:2,fir:false,options:[id]}] };
  S.active = ['task'];
  S.projects = ['station'];
  S.have['station-0'] = 1;
  assert.deepEqual([...keepIndex(true).keys()],['station','task']);
  assert.match(keepIndex(true).get('station')[0], /× 1/);
  S.have['station-0'] = 2;
  S.done = ['task'];
  assert.equal(keepIndex(true).size,0);
});

test('Окупаемость округляется вверх, разница считается без промежуточного округления', () => {
  const { keyReturn } = valueContext();
  assert.match(keyReturn(100, 3, 34), /3.*\+2 ₽/);
  assert.match(keyReturn(100, 3, 33), /не окупится.*1 ₽/i);
  assert.match(keyReturn(100, 3, 0), /не окупится.*100 ₽/i);
  assert.match(keyReturn(100, 3, ''), /34 ₽/);
  assert.doesNotMatch(keyReturn(-1, 0, 100), /NaN|Infinity|₽/);
});

test('Ключ Завода использует текущую цену и ресурс из справочника', () => {
  const ctx = valueContext();
  const item = { id: '5448ba0b4bdc2d02308b456c', name: 'Ключ от выхода с Завода', price: 200 };
  ctx.market.items = [item];
  ctx.quotes[item.id] = [400, '', 300];
  assert.match(ctx.keyCard({ key: item.name, i: 1 }), /400 ₽.*20.*20 ₽/s);
});

test('Калькулятор показывает стоимость пары KIBA и предупреждает об устаревшей цене', () => {
  const ctx = valueContext();
  ctx.market.items = [
    { id: '5ad5d7d286f77450166e0a89', name: 'Ключ от наружной двери Kiba Arms', price: 600, scan: '2021-01-01' },
    { id: '5addaffe86f77470b455f900', name: 'Ключ от внутренней двери Kiba Arms', price: 200, scan: '2021-01-01' },
  ];
  const card = ctx.keyCard({ key: ctx.market.items[0].name, i: 1 });
  assert.match(card, /оба ключа.*800 ₽.*40.*20 ₽/s);
  assert.match(card, /старше суток/);
});

test('Черновик с неверным ресурсом не выдаёт прогноз после перерисовки', () => {
  const ctx = valueContext();
  const item = { id: '5448ba0b4bdc2d02308b456c', name: 'Ключ от выхода с Завода', price: 200 };
  ctx.market.items = [item];
  vm.runInContext("keyDrafts.set('5448ba0b4bdc2d02308b456c-1', ['100','30','50'])", ctx);
  assert.doesNotMatch(ctx.keyCard({ key: item.name, i: 1 }), /окупаемости/);
});

test('Фильтр «Не продавай» ставит покупки и активные цели выше дорогих вариантов', () => {
  const ctx = valueContext();
  const { market, S } = ctx;
  Object.assign(ctx, {
    btn: () => '', ib: () => '', icon: () => '', cap: () => '', selected: '',
    m: { id: 'woods' }, cat: { maps: [] }, characters: { main: 'Основной' },
  });
  S.character = 'main';
  S.stars = [];
  S.projects.push('C');
  S.active.push('B');
  market.spots = {};
  market.items = ['A', 'B', 'C', 'D'].map((id, i) => ({
    id, short: id, slug: id, slots: 1, name: id, price: 100 - i,
  }));
  market.by = Object.fromEntries(market.items.map((x) => [x.id, x]));
  for (const id of ['A', 'B', 'C']) {
    market.projects[id] = { id, name: id, level: '1', kind: 'Q',
      parts: [{ id, qty: 1, fir: false, options: [id] }] };
  }
  vm.runInContext('keepOnly = true', ctx);
  const rows = [...ctx.lootPage().matchAll(/data-a="select:(.*?)"/g)].map((m) => m[1]);
  assert.deepEqual(rows, ['C', 'B', 'A']);
});
