const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const app = vm.createContext({});
const file = 'ui/transits.js';
if (fs.existsSync(file)) vm.runInContext(fs.readFileSync(file, 'utf8'), app);

test('directed transit points cover the nine source maps, without invented return trips', () => {
  const data = vm.runInContext('transits', app);
  assert.deepEqual(Object.keys(data).sort(), [
    'customs', 'factory', 'ground-zero', 'interchange', 'lighthouse',
    'reserve', 'shoreline', 'streets-of-tarkov', 'woods',
  ]);
  assert.equal(Object.values(data).flat().length, 30);
  assert.equal(data.terminal, undefined);
  assert.ok(data.shoreline.some(([x,z,to]) => x === -965.56 && z === 373.79 && to === 'Терминал'));
  assert.equal(data.woods.filter(([, ,to]) => to === 'Конец пути').length, 2);
  for (const [map, points] of Object.entries(data)) {
    for (const [x,z,to] of points) {
      assert.ok(Number.isFinite(x) && Number.isFinite(z), map);
      assert.match(to, /^[А-ЯЁ]/u);
    }
  }
});

test('a player standing on the transit can still see the pin and its destination', () => {
  const labels = [];
  const noop = () => {};
  Object.assign(app, {
    fix: () => ({p:[0,0]}), screen: () => [150,150], m: {id:'customs'},
    mini:true, overview:false, hits:[], colors:{transit:'#66e5ff'}, hover:null, circle:noop,
    S:{layers:['transit']}, plan:{},
    g:{beginPath:noop, moveTo:noop, lineTo:noop, stroke:noop, roundRect:noop, fill:noop,
      measureText:() => ({width:40}), fillText:text => labels.push(text)},
  });
  app.drawTransits({W:300,H:300}, [[0,0,'Берег']], [[150,150,24,24]], true);
  const [pin] = app.hits;
  assert.ok(Math.hypot(pin.x-150, pin.y-150) >= 38);
  assert.match(pin.text, /^0 м/);
  assert.deepEqual(labels, ['Берег']);
});
