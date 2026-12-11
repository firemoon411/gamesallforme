(() => {
  'use strict';

  const COLS = 10, ROWS = 20, CELL = 30;
  const BEST_KEY = 'blocks.best';

  // 七种方块（形状 + 自己的配色）
  const SHAPES = {
    I: { m: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], c: '#4d96ff' },
    O: { m: [[1,1],[1,1]],                              c: '#ffb84d' },
    T: { m: [[0,1,0],[1,1,1],[0,0,0]],                  c: '#9b6bff' },
    S: { m: [[0,1,1],[1,1,0],[0,0,0]],                  c: '#2ec4b6' },
    Z: { m: [[1,1,0],[0,1,1],[0,0,0]],                  c: '#ff6b6b' },
    J: { m: [[1,0,0],[1,1,1],[0,0,0]],                  c: '#ff7eb6' },
    L: { m: [[0,0,1],[1,1,1],[0,0,0]],                  c: '#8bd450' },
  };
  const TYPES = Object.keys(SHAPES);
  const LINE_SCORE = [0, 100, 300, 500, 800];
  const LOCK_DELAY = 500, MAX_LOCK_RESETS = 15;
  const DAS = 160, ARR = 50, SOFT_RATE = 40;

  const $ = (id) => document.getElementById(id);
  const boardCv = $('board'), holdCv = $('hold'), nextCv = $('next');
  const ctx = boardCv.getContext('2d'), hctx = holdCv.getContext('2d'), nctx = nextCv.getContext('2d');
  const overlay = $('overlay'), ovTitle = $('overlay-title'), ovText = $('overlay-text'), ovBtn = $('overlay-btn');
  const pauseBtn = $('pause');

  function setupCanvas(cv, w, h) {
    // 至少按 2 倍分辨率绘制：电脑布局下棋盘会放大显示，避免发糊
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  setupCanvas(boardCv, COLS * CELL, ROWS * CELL);
  setupCanvas(holdCv, 80, 80);
  setupCanvas(nextCv, 80, 200);

  let best = 0;
  try { best = parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) {}
  $('best').textContent = best;

  // ---------- 状态 ----------
  let grid, bag, queue, cur, holdType, holdUsed, score, lines, level;
  let state = 'idle'; // idle | play | pause | clearing | over
  let dropTimer = 0, lockTimer = 0, lockResets = 0, clearing = null, last = 0;

  const emptyGrid = () => Array.from({ length: ROWS }, () => Array(COLS).fill(null));

  function refillBag() {
    const b = TYPES.slice();
    for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
    bag.push(...b);
  }
  function takeNext() {
    while (bag.length < 7) refillBag();
    queue.push(bag.shift());
    return queue.shift();
  }

  function spawn(type) {
    const m = SHAPES[type].m.map(r => r.slice());
    cur = { type, m, x: Math.floor((COLS - m[0].length) / 2), y: type === 'I' ? -1 : 0 };
    lockTimer = 0; lockResets = 0; dropTimer = 0;
    if (collides(cur.m, cur.x, cur.y)) gameOver();
  }

  function collides(m, ox, oy) {
    for (let r = 0; r < m.length; r++) for (let c = 0; c < m[r].length; c++) {
      if (!m[r][c]) continue;
      const x = ox + c, y = oy + r;
      if (x < 0 || x >= COLS || y >= ROWS) return true;
      if (y >= 0 && grid[y][x]) return true;
    }
    return false;
  }

  const rotateCW = (m) => m[0].map((_, c) => m.map(row => row[c]).reverse());
  const rotateCCW = (m) => m[0].map((_, c) => m.map(row => row[row.length - 1 - c]));

  function onGround() { return collides(cur.m, cur.x, cur.y + 1); }
  function touched() {
    if (onGround() && lockResets < MAX_LOCK_RESETS) { lockTimer = 0; lockResets++; }
  }

  function move(dx) {
    if (state !== 'play' || collides(cur.m, cur.x + dx, cur.y)) return false;
    cur.x += dx; touched(); return true;
  }

  function rotate(dir) {
    if (state !== 'play' || cur.type === 'O') return;
    const m = dir > 0 ? rotateCW(cur.m) : rotateCCW(cur.m);
    // 依次尝试原位、左右挪动、上抬一格
    const tries = [[0,0],[-1,0],[1,0],[-2,0],[2,0],[0,-1],[-1,-1],[1,-1]];
    for (const [dx, dy] of tries) {
      if (!collides(m, cur.x + dx, cur.y + dy)) {
        cur.m = m; cur.x += dx; cur.y += dy; touched(); return;
      }
    }
  }

  function softDrop() {
    if (state !== 'play') return;
    if (!collides(cur.m, cur.x, cur.y + 1)) { cur.y++; score += 1; dropTimer = 0; updateHud(); }
  }

  function hardDrop() {
    if (state !== 'play') return;
    let n = 0;
    while (!collides(cur.m, cur.x, cur.y + 1)) { cur.y++; n++; }
    score += n * 2;
    lock();
  }

  function hold() {
    if (state !== 'play' || holdUsed) return;
    const t = cur.type;
    if (holdType) spawn(holdType); else spawn(takeNext());
    holdType = t; holdUsed = true;
    drawSide();
  }

  function ghostY() {
    let y = cur.y;
    while (!collides(cur.m, cur.x, y + 1)) y++;
    return y;
  }

  function lock() {
    let above = false;
    cur.m.forEach((row, r) => row.forEach((v, c) => {
      if (!v) return;
      const y = cur.y + r;
      if (y < 0) above = true; else grid[y][cur.x + c] = cur.type;
    }));
    if (above) { gameOver(); return; }
    const full = [];
    for (let y = 0; y < ROWS; y++) if (grid[y].every(Boolean)) full.push(y);
    if (full.length) {
      state = 'clearing';
      clearing = { rows: full, t: 0 };
      cur = null;
    } else {
      nextPiece();
    }
    updateHud();
  }

  function finishClear() {
    const n = clearing.rows.length;
    clearing.rows.forEach(y => { grid.splice(y, 1); grid.unshift(Array(COLS).fill(null)); });
    clearing = null;
    score += LINE_SCORE[n] * level;
    lines += n;
    level = Math.floor(lines / 10) + 1;
    state = 'play';
    nextPiece();
    updateHud();
  }

  function nextPiece() {
    holdUsed = false;
    spawn(takeNext());
    drawSide();
  }

  const gravity = () => Math.max(60, 800 * Math.pow(0.84, level - 1));

  // ---------- 流程 ----------
  function start() {
    grid = emptyGrid(); bag = []; queue = [];
    while (bag.length < 7) refillBag();
    for (let i = 0; i < 3; i++) queue.push(bag.shift());
    holdType = null; score = 0; lines = 0; level = 1; clearing = null;
    state = 'play';
    overlay.hidden = true;
    pauseBtn.textContent = '⏸ 暂停';
    nextPiece();
    updateHud();
  }

  function pause() {
    if (state === 'play' || state === 'clearing') {
      state = { resume: state };
      showDialog('已暂停', '休息一下，准备好了再继续。', '继续', resume);
      pauseBtn.textContent = '▶ 继续';
    } else if (typeof state === 'object') {
      resume();
    }
  }
  function resume() {
    if (typeof state !== 'object') return;
    state = state.resume;
    overlay.hidden = true;
    pauseBtn.textContent = '⏸ 暂停';
    last = performance.now();
  }

  function gameOver() {
    state = 'over';
    let isBest = false;
    if (score > best) {
      best = score; isBest = score > 0;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) {}
    }
    updateHud();
    showDialog(isBest ? '新纪录！🎉' : '游戏结束',
      `得分 ${score}　消除 ${lines} 行　等级 ${level}`, '再来一局', start);
  }

  let dialogAction = start;
  function showDialog(title, text, btn, action) {
    ovTitle.textContent = title; ovText.textContent = text; ovBtn.textContent = btn;
    dialogAction = action; overlay.hidden = false;
  }
  ovBtn.addEventListener('click', () => dialogAction());
  pauseBtn.addEventListener('click', () => {
    if (state === 'idle' || state === 'over') return;
    pause(); pauseBtn.blur();
  });

  function updateHud() {
    $('score').textContent = score;
    $('lines').textContent = lines;
    $('level').textContent = level;
    $('best').textContent = Math.max(best, score);
  }

  // ---------- 绘制 ----------
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(v + (amt > 0 ? (255 - v) * amt : v * amt))));
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function drawCell(c, px, py, size, color, alpha = 1) {
    const pad = size * 0.06, s = size - pad * 2, r = size * 0.22;
    c.globalAlpha = alpha;
    const g = c.createLinearGradient(px, py, px, py + size);
    g.addColorStop(0, shade(color, 0.25)); g.addColorStop(1, shade(color, -0.12));
    c.fillStyle = g;
    roundRect(c, px + pad, py + pad, s, s, r); c.fill();
    c.fillStyle = 'rgba(255,255,255,.35)';
    roundRect(c, px + pad + s * 0.18, py + pad + s * 0.12, s * 0.5, s * 0.16, s * 0.08); c.fill();
    c.globalAlpha = 1;
  }
  function drawGhostCell(c, px, py, size, color) {
    const pad = size * 0.1;
    c.strokeStyle = color; c.globalAlpha = 0.55; c.lineWidth = 2;
    roundRect(c, px + pad, py + pad, size - pad * 2, size - pad * 2, size * 0.2); c.stroke();
    c.globalAlpha = 1;
  }

  function themeColor(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function drawBoard() {
    const W = COLS * CELL, H = ROWS * CELL;
    ctx.fillStyle = themeColor('--well'); ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = themeColor('--grid');
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      ctx.beginPath(); ctx.arc(x * CELL + CELL / 2, y * CELL + CELL / 2, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    if (!grid) return;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const t = grid[y][x];
      if (t) drawCell(ctx, x * CELL, y * CELL, CELL, SHAPES[t].c);
    }
    if (clearing) {
      const k = Math.min(1, clearing.t / 220);
      ctx.fillStyle = `rgba(255,255,255,${0.85 * (1 - k)})`;
      clearing.rows.forEach(y => ctx.fillRect(0, y * CELL, W, CELL));
      ctx.fillStyle = `rgba(255,255,255,${0.6 * k})`;
      clearing.rows.forEach(y => ctx.fillRect(W / 2 * (1 - k), y * CELL, W * k, CELL));
    }
    if (cur) {
      const gy = ghostY(), color = SHAPES[cur.type].c;
      cur.m.forEach((row, r) => row.forEach((v, c) => {
        if (v && gy + r >= 0) drawGhostCell(ctx, (cur.x + c) * CELL, (gy + r) * CELL, CELL, color);
      }));
      cur.m.forEach((row, r) => row.forEach((v, c) => {
        if (v && cur.y + r >= 0) drawCell(ctx, (cur.x + c) * CELL, (cur.y + r) * CELL, CELL, color);
      }));
    }
  }

  function drawMini(c, type, cx, cy, size, dim) {
    const m = SHAPES[type].m;
    const cells = [];
    m.forEach((row, r) => row.forEach((v, col) => { if (v) cells.push([col, r]); }));
    const minX = Math.min(...cells.map(p => p[0])), maxX = Math.max(...cells.map(p => p[0]));
    const minY = Math.min(...cells.map(p => p[1])), maxY = Math.max(...cells.map(p => p[1]));
    const w = (maxX - minX + 1) * size, h = (maxY - minY + 1) * size;
    cells.forEach(([x, y]) => drawCell(c, cx - w / 2 + (x - minX) * size, cy - h / 2 + (y - minY) * size, size, SHAPES[type].c, dim ? 0.35 : 1));
  }

  function drawSide() {
    hctx.clearRect(0, 0, 80, 80);
    if (holdType) drawMini(hctx, holdType, 40, 40, 16, holdUsed);
    nctx.clearRect(0, 0, 80, 200);
    if (queue) queue.slice(0, 3).forEach((t, i) => drawMini(nctx, t, 40, 34 + i * 66, i === 0 ? 18 : 14, false));
  }

  // ---------- 主循环 ----------
  function tick(now) {
    const dt = Math.min(100, now - (last || now)); last = now;
    if (state === 'play') {
      handleRepeat(dt);
      if (state === 'play') {
        if (onGround()) {
          lockTimer += dt;
          if (lockTimer >= LOCK_DELAY) lock();
        } else {
          lockTimer = 0;
          dropTimer += dt;
          const g = gravity();
          while (dropTimer >= g && !onGround()) { cur.y++; dropTimer -= g; }
          if (onGround()) dropTimer = 0;
        }
      }
    } else if (state === 'clearing') {
      clearing.t += dt;
      if (clearing.t >= 260) finishClear();
    }
    drawBoard();
    requestAnimationFrame(tick);
  }

  // ---------- 按住连续移动（键盘 + 触屏按键共用） ----------
  const held = { left: null, right: null, soft: null };
  function press(act) {
    if (act in held) {
      if (held[act]) return;
      held[act] = { t: 0, first: true };
      if (act === 'left') { held.right = null; move(-1); }
      else if (act === 'right') { held.left = null; move(1); }
      else softDrop();
      return;
    }
    if (act === 'rotate') rotate(1);
    else if (act === 'rotateCCW') rotate(-1);
    else if (act === 'hard') hardDrop();
    else if (act === 'hold') hold();
  }
  function release(act) { if (act in held) held[act] = null; }
  function handleRepeat(dt) {
    for (const act of ['left', 'right', 'soft']) {
      const h = held[act]; if (!h) continue;
      h.t += dt;
      if (act === 'soft') {
        while (h.t >= SOFT_RATE) { h.t -= SOFT_RATE; softDrop(); }
        continue;
      }
      const step = () => move(act === 'left' ? -1 : 1);
      if (h.first) {
        if (h.t < DAS) continue;
        h.t -= DAS; h.first = false; step();
      }
      while (h.t >= ARR) { h.t -= ARR; step(); }
    }
  }

  const KEYMAP = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'soft', ArrowUp: 'rotate',
    KeyX: 'rotate', KeyZ: 'rotateCCW', Space: 'hard', KeyC: 'hold', ShiftLeft: 'hold', ShiftRight: 'hold',
  };
  document.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (state !== 'idle' && state !== 'over') { pause(); e.preventDefault(); }
      return;
    }
    if ((e.code === 'Enter' || e.code === 'Space') && !overlay.hidden) {
      e.preventDefault(); if (!e.repeat) dialogAction(); return;
    }
    const act = KEYMAP[e.code];
    if (!act) return;
    e.preventDefault();
    if (e.repeat) return;
    press(act);
  });
  document.addEventListener('keyup', (e) => { const act = KEYMAP[e.code]; if (act) release(act); });
  window.addEventListener('blur', () => { held.left = held.right = held.soft = null; });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (state === 'play' || state === 'clearing')) pause();
  });

  // 屏幕按键
  document.querySelectorAll('.key').forEach(btn => {
    const act = btn.dataset.act;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); btn.setPointerCapture?.(e.pointerId); btn.classList.add('on'); press(act);
    });
    const up = () => { btn.classList.remove('on'); release(act); };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  // 棋盘手势：点按旋转，左右拖动移动，下拖加速，快速下划直接落下
  const wrap = $('board-wrap');
  let g = null;
  wrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.overlay')) return;
    if (state !== 'play') return;
    wrap.setPointerCapture?.(e.pointerId);
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, ax: e.clientX, ay: e.clientY, t0: performance.now(), moved: false, samples: [] };
  });
  wrap.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const cell = wrap.clientWidth / COLS;
    const now = performance.now();
    g.samples.push([now, e.clientY]); while (g.samples.length && now - g.samples[0][0] > 100) g.samples.shift();
    while (e.clientX - g.ax >= cell) { move(1); g.ax += cell; g.moved = true; }
    while (g.ax - e.clientX >= cell) { move(-1); g.ax -= cell; g.moved = true; }
    while (e.clientY - g.ay >= cell) { softDrop(); g.ay += cell; g.moved = true; }
    if (Math.abs(e.clientX - g.x0) > 8 || Math.abs(e.clientY - g.y0) > 8) g.moved = true;
  });
  const endGesture = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const now = performance.now(), dy = e.clientY - g.y0, dx = e.clientX - g.x0;
    const s = g.samples[0];
    const vy = s ? (e.clientY - s[1]) / Math.max(1, now - s[0]) : 0;
    if (e.type === 'pointerup') {
      if (!g.moved && now - g.t0 < 300) rotate(1);
      else if (dy > 40 && vy > 0.9 && Math.abs(dy) > Math.abs(dx)) hardDrop();
    }
    g = null;
  };
  wrap.addEventListener('pointerup', endGesture);
  wrap.addEventListener('pointercancel', endGesture);

  drawBoard(); drawSide();
  requestAnimationFrame(tick);

  // 测试用钩子
  window.__blocks = { get state() { return state; }, get grid() { return grid; }, get cur() { return cur; }, get score() { return score; }, start };
})();
