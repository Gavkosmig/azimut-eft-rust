if (location.search === '?mode=0') {
  const post = (cmd, params = {}) => window.chrome.webview.postMessage({ cmd, ...params });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const snap = async (name, mini = false) => {
    await sleep(360);
    post('snap', { name, mini });
    await sleep(150);
  };
  let errors = [],
    checks = [];
  const check = (v, id) => {
    (v ? checks : errors).push(id);
    post('test', { checks, errors });
  };
  window.onerror = (message, src, line) => check(false, message + ' ' + line);
  (async () => {
    for (let i = 0; i < 60 && !plan?.order; i++) await sleep(100);
    check(cat.quests.length === 506 && cat.maps.length === 10 && market === undefined, 'catalog');
    check(base.naturalWidth === 1600, 'map');
    check(S.dynamicDetail && S.landmarks, 'map detail and names enabled');
    check(typeof detailLevel === 'function' && detailLevel({k:.35}) < detailLevel({k:6}), 'graduated detail');
    check(typeof buildings !== 'undefined' && cat.maps.every(loc => buildings[loc.id]?.length), 'landmarks on every map');
    check(!!W.keys?.[9], 'hold overview default');
    check(W.keys[10] === 'Ctrl+F6' && ['mine','sniper','boss'].every(k => S.layers.includes(k)), 'scan and zones default');
    check(!!zoneCount('boss') && !!zoneCount('sniper'), 'Customs overlays');
    action('layer:boss');
    check(!S.layers.includes('boss'), 'hide boss areas');
    action('layer:boss');
    receive({event:'peers',members:[{id:1,fix:{p:world(0.2,0.2)}}]});
    check(Math.abs(target.x-0.2)<0.001, 'follow peers before own position arrives');
    receive({event:'peers',members:[]});
    resetView();
    hasFolder = true;
    header();
    await snap('board');
    const gates = () => hits.filter(h => h.type === 'transit');
    check(S.layers.includes('transit') && gates().length === 4, 'four Customs transits enabled in 2D');
    const gate = gates().find(h => h.name.includes('Берег'));
    if (gate) {
      drag = {moved:false,orbit:false};
      canvas.onpointerup({offsetX:gate.x,offsetY:gate.y});
      check($('#float').textContent.includes('Берег') && !$('#float [data-a^="setExit:"]'), 'transit card is not an extract');
      popup();
    }
    action('layer:exit');
    await sleep(100);
    check(gates().length === 4 && !hits.some(h => h.type === 'exit'), 'transits independent of extracts');
    action('layer:transit');
    await sleep(100);
    check(!gates().length, 'hide transits');
    action('layer:exit');
    action('layer:transit');
    await sleep(100);
    check(hits.some(h => h.doors?.length > 1), 'door clusters at district scale');
    check(!hits.some(h => h.type === 'cache'), 'caches stay hidden at district scale');
    const stack = hits.find(h => h.doors?.length > 1);
    if (stack) {
      drag = {moved:false,orbit:false};
      canvas.onpointerup({offsetX:stack.x,offsetY:stack.y});
      canvas.click();
      check(!!$('#float .doorRow'), 'door picker survives click');
      $('#float .doorRow')?.click();
      check(!!$('#float .doorMeta'), 'door inspection');
      const state = $('#float [data-a^="opened:"]');
      const idx = +state?.dataset.a.split(':')[1];
      state?.click();
      check(visible.some(o=>o.i===idx && o.open), 'opened mark follows door');
      $('#float [data-a^="opened:"]')?.click();
      check(!openedDoors.size, 'undo door mark');
      popup();
      resetView();
    }
    action('nav:dynamicDetail');
    check(detailLevel({k:.2}) === 2, 'disable dynamic detail');
    action('nav:dynamicDetail');
    action('nav:landmarks');
    check(!S.landmarks, 'toggle place names');
    action('nav:landmarks');
    popup();
    const waitFor = async (test) => {
      for (let i = 0; i < 60 && !test(); i++) await sleep(50);
      return !!test();
    };
    check(
      await waitFor(() => typeof approaches !== 'undefined' && approaches?.length),
      'spawn flow field',
    );
    const metrics = [];
    const priorWarn = console.warn;
    console.warn = (e) => {
      check(false, String(e));
      priorWarn(e);
    };
    check(!gl && !scene, '2D starts without WebGL');
    action('view3d');
    action('layer:heat');
    await waitFor(() => scene?.frames || sceneUnavailable);
    check(gates().length === 4, 'transits projected in 3D');
    check(
      S.view3d && gl?.getContextAttributes().depth && scene?.count > 6 && !!heatImage,
      'GPU geometry and heat',
    );
    if (!scene) {
      post('test', { checks, errors, complete: true });
      return;
    }
    const capture = canvas.setPointerCapture;
    canvas.setPointerCapture = () => {};
    function dragMap(button, x, y) {
      canvas.onpointerdown({ button, offsetX: 360, offsetY: 310 });
      canvas.onpointermove({ offsetX: x, offsetY: y });
      canvas.onpointerup({ offsetX: x, offsetY: y });
    }
    const originalMesh = scene.buffer;
    check(S.autoYaw && cameraYaw() === 0, 'automatic heading enabled, waiting for fix');
    check(geometry().shift === 0, 'no forward offset before a heading');
    check(turnDelta(179, -179) === 2 && turnDelta(-179, 179) === -2, 'shortest turn across north');
    dragMap(2, 450, 280);
    check(!S.autoYaw && S.yaw > 35 && S.tilt > 55, 'right drag overrides automatic rotation');
    const anchor = point(360, 310);
    dragMap(0, 421, 345);
    const moved = screen(anchor);
    check(Math.hypot(moved[0] - 421, moved[1] - 345) < 0.01, 'perspective pan');
    canvas.setPointerCapture = capture;
    resetView();
    action('north');
    check(S.yaw === 0, 'north reset');
    const pin = [120, 80];
    for (const angle of [0, 57, 90, 183, 300]) {
      S.yaw = angle;
      const back = point(...screen(pin));
      check(Math.hypot(pin[0] - back[0], pin[1] - back[1]) < 0.0001, '3D picking ' + angle);
    }
    S.yaw = 18;
    redraw();
    await snap('terrain');
    action('layer:heat');
    action('tilt:60');
    popup();
    S.yaw = 337;
    target = { x: 0.4, y: 0.47, z: 2.4 };
    await sleep(740);
    await snap('buildings');
    check(Math.abs(geometry().pitch - 0.5) < 0.001, 'change tilt');
    check(scene.buffer === originalMesh, 'rotation reuses mesh');
    const before = scene.frames;
    draw();
    await sleep(320);
    check(before === scene.frames, 'stationary scene cached');
    const cursor = screen(pin);
    zoom(1.35, ...cursor);
    const after = screen(pin, geometry(target));
    check(Math.hypot(after[0] - cursor[0], after[1] - cursor[1]) < 0.001, '3D cursor zoom');
    receive({ event: 'mapAwake', active: false });
    check(!scene && gl.canvas.hidden, 'suspend hidden 3D');
    receive({ event: 'mapAwake', active: true });
    action('north');
    resetView();
    action('view3d');
    check(!scene && geometry().pitch === 1 && !S.layers.includes('heat'), 'return to 2D');
    action('clock');
    $('#minutes').value = 12;
    action('timer:start');
    check(remaining() === 720 && !!raid.end, 'start countdown');
    plan.evac = {distance: 500, name: 'Тест'};
    check(typeof evacSeconds === 'function' && evacSeconds() === 320, 'walk plus two minute reserve');
    plan.evac.distance = 1800;
    replaying = true;
    check(evacSeconds() === null, 'no departure in replay');
    replaying = false;
    tickClock();
    check($('#evac').textContent === 'Пора на выход' && $('.countdown.urgent'), 'leave now with reserve');
    action('clock');
    $('#pace').value = '4';
    $('#pace').dispatchEvent(new Event('change', { bubbles: true }));
    check(evacSeconds() === 570 && !$('.countdown.urgent'), 'pace recalculates departure');
    $('#pace').value = '2.5';
    $('#pace').dispatchEvent(new Event('change', { bubbles: true }));
    delete plan.evac;
    tickClock();
    check($('#evac').hidden && !$('.countdown.urgent'), 'no evac when exit unavailable');
    action('timer:pause');
    check(raid.left === 720 && !raid.end, 'pause clock');
    action('clock');
    update();
    check(!!$('[data-a="timer:resume"]'), 'timer popup survives position update');
    action('timer:resume');
    check(remaining(raid.end + 1000) === 0, 'clock stops at zero');
    raid.end = Date.now() + 290000;
    tickClock();
    check(!!$('.countdown.soon'), 'five-minute warning');
    raid.end = Date.now() + 59000;
    tickClock();
    check(!!$('.countdown.urgent'), 'one-minute warning');
    action('timer:reset');
    check(!raid.end && raid.left === null, 'reset clock');
    check(
      routeGaps([1, 1], {
        path: [
          [1, 2],
          [4, 2],
        ],
        p: [4, 3],
      }).length === 2,
      'unverified connectors',
    );
    S.start = world(0.83, 0.56);
    S.side = 'none';
    const room = spots.findIndex((s) => s.kind === 'lock' && uv(s.p)[0] < 0.42);
    action('room:' + room);
    await waitFor(() => plan.order[0]?.path?.length);
    const road = plan.order[0]?.path?.map(uv);
    check(
      road?.some(([u, v], i) => i && road[i - 1][0] > 0.717 && u <= 0.717 && v > 0.46 && v < 0.64),
      'Customs bridge',
    );
    S.start = null;
    S.side = 'pmc';
    action('room:' + room);
    action('view3d');
    S.visited = [m.id + '/' + room];
    S.rooms = [...S.visited];
    check(roomRow(spots[room], room).includes('Добавить в маршрут'), 'visited room can be re-added');
    S.visited = [];
    S.rooms = [];
    for (const loc of cat.maps) {
      switchMap(loc.id);
      if (loc.id === 'interchange') {
        check(roomList().filter(o => o.key.includes('Kiba Arms')).length === 2, 'two KIBA locks');
        const old = 'interchange/' + spots.findIndex(o=>o.kind==='legacy');
        const profile = {rooms:[old], visited:[old], floorChoices:{[old]:1}};
        migrateRooms(profile, spots);
        const now = profile.rooms[0];
        check(now !== old && profile.visited[0] === now && profile.floorChoices[now] === 1 &&
          spots[now.split('/')[1]].key.includes('Kiba Arms'), 'old KIBA profile migrated');
      }
      check(buildings[m.id].every(([x,z])=>inMap([x,z])), 'in bounds landmarks ' + loc.id);
      const center = world(0.5, 0.5);
      check(
        [0, 0.73, Math.PI / 2, Math.PI, -Math.PI / 2].every((h) => {
          const f = { p: center, h };
          const a = geometry({ x: 0.5, y: 0.5, z: 1 }, headingYaw(f));
          const [px, py] = screen(ahead(f), a);
          return Math.abs(px - a.W / 2) < 0.0001 && py < a.H / 2;
        }),
        'look direction projects upward ' + loc.id,
      );
      check(
        await waitFor(
          () =>
            Array.isArray(approaches) && base.naturalWidth && scene?.base === base && scene?.frames > 0,
        ),
        'terrain ' + loc.id,
      );
      if (!scene) break;
      if (loc.id === 'interchange') {
        S.start = [0,0];
        for (const dest of ['customs','streets-of-tarkov']) {
          S.trip = [loc.id,dest];
          action('routing:safe');
          const gate = nextTransit();
          check(await waitFor(() => {
            const last = plan.order?.at(-1);
            return last?.kind === 'transit' && last.name.includes(gate.name) && last.path?.length > 1;
          }), 'cropped interchange transition ' + dest);
        }
        S.trip = [];
        S.start = null;
        action('routing:roads');
      }
      check(scene.count > 6 && gl.getError() === gl.NO_ERROR, 'mesh ' + loc.id);
      const bytes = scene.count * 16 + scene.textureBytes.reduce((a, b) => a + b, 0);
      check(bytes < 16 * 1024 * 1024, 'outdoor geometry and textures within 16 MiB ' + loc.id);
      metrics.push({
        map: loc.id,
        triangles: scene.count / 3,
        bytes,
      });
      if (loc.id === 'streets-of-tarkov') {
        S.yaw = 32;
        cam = target = { x: 0.53, y: 0.47, z: 3.3 };
        draw();
        await snap('city');
        S.yaw = 0;
      }
    }
    action('view3d');
    openPage('tasks');
    action('select:657315df034d76585f032e01');
    check(document.querySelectorAll('#screen [data-a^="photo:"]').length === 2, 'photos on both guns only');
    $('#screen [data-a^="photo:"]')?.click();
    check(!!$('#photoDialog[open] img') && !S.checked.length, 'open photo without checking');
    $('#photoDialog [data-a="photoStep:1"]')?.click();
    check($('#photoDialog img')?.src.endsWith('phpsfBlXI.webp') &&
      $('.photoFoot small')?.textContent.startsWith('2 / 2'), 'next photo for current objective');
    check(Object.keys(photos).every(id => cat.quests.some(q => q.goals.some(g => g.id === id))), 'each gallery matches a real goal');
    check(!photos['5967530a86f77462ba22226b:1'], 'no Customs shed photo for Factory room');
    await snap('photo');
    $('#photoDialog [data-a="closePhoto"]')?.click();
    $('.quest-actions [data-a^="showGoal:"]').click();
    check(
      page === 'map' &&
        m.id === 'ground-zero' &&
        preview?.points.length === 2 &&
        !S.active.length &&
        !S.checked.length,
      'preview untracked quest',
    );
    $('[data-a="stepGoal:1"]').click();
    const [u, v] = uv([101.04, 276.36]);
    check(target.x === u && target.y === v && !follow, 'next quest point');
    check(!!$('.quest-preview [data-a="photo:657315df034d76585f032e01:1"]'), 'preview photo follows goal');
    await sleep(900);
    check(
      hits.some((pt) => pt.id === 'preview-1'),
      'visible quest point',
    );
    await snap('goal');
    $('[data-a="backToQuest"]').click();
    check(
      page === 'tasks' && $('#detail h2').innerText.includes('Стрельба по баночкам'),
      'return to quest',
    );
    $('#detail .row [data-a^="showGoal:"]').click();
    check(preview?.points.length === 1 && !S.checked.length, 'individual objective without checking it');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    check(!preview && !$('.quest-preview'), 'dismiss quest preview');
    const savedOrder = plan.order;
    plan.order = [{id:'657315df034d76585f032e01:1',points:[[101.04,276.36]]}];
    check(nearbyPhoto([101,276]).includes('photo:') && !nearbyPhoto([101,220]), 'show photo when near');
    S.nearPhotos = false;
    check(!nearbyPhoto([101,276]), 'hide proximity prompt');
    S.nearPhotos = true;
    plan.order = savedOrder;
    openPage('tasks');
    action('select:' + cat.quests.find((q) => !q.goals.some((o) => goalMaps(o).length)).id);
    check(
      !$('.quest-actions [data-a^="showGoal:"]') &&
        $('#detail').innerText.includes('нет точных координат'),
      'no coordinates',
    );
    term = 'рыболовные снасти';
    renderPage();
    const id = '5a27b75b86f7742e97191958';
    check($('#left').innerText.includes('Рыболовные снасти'), 'search');
    action('finish:' + id);
    action('mode:done');
    check($('#detail').innerText.includes('Вернуть в план'), 'completed');
    action('restore:' + id);
    check(S.active.includes(id), 'restore');
    check(!!$('[data-a="character:seasonal"]'), 'seasonal journal selector');
    if ($('[data-a="character:seasonal"]')) {
      action('check:' + id + ':0');
      action('check:pack-test');
      action('finish:657315df034d76585f032e01');
      $('[data-a="character:seasonal"]').click();
      check(S.character === 'seasonal' && !questLog().active.length && !questLog().done.length &&
        !questLog().checked.length, 'new seasonal character has no quest progress');
      action('track:657315df034d76585f032e01');
      action('check:657315df034d76585f032e01:0');
      action('finish:' + id);
      check(await waitFor(() => plan.order?.some(x => x.id === '657315df034d76585f032e01:1')) &&
        !plan.order.some(x => x.id === '657315df034d76585f032e01:0'), 'plan uses seasonal goals');
      await snap('season');
      $('[data-a="character:main"]').click();
      check(questLog().active.includes(id) && questLog().done.includes('657315df034d76585f032e01') &&
        questLog().checked.includes(id + ':0') && questLog().checked.includes('pack-test') &&
        !questLog().checked.includes('657315df034d76585f032e01:0'), 'main journal and pack preserved');
      check(await waitFor(() => plan.order?.length === 0), 'old quest markers removed from route');
      action('character:seasonal');
      check(questLog().done.includes(id) && questLog().active.length === 1 &&
        questLog().checked.length === 1, 'seasonal progress retained');
      action('character:main');
      action('check:' + id + ':0');
      action('check:pack-test');
      action('restore:657315df034d76585f032e01');
      action('track:657315df034d76585f032e01');
      action('select:' + id);
      term = 'рыболовные снасти';
      renderPage();
    }
    await snap('journal');
    $('.quest-actions [data-a^="showGoal:"]').click();
    check(
      m.id === 'shoreline' && preview?.points.length === 1 && preview.points[0].goals.length === 3,
      'shared quest point',
    );
    action('clear');
    action('tab:goals');
    $('#panel [data-a^="showGoal:"]').click();
    check(preview?.points[0].goals.length === 1 && !S.checked.length, 'preview from raid goals');
    action('clear');
    action('track:5c0d4c12d09282029f539173');
    S.start = [-330, 380];
    update();
    await sleep(500);
    action('tab:pack');
    check(Object.keys(plan.items).length === 4, 'pack');
    action('check:' + Object.keys(plan.items)[0]);
    await sleep(300);
    await snap('pack');
    action('tab:route');
    check(plan.order.length >= 3 && plan.length > 0, 'route');
    check(await waitFor(() => plan.order.some((o) => o.path?.length > 2)), 'route follows terrain');
    check(
      plan.order.every(
        (o) => !o.path || o.leg + 0.001 >= Math.hypot(o.path[0][0] - o.p[0], o.path[0][1] - o.p[1]),
      ),
      'road distances',
    );
    action('routing:direct');
    check(await waitFor(() => !plan.order.some((o) => o.path)), 'direct mode');
    action('routing:safe');
    check(S.safe && S.roads && await waitFor(() => plan.order.some(o => o.path?.length > 2)), 'cautious road navigation');
    action('routing:roads');
    action('floor:First_Floor');
    await sleep(600);
    check(floorImage?.key === 'First_Floor', 'interior');
    action('floor:base');
    await snap('route');
    action('floor:auto');
    action('view3d');
    post('fixture');
    await sleep(1850);
    check(floorImage?.key === 'Third_Floor', 'auto floor by height and mask');
    check(scene?.floor === floorImage?.image && scene?.count > 6, 'cutaway floor');
    check(target.z > lockedZoom * followScale(geometry()), 'auto zoom indoors');
    check(!!program.clearMask && !!scene.mask, '3D route and player cutaway');
    check(S.autoZoom && S.edgePeers && S.clearView, 'navigation defaults');
    const indoorZoom = target.z;
    action('nav:autoZoom');
    check(target.z < indoorZoom, 'disable indoor zoom');
    action('nav:autoZoom');
    action('nav:clearView');
    check(await waitFor(() => scene?.clear === false), 'disable transparent buildings');
    action('nav:clearView');
    popup();
    await snap('cutaway');
    const suite = spots.findIndex(o => o.name.includes('222') && o.p[0] > -200);
    S.active = [];
    S.rooms = [m.id + '/' + suite];
    S.side = 'scav';
    update();
    check(await waitFor(() => plan.order[0]?.stairs?.to === 2), 'resort third to second via same wing');
    check(plan.order[0].stairs?.from === 3 && plan.order[0].stairs?.p[0] > -240, 'correct wing');
    action('chooseLevel');
    $('#float [data-a^="destination:3:"]').click();
    check(await waitFor(() => plan.order[0]?.floor === 3 && !plan.order[0]?.stairs), 'same floor skips stairs');
    action('chooseLevel');
    $('#float [data-a^="destination:auto:"]').click();
    check(await waitFor(() => plan.order[0]?.stairs?.to === 2), 'restore mapped floor');
    action('clock');
    $('#minutes').value = 4;
    action('timer:start');
    await snap('stairs');
    await snap('stairsMini', true);
    const east = visible.find(v => v.type === 'lock' && v.text.includes('222 восточного'));
    action('door:' + east.i);
    check(typeof doorDirection === 'function' && doorDirection(east) === '↓ 2 этаж', 'door is below displayed floor');
    check(typeof doorDirection === 'function' && !doorDirection({level:3}), 'no direction on same floor');
    check($('#float').textContent.includes('балкон') && $('#float').textContent.includes('226'), 'balcony entrance offered');
    $('#float .doorRow').click();
    check($('#float h3').innerText.includes('226'), 'jump to alternative entrance');
    await snap('balcony');
    popup();
    action('follow');
    action('timer:reset');
    const savedLayers = autoLayers;
    autoLayers = [];
    applyFloor();
    check(!floorImage && target.z < indoorZoom, 'outdoors restores previous scale');
    autoLayers = savedLayers;
    S.rooms = [];
    S.side = 'pmc';
    action('view3d');
    post('new');
    await sleep(420);
    openPage('loot');
    for (let i = 0; i < 30 && !market; i++) await sleep(100);
    check(market.items.length === 5462, 'prices');
    const project = Object.values(market.projects).find(p => p.kind === 'H' &&
      p.parts.some(x => market.spots[x.options[0]]?.[m.id]?.length));
    check(!!project, 'mapped upgrade items');
    if (project) {
      S.projects.push(project.id);
      openPage('map');
      action('layer:needed');
      check(visible.some(o => o.type === 'needed' && o.text.includes(project.name)), 'personal loot linked to project');
      action('needs');
      check(!!$('#float [data-a^="find:"]'), 'focus personal loot');
      await snap('needed');
      popup();
      action('layer:needed');
      check(!visible.some(o => o.type === 'needed'), 'hide personal loot');
      S.projects.pop();
      openPage('loot');
    }
    term = 'GPU';
    renderPage();
    check($('#left').innerText.includes('Видеокарта'), 'loot');
    await snap('loot');
    term = '';
    action('keepOnly');
    check(!!$('.keepCard'), 'future quest or hideout needs');
    action('keepOnly');
    openPage('room');
    check(!!$('.keyCost'), 'key value in room');
    $('.keyCost summary')?.click();
    await snap('keyCost');
    openPage('scan');
    $('#scanText').value='GPU GPU\nБолты\nСахар';
    action('scan:parse');
    check(scan.hits?.length===3 && scan.hits[0].qty===2, 'backpack duplicate count');
    check($('#scanResults').innerText.includes('Видеокарта'), 'scan has item detail');
    action('scan:remove:0');
    check(scan.hits.length===2, 'discard false matches');
    $('#scanText').value='Стрельба по баночкам';
    action('scan:parse');
    check(scan.mode==='tasks' && !!$('[data-quest]'), 'quest OCR review');
    openPage('map');
    check(!scan.text && !scan.image, 'discard screenshot on close');
    openPage('hide');
    action('project:' + Object.keys(market.projects)[0]);
    action('projectTab:buy');
    check(!!$('[data-have]'), 'shopping');
    openPage('gear');
    check(W.logsFound && W.config.detectRaid !== false, 'local log watch enabled');
    check(!sharing() && !!$('[data-a="shareGoals"]') && !!$('[data-a="includeSquad"]'), 'squad privacy controls');
    $('[data-a="raidConfig:toggle"]').click();
    check(await waitFor(() => W.config.detectRaid === false), 'disable raid detection');
    $('[data-a="raidConfig:toggle"]').click();
    check(await waitFor(() => W.config.detectRaid === true), 're-enable raid detection');
    check(
      updates.auto && updates.portable && !!$('#updates [data-a="checkUpdate"]'),
      'automatic update defaults',
    );
    $('[data-a="autoUpdate"]').click();
    for (let i = 0; i < 30 && updates.auto; i++) await sleep(50);
    check(
      !updates.auto && $('[data-a="autoUpdate"]').ariaChecked === 'false',
      'disable automatic update',
    );
    const savedUpdate = updates;
    receive({ ...updates, state: 'downloading', message: '1.3.0' });
    check(!$('#updates [data-a="installUpdate"]') && !!$('.downloading'), 'no premature installation');
    receive({ ...updates, state: 'ready' });
    check(!!$('.update-badge') && !!$('#updates [data-a="installUpdate"]'), 'ready to restart');
    receive({ ...updates, state: 'error', message: 'Нет связи' });
    check(!$('.update-badge') && !!$('#updates [data-a="checkUpdate"]'), 'retry after update error');
    receive(savedUpdate);
    $('[data-a="autoUpdate"]').click();
    for (let i = 0; i < 30 && !updates.auto; i++) await sleep(50);
    check(updates.auto, 'enable automatic update');
    $('#toast').className = '';
    check(S.playerHalo && $('[data-a="playerHalo"]').ariaChecked === 'true', 'halo enabled by default');
    $('[data-a="playerHalo"]').click();
    check(!S.playerHalo && $('[data-a="playerHalo"]').ariaChecked === 'false', 'halo disabled');
    await snap('prefs');
    action('shotSettings');
    check(
      !W.shots.enabled && $('#shotKey').value === 'Mouse4' && $('#shotSeconds').value === '15',
      'auto screenshot defaults',
    );
    check(
      $('#shotKey option[value="F9"]').disabled && !!$('[data-a="capture:8"]') &&
        $('#shotKey option[value="F7"]').disabled && !!$('[data-a="capture:9"]'),
      'avoid shortcut conflicts',
    );
    const changeShot = async (control, value) => {
      const before = W;
      $(control).value = value;
      $(control).dispatchEvent(new Event('change', { bubbles: true }));
      for (let i = 0; i < 30 && W === before; i++) await sleep(50);
    };
    await changeShot('#shotKey', 'F6');
    await changeShot('#shotSeconds', '5');
    check(W.shots.key === 'F6' && W.shots.seconds === 5, 'set screenshot key and period');
    $('[data-a="toggleShots"]').click();
    for (let i = 0; i < 30 && !W.shots.enabled; i++) await sleep(50);
    check(
      W.shots.enabled && $('[data-a="toggleShots"]').ariaChecked === 'true',
      'enable auto screenshots',
    );
    await snap('shots');
    receive({ event: 'shotState', state: 'missing' });
    check(
      $('#shotStatus').innerText.includes('вручную') && $('#bar').innerText.includes('Пауза'),
      'pause on missing screenshot',
    );
    $('[data-a="toggleShots"]').click();
    for (let i = 0; i < 30 && W.shots.enabled; i++) await sleep(50);
    check(!W.shots.enabled && W.shots.key === 'F6', 'disable without losing key');
    openPage('room');
    check(!!$('.row'), 'rooms');
    openPage('replay');
    openPage('map');
    S.start = null;
    switchMap('terminal');
    await sleep(360);
    check(m.id === 'terminal' && plan.order.length === 0, 'terminal');
    check(!gates().length, 'no stale transits on Terminal');
    switchMap('customs');
    await sleep(400);
    await snap('miniTransits', true);
    post('fixture');
    await sleep(1800);
    check(fix()?.p[0] === 150 && fix()?.h > 1.5, 'screenshot and heading');
    check(geometry().sn === 0, '2D stays north up');
    check(geometry().shift === 0, '2D remains centered');
    await snap('miniClean', true);
    action('playerHalo');
    await snap('mini', true);
    action('playerHalo');
    action('clock');
    action('timer:start');
    action('view3d');
    action('layer:heat');
    $('.orbit [data-a="autoYaw"]').click();
    check(
      await waitFor(() => S.autoYaw && lookYaw === headingYaw(fix())),
      'align to screenshot heading',
    );
    const facing = cameraYaw(),
      scale = geometry().k;
    await snap('heading');
    await snap('miniRaid', true);
    post('key',{id:9});
    await snap('overview',true);
    post('endOverview');
    await snap('afterOverview',true);
    check(miniOpen && S.view3d && S.autoYaw, 'overview keeps visible mini and camera options');
    check(Math.abs(facing - 90) < 0.001, 'Customs heading aligned');
    const recorded = fix();
    const anchored = (a, fraction = 0.6) => {
      const [x, y] = screen(recorded.p, a);
      return Math.abs(x - a.W / 2) < 0.5 && Math.abs(y - a.H * fraction) < 0.5;
    };
    check(anchored(geometry()), 'player at 60 percent of the viewport');
    const testPoint = point(327, 249);
    check(Math.hypot(...screen(testPoint).map((v, i) => v - [327, 249][i])) < 0.001, 'offset picking');
    const savedZoom = lockedZoom;
    zoom(1.2, 327, 249);
    const [zx, zy] = screen(testPoint, geometry(target));
    check(Math.hypot(zx - 327, zy - 249) < 0.001, 'offset zoom under cursor');
    lockedZoom = savedZoom;
    resetView();
    const oldMembers = members;
    members = [
      [0.08, 0.12],
      [0.92, 0.94],
      [0.9, 0.15],
    ].map(([u, v], i) => ({ id:i+1, fix: { p: world(u, v) } }));
    action('layers');
    const changeOffset = (value) => {
      const slider = $('#playerOffset');
      if (!slider) return false;
      slider.value = value;
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      const applied = anchored(geometry(target), 0.5 + value / 100);
      slider.dispatchEvent(new Event('change', { bubbles: true }));
      return applied;
    };
    check($('#playerOffset')?.value === '10', 'existing profile uses 10 percent');
    check(changeOffset(0), 'centered player even with squad');
    check(changeOffset(20), 'lower player at maximum setting');
    check(changeOffset(13), 'custom position preview');
    popup();
    action('layers');
    check($('#playerOffset')?.value === '13', 'reopen camera settings');
    check(changeOffset(10), 'restore default offset');
    popup();
    check(members.every(p => typeof peerEdge === 'function' && peerEdge(p.fix.p, geometry(target))), 'edge bearings for remote peers');
    check(!peerEdge(fix().p, geometry(target)), 'no arrow for visible players');
    const south = peerEdge(point(canvas.clientWidth/2, canvas.clientHeight+30),geometry());
    check(south?.y < canvas.clientHeight-68, 'south bearing above legend');
    const bearing = peerEdge(members[0].fix.p, geometry(target), true);
    check(Math.hypot(bearing.x-canvas.clientWidth/2, bearing.y-canvas.clientHeight/2) <=
      Math.min(canvas.clientHeight,canvas.clientWidth)/2-22, 'round arrow remains inside circle');
    await snap('arrowsMini', true);
    await snap('arrows');
    action('nav:edgePeers');
    popup();
    check(
      [0, 47, 90, 183, 270].every((angle) => {
        lookYaw = angle;
        fitTeam();
        const a = geometry(target);
        return (
          anchored(a) &&
          members.every((peer) => {
            const [x, y] = screen(peer.fix.p, a);
            return x > 0.13 * a.W && x < 0.87 * a.W && y > 0.16 * a.H && y < 0.84 * a.H;
          })
        );
      }),
      'squad visible in front and behind',
    );
    target.z = 0.3;
    zoom(0.8);
    check(target.z <= 0.3, 'zoom out never zooms in on a distant squad');
    members = oldMembers;
    action('nav:edgePeers');
    lookYaw = facing;
    fitTeam();
    action('layers');
    changeOffset(20);
    await snap('offset');
    check(anchored(geometry(), 0.7), 'maximum offset on main map');
    await snap('offsetMini', true);
    changeOffset(10);
    popup();
    track = [{ ...recorded, h: null }];
    draw();
    await sleep(100);
    check(cameraYaw() === facing, 'keep angle when no heading');
    $('.orbit [data-a="autoYaw"]').click();
    track = [{ ...recorded, h: Math.PI }];
    draw();
    await sleep(130);
    check(!S.autoYaw && cameraYaw() === facing, 'manual view ignores changed heading');
    check(geometry().shift === 0, 'manual 3D returns to center');
    action('layers');
    check($('#playerOffset')?.disabled, 'slider inactive in manual 3D');
    $('#float [data-a="autoYaw"]').click();
    popup();
    check(
      (await waitFor(() => lookYaw === headingYaw(fix()))) && Math.abs(geometry().k - scale) < 0.01,
      'resume automatic heading without zoom changes',
    );
    check(anchored(geometry(target)), 'player stays below center after turning');
    track = live;
    const ask = window.confirm;
    window.confirm = () => true;
    receive({event:'doorAction', map:m.id, kind:'opened', i:room});
    check(openedDoors.has(room), 'mini can mark doors via main');
    action('new');
    check(!openedDoors.size, 'new raid clears manual door state');
    check(!raid.end && raid.left === null, 'new raid clears timer');
    S.active = ['657315df034d76585f032e01'];
    const savedTasks = [...S.active];
    S.visited = ['room'];
    S.start = [0,0];
    post('raidFixture');
    await waitFor(() => m.id === 'customs' && !S.start);
    check(m.id === 'customs' && !S.start && !S.visited.length && S.active.join() === savedTasks.join(), 'new raid keeps tasks and switches map');
    check(freshScanTime(raid.end-35*60000-1000,Date.now()), 'clock accepts the first shot before log poll');
    openPage('scan');
    $('#scanText').value='ЗБ-1011\nПерекресток\n14:03';
    const savedTimer=raid;
    const beforeReview=Date.now();
    action('scan:parse');
    check(!readExits.length && document.querySelectorAll('[data-exit]:checked').length===2, 'exit review before applying');
    const checkedExit=$('[data-exit]:checked');
    check(['ЗБ-1011','Перекресток'].includes(checkedExit.dataset.exit),'stable exit name rather than distance order');
    await sleep(350);
    action('scan:applyHud');
    check(await waitFor(()=>plan.exits?.length===2) && readExits.length===2, 'use only confirmed exits');
    check(Math.abs(raid.end-beforeReview-843000)<300,'time spent reviewing deducted');
    raid=savedTimer;
    action('clearExits');
    check(!readExits.length, 'return to spawn detection');
    openPage('scan');
    $('#scanText').value='0:14:03  00:25';
    action('scan:parse');
    check(!$('#scanTime').value && !!$('[data-a="scan:pickTime:843"]'), 'ambiguous clock requires a choice');
    action('scan:pickTime:843');
    action('scan:applyTime');
    check(remaining() === 843 && !readExits.length && page === 'map', 'clock sync alone preserves extracts');
    raid=savedTimer;
    check(remaining() > 2095 && remaining() <= 2100 && raid.estimated, 'confirmed Customs raid starts estimated 35 minute clock');
    if (raid.estimated) {
      action('clock');
      await snap('autotimer');
      $('#correction').value = '18:60';
      action('timer:correct');
      check(raid.estimated && remaining() > 2000, 'reject invalid seconds');
      $('#correction').value = '18:23';
      action('timer:correct');
      check(!raid.estimated && remaining() === 1103, 'correct raid clock to exact time');
      action('timer:pause');
      action('clock');
      $('#correction').value = '09:05';
      action('timer:correct');
      check(raid.left === 545 && !raid.end, 'adjusting a paused timer keeps it paused');
      action('timer:reset');
      openPage('gear');
      $('[data-a="autoTimer"]').click();
      receive({event:'raidStart', map:'customs', minutes:35, startedAt:Date.now()});
      check(!raid.end && raid.left === null, 'automatic timer can be disabled independently');
      openPage('gear');
      $('[data-a="autoTimer"]').click();
      openPage('map');
    }
    S.active = [];
    if (miniOpen) post('mini');
    check(await waitFor(()=>!miniOpen), 'hide mini before quick look');
    post('key',{id:9});
    check(await waitFor(()=>miniOpen),'hold opens hidden mini');
    post('endOverview');
    check(await waitFor(()=>!miniOpen),'release hides previously hidden mini');
    action('clock');
    action('timer:start');
    switchMap('woods');
    check(!raid.end && raid.left === null, 'map switch clears timer');
    await waitFor(() => base?.naturalWidth);
    const woods = base;
    const sample = surface(4,4);
    sample.fillStyle = '#1a2632';
    sample.fillRect(0,0,2,4);
    base = sample.canvas;
    Object.defineProperty(base, 'naturalWidth', { value:4 });
    Object.defineProperty(base, 'complete', { value:true });
    track = [{p:world(0.42,0.5)}];
    check(indoors(), 'roof footprint without interior plan');
    track = [{p:world(0.56,0.5)}];
    check(!indoors(), 'leaving footprint clears zoom');
    track = [];
    base = woods;
    S.start = [0,0];
    S.layers = [...new Set([...S.layers,'route','transit'])];
    const buddy = cat.quests.flatMap(q=>q.goals).find(o => o.points.woods?.length && o.kind !== 'exit');
    S.includeSquad = true;
    receive({event:'peers',members:[{id:2,online:true,map:'woods',goals:[buddy.id]}]});
    check(await waitFor(()=>plan.order?.some(o=>o.id===buddy.id)), 'peer objective in route');
    const index = plan.order.findIndex(o=>o.id===buddy.id);
    check(!$('#panel [data-a="complete:'+index+'"]') && !S.active.length && !sharing(), 'peer progress is read-only and sharing off');
    action('routing:safe');
    action('trip:open');
    action('trip:clear');
    action('trip:pick:terminal');
    check($('#float .tripPath').innerText.includes('Берег'), 'connected itinerary preview');
    await snap('journey');
    action('trip:apply');
    check(await waitFor(()=>plan.order?.at(-1)?.kind==='transit') && !plan.evac, 'transition replaces final extract');
    await snap('expedition');
    receive({event:'peers',members:[]});
    check(await waitFor(()=>plan.order?.length===1 && plan.order[0].kind==='transit'), 'offline peer removed');
    const next = nextTransit();
    check(next?.name === 'Таможня' || next?.name === 'Маяк', 'directly reachable first map');
    receive({event:'raidStart',map:questLog().trip[1],minutes:35,startedAt:Date.now()});
    check(nextTransit()?.name==='Берег', 'advance after automatic map detection');
    switchMap('shoreline');
    check(nextTransit()?.name==='Терминал', 'continue after manual change');
    switchMap('terminal');
    check(!nextTransit() && !questLog().trip.length, 'finish on final map');
    window.confirm = ask;
    post('test', { checks, errors, metrics, complete: true });
  })()
    .catch((e) => check(false, e.stack))
    .finally(() => setTimeout(() => post('quit'), 500));
}
