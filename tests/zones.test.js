'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const file = __dirname + '/../ui/zones.js';
const app = vm.createContext({
  S: { layers: ['mine', 'sniper', 'boss'] },
  m: { id: 'customs' },
  colors: { mine: '#ff0000', sniper: '#ffaa00' },
  inMap: p => p && p.every(Number.isFinite),
});
if (fs.existsSync(file)) vm.runInContext(fs.readFileSync(file, 'utf8'), app);

test('warning uses the nearest point of the rotated outline, including corners and interior', () => {
  assert.equal(typeof app.zoneDistance, 'function');
  const diamond = [[0, 5], [5, 0], [0, -5], [-5, 0]];
  assert.equal(app.zoneDistance([0, 0], diamond), 0);
  assert.equal(app.zoneDistance([3, 2], diamond), 0);
  assert.equal(app.zoneDistance([8, 0], diamond), 3);
  assert.ok(Math.abs(app.zoneDistance([3, 4], diamond) - Math.SQRT2) < 1e-8);
});

test('Customs warnings follow screenshot X/Z and layer visibility', () => {
  assert.equal(typeof app.zoneWarning, 'function');
  assert.match(app.zoneWarning([51.1, 187.3]), /Мины/);
  assert.match(app.zoneWarning([139, -201.25]), /Снайпер.*10 м/);
  assert.equal(app.zoneWarning([139, -180]), '');
  assert.equal(app.zoneWarning(undefined), '');
  app.S.layers = ['boss', 'sniper'];
  assert.equal(app.zoneWarning([51.1, 187.3]), '');
  app.S.layers = ['mine', 'sniper', 'boss'];
});

test('shared spawn zones identify possible bosses without triggering a hazard warning', () => {
  assert.equal(typeof app.zoneAt, 'function');
  const area = app.zoneAt([195, -126]);
  assert.match(area.name, /Решала/);
  assert.match(area.name, /Рыцарь/);
  assert.equal(app.zoneWarning([195, -126]), '');
  app.m.id = 'factory';
  assert.equal(app.zoneCount('mine'), 0);
  assert.equal(app.zoneCount('boss'), 1);
  assert.match(app.zoneAt([32, 21]).name, /Тагилла/);
  assert.equal(app.zoneAt([195, -126]), undefined);
  app.m.id = 'customs';
});

test('zone labels follow the enabled layers and avoid repeating tiny adjacent mines', () => {
  assert.equal(typeof app.zoneLabels, 'function');
  app.m.id = 'streets-of-tarkov';
  app.S.layers = ['mine'];
  app.screen = p => p;
  const labels = app.zoneLabels({W:500, H:500}, 2);
  assert.ok(labels.length > 0 && labels.length < 5);
  assert.ok(labels.every(label => label[2] === 'Мины'));
  app.S.layers = [];
  assert.equal(app.zoneLabels({W:500, H:500}, 2).length, 0);
});
