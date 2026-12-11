(() => {
  'use strict';

  const N = 21;                 // 棋盘格数（N × N）
  const SPEEDS = {
    slow:   { name: '慢',   ms: 170, pts: 5 },
    normal: { name: '普通', ms: 120, pts: 10 },
    fast:   { name: '快',   ms: 80,  pts: 15 },
  };
  const WALLS = { wrap: '穿墙', solid: '撞墙' };
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
  const GOLD_EVERY = 5;         // 每吃 5 个普通果子出现一次金果
  const GOLD_TICKS = 45;        // 金果存在的步数
  const SETTINGS_KEY = 'snake-settings';

  const $ = (id) => document.getElementById(id);
  const canvas = $('board'), ctx = canvas.getContext('2d');
  const wrapEl = $('board-wrap');
  const scoreEl = $('score'), lenEl = $('length'), bestEl = $('best'), modeEl = $('mode');
  const pauseBtn = $('pause');
  const overlay = $('overlay'), ovTitle = $('overlay-title'), ovText = $('overlay-text');
  const ovBtn = $('overlay-btn'), ovAlt = $('overlay-alt'), setupEl = $('setup');

  // ---------- 设置与最高分 ----------
  let settings = { speed: 'normal', wall: 'wrap' };
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    if (SPEEDS[s.speed]) settings.speed = s.speed;
    if (WALLS[s.wall]) settings.wall = s.wall;
  } catch (e) {}
  const bestKey = () => `snake-best-${settings.speed}-${settings.wall}`;
  function loadBest() {
    try { return parseInt(localStorage.getItem(bestKey()), 10) || 0; } catch (e) { return 0; }
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
  }

  function syncSeg() {
    document.querySelectorAll('#speed-seg button').forEach((b) =>
      b.classList.toggle('on', b.dataset.speed === settings.speed));
    document.querySelectorAll('#wall-seg button').forEach((b) =>
      b.classList.toggle('on', b.dataset.wall === settings.wall));
    modeEl.textContent = `${SPEEDS[settings.speed].name}·${WALLS[settings.wall]}`;
    best = loadBest();
    bestEl.textContent = best;
  }
  $('speed-seg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    settings.speed = b.dataset.speed; saveSettings(); syncSeg();
  });
  $('wall-seg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    settings.wall = b.dataset.wall; saveSettings(); syncSeg();
  });

  // ---------- 游戏状态 ----------
  let state = 'ready';          // ready | running | paused | over
  let snake, dir, queue, food, gold, eaten, score, best = 0, acc, lastT, flash;
  let particles = [];

  function reset() {
    const c = Math.floor(N / 2);
    snake = [{ x: c, y: c }, { x: c - 1, y: c }, { x: c - 2, y: c }];
    dir = 'right'; queue = [];
    eaten = 0; score = 0; gold = null; acc = 0; flash = 0; particles = [];
    food = spawn();
    updateHud();
  }

  function occupied(x, y) {
    return snake.some((s) => s.x === x && s.y === y) ||
      (food && food.x === x && food.y === y) || (gold && gold.x === x && gold.y === y);
  }
  function spawn() {
    const free = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!occupied(x, y)) free.push({ x, y });
    return free.length ? free[Math.floor(Math.random() * free.length)] : null;
  }

  function interval() {
    // 每吃一个果子快 1%，最多快到原来的 60%
    return SPEEDS[settings.speed].ms * Math.max(0.6, 1 - eaten * 0.01);
  }

  function turn(d) {
    if (state === 'ready' || state === 'over') return;
    if (state === 'paused') return;
    const last = queue.length ? queue[queue.length - 1] : dir;
    if (d === last || d === OPPOSITE[last] || queue.length >= 3) return;
    queue.push(d);
  }

  function step() {
    if (queue.length) dir = queue.shift();
    const [dx, dy] = DIRS[dir];
    const head = snake[0];
    let nx = head.x + dx, ny = head.y + dy;
    if (settings.wall === 'wrap') {
      nx = (nx + N) % N; ny = (ny + N) % N;
    } else if (nx < 0 || ny < 0 || nx >= N || ny >= N) {
      return gameOver('撞到墙了');
    }
    const grow = (food && food.x === nx && food.y === ny);
    const gotGold = (gold && gold.x === nx && gold.y === ny);
    // 尾巴这一步会移走，所以撞尾巴末端不算（除非正好在长身体）
    const body = grow ? snake : snake.slice(0, -1);
    if (body.some((s) => s.x === nx && s.y === ny)) return gameOver('咬到自己了');

    snake.unshift({ x: nx, y: ny });
    const pts = SPEEDS[settings.speed].pts;
    if (grow) {
      eaten++; score += pts;
      burst(nx, ny, '#ff5a4e', `+${pts}`);
      food = null; food = spawn();
      if (eaten % GOLD_EVERY === 0 && !gold) { gold = spawn(); if (gold) gold.ttl = GOLD_TICKS; }
    } else if (gotGold) {
      score += pts * 5;
      burst(nx, ny, '#f5b81c', `+${pts * 5}`);
      gold = null;
      snake.pop();
    } else {
      snake.pop();
    }
    if (gold && --gold.ttl <= 0) gold = null;
    updateHud();
    if (!food) return gameOver('蛇已经填满整个棋盘！', true);
  }

  function updateHud() {
    scoreEl.textContent = score;
    lenEl.textContent = snake.length;
    if (score > best) bestEl.textContent = score;
  }

  // ---------- 流程 ----------
  function showDialog({ title, text, btn, action, alt, setup }) {
    ovTitle.textContent = title;
    ovText.innerHTML = text;
    ovBtn.textContent = btn;
    dialogAction = action;
    ovAlt.hidden = !alt;
    setupEl.hidden = !setup;
    overlay.hidden = false;
  }
  let dialogAction = start;
  ovBtn.addEventListener('click', () => dialogAction());
  ovAlt.addEventListener('click', () => toSetup());

  function toSetup() {
    state = 'ready'; reset();
    pauseBtn.disabled = true; pauseBtn.textContent = '⏸ 暂停';
    showDialog({ title: '贪吃蛇', text: '吃掉果子让小蛇变长，别咬到自己。', btn: '开始游戏', action: start, setup: true });
  }

  function start() {
    reset();
    state = 'running'; overlay.hidden = true;
    pauseBtn.disabled = false; pauseBtn.textContent = '⏸ 暂停';
    lastT = performance.now();
  }

  function pause() {
    if (state !== 'running') return;
    state = 'paused';
    pauseBtn.textContent = '▶ 继续';
    showDialog({ title: '已暂停', text: `当前分数 ${score}，长度 ${snake.length}`, btn: '继续', action: resume, alt: true });
  }
  function resume() {
    if (state !== 'paused') return;
    state = 'running'; overlay.hidden = true;
    pauseBtn.textContent = '⏸ 暂停';
    lastT = performance.now(); acc = 0;
  }
  function togglePause() {
    if (state === 'running') pause(); else if (state === 'paused') resume();
  }

  function gameOver(reason, won) {
    state = 'over'; flash = 1;
    pauseBtn.disabled = true; pauseBtn.textContent = '⏸ 暂停';
    let rec = '';
    if (score > best) {
      best = score;
      try { localStorage.setItem(bestKey(), String(best)); } catch (e) {}
      if (score > 0) rec = '<br><b>🎉 新纪录！</b>';
    }
    bestEl.textContent = best;
    setTimeout(() => {
      showDialog({
        title: won ? '通关了！' : '游戏结束',
        text: `${reason}。得分 ${score}，长度 ${snake.length}${rec}`,
        btn: '再来一局', action: start, setup: true,
      });
    }, 450);
  }

  pauseBtn.addEventListener('click', togglePause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('blur', pause);

  // ---------- 输入：键盘 ----------
  const KEYMAP = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right',
  };
  document.addEventListener('keydown', (e) => {
    if (KEYMAP[e.key]) {
      e.preventDefault(); turn(KEYMAP[e.key]); return;
    }
    if (e.key === ' ' || e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
      e.preventDefault();
      if (state === 'running' || state === 'paused') togglePause();
      return;
    }
    if (e.key === 'Enter' && !overlay.hidden) {
      e.preventDefault(); if (!e.repeat) dialogAction();
    }
  });

  // ---------- 输入：触屏滑动 ----------
  let sx = 0, sy = 0, tracking = false;
  wrapEl.addEventListener('pointerdown', (e) => {
    if (!overlay.hidden) return;
    tracking = true; sx = e.clientX; sy = e.clientY;
  });
  wrapEl.addEventListener('pointermove', (e) => {
    if (!tracking) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
    turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    sx = e.clientX; sy = e.clientY;   // 不抬手也能连续转向
  });
  const endTrack = () => { tracking = false; };
  wrapEl.addEventListener('pointerup', endTrack);
  wrapEl.addEventListener('pointercancel', endTrack);
  wrapEl.addEventListener('pointerleave', endTrack);

  // ---------- 输入：屏幕按键 ----------
  document.querySelector('.pad').addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.key'); if (!b) return;
    e.preventDefault();
    if (b.dataset.dir) turn(b.dataset.dir);
    else if (b.dataset.act === 'pause') togglePause();
  });

  // ---------- 绘制 ----------
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const PAL = () => dark.matches
    ? { a: '#1b261b', b: '#1f2b1f', head: [130, 62, 55], tail: [160, 45, 30], eye: '#0d140d' }
    : { a: '#d8ebc8', b: '#cfe5bc', head: [130, 55, 38], tail: [95, 55, 55], eye: '#ffffff' };

  let CELL = 20, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 3);
    const px = Math.round(wrapEl.clientWidth * DPR) || 420;
    canvas.width = px; canvas.height = px;
    CELL = px / N;
  }
  window.addEventListener('resize', resize);

  function hsl([h, s, l]) { return `hsl(${h} ${s}% ${l}%)`; }
  function mix(a, b, t) { return a.map((v, i) => v + (b[i] - v) * t); }

  function burst(x, y, color, label) {
    const cx = (x + 0.5), cy = (y + 0.5);
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, v = 0.04 + Math.random() * 0.06;
      particles.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color });
    }
    particles.push({ x: cx, y: cy - 0.4, vx: 0, vy: -0.03, life: 1, label });
  }

  function drawFruit(f, gold, t) {
    const cx = (f.x + 0.5) * CELL, cy = (f.y + 0.5) * CELL;
    const pulse = 1 + Math.sin(t / 180) * 0.06;
    let r = CELL * 0.36 * pulse;
    if (gold && f.ttl < 12) ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t / 90));
    ctx.fillStyle = gold ? '#f5b81c' : '#ff5a4e';
    ctx.beginPath(); ctx.arc(cx, cy + CELL * 0.04, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.arc(cx - r * 0.35, cy - r * 0.25, r * 0.28, 0, Math.PI * 2); ctx.fill();
    // 叶子
    ctx.fillStyle = '#4caf50';
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.3, cy - r * 0.95, r * 0.42, r * 0.2, -0.6, 0, Math.PI * 2);
    ctx.fill();
    if (gold) {
      ctx.strokeStyle = 'rgba(245,184,28,.5)'; ctx.lineWidth = CELL * 0.06;
      ctx.beginPath(); ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function draw(t) {
    const p = PAL();
    // 棋盘格背景
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      ctx.fillStyle = (x + y) % 2 ? p.b : p.a;
      ctx.fillRect(x * CELL, y * CELL, CELL + 0.5, CELL + 0.5);
    }
    if (settings.wall === 'solid') {
      ctx.strokeStyle = dark.matches ? '#5b6b55' : '#8aa57a'; ctx.lineWidth = CELL * 0.18;
      ctx.strokeRect(0, 0, canvas.width, canvas.height);
    }

    if (food) drawFruit(food, false, t);
    if (gold) drawFruit(gold, true, t);

    // 蛇身：相邻格之间用粗线连接，形成圆润的整体
    const n = snake.length;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = n - 1; i >= 0; i--) {
      const s = snake[i];
      const k = n > 1 ? i / (n - 1) : 0;
      const col = hsl(mix(p.head, p.tail, k));
      const w = CELL * (0.8 - 0.22 * k);
      const cx = (s.x + 0.5) * CELL, cy = (s.y + 0.5) * CELL;
      const prev = snake[i - 1];
      ctx.fillStyle = col; ctx.strokeStyle = col;
      if (prev && Math.abs(prev.x - s.x) + Math.abs(prev.y - s.y) === 1) {
        ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(cx, cy);
        ctx.lineTo((prev.x + 0.5) * CELL, (prev.y + 0.5) * CELL); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(cx, cy, w / 2, 0, Math.PI * 2); ctx.fill();
    }
    // 头部和眼睛
    const h = snake[0];
    const [dx, dy] = DIRS[dir];
    const hx = (h.x + 0.5) * CELL, hy = (h.y + 0.5) * CELL;
    const dead = state === 'over';
    for (const side of [-1, 1]) {
      const ex = hx + dx * CELL * 0.14 + -dy * side * CELL * 0.18;
      const ey = hy + dy * CELL * 0.14 + dx * side * CELL * 0.18;
      ctx.fillStyle = p.eye;
      ctx.beginPath(); ctx.arc(ex, ey, CELL * 0.11, 0, Math.PI * 2); ctx.fill();
      if (dead) {
        ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = CELL * 0.05;
        const r = CELL * 0.07;
        ctx.beginPath();
        ctx.moveTo(ex - r, ey - r); ctx.lineTo(ex + r, ey + r);
        ctx.moveTo(ex + r, ey - r); ctx.lineTo(ex - r, ey + r); ctx.stroke();
      } else {
        ctx.fillStyle = '#1b1b1b';
        ctx.beginPath();
        ctx.arc(ex + dx * CELL * 0.04, ey + dy * CELL * 0.04, CELL * 0.055, 0, Math.PI * 2); ctx.fill();
      }
    }

    // 粒子和得分飘字
    for (const q of particles) {
      ctx.globalAlpha = Math.max(0, q.life);
      if (q.label) {
        ctx.fillStyle = dark.matches ? '#fff' : '#23301f';
        ctx.font = `bold ${Math.round(CELL * 0.7)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(q.label, q.x * CELL, q.y * CELL);
      } else {
        ctx.fillStyle = q.color;
        ctx.beginPath(); ctx.arc(q.x * CELL, q.y * CELL, CELL * 0.1 * q.life, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    if (flash > 0) {
      ctx.fillStyle = `rgba(220, 40, 40, ${flash * 0.35})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  function loop(t) {
    if (state === 'running') {
      acc += Math.min(t - lastT, 250);
      const iv = interval();
      while (acc >= iv && state === 'running') { acc -= iv; step(); }
    }
    const dt = Math.min(t - (lastT || t), 50) / 16.7;
    lastT = t;
    for (const q of particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= 0.035 * dt; }
    particles = particles.filter((q) => q.life > 0);
    if (flash > 0) flash = Math.max(0, flash - 0.04 * dt);
    draw(t);
    requestAnimationFrame(loop);
  }

  // ---------- 启动 ----------
  syncSeg();
  reset();
  resize();
  requestAnimationFrame((t) => { lastT = t; loop(t); });
})();
