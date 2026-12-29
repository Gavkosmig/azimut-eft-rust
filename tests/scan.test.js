const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm=require('node:vm');
const ctx=vm.createContext({scanNames:{items:{},quests:{}}});
vm.runInContext(fs.readFileSync(__dirname+'/../ui/scan.js','utf8'),ctx);
test('longest quest title wins and duplicate catalog titles require review',()=>{
  const quests=fs.readFileSync(__dirname+'/../assets/quests.txt','utf8').split('\nQ\t').slice(1).map(row=>{
    const [id,name]=row.split('\t');
    return {id,name,goals:[]};
  });
  const result=ctx.scanQuests('Бункер. Часть 2 выполнено\nРевизия. Резерв\nТарковский стрелок. Часть 5',quests);
  assert.equal(result.length,4);
  assert.equal(result.filter(x=>x.finished).length,1);
  assert.ok(result.find(x=>x.q.name==='Бункер. Часть 2').finished);
  assert.equal(result.filter(x=>x.ambiguous).length,2);
});
test('negations do not mark a task complete',()=>{
  assert.equal(ctx.isCompleteLine('Не выполнено'),false);
  assert.equal(ctx.isCompleteLine('First in Line not completed'),false);
  assert.equal(ctx.isCompleteLine('Task completed'),true);
  assert.equal(ctx.isCompleteLine('Осталось 2/3'),false);
});
test('HUD clocks accept MM:SS and H:MM:SS, reject invalid values',()=>{
  assert.equal(ctx.readClock('ВЫХОД 0:27:04'),1624);
  assert.equal(ctx.readClock(' 12 : 09 '),729);
  assert.equal(ctx.readClock('0:78:32'),null);
  assert.equal(ctx.readClock('22:68'),null);
  assert.equal(ctx.readClock('01:05:11'),3911);
});
test('only one distinct HUD time may fill the countdown',()=>{
  assert.equal(ctx.readClock('00:35:12\nОтправление 02:13'),null);
  assert.deepEqual([...ctx.readClocks('00:35:12 02:13\n35 : 12')],[2112,133]);
  assert.equal(ctx.readClock('1 : 01 : 12\n61:12'),3672);
  assert.equal(ctx.readClock('120:00'),7200);
  for (const bad of ['00:00','120:01','2:00:01','1:99:20','1:2:30','3 : 09 : 20 : 37','15:\n28'])
    assert.equal(ctx.readClock(bad),null,bad);
});
test('countdown uses capture time and rejects expired, old, missing and future shots',()=>{
  const now=500000;
  assert.equal(ctx.scanClockEnd(900,480000,now),1380000);
  assert.equal(ctx.scanClockEnd(20,480000,now),0);
  for (const at of [0,null,undefined,now-120001,now+1])
    assert.equal(ctx.scanClockEnd(900,at,now),0);
});
test('new raid discards pending OCR and blocks shots from the previous raid',()=>{
  Object.assign(ctx,{S:{},page:'map'});
  const before=vm.runInContext('scanSerial',ctx);
  ctx.beginScanRaid(900000);
  assert.ok(vm.runInContext('scanSerial',ctx)>before);
  assert.equal(ctx.scanClockEnd(900,899999,901000),0);
  assert.equal(ctx.scanClockEnd(900,900000,901000),1800000);
});
test('match whole words with mixed Cyrillic and Latin, prefer specific quest titles',()=>{
  const text='ЗБ-1011\nСтрельба по баночкам\nРеагент. Часть 12';
  assert.ok(ctx.hasLabel(text,'ЗБ-1011'));
  assert.ok(ctx.hasLabel(text,'Cтрельба по баночкам'));
  assert.ok(!ctx.hasLabel(text,'Реагент. Часть 1'));
  assert.ok(!ctx.hasLabel(text,'ЗБ-101'));
});
test('inventory groups occurrences, rejects partial words and keeps ambiguous aliases',()=>{
  const items = ['Видеокарта','Болты','Ствол','Ствольная коробка'].map((name,i)=>({id:String(i),name,short:['GPU','Болты','MP5','MP5'][i],slug:'item-'+i}));
  const index=ctx.itemAliases(items);
  const hits=ctx.readBag('GPU GPU Болты\nMP5\nСтвольная коробка\nПереболты',index);
  assert.equal(hits.length,4);
  assert.equal(hits[0].qty,2);
  assert.equal(hits[1].qty,1);
  assert.equal(hits[2].ids.length,2);
  assert.equal(hits[3].ids[0],'3');
});
test('unknown or restricted items are excluded from total and cheap recommendations',()=>{
  const market={by:{a:{slots:2,price:200},b:{slots:1,price:-1},c:{slots:1,price:15}}};
  Object.assign(ctx,{market,quote:i=>[i.price],keepIndex:()=>null,keepReasons:id=>id==='c'?['quest']:[]});
  const result=ctx.bagValue([{id:'a',qty:2},{id:'b',qty:1},{id:'c',qty:1},{id:'',qty:1}]);
  assert.equal(result.total,415);
  assert.equal(result.unknown,2);
  assert.equal(result.rows.find(r=>r.id==='a').per,100);
  assert.equal(result.rows.filter(r=>r.cheap).length,0);
  market.by.d={slots:3,price:45};
  const pair=ctx.bagValue([{id:'a',qty:1},{id:'d',qty:2}]);
  assert.ok(pair.rows.find(r=>r.id==='d').cheap);
  assert.ok(!pair.rows.find(r=>r.id==='a').cheap);
});
