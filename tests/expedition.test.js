const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const maps = fs.readFileSync('assets/maps/catalog.txt','utf8').trim().split(/\r?\n/).map(row => {
  const fields = row.split('|');
  return {id:fields[0],name:fields[6]};
});
const log = {active:['a'],done:[],checked:['a:1']};
const cat = {maps,quests:[{id:'a',goals:[{id:'a:0',maps:['customs']},{id:'a:1',maps:['factory']}]}]};
const app = vm.createContext({cat,questLog:()=>log, S:{},members:[],m:{id:'customs'}});
for (const file of ['transits','expedition'])
  if (fs.existsSync('ui/'+file+'.js')) vm.runInContext(fs.readFileSync('ui/'+file+'.js','utf8'),app);
test('directed itinerary uses intermediate maps and leaves Terminal for last', () => {
  const route = app.mapRoute('customs',['terminal','ground-zero']);
  assert.deepEqual([...route],['customs','interchange','streets-of-tarkov','ground-zero',
    'streets-of-tarkov','interchange','customs','shoreline','terminal']);
  assert.equal(app.mapRoute('terminal',['customs']),null);
  assert.deepEqual([...app.mapRoute('woods',['woods'])],['woods']);
});
test('squad goals are opt-in, validated, and do not mark a local goal incomplete', () => {
  app.members = [{online:true,id:1,goals:['a:1','nonexistent']},{id:2,online:false,goals:['a:0']}];
  assert.deepEqual([...app.squadObjectives().keys()],[]);
  app.S.includeSquad = true;
  assert.deepEqual([...app.squadObjectives().keys()],['a:1']);
  assert.deepEqual([...app.myObjectives()],['a:0']);
  assert.deepEqual(log.checked,['a:1']);
});
