/* 2048：4×4 滑动合并数字 */
(() => {
  'use strict';
  const N = 4;
  const GOAL = 2048;
  const BEST_KEY = 'gaf-merge-best';
  const SAVE_KEY = 'gaf-merge-save';
  const SLIDE_MS = 110;

  const $ = (id) => document.getElementById(id);
  const boardEl = $('board'), wrapEl = $('board-wrap');
  const scoreEl = $('score'), bestEl = $('best'), maxEl = $('max'), gainEl = $('gain');
  const undoBtn = $('undo'), restartBtn = $('restart');
  const overlay = $('overlay'), ovTitle = $('overlay-title'), ovText = $('overlay-text');
  const ovBtn = $('overlay-btn'), ovAlt = $('overlay-alt');

  let grid;            // grid[r][c] = tile | null，tile = { id, v, el }
  let score = 0;
  let best = 0;
  let won = false;     // 已经拼出过目标（之后继续玩不再提示）
  let over = false;
  let prev = null;     // 撤销用的上一步快照
  let nextId = 1;
  let busy = false;    // 动画中，暂不接受下一步（很短）
  let dialog = null;   // 当前对话框的回调

  // ---------- 存取 ----------
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  function values() { return grid.map((row) => row.map((t) => (t ? t.v : 0))); }
  function save() { store(SAVE_KEY, { cells: values(), score, won, over, prev }); }

  // ---------- 渲染 ----------
  function buildCells() {
    boardEl.innerHTML = '';
    for (let i = 0; i < N * N; i++) {
      const c = document.createElement('div');
      c.className = 'cell';
      boardEl.appendChild(c);
    }
  }
  function fontScale(v) {
    const d = String(v).length;
    return d <= 2 ? 0.46 : d === 3 ? 0.38 : d === 4 ? 0.3 : d === 5 ? 0.25 : 0.2;
  }
  function paint(t) {
    t.el.className = 'tile ' + (t.v <= GOAL ? 'v' + t.v : 'vbig');
    t.face.textContent = t.v;
    t.face.style.fontSize = `calc(var(--tile, 80px) * ${fontScale(t.v)})`;
  }
  function place(t, r, c) {
    t.el.style.setProperty('--r', r);
    t.el.style.setProperty('--c', c);
  }
  function makeTile(v, r, c, anim) {
    const el = document.createElement('div');
    const face = document.createElement('div');
    face.className = 'face';
    el.appendChild(face);
    const t = { id: nextId++, v, el, face };
    paint(t);
    if (anim) el.classList.add(anim);
    place(t, r, c);
    boardEl.appendChild(el);
    return t;
  }
  function fromValues(cells) {
    boardEl.querySelectorAll('.tile').forEach((e) => e.remove());
    grid = cells.map((row, r) => row.map((v, c) => (v ? makeTile(v, r, c, null) : null)));
  }
  function measure() {
    const cell = boardEl.querySelector('.cell');
    if (cell) boardEl.style.setProperty('--tile', cell.getBoundingClientRect().width + 'px');
  }
  function updateStats(gain) {
    scoreEl.textContent = score;
    if (score > best) { best = score; store(BEST_KEY, best); }
    bestEl.textContent = best;
    let m = 0;
    grid.forEach((row) => row.forEach((t) => { if (t && t.v > m) m = t.v; }));
    maxEl.textContent = m || '-';
    undoBtn.disabled = !prev;
    if (gain) {
      gainEl.textContent = '+' + gain;
      gainEl.classList.remove('show');
      void gainEl.offsetWidth;
      gainEl.classList.add('show');
    }
  }

  // ---------- 规则 ----------
  function empties() {
    const out = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!grid[r][c]) out.push([r, c]);
    return out;
  }
  function spawn() {
    const e = empties();
    if (!e.length) return;
    const [r, c] = e[Math.floor(Math.random() * e.length)];
    grid[r][c] = makeTile(Math.random() < 0.9 ? 2 : 4, r, c, 'new');
  }
  function canMove() {
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const t = grid[r][c];
        if (!t) return true;
        if (c + 1 < N && grid[r][c + 1] && grid[r][c + 1].v === t.v) return true;
        if (r + 1 < N && grid[r + 1][c] && grid[r + 1][c].v === t.v) return true;
      }
    }
    return false;
  }

  const DIRS = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };

  function move(dir) {
    if (busy || over || dialog) return;
    const [dr, dc] = DIRS[dir];
    const snapshot = { cells: values(), score, won };
    const next = Array.from({ length: N }, () => Array(N).fill(null));
    const vanish = [];
    let moved = false, gain = 0, hitGoal = false;

    for (let line = 0; line < N; line++) {
      // 按移动方向，从最靠前的格子开始取出这一行/列
      const cellsInLine = [];
      for (let k = 0; k < N; k++) {
        const i = (dr + dc > 0) ? N - 1 - k : k;
        cellsInLine.push(dr !== 0 ? [i, line] : [line, i]);
      }
      let slot = 0, last = null; // last = 上一个落位且还能合并的方块
      for (const [r, c] of cellsInLine) {
        const t = grid[r][c];
        if (!t) continue;
        if (last && last.tile.v === t.v) {
          // 合并：t 滑到 last 的位置后消失，last 翻倍
          const [lr, lc] = last.pos;
          place(t, lr, lc);
          t.el.classList.add('merged-away');
          vanish.push(t, last.tile);
          const merged = { v: t.v * 2, pos: [lr, lc] };
          next[lr][lc] = merged;
          gain += merged.v;
          if (merged.v === GOAL) hitGoal = true;
          moved = true;
          last = null;
        } else {
          const [nr, nc] = cellsInLine[slot];
          slot++;
          if (nr !== r || nc !== c) moved = true;
          place(t, nr, nc);
          next[nr][nc] = t;
          last = { tile: t, pos: [nr, nc] };
        }
      }
    }
    if (!moved) return;

    prev = snapshot;
    score += gain;
    busy = true;
    // 先让旧方块滑过去，再生成合并后的新方块
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const x = next[r][c];
        if (x && !x.el) {
          next[r][c] = { pending: x.v };
        }
      }
    }
    grid = next.map((row) => row.map((x) => (x && x.el ? x : null)));
    const pendings = [];
    next.forEach((row, r) => row.forEach((x, c) => { if (x && x.pending) pendings.push([r, c, x.pending]); }));
    pendings.forEach(([r, c, v]) => { grid[r][c] = makeTile(v, r, c, 'pop'); });
    spawn();
    setTimeout(() => { vanish.forEach((t) => t.el.remove()); busy = false; }, SLIDE_MS);

    updateStats(gain);
    if (hitGoal && !won) {
      won = true;
      save();
      setTimeout(() => showDialog({
        title: '🎉 拼出 2048！',
        text: `本局得分 ${score}。可以继续挑战更大的数字，也可以重新开始。`,
        ok: '继续挑战', alt: '再来一局',
        onAlt: newGame,
      }), 300);
      return;
    }
    if (!canMove()) {
      over = true;
      save();
      setTimeout(showGameOver, 350);
      return;
    }
    save();
  }

  function showGameOver() {
    showDialog({
      title: '没有能走的步了',
      text: `本局得分 ${score}${score >= best && score > 0 ? '，刷新了最高分！' : '。'}`,
      ok: '再来一局', onOk: newGame,
      alt: prev ? '撤销一步' : null, onAlt: undo,
    });
  }

  function undo() {
    if (!prev || busy) return;
    closeDialog();
    fromValues(prev.cells);
    score = prev.score;
    won = prev.won;
    over = false;
    prev = null;
    updateStats(0);
    save();
  }

  function newGame() {
    closeDialog();
    score = 0; won = false; over = false; prev = null;
    fromValues(Array.from({ length: N }, () => Array(N).fill(0)));
    spawn(); spawn();
    updateStats(0);
    save();
  }

  function askRestart() {
    if (dialog) return;
    if (score === 0 || over) { newGame(); return; }
    showDialog({
      title: '重新开始？',
      text: `当前这局 ${score} 分会被放弃。`,
      ok: '重新开始', onOk: newGame, alt: '继续这局',
    });
  }

  // ---------- 页面内对话框（不用 alert/confirm） ----------
  function showDialog(o) {
    dialog = o;
    ovTitle.textContent = o.title;
    ovText.textContent = o.text;
    ovBtn.textContent = o.ok;
    ovAlt.textContent = o.alt || '';
    ovAlt.hidden = !o.alt;
    overlay.hidden = false;
  }
  function closeDialog() { dialog = null; overlay.hidden = true; }
  ovBtn.addEventListener('click', () => { const d = dialog; closeDialog(); if (d && d.onOk) d.onOk(); });
  ovAlt.addEventListener('click', () => { const d = dialog; closeDialog(); if (d && d.onAlt) d.onAlt(); });

  // ---------- 输入 ----------
  const KEYMAP = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right',
  };
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (dialog) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ovBtn.click(); }
      else if (e.key === 'Escape') {
        // Esc：关闭对话框（拼出 2048 时＝继续，确认重开时＝继续这局）
        e.preventDefault(); closeDialog();
      }
      return;
    }
    const dir = KEYMAP[e.key];
    if (dir) { e.preventDefault(); move(dir); return; }
    if (e.key === 'z' || e.key === 'Z' || e.key === 'Backspace') { e.preventDefault(); undo(); return; }
    if (e.key === 'r' || e.key === 'R') { e.preventDefault(); askRestart(); return; }
    if (e.key === 'Enter' && over) { e.preventDefault(); showGameOver(); }
  });

  let start = null;
  wrapEl.addEventListener('pointerdown', (e) => {
    if (dialog) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  const endSwipe = (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    start = null;
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (Math.max(ax, ay) < 24) return;
    move(ax > ay ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  };
  wrapEl.addEventListener('pointerup', endSwipe);
  wrapEl.addEventListener('pointercancel', () => { start = null; });

  undoBtn.addEventListener('click', () => { undoBtn.blur(); undo(); });
  restartBtn.addEventListener('click', () => { restartBtn.blur(); askRestart(); });
  window.addEventListener('resize', measure);
  window.addEventListener('layoutchange', () => requestAnimationFrame(measure));

  // ---------- 启动 ----------
  buildCells();
  measure();
  best = Number(load(BEST_KEY)) || 0;
  const saved = load(SAVE_KEY);
  const valid = saved && Array.isArray(saved.cells) && saved.cells.length === N &&
    saved.cells.every((row) => Array.isArray(row) && row.length === N);
  if (valid && saved.cells.some((row) => row.some((v) => v))) {
    fromValues(saved.cells);
    score = saved.score || 0;
    won = !!saved.won;
    prev = saved.prev || null;
    over = !canMove();
    updateStats(0);
    if (over) showGameOver();
  } else {
    newGame();
  }
})();
