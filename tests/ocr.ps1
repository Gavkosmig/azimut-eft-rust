# Requires the Windows Russian and English OCR capabilities and a built bundle.
Push-Location -LiteralPath (Split-Path $PSScriptRoot)
try {
$ErrorActionPreference='Stop'
$stage=Get-ChildItem obj -Directory -Filter 'bundle-*'| Sort-Object LastWriteTime -Descending|Select-Object -First 1
$qa=Join-Path $PWD ('obj\ocrtest-'+[guid]::NewGuid().ToString('N'))
Copy-Item -LiteralPath $stage.FullName -Destination $qa -Recurse
Copy-Item -LiteralPath ui -Destination $qa -Recurse -Force
New-Item -ItemType Directory -Path "$qa\QA\shots" | Out-Null
Add-Type -AssemblyName System.Drawing
$bmp=[System.Drawing.Bitmap]::new(900,480)
$g=[System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::FromArgb(20,25,25))
$font=[System.Drawing.Font]::new('Segoe UI',30)
$g.DrawString("ВЫХОДЫ   28:42$([Environment]::NewLine)Перекресток$([Environment]::NewLine)Трейлерный парк",$font,[System.Drawing.Brushes]::White,80,40)
$g.DrawString("0:28:42",$font,[System.Drawing.Brushes]::White,680,38)
$bmp.Save("$qa\QA\shots\test.png",[System.Drawing.Imaging.ImageFormat]::Png)
$font.Dispose();$g.Dispose();$bmp.Dispose()
(Get-Content ui/index.html -Raw).Replace('</body>','<script src="smoke.js"></script></body>')|Set-Content "$qa\ui\index.html" -Encoding utf8NoBOM
@'
if (!mini) (async()=>{
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let checks=[],errors=[];
const wait=async(test)=>{for(let i=0;i<140&&!test();i++) await sleep(60);};
const take=async(name)=>{await sleep(300);send('snap',{name});await sleep(350)};
const check=(v,n)=>{(v?checks:errors).push([n,scan.text,scan.status]);send('test',{checks,errors})};
try{
await wait(()=>plan.order);
receive({event:'key',id:10});
await wait(()=>!scan.busy && market);
check(scan.mode==='hud' && readClock(scan.text)===1722 && document.querySelectorAll('[data-exit]:checked').length===2,'RU latest');
await take('hud');
openPage('map');
action('clock');
const previous=raid;
$('[data-a="timer:sync"]').click();
await wait(()=>!scan.busy);
check(raid===previous && scan.area && +$('#scanTime').dataset.end===scan.at+1722000,'review cropped timer before applying');
scan.text='00:14:30 02:15';
scan.at=Date.now()-12000;
parseScan();
check(!$('#scanTime').value,'multiple clocks require choice');
action('scan:applyTime');
check(raid===previous,'empty choice leaves timer untouched');
$('[data-a="scan:pickTime:870"]').click();
const expected=scan.at+870000;
check(+$('#scanTime').dataset.end===expected,'time adjusted for capture delay');
action('scan:applyTime');
check(page==='map' && raid.end===expected && !raid.estimated && !readExits.length,'time only');
openPage('scan');
scan.at=Date.now()-40000;
scan.text='01:00';
parseScan();
const lastSecondsEnd=scan.at+60000;
action('scan:applyTime');
check(raid.end===lastSecondsEnd,'deduct age only once in the last seconds');
openPage('scan');
scan.at=Date.now()-100000;
scan.text='04:00';
parseScan();
scan.at-=30000;
action('scan:applyTime');
check(page==='scan' && raid.end===lastSecondsEnd,'shot expired during review');
$('#scanTime').value='0:05:26';
$('#scanTime').dispatchEvent(new Event('input',{bubbles:true}));
action('scan:applyTime');
check(remaining()===326 && page==='map','manual time starts at confirmation');
openPage('scan');
const image=async(lines,lang)=>{
 const c=document.createElement('canvas');c.width=850;c.height=460;
 const ctx=c.getContext('2d');ctx.fillStyle='#19201c';ctx.fillRect(0,0,850,460);
 ctx.font='bold 32px Segoe UI';ctx.fillStyle='white';
 lines.forEach((s,i)=>ctx.fillText(s,55,60+70*i));
 scan.lang=lang;
 $('#scanLang').value=lang;
 loadScanImage(c.toDataURL(),Date.now());
 await wait(()=>!scan.busy);
};
await image(['Видеокарта','Болты','Болты','Сахар','Гайки'],'ru');
check(scan.hits?.length>=3 && scan.hits.some(r=>r.qty===2),'RU inventory');
await take('bag');
await image(['Shooting Cans','First in Line'],'en');
check(scan.mode==='tasks' && document.querySelectorAll('[data-quest]').length===2,'EN quests');
await take('quests');
await image(['Стрельба по баночкам','Первый в очереди'],'ru');
check(scan.mode==='tasks' && document.querySelectorAll('[data-quest]').length===2,'RU quests');
} catch(e){errors.push(String(e)+' '+e.stack);}
send('test',{checks,errors,complete:true});
await sleep(400);send('quit');
})();
'@|Set-Content "$qa\ui\smoke.js" -Encoding utf8NoBOM
$qa
$p=Start-Process -FilePath "$qa\AzimutRust.exe" -WorkingDirectory $qa -PassThru -WindowStyle Hidden -ArgumentList '--smoke'
if(!$p.WaitForExit(60000) -or $p.ExitCode){throw 'app test failed'}
$report=Get-Content "$qa\QA\results.json" -Raw | ConvertFrom-Json
if (!$report.complete -or $report.errors.Count) {throw ($report | ConvertTo-Json -Depth 6)}
"Windows OCR checks passed: $($report.checks.Count)"
} finally { Pop-Location }
