/* 华容道：两种玩法
 * - 数字华容道：n×n 的数字滑块，空一格，滑动把数字按 1、2、3… 排好（打乱时保证有解）
 * - 经典华容道：4×5 的棋盘，大小不同的方块，把 2×2 的“曹操”从下方中间的出口移出去
 */
(() => {
  'use strict';
  const BEST_KEY = 'gaf-klotski-best';   // { 'num-4': { moves, time }, 'kl-0': {...} }
  const PREF_KEY = 'gaf-klotski-pref';   // { mode, size, level }

  // 经典布局（4 列 × 5 行），同一字母是同一块，. 是空格。最少步数用广度优先搜索算过
  // （按华容道的传统算法：同一块连续移动，不管走几格、拐不拐弯，都只算一步）。
  const LEVELS = [
    { name: '初出茅庐', min: 14,  rows: ['ABDF', 'ABDF', 'GCCH', 'ICCJ', '.EE.'] },
    { name: '小试身手', min: 29,  rows: ['ABGH', 'ABDF', 'CCDF', 'CCIJ', 'EE..'] },
    { name: '齐头并进', min: 60,  rows: ['ACCB', 'ACCB', 'GHIJ', 'DEEF', 'D..F'] },
    { name: '将拥曹营', min: 63,  rows: ['.CC.', 'ACCB', 'ADFB', 'GDFH', 'IEEJ'] },
    { name: '一路进军', min: 69,  rows: ['ACCG', 'ACCH', 'BEEI', 'BDDJ', '..FF'] },
    { name: '指挥若定', min: 70,  rows: ['ACCB', 'ACCB', 'GEEH', 'DIJF', 'D..F'] },
    { name: '兵分三路', min: 72,  rows: ['GCCH', 'ACCB', 'AEEB', 'DIJF', 'D..F'] },
    { name: '横刀立马', min: 81,  rows: ['ACCB', 'ACCB', 'DEEF', 'DGHF', 'I..J'] },
    { name: '层层设防', min: 102, rows: ['ACCB', 'ACCB', 'GEEH', 'IFFJ', '.DD.'] },
  ];
  const GENERALS = ['关羽', '张飞', '赵云', '马超', '黄忠'];
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  const $ = id => document.getElementById(id);
  const boardEl = $('board'), wrapEl = $('board-wrap'), toastEl = $('toast');
  const movesEl = $('moves'), timeEl = $('time'), goalEl = $('goal'), goalLabel = $('goal-label'), bestEl = $('best');
  const undoBtn = $('undo'), restartBtn = $('restart'), levelSel = $('levels'), levelsWrap = $('levels-wrap'), sizesEl = $('sizes');
  const overlay = $('overlay'), ovTitle = $('overlay-title'), ovText = $('overlay-text');
  const ovBtn = $('overlay-btn'), ovAlt = $('overlay-alt');
  const modeBtns = [...document.querySelectorAll('.modes button')];
  const sizeBtns = [...document.querySelectorAll('.sizes button')];

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const fmt = s => { s = Math.floor(s); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); };
  const isDesktop = () => document.documentElement.classList.contains('layout-desktop');

  const pref = Object.assign({ mode: 'num', size: 4, level: 0 }, load(PREF_KEY, {}));
  if (![3, 4, 5].includes(pref.size)) pref.size = 4;
  if (!LEVELS[pref.level]) pref.level = 0;
  if (pref.mode !== 'kl') pref.mode = 'num';
  let bests = load(BEST_KEY, {}) || {};
  let g = null, tick = null, cell = 60;

  // ---------- 开局 ----------
  function newGame() {
    store(PREF_KEY, pref);
    stopTick();
    g = {
      mode: pref.mode, pieces: [], cols: 0, rows: 0, moves: 0, last: null, hist: [],
      started: false, over: false, elapsed: 0, t0: 0, sel: null,
    };
    if (g.mode === 'num') {
      const n = pref.size;
      g.cols = g.rows = n; g.key = 'num-' + n;
      const order = shuffled(n);
      order.forEach((v, i) => { if (v) g.pieces.push({ id: v, label: v, x: i % n, y: i / n | 0, w: 1, h: 1, cls: 'tile' }); });
    } else {
      const L = LEVELS[pref.level];
      g.cols = 4; g.rows = 5; g.key = 'kl-' + pref.level; g.min = L.min;
      const seen = {};
      L.rows.forEach((r, y) => [...r].forEach((ch, x) => {
        if (ch === '.') return;
        const s = seen[ch] || (seen[ch] = { x0: x, y0: y, x1: x, y1: y });
        s.x0 = Math.min(s.x0, x); s.y0 = Math.min(s.y0, y); s.x1 = Math.max(s.x1, x); s.y1 = Math.max(s.y1, y);
      }));
      let gi = 0;
      const blocks = Object.values(seen).map(s => ({ x: s.x0, y: s.y0, w: s.x1 - s.x0 + 1, h: s.y1 - s.y0 + 1 }));
      // 横着的大将优先叫关羽（横刀立马）
      blocks.sort((a, b) => (b.w > b.h) - (a.w > a.h));
      blocks.forEach((b, i) => {
        let cls, label;
        if (b.w === 2 && b.h === 2) { cls = 'kl boss'; label = '曹操'; }
        else if (b.w === 1 && b.h === 1) { cls = 'kl s'; label = '兵'; }
        else { cls = 'kl ' + (b.w > b.h ? 'h' : 'v'); label = GENERALS[gi++ % GENERALS.length]; }
        g.pieces.push(Object.assign(b, { id: i, label, cls }));
      });
      g.pieces.sort((a, b) => a.y - b.y || a.x - b.x);
      g.boss = g.pieces.find(p => p.label === '曹操');
    }
    render();
    syncUI();
    boardEl.classList.add('deal');
    setTimeout(() => boardEl.classList.remove('deal'), 700);
  }

  // 数字华容道打乱：随机排列，不可解就交换两块，保证有解且不是已完成的样子
  function shuffled(n) {
    const N = n * n;
    let a;
    do {
      a = [...Array(N).keys()].map(i => (i + 1) % N);   // 1..N-1, 0
      for (let i = N - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; }
      if (!solvable(a, n)) {
        const idx = a.map((v, i) => v ? i : -1).filter(i => i >= 0);
        [a[idx[0]], a[idx[1]]] = [a[idx[1]], a[idx[0]]];
      }
    } while (a.every((v, i) => v === (i + 1) % N));
    return a;
  }
  function solvable(a, n) {
    const t = a.filter(v => v);
    let inv = 0;
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) if (t[i] > t[j]) inv++;
    if (n % 2) return inv % 2 === 0;
    const blankRowFromBottom = n - (a.indexOf(0) / n | 0);
    return (inv + blankRowFromBottom) % 2 === 1;
  }

  // ---------- 画面 ----------
  function render() {
    boardEl.innerHTML = '';
    wrapEl.classList.toggle('is-kl', g.mode === 'kl');
    boardEl.classList.remove('num-solved');
    if (g.mode === 'kl') boardEl.insertAdjacentHTML('beforeend', '<div class="exit" aria-hidden="true"></div>');
    g.pieces.forEach((p, i) => {
      const el = document.createElement('div');
      el.className = 'piece ' + p.cls;
      el.style.setProperty('--i', i);
      const text = p.cls === 'kl v' ? [...String(p.label)].join('<br>') : p.label;
      el.innerHTML = `<div class="face">${text}</div>`;
      el.setAttribute('aria-label', String(p.label));
      p.el = el;
      boardEl.appendChild(el);
    });
    layout();
  }
  function layout() {
    let availW, availH;
    if (isDesktop()) {
      availW = Math.min(window.innerWidth, 1200) - 48 - 300 - 36;
      availH = window.innerHeight - 130;
    } else {
      availW = Math.min(window.innerWidth, 520) - 20;
      availH = window.innerHeight - 290;
    }
    const extra = g.mode === 'kl' ? 20 : 0;
    // 总宽 = cols*cell + 2*pad，pad ≈ 0.18cell
    const byW = availW / (g.cols + .36), byH = (availH - extra) / (g.rows + .36);
    cell = Math.floor(Math.max(44, Math.min(isDesktop() ? 130 : 110, byW, byH)));
    const pad = Math.max(8, Math.round(cell * .18)), gap = Math.max(4, Math.round(cell * .07));
    wrapEl.style.setProperty('--cell', cell + 'px');
    wrapEl.style.setProperty('--pad', pad + 'px');
    wrapEl.style.setProperty('--gap', gap + 'px');
    boardEl.style.width = g.cols * cell + 'px';
    boardEl.style.height = g.rows * cell + 'px';
    g.pieces.forEach(paint);
  }
  function paint(p) {
    p.el.style.width = p.w * cell + 'px';
    p.el.style.height = p.h * cell + 'px';
    p.el.style.transform = `translate(${p.x * cell}px, ${p.y * cell}px)`;
    if (g.mode === 'num') p.el.classList.toggle('ok', p.y * g.cols + p.x === p.id - 1);
    else p.el.classList.toggle('sel', g.sel === p);
  }
  function syncUI() {
    modeBtns.forEach(b => b.classList.toggle('on', b.dataset.mode === g.mode));
    sizeBtns.forEach(b => b.classList.toggle('on', +b.dataset.size === pref.size));
    sizesEl.hidden = g.mode !== 'num';
    levelsWrap.hidden = g.mode !== 'kl';
    levelSel.innerHTML = LEVELS.map((L, i) =>
      `<option value="${i}"${i === pref.level ? ' selected' : ''}>${bests['kl-' + i] ? '✓ ' : ''}${i + 1}. ${L.name}（最少 ${L.min} 步）</option>`).join('');
    if (g.mode === 'num') {
      goalLabel.textContent = '大小'; goalEl.textContent = g.cols + '×' + g.rows;
      $('help').innerHTML = '点一下和空格在<b>同一行或同一列</b>的数字，它（连同中间的数字）就滑向空格；也可以在棋盘上<b>滑动</b>。把数字按 1、2、3… 从左到右、从上到下排好，空格留在右下角就赢了。';
      $('kh-mouse').textContent = '点击和空格同行/同列的数字，滑过去';
      $('kh-arrow').textContent = '把空格旁边的数字往这个方向推';
      $('kh-tab-k').hidden = $('kh-tab').hidden = true;
      $('kh-note').textContent = '每滑动一个数字算一步。已在正确位置的数字会变成金色。每种大小分别记录最少步数和最快用时。';
    } else {
      goalLabel.textContent = '最少'; goalEl.textContent = g.min;
      $('help').innerHTML = '把红色的<b>曹操</b>（2×2 大块）移到最下面中间的<b>出口</b>就赢了。<b>拖动</b>方块移动；点一下方块，只有一个方向能走时直接走，否则选中它再滑动或点空格。同一块连续移动只算一步。';
      $('kh-mouse').textContent = '拖动方块；点击选中，再点空格移过去';
      $('kh-arrow').textContent = '移动选中的方块';
      $('kh-tab-k').hidden = $('kh-tab').hidden = false;
      $('kh-note').textContent = '同一块连续移动（走几格、拐弯都算）只记一步，和传统华容道的算法一样。“最少”是这个布局的最少步数。每个布局分别记录最佳成绩。';
    }
    updateStats();
  }
  function updateStats() {
    movesEl.textContent = g.moves;
    timeEl.textContent = fmt(curTime());
    undoBtn.disabled = !g.hist.length || g.over;
    const b = bests[g.key];
    const what = g.mode === 'num' ? g.cols + '×' + g.rows : LEVELS[pref.level].name;
    bestEl.innerHTML = b ? `${what} 最佳：<b>${b.moves}</b> 步 · 最快 <b>${fmt(b.time)}</b>` : `${what} 最佳：还没有记录`;
  }
  const curTime = () => g.elapsed + (g.started && !g.over ? (performance.now() - g.t0) / 1000 : 0);
  function startTick() {
    if (g.started) return;
    g.started = true; g.t0 = performance.now();
    tick = setInterval(() => { timeEl.textContent = fmt(curTime()); }, 250);
  }
  function stopTick() { clearInterval(tick); tick = null; }

  let toastTimer = null;
  function toast(msg, ms = 1300) {
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
  }

  // ---------- 移动 ----------
  function occupied() {
    const occ = Array(g.cols * g.rows).fill(null);
    g.pieces.forEach(p => { for (let dy = 0; dy < p.h; dy++) for (let dx = 0; dx < p.w; dx++) occ[(p.y + dy) * g.cols + p.x + dx] = p; });
    return occ;
  }
  function canMove(p, dx, dy, occ = occupied()) {
    const X = p.x + dx, Y = p.y + dy;
    if (X < 0 || Y < 0 || X + p.w > g.cols || Y + p.h > g.rows) return false;
    for (let y = Y; y < Y + p.h; y++) for (let x = X; x < X + p.w; x++) { const o = occ[y * g.cols + x]; if (o && o !== p) return false; }
    return true;
  }
  function snapshot() { return { pos: g.pieces.map(p => [p.x, p.y]), moves: g.moves, last: g.last }; }
  // 移动一块一格（数字模式可一次移动多块，由调用方逐块调用）
  function step(p, dx, dy) {
    startTick();
    g.hist.push(snapshot());
    if (g.hist.length > 2000) g.hist.shift();
    p.x += dx; p.y += dy;
    if (g.mode === 'num' || g.last !== p) g.moves++;
    g.last = p;
    paint(p);
  }
  function afterMove() {
    updateStats();
    checkWin();
  }
  function undo() {
    if (!g.hist.length || g.over) return;
    const s = g.hist.pop();
    g.pieces.forEach((p, i) => { [p.x, p.y] = s.pos[i]; });
    g.moves = s.moves; g.last = s.last;
    g.pieces.forEach(paint);
    updateStats();
  }

  // 数字模式：点击 (cx, cy) 处的数字，同行/同列就把一串推向空格
  function numTap(cx, cy) {
    const occ = occupied();
    const bi = occ.findIndex(o => !o), bx = bi % g.cols, by = bi / g.cols | 0;
    if ((cx !== bx) === (cy !== by)) return false;    // 不在同一行/列，或点的就是空格
    const dx = Math.sign(bx - cx), dy = Math.sign(by - cy);
    // 从靠近空格的那块开始依次推
    for (let x = bx - dx, y = by - dy; ; x -= dx, y -= dy) {
      step(occ[y * g.cols + x], dx, dy);
      if (x === cx && y === cy) break;
    }
    afterMove();
    return true;
  }
  // 数字模式：把空格旁的数字往 (dx, dy) 方向推
  function numPush(dx, dy) {
    const occ = occupied();
    const bi = occ.findIndex(o => !o), bx = bi % g.cols, by = bi / g.cols | 0;
    const x = bx - dx, y = by - dy;
    if (x < 0 || y < 0 || x >= g.cols || y >= g.rows) return false;
    step(occ[y * g.cols + x], dx, dy);
    afterMove();
    return true;
  }
  // 经典模式：尝试移动一块
  function klMove(p, dx, dy, quiet) {
    if (!canMove(p, dx, dy)) { if (!quiet) bump(p); return false; }
    step(p, dx, dy);
    afterMove();
    return true;
  }
  function bump(p) { p.el.classList.remove('bump'); void p.el.offsetWidth; p.el.classList.add('bump'); }
  function select(p) {
    const old = g.sel; g.sel = p;
    if (old) paint(old);
    if (p) paint(p);
  }
  function klTapPiece(p) {
    const occ = occupied();
    const ok = Object.values(DIRS).filter(([dx, dy]) => canMove(p, dx, dy, occ));
    if (ok.length === 1) { select(p); klMove(p, ...ok[0]); }
    else if (!ok.length) { select(p); bump(p); toast('这块现在动不了'); }
    else { select(p); toast('有几个方向可走：拖动它，或点要去的空格'); }
  }
  function klTapEmpty(cx, cy) {
    // 找一块能往这个空格移动一格并盖住它的块（优先选中的那块）
    const occ = occupied();
    const cands = [];
    g.pieces.forEach(p => Object.values(DIRS).forEach(([dx, dy]) => {
      const X = p.x + dx, Y = p.y + dy;
      if (cx >= X && cx < X + p.w && cy >= Y && cy < Y + p.h && !(cx >= p.x && cx < p.x + p.w && cy >= p.y && cy < p.y + p.h) && canMove(p, dx, dy, occ))
        cands.push([p, dx, dy]);
    }));
    if (!cands.length) return;
    const c = cands.find(c => c[0] === g.sel) || (cands.length === 1 || !g.sel ? cands.find(c => c[0] === g.last) || cands[0] : null);
    if (!c) { toast('先点一下想移动的方块'); return; }
    select(c[0]); klMove(c[0], c[1], c[2]);
  }

  // ---------- 胜利 ----------
  function checkWin() {
    let won;
    if (g.mode === 'num') won = g.pieces.every(p => p.y * g.cols + p.x === p.id - 1);
    else won = g.boss.x === 1 && g.boss.y === g.rows - 2;
    if (!won) return;
    g.elapsed = curTime(); g.over = true; stopTick();
    select(null);
    updateStats();
    const t = g.elapsed, b = bests[g.key];
    const newMoves = !b || g.moves < b.moves, newTime = !b || t < b.time;
    bests[g.key] = { moves: b ? Math.min(b.moves, g.moves) : g.moves, time: b ? Math.min(b.time, t) : t };
    store(BEST_KEY, bests);
    updateStats();
    let msg = `用了 <b>${g.moves}</b> 步、<b>${fmt(t)}</b>。`;
    if (g.mode === 'kl') msg += g.moves <= g.min ? '<br>和最少步数一样，太厉害了！' : `<br>这个布局最少 ${g.min} 步。`;
    if (b && (newMoves || newTime)) msg += '<br>🎉 新纪录：' + [newMoves && '最少步数', newTime && '最快用时'].filter(Boolean).join('、') + '！';
    let delay = 350;
    if (g.mode === 'kl') {
      g.boss.el.classList.add('escape');
      g.boss.el.style.transform = `translate(${g.boss.x * cell}px, ${(g.boss.y + 2.6) * cell}px)`;
      delay = 750;
    } else boardEl.classList.add('num-solved');
    const next = g.mode === 'kl' && pref.level < LEVELS.length - 1;
    setTimeout(() => showDialog(g.mode === 'kl' ? '曹操逃出去了！' : '排好了！', msg,
      next ? '下一关' : '再来一局', () => { if (next) { pref.level++; } newGame(); },
      next ? '再玩这关' : null, next ? () => newGame() : null), delay);
    syncLevelLabels();
  }
  function syncLevelLabels() {
    [...levelSel.options].forEach((o, i) => { o.textContent = `${bests['kl-' + i] ? '✓ ' : ''}${i + 1}. ${LEVELS[i].name}（最少 ${LEVELS[i].min} 步）`; });
  }

  // ---------- 对话框 ----------
  let ovAction = null, ovAltAction = null;
  function showDialog(title, html, okText, onOk, altText, onAlt) {
    ovTitle.textContent = title; ovText.innerHTML = html;
    ovBtn.textContent = okText; ovAction = onOk;
    ovAlt.hidden = !altText; ovAlt.textContent = altText || ''; ovAltAction = onAlt || null;
    overlay.hidden = false;
    ovBtn.focus({ preventScroll: true });
  }
  function hideOverlay() { overlay.hidden = true; ovAction = ovAltAction = null; }
  ovBtn.addEventListener('click', () => { const a = ovAction; hideOverlay(); a && a(); });
  ovAlt.addEventListener('click', () => { const a = ovAltAction; hideOverlay(); a && a(); });

  // 正在玩的局要换掉时先问一下
  function confirmLeave(fn, what) {
    if (!g.started || g.over) { fn(); return; }
    showDialog(what, '这一局还没完成，确定要放弃吗？', '确定', fn, '继续玩', null);
  }

  // ---------- 输入：指针（点击 / 拖动 / 滑动） ----------
  let drag = null;
  function cellAt(e) {
    const r = boardEl.getBoundingClientRect();
    return [Math.floor((e.clientX - r.left) / cell), Math.floor((e.clientY - r.top) / cell)];
  }
  wrapEl.addEventListener('pointerdown', e => {
    if (!overlay.hidden || g.over || e.button > 0) return;
    if (!boardEl.contains(e.target) && e.target !== boardEl) return;
    const [cx, cy] = cellAt(e);
    if (cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows) return;
    const p = occupied()[cy * g.cols + cx];
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, cx, cy, p, moved: false };
    if (g.mode === 'kl' && p) select(p);
    try { wrapEl.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  wrapEl.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId || g.over) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    const th = cell * .45;
    if (g.mode === 'kl') {
      if (!drag.p) return;
      // 拖动：每拖过约半格就走一格，可以连续拖、拐弯
      if (Math.max(Math.abs(dx), Math.abs(dy)) < th) return;
      const hor = Math.abs(dx) > Math.abs(dy);
      const mx = hor ? Math.sign(dx) : 0, my = hor ? 0 : Math.sign(dy);
      if (klMove(drag.p, mx, my, true)) { drag.x0 += mx * cell; drag.y0 += my * cell; drag.moved = true; }
      else if (Math.max(Math.abs(dx), Math.abs(dy)) > cell * .8) {
        // 这个方向走不动：试试另一轴，方便斜着拖
        const ax = hor ? 0 : Math.sign(dx), ay = hor ? Math.sign(dy) : 0;
        if ((ax || ay) && Math.abs(hor ? dy : dx) > th && klMove(drag.p, ax, ay, true)) { drag.x0 += ax * cell; drag.y0 += ay * cell; drag.moved = true; }
      }
    } else if (!drag.moved && Math.max(Math.abs(dx), Math.abs(dy)) > Math.min(30, cell * .35)) {
      // 数字模式滑动：往滑动方向推空格旁的数字；如果按在空格同一行列的数字上，就推那一串
      drag.moved = true;
      const hor = Math.abs(dx) > Math.abs(dy);
      const mx = hor ? Math.sign(dx) : 0, my = hor ? 0 : Math.sign(dy);
      const occ = occupied(), bi = occ.findIndex(o => !o), bx = bi % g.cols, by = bi / g.cols | 0;
      const lineOk = drag.p && (hor ? drag.cy === by && Math.sign(bx - drag.cx) === mx : drag.cx === bx && Math.sign(by - drag.cy) === my);
      if (lineOk) numTap(drag.cx, drag.cy); else numPush(mx, my);
    }
  });
  const endDrag = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag; drag = null;
    if (d.moved || g.over || e.type === 'pointercancel') return;
    if (g.mode === 'num') { if (d.p) numTap(d.cx, d.cy); }
    else if (d.p) klTapPiece(d.p);
    else klTapEmpty(d.cx, d.cy);
  };
  wrapEl.addEventListener('pointerup', endDrag);
  wrapEl.addEventListener('pointercancel', endDrag);

  // ---------- 输入：键盘 ----------
  const KEYDIR = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right',
  };
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (!overlay.hidden) {
      if (k === 'Escape') { ovAlt.hidden ? ovBtn.click() : ovAlt.click(); e.preventDefault(); }
      return;
    }
    if (e.target === levelSel) return;
    if (KEYDIR[k]) {
      e.preventDefault();
      if (g.over) return;
      const [dx, dy] = DIRS[KEYDIR[k]];
      if (g.mode === 'num') numPush(dx, dy);
      else {
        if (!g.sel) { select(g.boss); toast('已选中曹操，按 Tab 换一块'); return; }
        klMove(g.sel, dx, dy);
      }
    } else if (k === 'Tab' && g.mode === 'kl') {
      e.preventDefault();
      if (g.over) return;
      const list = g.pieces, i = list.indexOf(g.sel);
      const n = list.length;
      select(i < 0 ? g.boss : list[(i + (e.shiftKey ? n - 1 : 1)) % n]);
    } else if (k === 'z' || k === 'Z' || k === 'Backspace') { e.preventDefault(); undo(); }
    else if (k === 'r' || k === 'R') restartBtn.click();
    else if (k === 'm' || k === 'M') modeBtns.find(b => b.dataset.mode !== g.mode).click();
    else if (k === 'Escape') select(null);
  });

  // ---------- 按钮 ----------
  restartBtn.addEventListener('click', () => { restartBtn.blur(); confirmLeave(newGame, '重开？'); });
  undoBtn.addEventListener('click', () => { undoBtn.blur(); undo(); });
  modeBtns.forEach(b => b.addEventListener('click', () => {
    b.blur();
    if (b.dataset.mode === g.mode) return;
    confirmLeave(() => { pref.mode = b.dataset.mode; newGame(); }, '换玩法？');
  }));
  sizeBtns.forEach(b => b.addEventListener('click', () => {
    b.blur();
    if (+b.dataset.size === pref.size && g.mode === 'num') return;
    confirmLeave(() => { pref.size = +b.dataset.size; newGame(); }, '换大小？');
  }));
  levelSel.addEventListener('change', () => {
    const v = +levelSel.value;
    levelSel.blur();
    confirmLeave(() => { pref.level = v; newGame(); }, '换布局？');
    levelSel.value = pref.level;
  });
  window.addEventListener('resize', () => { if (g) layout(); });
  window.addEventListener('layoutchange', () => { if (g) layout(); });

  newGame();
})();
