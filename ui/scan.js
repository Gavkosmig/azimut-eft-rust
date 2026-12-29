'use strict';

// The screenshot, OCR results and confirmed exits are session data, never profile fields.
let readExits = [], scan = {}, scanSerial = 0, aliases;
let scanRaidStart = 0;
function beginScanRaid(at=Date.now()) {
  scanRaidStart=at;
  resetScan();
  if(page==='scan') renderPage();
}
function resetScan() {
  scanSerial++;
  scan = {mode:'bag', lang:S.scanLang || 'ru', text:'', lines:[], hits:null,
    image:null, area:null, status:'', busy:false, at:0};
}

const lookalikes = {а:'a',в:'b',е:'e',к:'k',м:'m',н:'h',о:'o',р:'p',с:'c',т:'t',у:'y',х:'x'};
function labelKey(text) {
  return String(text).toLowerCase().replace(/ё/g,'е')
    .replace(/[авекмнорстух]/g,c=>lookalikes[c]).replace(/[^a-zа-я0-9]+/g,' ').trim();
}
function hasLabel(text, name) {
  const key = labelKey(name);
  return !!key && (' ' + labelKey(text) + ' ').includes(' ' + key + ' ');
}
function clockSeconds(text) {
  if(!/^(?:\d{1,3}|\d{1,2}:[0-5]\d):[0-5]\d$/.test(text)) return null;
  const n=text.split(':').reduce((total,part)=>total*60+Number(part),0);
  return n>0 && n<=7200 ? n : null;
}
function readClocks(text) {
  const tokens=text.match(/(?<![\d:])\d+(?:[ \t]*:[ \t]*\d+)+(?![\d:])/g)||[];
  return [...new Set(tokens.map(t=>clockSeconds(t.replace(/[ \t]/g,''))).filter(Boolean))];
}
function readClock(text) {
  const times=readClocks(text);
  return times.length===1 ? times[0] : null;
}
function freshScanTime(at,now) {
  return Number.isFinite(at) && at>0 && at>=scanRaidStart && at<=now && now-at<=120000;
}
function scanClockEnd(seconds,at,now=Date.now()) {
  const end=at+seconds*1000;
  return freshScanTime(at,now) && end>now ? end : 0;
}
function itemAliases(items) {
  const index = new Map();
  for (const item of items) {
    for (const name of [item.name,item.short,item.slug,...(scanNames.items[item.id] || [])]) {
      const key = labelKey(name);
      if (key.length<3 || /^\d+$/.test(key)) continue;
      if (!index.has(key)) index.set(key,[]);
      const ids=index.get(key);
      if (!ids.includes(item.id)) ids.push(item.id);
    }
  }
  return index;
}
function readBag(text, index, lines=[]) {
  const found=new Map();
  for (const [i,line] of text.split('\n').entries()) {
    const words = lines[i] || line.trim().split(/\s+/).map(w=>[w]);
    for (let j=0;j<words.length;j++) {
      for (let n=Math.min(8,words.length-j);n>0;n--) {
        const part=words.slice(j,j+n);
        const title=part.map(w=>w[0]).join(' ');
        const ids=index.get(labelKey(title));
        if (!ids) continue;
        const key=ids.join(',');
        if (!found.has(key)) found.set(key,{ids,id:ids.length===1 ? ids[0] : '',qty:0,title,boxes:[]});
        const hit=found.get(key);
        hit.qty++;
        if (part[0].length===5) hit.boxes.push(part);
        j+=n-1;
        break;
      }
    }
  }
  return [...found.values()];
}
function bagValue(hits) {
  let total=0, unknown=0;
  const needs=keepIndex();
  const rows=hits.map((hit,i)=>{
    const item=market.by[hit.id], price=item ? quote(item)[0] : 0;
    const reasons=item ? keepReasons(hit.id,needs) : [];
    const per=price>0 ? Math.round(price/Math.max(1,item.slots)) : 0;
    if (price>0) total+=price*hit.qty;
    else unknown+=hit.qty;
    return {...hit,i,item,price,per,reasons};
  });
  const ranked=rows.filter(r=>r.per>0 && !r.reasons.length).sort((a,b)=>a.per-b.per);
  for (const r of ranked.slice(0,Math.ceil(ranked.length/4)))
    if(r.per<ranked.at(-1).per) r.cheap=true;
  rows.sort((a,b)=>Number(!!b.cheap)-Number(!!a.cheap) || a.per-b.per);
  return {rows,total,unknown};
}

