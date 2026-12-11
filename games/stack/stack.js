(() => {
  'use strict';

  // ---------- 图案：形状 + 颜色 ----------
  const poly = (n, r, rot = -90, r2 = null) => {
    const pts = [];
    const k = r2 ? n * 2 : n;
    for (let i = 0; i < k; i++) {
      const a = (rot + i * 360 / k) * Math.PI / 180;
      const rr = r2 && i % 2 ? r2 : r;
      pts.push((50 + rr * Math.cos(a)).toFixed(1) + ',' + (50 + rr * Math.sin(a)).toFixed(1));
    }
    return pts.join(' ');
  };
  const SHAPES = [
    c => `<circle cx="50" cy="50" r="32" fill="${c}"/>`,
    c => `<rect x="20" y="20" width="60" height="60" rx="9" fill="${c}"/>`,
    c => `<polygon points="50,14 88,80 12,80" fill="${c}" stroke="${c}" stroke-width="6" stroke-linejoin="round"/>`,
    c => `<polygon points="50,10 88,50 50,90 12,50" fill="${c}"/>`,
    c => `<polygon points="${poly(5, 40, -90, 17)}" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>`,
    c => `<polygon points="${poly(6, 38, 0)}" fill="${c}"/>`,
    c => `<path d="M50 86 C18 64 10 44 20 30 C30 16 46 20 50 34 C54 20 70 16 80 30 C90 44 82 64 50 86Z" fill="${c}"/>`,
    c => `<polygon points="38,12 62,12 62,38 88,38 88,62 62,62 62,88 38,88 38,62 12,62 12,38 38,38" fill="${c}"/>`,
    c => `<circle cx="50" cy="50" r="27" fill="none" stroke="${c}" stroke-width="15"/>`,
    c => `<path d="M60 12 A38 38 0 1 0 88 64 A30 30 0 1 1 60 12Z" fill="${c}"/>`,
    c => `<polygon points="${poly(5, 38)}" fill="${c}"/>`,
    c => `<rect x="22" y="22" width="56" height="56" fill="none" stroke="${c}" stroke-width="14"/>`,
  ];
  const COLORS = ['#e5484d', '#3b82f6', '#2fa84f', '#f2a516', '#9b5de5', '#11a9c4',
                  '#e84c9b', '#f07a26', '#119c8a', '#5b5fe0', '#7ab317', '#a0692a'];
  const svgFor = t => `<svg viewBox="0 0 100 100" aria-hidden="true">${SHAPES[t](COLORS[t])}</svg>`;
  const NAMES = ['红圆', '蓝方', '绿三角', '黄菱形', '紫星', '青六边形', '粉心', '橙十字', '绿环', '蓝月', '黄绿五边形', '棕方框'];

  // ---------- 工具 ----------
  const rand = n => Math.floor(Math.random() * n);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const overlaps = (a, b) => Math.abs(a.x - b.x) < 1.95 && Math.abs(a.y - b.y) < 1.95;

  // ---------- 关卡生成 ----------
  const W = 14;            // 棋盘宽（单位：半块）
  const MAIN_H = 16;       // 主区域高
  const PILE_STEP = 0.42;  // 底部牌堆每张错开

  // 第 1 关就是有一定难度的布局（原来的前三关太简单，已去掉）
  function levelParams(n) {
    const m = n + 3;
    return {
      types: Math.min(12, 4 + m),
      target: Math.min(150, 75 + (m - 3) * 12),
      maxLayers: Math.min(10, 4 + m),
      piles: Math.min(12, 2 + m * 2),
      mix: Math.min(4, 1 + Math.floor(m / 2)),
    };
  }

  const OFFSETS = [[0, 0], [1, 1], [1, 0], [0, 1]];

  function buildLayout(p) {
    const pileCount = p.piles - (p.piles % 2);
    const mainTarget = p.target - pileCount;
    const perLayer = Math.ceil(mainTarget / p.maxLayers * 1.4);
    const tiles = [];
    let z = 0;
    for (let l = 0; l < p.maxLayers && tiles.length < mainTarget; l++, z++) {
      const [ox, oy] = OFFSETS[l % 4];
      const cols = ox ? 6 : 7, rows = oy ? 7 : 8;
      // 左右对称的一组位置，越靠中间越优先（带随机）
      const groups = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < Math.ceil(cols / 2); c++) {
          const m = cols - 1 - c;
          const cells = (m === c ? [c] : [c, m]).map(cc => ({ x: ox + cc * 2, y: oy + r * 2, z }));
          const cx = cells[0].x + 1 - W / 2, cy = cells[0].y + 1 - MAIN_H / 2;
          groups.push({ cells, w: Math.hypot(cx * 1.1, cy) + Math.random() * 7 });
        }
      }
      groups.sort((a, b) => a.w - b.w);
      let added = 0;
      for (const g of groups) {
        if (added >= perLayer || tiles.length >= mainTarget) break;
        tiles.push(...g.cells); added += g.cells.length;
      }
    }
    // 底部两个错开的牌堆（只有最上面一张能点）
    const half = pileCount / 2;
    for (let i = 0; i < half; i++) {
      tiles.push({ x: i * PILE_STEP, y: MAIN_H + 0.6, z: i });
      tiles.push({ x: W - 2 - i * PILE_STEP, y: MAIN_H + 0.6, z: i });
    }
    // 总数凑成 3 的倍数：从主区最上层拿掉 1~2 块
    while (tiles.length % 3) {
      let k = -1;
      for (let i = 0; i < tiles.length; i++) if (tiles[i].y < MAIN_H && (k < 0 || tiles[i].z > tiles[k].z)) k = i;
      tiles.splice(k, 1);
    }
    return tiles;
  }

  // 模拟一条可行的拿取顺序，按每 3 个一组分配图案，保证至少有一种解法（mix 越大越难）
  function assignTypes(tiles, p) {
    const left = new Set(tiles.map((_, i) => i));
    const order = [];
    while (left.size) {
      const free = [...left].filter(i => ![...left].some(j => tiles[j].z > tiles[i].z && overlaps(tiles[i], tiles[j])));
      const pick = free[rand(free.length)];
      order.push(pick); left.delete(pick);
    }
    const triples = order.length / 3;
    const tripleTypes = shuffle(Array.from({ length: triples }, (_, k) => k % p.types));
    const seq = order.map((_, i) => tripleTypes[Math.floor(i / 3)]);
    // 打乱局部顺序，增加难度
    for (let i = 0; i < seq.length && p.mix; i++) {
      const j = Math.min(seq.length - 1, i + rand(p.mix + 1));
      [seq[i], seq[j]] = [seq[j], seq[i]];
    }
    order.forEach((ti, k) => { tiles[ti].type = seq[k]; });
  }

  // ---------- 状态 ----------
  const TRAY = 7;
  const TOOLS = { undo: 2, out: 1, shuffle: 1 };
  const KEY = 'stack.level';
  let level = Math.max(1, parseInt(localStorage.getItem(KEY), 10) || 1);
  let tiles = [];      // {id,x,y,z,type,where:'board'|'tray'|'hold'|'gone', el}
  let tray = [];       // tile ids
  let hold = [];       // tile ids
  let history = [];    // {id, from, holdIndex}
  let uses = {};
  let busy = false;
  let over = true;
  let H = MAIN_H;

  const $ = id => document.getElementById(id);
  const app = $('app'), board = $('board'), trayEl = $('tray'), holdEl = $('hold');
  const leftEl = $('left'), levelLabel = $('level-label');
  const overlay = $('overlay');

  function makeTile(t) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'tile';
    el.innerHTML = svgFor(t.type);
    el.setAttribute('aria-label', NAMES[t.type]);
    el.addEventListener('click', () => onPick(t));
    return el;
  }

  function startLevel(n) {
    level = n;
    localStorage.setItem(KEY, String(n));
    const p = levelParams(n);
    const layout = buildLayout(p);
    assignTypes(layout, p);
    H = p.piles ? MAIN_H + 2.8 : MAIN_H;
    tiles = layout.map((t, id) => ({ ...t, id, where: 'board' }));
    tray = []; hold = []; history = [];
    uses = { ...TOOLS };
    busy = false; over = false;
    board.innerHTML = '';
    board.style.aspectRatio = `${W} / ${H + 0.3}`;
    for (const t of tiles) {
      t.el = makeTile(t);
      t.el.style.left = (t.x / W * 100) + '%';
      t.el.style.top = (t.y / (H + 0.3) * 100) + '%';
      t.el.style.setProperty('--tw', 2 / W * 100);
      t.el.style.setProperty('--th', 2 / (H + 0.3) * 100);
      t.el.style.zIndex = String(t.z * 2 + 1);
      board.appendChild(t.el);
    }
    levelLabel.textContent = `第 ${n} 关`;
    fit();
    render();
  }

  function isCovered(t) {
    for (const o of tiles) {
      if (o.where === 'board' && o.z > t.z && overlaps(t, o)) return true;
    }
    return false;
  }

  function render() {
    for (const t of tiles) {
      if (t.where !== 'board') { if (t.el.parentNode === board) t.el.remove(); continue; }
      if (t.el.parentNode !== board) board.appendChild(t.el);
      const cov = isCovered(t);
      t.el.classList.toggle('covered', cov);
      t.el.disabled = cov || over;
    }
    // 槽位
    trayEl.innerHTML = '';
    for (let i = 0; i < TRAY; i++) {
      const slot = document.createElement('div');
      slot.className = 'slot';
      const id = tray[i];
      if (id !== undefined) {
        const el = document.createElement('div');
        el.className = 'tile';
        el.dataset.id = id;
        el.innerHTML = svgFor(tiles[id].type);
        slot.appendChild(el);
      }
      trayEl.appendChild(slot);
    }
    // 移出区
    holdEl.innerHTML = '';
    holdEl.hidden = uses.out === TOOLS.out && !hold.length;
    hold.forEach(id => {
      const t = tiles[id];
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'tile';
      el.dataset.id = id;
      el.innerHTML = svgFor(t.type);
      el.setAttribute('aria-label', NAMES[t.type]);
      el.disabled = over;
      el.addEventListener('click', () => onPick(t));
      holdEl.appendChild(el);
    });
    leftEl.textContent = tiles.filter(t => t.where !== 'gone').length;
    for (const k of Object.keys(TOOLS)) {
      $('b-' + k).textContent = uses[k];
    }
    $('t-undo').disabled = over || !uses.undo || !canUndo();
    $('t-out').disabled = over || !uses.out || !tray.length;
    $('t-shuffle').disabled = over || !uses.shuffle || !tiles.some(t => t.where === 'board');
  }

  function canUndo() {
    const h = history[history.length - 1];
    return !!h && tiles[h.id].where === 'tray';
  }

  // 放进槽位：同图案的放在一起
  function insertTray(id) {
    const type = tiles[id].type;
    let idx = -1;
    for (let i = tray.length - 1; i >= 0; i--) if (tiles[tray[i]].type === type) { idx = i; break; }
    if (idx < 0) tray.push(id); else tray.splice(idx + 1, 0, id);
  }

  function flyFrom(rect, id, done) {
    const target = trayEl.querySelector(`.tile[data-id="${id}"]`);
    if (!target || !rect) { done(); return; }
    const to = target.getBoundingClientRect();
    const ghost = document.createElement('div');
    ghost.className = 'tile fly';
    ghost.innerHTML = target.innerHTML;
    Object.assign(ghost.style, { left: to.left + 'px', top: to.top + 'px', width: to.width + 'px', height: to.height + 'px' });
    const sx = rect.width / to.width;
    ghost.style.transform = `translate(${rect.left - to.left}px, ${rect.top - to.top}px) scale(${sx})`;
    ghost.style.transformOrigin = '0 0';
    target.style.visibility = 'hidden';
    document.body.appendChild(ghost);
    ghost.getBoundingClientRect();
    ghost.style.transform = 'none';
    let finished = false;
    const end = () => { if (finished) return; finished = true; ghost.remove(); target.style.visibility = ''; done(); };
    ghost.addEventListener('transitionend', end);
    setTimeout(end, 260);
  }

  function onPick(t) {
    if (busy || over) return;
    if (t.where === 'board' && isCovered(t)) return;
    if (t.where !== 'board' && t.where !== 'hold') return;
    if (tray.length >= TRAY) return;
    const fromEl = t.where === 'board' ? t.el : holdEl.querySelector(`.tile[data-id="${t.id}"]`);
    const rect = fromEl ? fromEl.getBoundingClientRect() : null;
    const entry = { id: t.id, from: t.where, holdIndex: hold.indexOf(t.id) };
    if (t.where === 'hold') hold.splice(entry.holdIndex, 1);
    t.where = 'tray';
    history.push(entry);
    insertTray(t.id);
    busy = true;
    render();
    flyFrom(rect, t.id, afterPlace);
  }

  function afterPlace() {
    // 检查三消
    const count = {};
    for (const id of tray) count[tiles[id].type] = (count[tiles[id].type] || 0) + 1;
    const type = Object.keys(count).find(k => count[k] >= 3);
    if (type !== undefined) {
      const ids = tray.filter(id => tiles[id].type === +type).slice(0, 3);
      ids.forEach(id => { const el = trayEl.querySelector(`.tile[data-id="${id}"]`); if (el) el.classList.add('pop'); });
      setTimeout(() => {
        ids.forEach(id => { tiles[id].where = 'gone'; });
        tray = tray.filter(id => !ids.includes(id));
        busy = false;
        render();
        checkEnd();
      }, 260);
      return;
    }
    busy = false;
    render();
    checkEnd();
  }

  function checkEnd() {
    if (tiles.every(t => t.where === 'gone')) {
      over = true; render();
      showDialog('过关！', `第 ${level} 关完成。下一关会更难一些。`, [
        { text: `进入第 ${level + 1} 关`, primary: true, act: () => startLevel(level + 1) },
        { text: '再玩一次本关', act: () => startLevel(level) },
      ]);
      return;
    }
    if (tray.length >= TRAY) {
      over = true; render();
      trayEl.classList.remove('full'); void trayEl.offsetWidth; trayEl.classList.add('full');
      const btns = [];
      if (uses.out && tray.length >= 3) btns.push({ text: '用“移出”继续', primary: true, act: () => { over = false; useOut(); } });
      if (uses.undo && canUndo()) btns.push({ text: '用“撤销”继续', primary: !btns.length, act: () => { over = false; useUndo(); } });
      btns.push({ text: '重试本关', primary: !btns.length, act: () => startLevel(level) });
      showDialog('槽位满了', '7 个格子都放满了，没能凑成三个。', btns);
    }
  }

  // ---------- 道具 ----------
  function useUndo() {
    if (busy || !uses.undo || !canUndo()) return;
    const h = history.pop();
    const t = tiles[h.id];
    tray = tray.filter(id => id !== h.id);
    if (h.from === 'hold') { t.where = 'hold'; hold.splice(Math.min(h.holdIndex, hold.length), 0, h.id); }
    else t.where = 'board';
    uses.undo--;
    render();
  }

  function useOut() {
    if (busy || !uses.out || !tray.length) return;
    const moved = tray.splice(0, 3);
    moved.forEach(id => { tiles[id].where = 'hold'; hold.push(id); });
    history = [];
    uses.out--;
    render();
  }

  function useShuffle() {
    if (busy || !uses.shuffle) return;
    const onBoard = tiles.filter(t => t.where === 'board');
    if (!onBoard.length) return;
    const types = shuffle(onBoard.map(t => t.type));
    onBoard.forEach((t, i) => {
      t.type = types[i];
      t.el.innerHTML = svgFor(t.type);
      t.el.setAttribute('aria-label', NAMES[t.type]);
      t.el.classList.remove('spin'); void t.el.offsetWidth; t.el.classList.add('spin');
    });
    uses.shuffle--;
    render();
  }

  $('t-undo').addEventListener('click', useUndo);
  $('t-out').addEventListener('click', useOut);
  $('t-shuffle').addEventListener('click', useShuffle);

  // ---------- 对话框 ----------
  function showDialog(title, text, buttons) {
    $('dlg-title').textContent = title;
    $('dlg-text').textContent = text;
    const box = $('dlg-btns');
    box.innerHTML = '';
    for (const b of buttons) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'btn' + (b.primary ? ' primary' : '');
      el.textContent = b.text;
      el.addEventListener('click', () => { overlay.hidden = true; b.act(); });
      box.appendChild(el);
    }
    overlay.hidden = false;
  }

  $('restart').addEventListener('click', () => {
    if (busy) return;
    const btns = [{ text: '重开本关', primary: true, act: () => startLevel(level) }];
    if (level > 1) btns.push({ text: '从第 1 关开始', act: () => startLevel(1) });
    btns.push({ text: '取消', act: () => {} });
    showDialog('重新开始？', `当前是第 ${level} 关，重开会打乱新的方块布局。`, btns);
  });

  // ---------- 尺寸适配 ----------
  function fit() {
    const desk = document.documentElement.classList.contains('layout-desktop');
    const wrapW = board.parentElement.clientWidth - (desk ? 28 : 16);
    const reserved = desk ? 135 : 330; // 手机：顶栏、槽位、道具等都在棋盘下方；电脑：只有顶栏
    const availH = Math.max(220, window.innerHeight - reserved);
    const bw = Math.min(wrapW, availH * W / (H + 0.3));
    board.style.width = bw + 'px';
    const trayW = trayEl.parentElement.clientWidth - 12;
    const size = Math.min(desk ? 64 : bw * 2 / W * 1.05, (trayW - 4 * (TRAY - 1)) / TRAY, desk ? 64 : 60);
    app.style.setProperty('--tile-size', Math.floor(size) + 'px');
  }
  window.addEventListener('resize', fit);

  // ---------- 键盘快捷键（电脑布局有提示） ----------
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !overlay.hidden) return;
    const id = { z: 't-undo', x: 't-out', s: 't-shuffle', r: 'restart' }[e.key.toLowerCase()];
    if (!id) return;
    const btn = $(id);
    if (!btn.disabled) { e.preventDefault(); btn.click(); }
  });

  startLevel(level);
  over = true; render();
  showDialog('堆叠三消', '点亮着的方块放进槽位，凑齐 3 个相同就消除。清空全部方块过关，7 个格子放满就失败。', [
    { text: level > 1 ? `继续第 ${level} 关` : '开始游戏', primary: true, act: () => { over = false; render(); } },
    ...(level > 1 ? [{ text: '从第 1 关开始', act: () => startLevel(1) }] : []),
  ]);
})();
