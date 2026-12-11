/* 记忆翻牌：每次翻两张，相同就配对留下，不同就翻回去，把所有牌配完 */
(() => {
  'use strict';
  const BEST_KEY = 'gaf-memory-best';   // { easy: { moves, time }, ... }
  const DIFF_KEY = 'gaf-memory-diff';
  const MISS_MS = 850;                  // 两张不同时停留多久再翻回

  // 难度：w×h 是竖屏（手机）时的列×行；电脑横屏时自动转置成“宽”的牌桌
  const DIFFS = {
    easy:   { name: '简单', w: 4, h: 4 },
    normal: { name: '普通', w: 4, h: 6 },
    hard:   { name: '困难', w: 6, h: 6 },
  };

  // ---------- 牌面：基础几何图形，每种一个颜色 ----------
  const poly = (n, r, rot = -90, r2 = null) => {
    const pts = [], k = r2 ? n * 2 : n;
    for (let i = 0; i < k; i++) {
      const a = (rot + i * 360 / k) * Math.PI / 180, rr = r2 && i % 2 ? r2 : r;
      pts.push((50 + rr * Math.cos(a)).toFixed(1) + ',' + (50 + rr * Math.sin(a)).toFixed(1));
    }
    return pts.join(' ');
  };
  const SHAPES = [
    c => `<circle cx="50" cy="50" r="42" fill="${c}"/>`,
    c => `<rect x="10" y="10" width="80" height="80" rx="10" fill="${c}"/>`,
    c => `<polygon points="50,8 94,88 6,88" fill="${c}" stroke="${c}" stroke-width="6" stroke-linejoin="round"/>`,
    c => `<polygon points="50,2 96,50 50,98 4,50" fill="${c}"/>`,
    c => `<polygon points="${poly(5, 50, -90, 22)}" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>`,
    c => `<polygon points="${poly(6, 47, 0)}" fill="${c}"/>`,
    c => `<path d="M37 6h26v31h31v26H63v31H37V63H6V37h31z" fill="${c}"/>`,
    c => `<path d="M50 92C10 63 2 40 14 21c10-15 29-13 36 4 7-17 26-19 36-4 12 19 4 42-36 71z" fill="${c}"/>`,
    c => `<circle cx="50" cy="50" r="35" fill="none" stroke="${c}" stroke-width="17"/>`,
    c => `<path d="M70 10A44 44 0 1 0 90 68A35 35 0 0 1 70 10z" fill="${c}"/>`,
    c => `<polygon points="${poly(5, 49)}" fill="${c}"/>`,
    c => `<path d="M50 3C50 3 85 46 85 64a35 35 0 0 1-70 0C15 46 50 3 50 3z" fill="${c}"/>`,
    c => `<path d="M50 3L94 48H67V96H33V48H6z" fill="${c}"/>`,
    c => `<path d="M6 24L24 6 50 32 76 6 94 24 68 50 94 76 76 94 50 68 24 94 6 76 32 50z" fill="${c}"/>`,
    c => `<polygon points="${poly(8, 47, -22.5)}" fill="${c}"/>`,
    c => `<path d="M58 3L16 56h28L36 97 84 40H55z" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>`,
    c => `<polygon points="${poly(4, 50, -90, 16)}" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>`,
    c => `<path d="M6 66A44 44 0 0 1 94 66z" fill="${c}"/><rect x="6" y="74" width="88" height="14" rx="5" fill="${c}"/>`,
  ];
  const COLORS = ['#e5484d', '#2f7fe0', '#24a148', '#f2a516', '#8e4fe0', '#12a4a4', '#e0457b', '#d6336c', '#f08c00',
    '#5b6ee8', '#495057', '#1c7ed6', '#7a9a1e', '#8d5b3c', '#0b8f6a', '#e8b200', '#c2255c', '#3b5bdb'];
  const svgFor = k => `<svg viewBox="0 0 100 100" aria-hidden="true">${SHAPES[k](COLORS[k])}</svg>`;

  const $ = id => document.getElementById(id);
  const boardEl = $('board'), toastEl = $('toast');
  const movesEl = $('moves'), timeEl = $('time'), pairsEl = $('pairs'), bestEl = $('best');
  const pauseBtn = $('pause'), pauseIcon = $('pause-icon'), restartBtn = $('restart');
  const overlay = $('overlay'), ovTitle = $('overlay-title'), ovText = $('overlay-text');
  const ovBtn = $('overlay-btn'), ovAlt = $('overlay-alt');
  const diffBtns = [...document.querySelectorAll('.diffs button')];

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const fmt = s => { s = Math.floor(s); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); };
  const isDesktop = () => document.documentElement.classList.contains('layout-desktop');

  let diff = DIFFS[load(DIFF_KEY, 'easy')] ? load(DIFF_KEY, 'easy') : 'easy';
  let bests = load(BEST_KEY, {}) || {};
  let g = null;           // 当前一局
  let tick = null;
  let cursor = null;      // 键盘光标（显示坐标），用过键盘才出现

  function newGame(d = diff) {
    diff = d; store(DIFF_KEY, diff);
    const D = DIFFS[diff], n = D.w * D.h, kinds = n / 2;
    // 随机挑图案，每种两张，洗牌
    const pool = [...SHAPES.keys()].sort(() => Math.random() - .5).slice(0, kinds);
    const deck = pool.flatMap(k => [k, k]);
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [deck[i], deck[j]] = [deck[j], deck[i]]; }
    clearTimeout(g && g.missTimer);
    g = {
      D, cards: deck.map((k, i) => ({ k, i, r: i / D.w | 0, c: i % D.w, up: false, done: false, el: null })),
      open: [], miss: null, missTimer: null, moves: 0, matched: 0,
      started: false, paused: false, over: false, elapsed: 0, t0: 0,
    };
    stopTick();
    hideOverlay();
    diffBtns.forEach(b => b.classList.toggle('on', b.dataset.diff === diff));
    render(true);
    updateStats();
  }

  // ---------- 渲染 ----------
  const dims = () => {
    const t = isDesktop() && g.D.h > g.D.w;   // 电脑上转置成横向
    return { t, cols: t ? g.D.h : g.D.w, rows: t ? g.D.w : g.D.h };
  };
  function render(deal) {
    boardEl.innerHTML = '';
    boardEl.classList.toggle('deal', !!deal);
    g.cards.forEach(card => {
      const el = document.createElement('div');
      el.className = 'card';
      el.style.setProperty('--i', card.i);
      el.setAttribute('role', 'button');
      el.innerHTML = `<div class="inner"><div class="side back"></div><div class="side front">${svgFor(card.k)}</div></div>`;
      el.addEventListener('click', () => flip(card));
      card.el = el;
      boardEl.appendChild(el);
      paint(card);
    });
    if (deal) setTimeout(() => boardEl.classList.remove('deal'), 1200);
    place();
  }
  function place() {
    const { t, cols, rows } = dims();
    g.cards.forEach(card => {
      card.el.style.gridRow = (t ? card.c : card.r) + 1;
      card.el.style.gridColumn = (t ? card.r : card.c) + 1;
    });
    boardEl.style.setProperty('--cols', cols);
    let availW, availH;
    if (isDesktop()) {
      availW = Math.min(window.innerWidth, 1200) - 48 - 280 - 28;
      availH = window.innerHeight - 100;
    } else {
      availW = Math.min(window.innerWidth, 520) - 20;
      availH = window.innerHeight - 220;
    }
    // 宽 = cell*cols + gap*(cols+1)，高 = 1.25cell*rows + gap*(rows+1)，gap ≈ 0.1cell
    const byW = availW / (cols + (cols + 1) * .1);
    const byH = availH / (rows * 1.25 + (rows + 1) * .1);
    const cell = Math.max(36, Math.min(isDesktop() ? 120 : 100, Math.floor(Math.min(byW, byH))));
    boardEl.style.setProperty('--cell', cell + 'px');
    boardEl.style.setProperty('--gap', Math.max(4, Math.round(cell * .1)) + 'px');
    if (cursor) { cursor.r = Math.min(cursor.r, rows - 1); cursor.c = Math.min(cursor.c, cols - 1); }
    paintCursor();
  }
  function paint(card) {
    card.el.classList.toggle('up', card.up);
    card.el.classList.toggle('done', card.done);
    card.el.setAttribute('aria-label', card.done ? '已配对' : card.up ? '已翻开' : '背面朝上的牌');
  }
  function updateStats() {
    movesEl.textContent = g.moves;
    pairsEl.textContent = g.matched + '/' + g.cards.length / 2;
    timeEl.textContent = fmt(curTime());
    const b = bests[diff];
    bestEl.innerHTML = b ? `本档最佳：最少 <b>${b.moves}</b> 步 · 最快 <b>${fmt(b.time)}</b>` : '本档最佳：还没有记录';
  }

  // ---------- 计时 ----------
  const curTime = () => g.elapsed + (g.started && !g.paused && !g.over ? (performance.now() - g.t0) / 1000 : 0);
  function startTick() {
    g.t0 = performance.now();
    stopTick();
    tick = setInterval(() => { timeEl.textContent = fmt(curTime()); }, 250);
  }
  function stopTick() { clearInterval(tick); tick = null; }

  // ---------- 翻牌 ----------
  function flip(card) {
    if (!g || g.over || g.paused || card.done || card.up) return;
    if (g.miss) settleMiss();                 // 上一对不同还没翻回，直接翻回再继续
    if (!g.started) { g.started = true; startTick(); }
    card.up = true; paint(card);
    g.open.push(card);
    if (g.open.length < 2) return;

    const [a, b] = g.open;
    g.open = [];
    g.moves++;
    if (a.k === b.k) {
      a.done = b.done = true;
      g.matched++;
      setTimeout(() => { paint(a); paint(b); }, 300);
      if (g.matched * 2 === g.cards.length) win();
    } else {
      g.miss = [a, b];
      setTimeout(() => { if (g.miss && g.miss[0] === a) { a.el.classList.add('miss'); b.el.classList.add('miss'); } }, 380);
      g.missTimer = setTimeout(settleMiss, MISS_MS);
    }
    updateStats();
  }
  function settleMiss() {
    clearTimeout(g.missTimer);
    g.miss.forEach(c => { c.up = false; c.el.classList.remove('miss'); paint(c); });
    g.miss = null;
  }

  function win() {
    g.elapsed = curTime(); g.over = true; stopTick();
    const time = Math.round(g.elapsed * 10) / 10, old = bests[diff];
    const newMoves = !old || g.moves < old.moves, newTime = !old || time < old.time;
    bests[diff] = { moves: old ? Math.min(old.moves, g.moves) : g.moves, time: old ? Math.min(old.time, time) : time };
    store(BEST_KEY, bests);
    updateStats();
    const perfect = g.moves === g.cards.length / 2;
    const notes = [];
    if (old && newMoves) notes.push('🏅 新纪录：最少步数');
    if (old && newTime) notes.push('🏅 新纪录：最快用时');
    if (perfect) notes.push('✨ 一步都没错，完美！');
    setTimeout(() => showOverlay('🎉 全部配对！',
      `${DIFFS[diff].name}难度，用了 <b>${g.moves}</b> 步、<b>${fmt(g.elapsed)}</b>。` + (notes.length ? '<br>' + notes.join('<br>') : ''),
      '再来一局', () => newGame(), null), 700);
  }

  // ---------- 暂停 ----------
  function togglePause() {
    if (!g || g.over || !g.started) return;
    if (!g.paused) {
      g.elapsed = curTime(); g.paused = true; stopTick();
      boardEl.classList.add('paused'); pauseIcon.textContent = '▶';
      showOverlay('⏸ 已暂停', '牌面已经盖住，继续时计时接着走。', '继续', togglePause, null);
    } else {
      g.paused = false; startTick();
      boardEl.classList.remove('paused'); pauseIcon.textContent = '⏸';
      hideOverlay();
    }
  }

  // ---------- 页面内对话框 ----------
  let ovAction = null, ovAltAction = null;
  function showOverlay(title, html, okText, ok, altText, alt) {
    ovTitle.textContent = title; ovText.innerHTML = html;
    ovBtn.textContent = okText; ovAction = ok;
    ovAlt.hidden = !altText; ovAlt.textContent = altText || ''; ovAltAction = alt || null;
    overlay.hidden = false;
    ovBtn.focus({ preventScroll: true });
  }
  function hideOverlay() { overlay.hidden = true; ovAction = ovAltAction = null; }
  ovBtn.addEventListener('click', () => { const f = ovAction; hideOverlay(); f && f(); });
  ovAlt.addEventListener('click', () => { const f = ovAltAction; hideOverlay(); f && f(); });

  function toast(text) {
    toastEl.textContent = text; toastEl.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.classList.remove('show'), 1200);
  }

  // 正在玩时换难度 / 重开，先问一下
  function askRestart(d) {
    const inProgress = g.started && !g.over && g.matched < g.cards.length / 2;
    if (!inProgress) { newGame(d); return; }
    const wasPaused = g.paused;
    if (!wasPaused) { g.elapsed = curTime(); g.paused = true; stopTick(); }
    const resume = () => { if (!wasPaused) { g.paused = false; startTick(); } };
    showOverlay(d === diff ? '重开这一局？' : `换成${DIFFS[d].name}难度？`, '当前这局的进度会丢掉。',
      '确定', () => newGame(d), '继续玩', resume);
  }

  // ---------- 键盘 ----------
  function paintCursor() {
    g && g.cards.forEach(c => c.el && c.el.classList.remove('cur'));
    if (!cursor || !g) return;
    const card = cardAt(cursor.r, cursor.c);
    card && card.el.classList.add('cur');
  }
  function cardAt(r, c) {
    const { t } = dims();
    return g.cards.find(x => (t ? x.c : x.r) === r && (t ? x.r : x.c) === c);
  }
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!overlay.hidden) {
      if (k === 'Escape') { ovAlt.hidden ? ovBtn.click() : ovAlt.click(); e.preventDefault(); }
      else if (k === 'Enter' || k === ' ') { ovBtn.click(); e.preventDefault(); }
      return;
    }
    const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], w: [-1, 0], s: [1, 0], a: [0, -1], d: [0, 1] };
    if (moves[k]) {
      const { rows, cols } = dims();
      if (!cursor) cursor = { r: 0, c: 0 };
      else {
        cursor.r = (cursor.r + moves[k][0] + rows) % rows;
        cursor.c = (cursor.c + moves[k][1] + cols) % cols;
      }
      paintCursor(); e.preventDefault();
    } else if (k === ' ' || k === 'Enter') {
      if (!cursor) { cursor = { r: 0, c: 0 }; paintCursor(); }
      else { const card = cardAt(cursor.r, cursor.c); card && flip(card); }
      e.preventDefault();
    } else if (k === 'p') togglePause();
    else if (k === 'r') askRestart(diff);
    else if (k === '1' || k === '2' || k === '3') askRestart(['easy', 'normal', 'hard'][+k - 1]);
  });
  boardEl.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || cursor) { cursor = null; paintCursor(); } });

  diffBtns.forEach(b => b.addEventListener('click', () => { b.blur(); if (b.dataset.diff !== diff || g.over) askRestart(b.dataset.diff); }));
  restartBtn.addEventListener('click', () => { restartBtn.blur(); askRestart(diff); });
  pauseBtn.addEventListener('click', () => { pauseBtn.blur(); togglePause(); });
  window.addEventListener('resize', () => { if (g) place(); });
  window.addEventListener('layoutchange', () => { if (g) place(); });
  // 切到别的标签页时自动暂停
  document.addEventListener('visibilitychange', () => { if (document.hidden && g && g.started && !g.over && !g.paused) togglePause(); });

  newGame(diff);
  if (isDesktop()) toast('点牌或用方向键 + 空格翻牌');
})();