function scanPage() {
  if (!scan.mode) resetScan();
  const shortcut=W.keys?.[10];
  return '<div class="scanView"><section class="scanSource">' +
    '<div class="actions">' + btn('scan:latest',icon('camera',16)+'Последний PNG'+
      (shortcut && shortcut!=='Занята'?' · '+esc(shortcut):''),'primary') +
    btn('scan:clock',icon('clock',16)+'Таймер EFT','outlined','Прочитать таймер с последнего PNG') +
    btn('scan:file', 'Открыть файл', 'outlined') +
    '<input hidden type="file" id="scanFile" accept="image/png,image/jpeg,image/webp">' +
    '<select aria-label="Язык OCR" id="scanLang">' + opt('ru','RU',scan.lang==='ru') +
    opt('en','EN',scan.lang==='en') + '</select></div>' +
    '<div id="scanPreview"><canvas id="scanCanvas" hidden></canvas>' +
    '<div id="scanEmpty">'+ icon('focus',38) +
    '<h3>Снимок из игры</h3><small>Откройте инвентарь, выходы или журнал в EFT и сделайте снимок. Выберите его здесь или вставьте из буфера клавишами Ctrl+V.</small></div></div>' +
    '<div class="between"><small id="scanStatus" role="status"></small>' +
    btn('scan:full','Весь кадр','soft')+'</div>' +
    '<textarea id="scanText" maxlength="16000" aria-label="Распознанный текст" placeholder="Здесь появится текст. Можно исправить его или вставить свой."></textarea>' +
    '<div class="between"><small>OCR Windows · снимок остаётся на компьютере</small>' +
    btn('scan:parse','Разобрать текст','outlined')+'</div></section>' +
    '<section class="scanOutput">'+tabs('scan:mode',{bag:'Рюкзак',hud:'Выходы и время',tasks:'Задания'},scan.mode)+
    '<div id="scanResults" class="scroll"></div></section></div>';
}
function setScanStatus(text, busy=false) {
  scan.status=text;
  scan.busy=busy;
  if (!$('#scanStatus')) return;
  $('#scanStatus').textContent=text || 'Выделите мышью нужную область на снимке.';
  for (const b of document.querySelectorAll('.scanSource button,#scanLang,#scanText'))
    b.disabled=busy;
}
function mountScan() {
  $('#scanText').value=scan.text;
  setScanStatus(scan.status,scan.busy);
  $('#scanLang').onchange=e=>{
    S.scanLang=scan.lang=e.target.value;
    save();
    if(scan.image) runOCR();
  };
  $('#scanFile').onchange=e=>loadScanFile(e.target.files[0]);
  const c=$('#scanCanvas');
  const point=e=>{
    const rect=c.getBoundingClientRect();
    return [Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)),
      Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height))];
  };
  let start;
  c.onpointerdown=e=>{
    if(scan.busy || e.button!==0) return;
    start=point(e);
    c.setPointerCapture(e.pointerId);
  };
  const rect=e=>{
    const [x,y]=point(e);
    return [Math.min(start[0],x),Math.min(start[1],y),Math.abs(start[0]-x),Math.abs(start[1]-y)];
  };
  c.onpointermove=e=>{ if(start) paintScan(rect(e)); };
  c.onpointercancel=()=>{ start=null;paintScan(); };
  c.onpointerup=e=>{
    if(!start) return;
    const area=rect(e);
    start=null;
    if(area[2]*c.width<12 || area[3]*c.height<10) return paintScan();
    scan.area=area;
    runOCR();
  };
  scanResults();
}
function paintScan(area=scan.area, rows=[]) {
  const c=$('#scanCanvas');
  if(!c || !scan.image) return;
  $('#scanEmpty').hidden=true;
  c.hidden=false;
  const img=scan.image;
  c.width=Math.min(img.naturalWidth,1800);
  c.height=Math.round(img.naturalHeight*c.width/img.naturalWidth);
  const ctx=c.getContext('2d');
  ctx.drawImage(img,0,0,c.width,c.height);
  const [x,y,w,h]=(area || [0,0,1,1]).map((v,i)=>v*(i%2?c.height:c.width));
  if(area) {
    ctx.fillStyle='#080b0bcc';
    ctx.beginPath();ctx.rect(0,0,c.width,c.height);ctx.rect(x,y,w,h);ctx.fill('evenodd');
    ctx.strokeStyle='#d1f87b';ctx.lineWidth=4;ctx.strokeRect(x,y,w,h);
  }
  for(const row of rows) for(const part of row.boxes || []) {
    const l=Math.min(...part.map(a=>a[1])),t=Math.min(...part.map(a=>a[2]));
    const r=Math.max(...part.map(a=>a[1]+a[3])),b=Math.max(...part.map(a=>a[2]+a[4]));
    ctx.strokeStyle=row.cheap?'#ff8b57':row.reasons.length?'#d1f87b':'#87d8ff';
    ctx.lineWidth=4;
    ctx.strokeRect(x+l*w/scan.w-4,y+t*h/scan.h-4,(r-l)*w/scan.w+8,(b-t)*h/scan.h+8);
  }
}
function loadScanFile(file) {
  if(!file || scan.busy) return;
  if(file.size>32*1024*1024 || !/^image\/(png|jpeg|webp)$/.test(file.type))
    return setScanStatus('Выберите PNG, JPEG или WebP до 32 МБ.');
  const reader=new FileReader(), id=++scanSerial;
  reader.onload=()=>{if(id===scanSerial) loadScanImage(reader.result,file.lastModified)};
  reader.onerror=()=>{if(id===scanSerial) setScanStatus('Файл недоступен.')};
  reader.readAsDataURL(file);
}
function loadScanImage(src,time,clock=false) {
  const image=new Image(), id=++scanSerial;
  setScanStatus('Открываю снимок…',true);
  image.onerror=()=>{if(id===scanSerial) setScanStatus('Не удалось открыть снимок.')};
  image.onload=()=>{
    if(id!==scanSerial) return;
    if(image.naturalWidth*image.naturalHeight>50000000)
      return setScanStatus('Кадр больше 50 Мп. Откройте фрагмент.');
    scan.image=image;
    scan.clock=clock;
    scan.area=clock ? [.65,0,.35,.25] : null;
    scan.at=time;
    runOCR();
  };
  image.src=src;
}
function runOCR(retry=false) {
  const img=scan.image;
  if(!img) return setScanStatus('Сначала откройте снимок.');
  scan.text=$('#scanText').value='';
  scan.lines=[];
  scan.hits=null;
  scanResults();
  setScanStatus('Распознаю на компьютере…',true);
  const c=document.createElement('canvas'), [x,y,w,h]=(scan.area||[0,0,1,1])
    .map((v,i)=>v*(i%2?img.naturalHeight:img.naturalWidth));
  scan.retry=retry;
  const scale=Math.min(retry?1.25:2.5,3200/Math.max(w,h));
  scan.w=c.width=Math.round(w*scale);
  scan.h=c.height=Math.round(h*scale);
  const ctx=c.getContext('2d');
  ctx.filter='grayscale(100%) contrast(145%)';
  if(retry) {
    // Smooth isolated HUD digits before enlarging them for the second OCR pass.
    const small=document.createElement('canvas');
    small.width=Math.max(1,Math.round(img.naturalWidth/2));
    small.height=Math.max(1,Math.round(img.naturalHeight/2));
    small.getContext('2d').drawImage(img,0,0,small.width,small.height);
    ctx.drawImage(small,x/2,y/2,w/2,h/2,0,0,c.width,c.height);
  } else ctx.drawImage(img,x,y,w,h,0,0,c.width,c.height);
  send('ocr',{requestId:++scanSerial,lang:scan.lang,data:c.toDataURL('image/jpeg',.95).split(',')[1]});
}
function scanResponse(msg) {
  if(page!=='scan' || msg.requestId!==scanSerial) return;
  if(msg.error) return setScanStatus(msg.error);
  if(msg.image) return loadScanImage('data:image/png;base64,'+msg.image,msg.time,scan.clock);
  scan.lines=msg.lines;
  scan.text=$('#scanText').value=scan.lines.map(line=>line.map(w=>w[0]).join(' ')).join('\n');
  if(scan.clock && !scan.retry && !readClocks(scan.text).length) return runOCR(true);
  setScanStatus(scan.text ? 'Выделите область мышью, чтобы уточнить результат.' :
    'Нет текста. Выделите область покрупнее или смените язык.');
  parseScan();
}

