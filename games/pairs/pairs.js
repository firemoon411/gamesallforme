/* 连连看：点两个相同图案，能用不超过两次拐弯的线连通（不穿过其它图案，可绕棋盘外圈）就消除 */
(() => {
  'use strict';
  const BEST_KEY = 'gaf-pairs-best';   // { easy: 秒, normal: 秒, hard: 秒 }
  const DIFF_KEY = 'gaf-pairs-diff';
  const COMBO_MS = 3000;

  // 难度：w×h 是竖屏（手机）时的列×行；电脑横屏时自动转置
  const DIFFS = {
    easy:   { name: '简单', w: 6, h: 8,  kinds: 8,  time: 150 },
    normal: { name: '普通', w: 8, h: 10, kinds: 12, time: 300 },
    hard:   { name: '困难', w: 8, h: 12, kinds: 14, time: 420 },
  };

  // ---------- 图案：基础几何形状，每种一个颜色 ----------
  const poly = (n, r, rot = -90, r2 = null) => {
    const pts = [], k = r2 ? n * 2 : n;
    for (let i = 0; i < k; i++) {
      const a = (rot + i * 360 / k) * Math.PI / 180, rr = r2 && i % 2 ? r2 : r;
      pts.push((50 + rr * Math.cos(a)).toFixed(1) + ',' + (50 + rr * Math.sin(a)).toFixed(1));
    }
    return pts.join(' ');
  };
  const SHAPES = [
    ['圆', c => `<circle cx="50" cy="50" r="40" fill="${c}"/>`],
    ['方块', c => `<rect x="12" y="12" width="76" height="76" rx="10" fill="${c}"/>`],
    ['三角', c => `<polygon points="50,10 92,86 8,86" fill="${c}" stroke="${c}" stroke-width="6" stroke-linejoin="round"/>`],
    ['菱形', c => `<polygon points="50,4 94,50 50,96 6,50" fill="${c}"/>`],
    ['星', c => `<polygon points="${poly(5, 50, -90, 22)}" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>`],
    ['六边形', c => `<polygon points="${poly(6, 46, 0)}" fill="${c}"/>`],
    ['加号', c => `<path d="M38 8h24v30h30v24H62v30H38V62H8V38h30z" fill="${c}"/>`],
    ['爱心', c => `<path d="M50 90C12 62 4 40 16 22c10-14 28-12 34 4 6-16 24-18 34-4 12 18 4 40-34 68z" fill="${c}"/>`],
    ['圆环', c => `<circle cx="50" cy="50" r="34" fill="none" stroke="${c}" stroke-width="16"/>`],
    ['月牙', c => `<path d="M70 12A42 42 0 1 0 88 66A34 34 0 0 1 70 12z" fill="${c}"/>`],
    ['五边形', c => `<polygon points="${poly(5, 48)}" fill="${c}"/>`],
    ['水滴', c => `<path d="M50 4C50 4 84 46 84 64a34 34 0 0 1-68 0C16 46 50 4 50 4z" fill="${c}"/>`],
    ['箭头', c => `<path d="M50 4L92 48H66V94H34V48H8z" fill="${c}"/>`],
    ['叉', c => `<path d="M8 25L25 8 50 33 75 8 92 25 67 50 92 75 75 92 50 67 25 92 8 75 33 50z" fill="${c}"/>`],
  ];
  const COLORS = ['#e5484d', '#2f7fe0', '#24a148', '#f2a516', '#8e4fe0', '#12a4a4', '#e0457b',
    '#d6336c', '#f08c00', '#5b6ee8', '#495057', '#1c7ed6', '#7a9a1e', '#8d5b3c'];
  const svgFor = k => `<svg viewBox="0 0 100 100" aria-hidden="true">${SHAPES[k][1](COLORS[k])}</svg>`;

  const $ = id => document.getElementById(id);
  const boardEl = $('board'), tilesEl = $('tiles'), linesEl = $('lines'), cursorEl = $('cursor');
  const leftEl = $('left'), bestEl = $('best'), timeEl = $('time'), barEl = $('bar-fill'), toastEl = $('toast');
  const hintBtn = $('hint'), shuffleBtn = $('shuffle'), pauseBtn = $('pause'), restartBtn = $('restart');
  const hintN = $('hint-n'), shuffleN = $('shuffle-n'), pauseIcon = $('pause-icon');
  const overlay = $('overlay'), ovTitle = $('overlay-title'), ovText = $('overlay-text');
  const ovBtn = $('overlay-btn'), ovAlt = $('overlay-alt');
  const diffBtns = [...document.querySelectorAll('.diffs button')];

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const rand = n => Math.floor(Math.random() * n);
  const fmt = s => { s = Math.max(0, Math.ceil(s)); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); };
  const isDesktop = () => document.documentElement.classList.contains('layout-desktop');

  let diff = DIFFS[load(DIFF_KEY, 'easy')] ? load(DIFF_KEY, 'easy') : 'easy';
  let bests = load(BEST_KEY, {}) || {};
  // g[r][c]：含外圈的网格，-1 为空；R、C 为含外圈的行列数
  let g, R, C, left, hints, shuffles;
  let sel = null, cursor = null, cursorOn = false;
  let timeLeft, lastTick = 0, timerId = 0, running = false, paused = false, ended = false, moved = false;
  let combo = 0, lastMatch = 0, dialog = null, toastTimer = 0, hintTimer = 0;
  const els = new Map(); // "r,c" -> 元素

  // ---------- 生成与洗牌 ----------
  function newGame(d) {
    if (d) { diff = d; store(DIFF_KEY, d); }
    const cf = DIFFS[diff];
    const portrait = !isDesktop();
    const w = portrait ? cf.w : cf.h, h = portrait ? cf.h : cf.w;
    R = h + 2; C = w + 2;
    g = Array.from({ length: R }, () => Array(C).fill(-1));
    const n = w * h, kinds = [];
    for (let i = 0; i < n / 2; i++) { const k = i % cf.kinds; kinds.push(k, k); }
    let i = 0;
    for (let r = 1; r <= h; r++) for (let c = 1; c <= w; c++) g[r][c] = kinds[i++];
    left = n; hints = 3; shuffles = 3; sel = null; combo = 0; moved = false;
    cursor = { r: 1, c: 1 };
    reshuffle();
    timeLeft = cf.time; ended = false; paused = false; running = true; lastTick = performance.now();
    closeDialog();
    clearInterval(timerId); timerId = setInterval(tick, 200);
    diffBtns.forEach(b => b.classList.toggle('on', b.dataset.diff === diff));
    layout(); render(true); update();
  }
  // 打乱剩余图案的位置，直到至少有一对能消
  function reshuffle() {
    const cells = [], ks = [];
    for (let r = 1; r < R - 1; r++) for (let c = 1; c < C - 1; c++) if (g[r][c] >= 0) { cells.push([r, c]); ks.push(g[r][c]); }
    for (let t = 0; t < 60; t++) {
      for (let i = ks.length - 1; i > 0; i--) { const j = rand(i + 1); [ks[i], ks[j]] = [ks[j], ks[i]]; }
      cells.forEach(([r, c], i) => { g[r][c] = ks[i]; });
      if (!cells.length || findMove()) return;
    }
  }

  // ---------- 连通判断：0-1 BFS，状态 = 格子 + 方向，代价 = 拐弯次数 ----------
  const DR = [-1, 0, 1, 0], DC = [0, 1, 0, -1];
  function findPath(a, b) {
    if (a.r === b.r && a.c === b.c) return null;
    const idx = (r, c, d) => (r * C + c) * 4 + d;
    const cost = new Int8Array(R * C * 4).fill(9), prev = new Int32Array(R * C * 4).fill(-1);
    const dq = [];
    for (let d = 0; d < 4; d++) { cost[idx(a.r, a.c, d)] = 0; dq.push(idx(a.r, a.c, d)); }
    let head = 0; const front = [];
    const pop = () => front.length ? front.pop() : (head < dq.length ? dq[head++] : -1);
    for (let s = pop(); s >= 0; s = pop()) {
      const d = s % 4, cell = (s - d) / 4, r = cell / C | 0, c = cell % C, k = cost[s];
      if (r === b.r && c === b.c) {
        const pts = [];
        for (let t = s; t >= 0; t = prev[t]) {
          const tc = (t - t % 4) / 4, p = [tc / C | 0, tc % C];
          const last = pts[pts.length - 1];
          if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
        }
        return simplify(pts.reverse());
      }
      // 直走
      const nr = r + DR[d], nc = c + DC[d];
      if (nr >= 0 && nr < R && nc >= 0 && nc < C && (g[nr][nc] < 0 || (nr === b.r && nc === b.c))) {
        const ns = idx(nr, nc, d);
        if (cost[ns] > k) { cost[ns] = k; prev[ns] = s; front.push(ns); }
      }
      // 拐弯（在当前格换方向）
      if (k < 2) for (const nd of [(d + 1) % 4, (d + 3) % 4]) {
        const ns = idx(r, c, nd);
        if (cost[ns] > k + 1) { cost[ns] = k + 1; prev[ns] = s; dq.push(ns); }
      }
    }
    return null;
  }
  // 只保留起点、拐点、终点
  function simplify(p) {
    const out = [p[0]];
    for (let i = 1; i < p.length - 1; i++) {
      const a = out[out.length - 1], b = p[i], c = p[i + 1];
      if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) continue;
      out.push(b);
    }
    out.push(p[p.length - 1]);
    return out;
  }
  function findMove() {
    const byKind = {};
    for (let r = 1; r < R - 1; r++) for (let c = 1; c < C - 1; c++) {
      const k = g[r][c]; if (k >= 0) (byKind[k] = byKind[k] || []).push({ r, c });
    }
    for (const k in byKind) {
      const list = byKind[k];
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++)
        if (findPath(list[i], list[j])) return [list[i], list[j]];
    }
    return null;
  }

  // ---------- 尺寸 ----------
  function layout() {
    let availW, availH;
    if (isDesktop()) {
      availW = Math.min(window.innerWidth, 1200) - 48 - 280 - 28;
      availH = window.innerHeight - 100;
    } else {
      availW = Math.min(window.innerWidth, 520) - 20;
      availH = window.innerHeight - 250;
    }
    const cell = Math.max(26, Math.min(72, Math.floor(Math.min(availW / C, availH / R))));
    boardEl.style.setProperty('--cell', cell + 'px');
    boardEl.style.setProperty('--cols', C);
    boardEl.style.setProperty('--rows', R);
    linesEl.setAttribute('viewBox', `0 0 ${C} ${R}`);
  }
  // 切换手机/电脑布局时把棋盘转置（竖屏 ↔ 横屏），连通关系不变
  function orient() {
    if (!g) return;
    const wantWide = isDesktop(), isWide = C > R;
    if (wantWide === isWide || R === C) { layout(); return; }
    const ng = Array.from({ length: C }, (_, r) => Array.from({ length: R }, (_, c) => g[c][r]));
    g = ng; [R, C] = [C, R];
    if (sel) sel = { r: sel.c, c: sel.r };
    cursor = { r: cursor.c, c: cursor.r };
    layout(); render(false);
  }

  // ---------- 绘制 ----------
  function render(born) {
    tilesEl.innerHTML = ''; els.clear(); linesEl.innerHTML = '';
    for (let r = 1; r < R - 1; r++) for (let c = 1; c < C - 1; c++) {
      if (g[r][c] < 0) continue;
      const el = document.createElement('div');
      el.className = 'tile' + (born ? ' born' : '') + (sel && sel.r === r && sel.c === c ? ' sel' : '');
      el.style.setProperty('--r', r); el.style.setProperty('--c', c);
      el.dataset.r = r; el.dataset.c = c;
      el.setAttribute('aria-label', SHAPES[g[r][c]][0]);
      el.innerHTML = '<div class="face">' + svgFor(g[r][c]) + '</div>';
      tilesEl.appendChild(el); els.set(r + ',' + c, el);
    }
    drawCursor();
  }
  const elAt = p => els.get(p.r + ',' + p.c);
  function drawCursor() {
    cursorEl.hidden = !cursorOn || ended;
    cursorEl.style.setProperty('--r', cursor.r); cursorEl.style.setProperty('--c', cursor.c);
  }
  function drawPath(pts) {
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.abs(pts[i][0] - pts[i - 1][0]) + Math.abs(pts[i][1] - pts[i - 1][1]);
    const xy = pts.map(([r, c]) => (c + .5) + ',' + (r + .5)).join(' ');
    linesEl.innerHTML = `<polyline points="${xy}" style="--len:${len + .01}"></polyline>` +
      [pts[0], pts[pts.length - 1]].map(([r, c]) => `<circle cx="${c + .5}" cy="${r + .5}" r=".12"></circle>`).join('');
    clearTimeout(drawPath.t);
    drawPath.t = setTimeout(() => { linesEl.innerHTML = ''; }, 600);
  }
  function update() {
    leftEl.textContent = left;
    bestEl.textContent = bests[diff] ? fmt(bests[diff]) : '--';
    hintN.textContent = hints; shuffleN.textContent = shuffles;
    hintBtn.disabled = !hints || ended || paused;
    shuffleBtn.disabled = !shuffles || ended || paused;
    pauseBtn.disabled = ended;
    pauseIcon.textContent = paused ? '▶' : '⏸';
    const total = DIFFS[diff].time, low = timeLeft <= 20;
    timeEl.textContent = fmt(timeLeft); timeEl.classList.toggle('low', low);
    barEl.style.width = Math.max(0, timeLeft / total * 100) + '%'; barEl.classList.toggle('low', low);
    boardEl.classList.toggle('paused', paused);
  }
  function toast(msg, ms = 1100) {
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
  }

  // ---------- 计时 ----------
  function tick() {
    const now = performance.now(), dt = (now - lastTick) / 1000; lastTick = now;
    if (!running || paused || ended || dialog) return;
    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; lose(); }
    update();
  }
  function setPaused(p) {
    if (ended || paused === p) return;
    paused = p;
    if (p) { sel = null; showDialog('已暂停', '休息一下，准备好了就继续。', '继续', () => setPaused(false)); }
    else closeDialog();
    els.forEach(el => el.classList.remove('sel'));
    update();
  }

  // ---------- 操作 ----------
  function pick(p) {
    if (ended || paused || dialog || g[p.r][p.c] < 0) return;
    const el = elAt(p);
    if (!sel) { sel = p; el.classList.add('sel'); return; }
    if (sel.r === p.r && sel.c === p.c) { el.classList.remove('sel'); sel = null; return; }
    const a = sel, aEl = elAt(a);
    if (g[a.r][a.c] !== g[p.r][p.c]) {
      aEl.classList.remove('sel'); sel = p; el.classList.add('sel'); return;
    }
    const path = findPath(a, p);
    if (!path) {
      aEl.classList.remove('sel'); sel = null;
      [aEl, el].forEach(e => { e.classList.remove('bad'); void e.offsetWidth; e.classList.add('bad'); });
      toast('连不上：最多只能拐两个弯');
      return;
    }
    // 消除
    drawPath(path);
    g[a.r][a.c] = -1; g[p.r][p.c] = -1; left -= 2; sel = null; moved = true;
    [aEl, el].forEach(e => { e.classList.remove('sel', 'hinted'); e.classList.add('gone'); });
    els.delete(a.r + ',' + a.c); els.delete(p.r + ',' + p.c);
    setTimeout(() => { aEl.remove(); el.remove(); }, 520);
    const now = performance.now();
    combo = now - lastMatch < COMBO_MS ? combo + 1 : 1; lastMatch = now;
    if (combo >= 2) toast('连击 ×' + combo, 800);
    update();
    if (!left) { win(); return; }
    if (!findMove()) {
      setTimeout(() => {
        if (ended) return;
        reshuffle(); render(true); toast('没有能消的对子了，已自动洗牌', 1500);
      }, 550);
    }
  }
  function hint() {
    if (!hints || ended || paused || dialog) return;
    const m = findMove(); if (!m) return;
    hints--; update();
    els.forEach(el => el.classList.remove('hinted'));
    m.forEach(p => { const e = elAt(p); if (e) { void e.offsetWidth; e.classList.add('hinted'); } });
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => els.forEach(el => el.classList.remove('hinted')), 2800);
  }
  function shuffle() {
    if (!shuffles || ended || paused || dialog) return;
    shuffles--; sel = null; reshuffle(); render(true); update(); toast('已洗牌');
  }
  function win() {
    ended = true; running = false; clearInterval(timerId);
    const used = Math.round(DIFFS[diff].time - timeLeft);
    const rec = !bests[diff] || used < bests[diff];
    if (rec) { bests[diff] = used; store(BEST_KEY, bests); }
    update(); drawCursor();
    setTimeout(() => showDialog(rec ? '🎉 新纪录！' : '🎉 全部消完！',
      `${DIFFS[diff].name}难度用时 ${fmt(used)}` + (rec ? '，刷新了最快纪录。' : `，最快纪录 ${fmt(bests[diff])}。`),
      '再来一局', () => newGame(), diff !== 'hard' ? ['挑战更难', () => newGame(diff === 'easy' ? 'normal' : 'hard')] : null), 500);
  }
  function lose() {
    ended = true; running = false; clearInterval(timerId); sel = null;
    els.forEach(el => el.classList.remove('sel'));
    update(); drawCursor();
    showDialog('⏰ 时间到', `还剩 ${left} 个图案没消完。再试一次吧！`, '再来一局', () => newGame(),
      diff !== 'easy' ? ['换简单点', () => newGame(diff === 'hard' ? 'normal' : 'easy')] : null);
  }
  // 中途换难度/重来要确认（页面内对话框，不用 confirm）
  function askRestart(d) {
    if (dialog && !paused) return;
    if (!moved || ended) { newGame(d); return; }
    if (paused) { paused = false; closeDialog(); }
    showDialog(d ? '换到' + DIFFS[d].name + '难度？' : '重新开始？', '这一局的进度会丢掉。', '确定', () => newGame(d), ['取消', closeDialog]);
  }

  // ---------- 对话框 ----------
  function showDialog(title, text, okText, onOk, alt) {
    ovTitle.textContent = title; ovText.textContent = text; ovBtn.textContent = okText;
    ovAlt.hidden = !alt; if (alt) ovAlt.textContent = alt[0];
    dialog = { onOk, onAlt: alt ? alt[1] : null };
    overlay.hidden = false;
    lastTick = performance.now();
    ovBtn.focus({ preventScroll: true });
  }
  function closeDialog() { dialog = null; overlay.hidden = true; lastTick = performance.now(); }
  ovBtn.addEventListener('click', () => { const d = dialog; if (!d) return; if (paused && d.onOk) { d.onOk(); return; } closeDialog(); d.onOk && d.onOk(); });
  ovAlt.addEventListener('click', () => { const d = dialog; if (!d) return; closeDialog(); d.onAlt && d.onAlt(); });

  // ---------- 输入 ----------
  tilesEl.addEventListener('click', e => {
    const t = e.target.closest('.tile'); if (!t) return;
    cursorOn = false; drawCursor();
    pick({ r: +t.dataset.r, c: +t.dataset.c });
  });
  hintBtn.addEventListener('click', hint);
  shuffleBtn.addEventListener('click', shuffle);
  pauseBtn.addEventListener('click', () => setPaused(!paused));
  restartBtn.addEventListener('click', () => askRestart());
  diffBtns.forEach(b => b.addEventListener('click', () => { b.blur(); askRestart(b.dataset.diff); }));

  const KEYS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], w: [-1, 0], s: [1, 0], a: [0, -1], d: [0, 1] };
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (dialog) {
      if (k === 'Escape' && (ovAlt.hidden === false || paused)) { e.preventDefault(); paused ? setPaused(false) : ovAlt.click(); }
      else if (k === 'p' && paused) setPaused(false);
      return; // 回车/空格交给获得焦点的按钮
    }
    if (KEYS[k]) {
      e.preventDefault();
      if (ended || paused) return;
      if (cursorOn) {
        cursor.r = Math.min(R - 2, Math.max(1, cursor.r + KEYS[k][0]));
        cursor.c = Math.min(C - 2, Math.max(1, cursor.c + KEYS[k][1]));
      }
      cursorOn = true; drawCursor();
    } else if (k === ' ' || k === 'Enter') {
      e.preventDefault();
      if (!cursorOn) { cursorOn = true; drawCursor(); return; }
      pick({ ...cursor });
    } else if (k === 'Escape') {
      if (sel) { const el = elAt(sel); el && el.classList.remove('sel'); sel = null; }
    } else if (k === 'h') hint();
    else if (k === 'x') shuffle();
    else if (k === 'p') setPaused(!paused);
    else if (k === 'r') askRestart();
    else if (k === '1' || k === '2' || k === '3') askRestart(['easy', 'normal', 'hard'][+k - 1]);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && running && !ended) setPaused(true); });
  window.addEventListener('resize', () => { if (g) layout(); });
  window.addEventListener('layoutchange', orient);

  newGame();
})();
