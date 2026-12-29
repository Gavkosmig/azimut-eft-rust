'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('terrain includes all risk zones even when all overlays are hidden', () => {
  let terrain;
  const app = vm.createContext({
    m: { id: 'customs' }, S: { layers: [] },
    mapSize: () => ({ w: 1070, h: 544 }),
    uv: ([x, z]) => [(698 - x) / 1070, (z + 307) / 544],
    send: (_, data) => { terrain = data; },
  });
  for (const file of ['zones', 'terrain'])
    vm.runInContext(fs.readFileSync(__dirname + '/../ui/' + file + '.js', 'utf8'), app);
  app.surface = (w, h) => ({
    drawImage() {},
    getImageData: () => ({ data: new Uint8Array(4 * w * h).fill(255) }),
  });
  app.prepareTerrain({ width: 1070, height: 544 });
  const { w, h, cells, zones } = terrain;
  assert.equal(zones?.length, w * h);
  for (const [point, risk] of [
    [[51, 187], '2'], [[139, -247], '2'], [[195, -126], '1'], [[0, 0], '0'],
  ]) {
    const [u, v] = app.uv(point);
    const i = Math.floor(v * h) * w + Math.floor(u * w);
    assert.equal(zones[i], risk);
    assert.equal(cells[i], '3');
  }
});