function exitOptions() {
  const side=S.side==='scav'?'scav':'pmc', p=fix()?.p||S.start;
  const list=spots.filter(s=>[side,'shared'].includes(s.kind) && inMap(s.p)).map(s=>{
    const names=[s.name,...(scanNames.exits[m.id+'/'+s.kind+'/'+s.name]||[])];
    const hit=names.some(name=>hasLabel(scan.text,name.replace(/\s*\([^)]*\)$/,'')));
    return {...s,hit,meters:inMap(p)?Math.round(Math.hypot(s.p[0]-p[0],s.p[1]-p[1])):null};
  });
  return list.sort((a,b)=>Number(b.hit)-Number(a.hit) || a.meters-b.meters);
}
function scanQuests(text=scan.text, quests=cat.quests) {
  const lines=text.split('\n').filter(Boolean).map(raw=>({raw,key:' '+labelKey(raw)+' '}));
  const names=quests.flatMap(q=>[q.name,scanNames.quests[q.id]].filter(Boolean)
    .map(name=>({q,key:' '+labelKey(name)+' '}))).sort((a,b)=>b.key.length-a.key.length);
  const found=new Map();
  for (const line of lines) {
    let length=0;
    const matches=new Set();
    for (const {q,key} of names) {
      if(key.length<length) break;
      if(line.key.includes(key)) {
        length=key.length;
        matches.add(q);
      }
    }
    for (const q of matches) {
      if(found.has(q.id)) continue;
      const checked=q.goals.filter(o=>[o.text,scanNames.quests[o.id]].some(n=>{
        if(!n) return false;
        const key=' '+labelKey(n)+' ';
        return lines.some(l=>l.key.includes(key) && isCompleteLine(l.raw));
      }));
      const ambiguous=matches.size>1 || line.key.length-length>28;
      found.set(q.id,{q,checked,ambiguous,finished:!ambiguous && isCompleteLine(line.raw)});
    }
  }
  return [...found.values()];
}
function isCompleteLine(line) {
  if (/(?:^|\s)(?:не|not)\s+(?:выполнено|завершено|completed|finished)/i.test(line)) return false;
  const count=line.match(/(\d+)\s*\/\s*(\d+)/);
  return count ? +count[2]>0 && +count[1]>=+count[2] :
    /(?:^|\s)(?:выполнено|завершено|completed|finished)(?:\s|$)/i.test(line);
}
function parseScan() {
  if(!scan.image && !scan.at) scan.at=Date.now();
  scan.hits=null;
  if(scan.clock || readClocks(scan.text).length || exitOptions().some(x=>x.hit)) scan.mode='hud';
  else if(scanQuests().length) scan.mode='tasks';
  else scan.mode='bag';
  scanResults();
}
function scanResults() {
  const out=$('#scanResults');
  if(!out) return;
  for(const button of document.querySelectorAll('.scanOutput .tabs button'))
    button.classList.toggle('active',button.dataset.a==='scan:mode:'+scan.mode);
  paintScan();
  if(scan.mode==='hud') out.innerHTML=exitReview();
  else if(scan.mode==='tasks') out.innerHTML=questReview();
  else if(!market) out.innerHTML='<small>Загрузка каталога…</small>';
  else out.innerHTML=bagReview();
}
function exitReview() {
  const times=readClocks(scan.text);
  const exits=exitOptions(), side=S.side==='scav'?'Дикий':'ЧВК';
  const now=Date.now();
  const end=times.length===1 ? scanClockEnd(times[0],scan.at,now) : 0;
  const choices=times.filter(t=>scanClockEnd(t,scan.at,now));
  return '<div class="between"><b>'+esc(m.name)+' · '+side+'</b>' +
    '<input id="scanTime" aria-label="Остаток времени" maxlength="8" placeholder="ММ:СС" data-end="'+
      end+'" value="'+(end?timeText(Math.ceil((end-now)/1000)):'')+'"></div>' +
    (times.length>1 && choices.length ? '<small class="warn">Выберите таймер рейда на снимке.</small><div class="actions clockChoices">'+
      choices.map(t=>btn('scan:pickTime:'+t,timeText(t),'outlined mono')).join('')+'</div>' : '') +
    '<small id="scanClockHint">'+(end?'На снимке '+timeText(times[0])+'. Время с момента съёмки вычтено.':
      choices.length?'Или введите текущий остаток вручную.':
      times.length?'Проверьте дату и время. Нужен снимок этого рейда не старше двух минут с действующим таймером.':
      'Выделите таймер на снимке или введите остаток вручную.')+
    ' Сверьте с игрой перед запуском отсчёта.</small>' +
    btn('scan:applyTime',icon('clock',16)+'Синхронизировать таймер','primary wide')+
    '<small>Выходы проверяйте в игре. Расстояние по прямой.</small>' +
    '<div class="scanList">'+exits.map(s=>
      '<label class="row"><input type="checkbox" data-exit="'+esc(s.name)+'" '+(s.hit?'checked':'')+'><span class="grow">'+
      esc(s.name)+'<small>'+esc(s.extra)+'</small></span><small>'+(s.meters==null?'':s.meters+' м')+'</small></label>').join('')+
    '</div>'+btn('scan:applyHud','Применить время и выходы','outlined wide spaced');
}
function pickScanTime(seconds) {
  const now=Date.now(), end=scanClockEnd(seconds,scan.at,now);
  if(!end) return toast('Сделайте новый снимок с таймером');
  const input=$('#scanTime');
  input.dataset.end=end;
  input.value=timeText(Math.ceil((end-now)/1000));
  $('#scanClockHint').textContent='Выбрано '+timeText(seconds)+'. Время с момента съёмки вычтено. Сверьте с игрой.';
}
function applyHud(timeOnly=false) {
  if(scan.busy) return toast('Дождитесь распознавания');
  const input=$('#scanTime'), text=input.value.trim(), seconds=clockSeconds(text);
  if((timeOnly || text) && !seconds) return toast('Укажите остаток · ММ:СС или Ч:ММ:СС');
  const names=new Set([...document.querySelectorAll('[data-exit]:checked')].map(e=>e.dataset.exit));
  const selected=timeOnly ? [] : exitOptions().filter(s=>names.has(s.name));
  if(!seconds && !selected.length) return toast('Укажите время или отметьте выходы');
  if(seconds) {
    const now=Date.now(), end=Number(input.dataset.end)||now+seconds*1000;
    if(end<=now || (+input.dataset.end && !freshScanTime(scan.at,now)))
      return toast('Сделайте новый снимок или введите остаток вручную');
    raid={end,left:null};
  }
  if(selected.length) {
    if(S.side==='none') S.side='pmc';
    readExits=selected.map(s=>s.name);
    S.exit=selected[0].meters==null?'':selected.sort((a,b)=>a.meters-b.meters)[0].name;
    if(!S.layers.includes('exit')) S.layers.push('exit');
  }
  if(!timeOnly) tab='route';
  openPage('map');
  update();
  toast(timeOnly?'Таймер синхронизирован · '+timeText(remaining()):'Обновлено по снимку');
}
function questReview() {
  const list=scanQuests(), log=questLog();
  return '<h3>Персонаж · '+characters[S.character]+'</h3>' +
    '<small>Сверьте статусы и шаги. Дробь у цели означает её прогресс. Уже выполненные задания остаются в истории.</small>'+
    (list.length?list.map(({q,checked,finished,ambiguous})=>{
      const done=log.done.includes(q.id);
      return '<section class="questRead"><div class="between"><b>'+esc(q.name)+
        (ambiguous?'<small class="warn">Уточните · '+esc(q.trader)+' · '+q.xp+' опыта</small>':'')+'</b>'+
        (done?'<small>Уже выполнено</small>':'<select data-quest="'+q.id+'">'+opt('track','В план',!finished && !ambiguous)+
          opt('done','Выполнено',finished)+opt('skip','Пропустить',ambiguous)+'</select>')+'</div>'+
        (done?'':q.goals.map(o=>'<label class="flex"><input type="checkbox" data-goal="'+o.id+'" '+
          (log.checked.includes(o.id)?'checked disabled':checked.includes(o)?'checked':'')+'><small>'+esc(o.text)+'</small></label>').join(''))+
        '</section>';
    }).join('')+btn('scan:applyTasks','Сохранить в журнале','wide primary spaced'):
    '<p class="empty">Выделите названия заданий и их цели. Проверьте текст слева или впишите название вручную.</p>');
}
function applyTasks() {
  const log=questLog();
  let n=0;
  for(const field of document.querySelectorAll('[data-quest]')) {
    if(field.value==='skip') continue;
    const id=field.dataset.quest;
    if(field.value==='done') {
      log.active=log.active.filter(x=>x!==id);
      if(!log.done.includes(id)) log.done.push(id);
    } else if(!log.active.includes(id) && !log.done.includes(id)) log.active.push(id);
    for(const input of field.closest('section').querySelectorAll('[data-goal]:checked'))
      if(!log.checked.includes(input.dataset.goal)) log.checked.push(input.dataset.goal);
    n++;
  }
  if(!n) return toast('Нет выбранных заданий');
  update();
  mode='active';
  near=false;
  trader='';
  openPage('tasks');
  toast('Журнал обновлён · '+n);
}
function bagReview() {
  aliases ??= itemAliases(market.items);
  scan.hits ??= readBag(scan.text,aliases,scan.lines);
  const {rows,total,unknown}=bagValue(scan.hits);
  paintScan(scan.area,rows);
  const stale=rows.some(r=>r.price>0 && !(Date.now()-Date.parse(quote(r.item)[1])<86400000));
  return '<div class="between"><div><small>Оценка по ценам PvP</small><h2 class="accent">≈ '+
    total.toLocaleString('ru')+' ₽</h2></div><small>'+rows.reduce((n,r)=>n+r.qty,0)+' шт. · без оценки '+unknown+'</small></div>'+
    (stale?'<div class="between"><small class="warn">Часть цен старше суток</small>'+btn('prices','Обновить','soft')+'</div>':'')+
    '<small>Выделите только рюкзак. Проверьте названия и количество. Размер по каталогу, без учёта модулей. <span class="warn">Оранжевый</span> — нижняя четверть по цене за слот среди предметов без известных потребностей.</small>'+
    '<input type="search" id="scanAdd" placeholder="Добавить пропущенный предмет"><div id="scanChoices"></div>'+
    (rows.length?rows.map(r=>{
      const label=r.item ? esc(r.item.name):'Уточните · '+esc(r.title);
      return '<div class="bagRow"><div class="between"><b class="grow '+(r.cheap?'warn':r.reasons.length?'accent':'')+'">'+label+'</b>'+
        '<input type="number" aria-label="Количество" min="1" max="9999" data-qty="'+r.i+'" value="'+r.qty+'">'+
        ib('scan:remove:'+r.i,'close','Убрать из оценки')+'</div>'+
        (r.ids.length>1 ? '<select aria-label="Выберите вариант" data-match="'+r.i+'">'+opt('','Выберите вариант',!r.id)+
          r.ids.map(id=>opt(id,market.by[id].name,id===r.id)).join('')+'</select>':'')+
        (r.item?'<div class="between"><small>'+money(r.price)+' · '+(r.per?money(r.per)+' / слот':'без оценки')+
          '</small><b>'+(r.price>0?money(r.price*r.qty):'—')+'</b></div>':'')+
        (r.reasons.length?'<details><summary class="accent">Не продавай · '+r.reasons.length+'</summary><small>'+r.reasons.map(esc).join('<br>')+'</small></details>':
          r.cheap?'<small class="warn">Кандидат на замену · низкая цена за слот</small>':'')+'</div>';
    }).join(''):'<p class="empty">Здесь появятся предметы с читаемыми подписями. Иконки без названий добавьте через поиск.</p>');
}
function scanAction(cmd) {
  const [k,v]=cmd.split(':');
  if(k==='latest' || k==='clock') {
    if(scan.busy) return;
    resetScan();
    scan.clock=k==='clock';
    if(scan.clock) scan.mode='hud';
    renderPage();
    setScanStatus('Открываю последний снимок…',true);
    send('ocrLatest',{requestId:++scanSerial});
  } else if(k==='file') $('#scanFile').click();
  else if(k==='full') {scan.area=null;scan.clock=false;runOCR();}
  else if(k==='parse') {
    const text=$('#scanText').value;
    if(text!==scan.text) {
      scan.lines=[];
      if(!scan.image) scan.at=Date.now();
    }
    scan.text=text;
    parseScan();
  } else if(k==='mode') {scan.mode=v;scanResults();}
  else if(k==='pickTime') pickScanTime(+v);
  else if(k==='applyTime') applyHud(true);
  else if(k==='applyHud') applyHud();
  else if(k==='applyTasks') applyTasks();
  else if(k==='remove') {scan.hits.splice(+v,1);scanResults();}
  else if(k==='add') {
    const hit=scan.hits.find(h=>h.id===v);
    if(hit) hit.qty=Math.min(9999,hit.qty+1);
    else scan.hits.push({ids:[v],id:v,qty:1});
    scanResults();
  }
}
if(typeof document!=='undefined') {
  document.addEventListener('paste',e=>{
    if(page==='scan' && e.clipboardData.files[0]) {
      e.preventDefault();
      loadScanFile(e.clipboardData.files[0]);
    }
  });
  document.addEventListener('input',e=>{
    if(e.target.id==='scanTime') {
      e.target.dataset.end='0';
      $('#scanClockHint').textContent='Введите текущий остаток. Отсчёт начнётся при подтверждении.';
    }
    if(e.target.id!=='scanAdd') return;
    const q=labelKey(e.target.value);
    $('#scanChoices').innerHTML=q.length<2?'':market.items.filter(x=>
      labelKey(x.name+' '+x.short+' '+x.slug).includes(q)).slice(0,8).map(x=>
      btn('scan:add:'+x.id,icon('plus',14)+esc(x.name),'wide soft')).join('');
  });
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.dataset.qty!=null) {
      scan.hits[+el.dataset.qty].qty=Math.min(9999,Math.max(1,Math.floor(+el.value)));
      scanResults();
    }
    if(el.dataset.match!=null) {
      scan.hits[+el.dataset.match].id=el.value;
      scanResults();
    }
  });
}
