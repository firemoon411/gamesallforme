/* 交换三消：8×8 交换相邻图案，横竖连成 3 个及以上消除 */
(() => {
  'use strict';
  const N = 8;
  const BEST_KEY = 'gaf-match-best';
  const LEVEL_KEY = 'gaf-match-level';
  const IDLE_HINT_MS = 12000;

  // ---------- 图案：基础几何形状 + 颜色（和堆叠三消同一套风格） ----------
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
    c => `<circle cx="50" cy="50" r="36" fill="${c}"/>`,
    c => `<rect x="16" y="16" width="68" height="68" rx="10" fill="${c}"/>`,
    c => `<polygon points="50,12 90,82 10,82" fill="${c}" stroke="${c}" stroke-width="6" stroke-linejoin="round"/>`,
    c => `<polygon points="50,6 92,50 50,94 8,50" fill="${c}"/>`,
    c => `<polygon points="${poly(5, 46, -90, 20)}" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>`,
    c => `<polygon points="${poly(6, 42, 0)}" fill="${c}"/>`,
  ];
  const COLORS = ['#e5484d', '#3b82f6', '#2fa84f', '#f2a516', '#9b5de5', '#11a9c4'];
  const svgFor = t => `<svg viewBox="0 0 100 100" aria-hidden="true">${SHAPES[t](COLORS[t])}</svg>`;

  // 关卡：前两关 5 种图案，之后 6 种；目标分数逐关提高
  function levelConf(n) {
    return {
      kinds: n <= 2 ? 5 : 6,
      moves: n <= 2 ? 20 : n <= 6 ? 22 : 24,
      target: n <= 2 ? 800 + (n - 1) * 500 : 900 + (n - 3) * 300,
    };
  }

  const $ = id => document.getElementById(id);
  const boardEl = $('board');
  const levelEl = $('level'), movesEl = $('moves'), bestEl = $('best'), scoreEl = $('score'), targetEl = $('target');
  const barEl = $('bar-fill'), hintBtn = $('hint'), restartBtn = $('restart'), toastEl = $('toast');
  const overlay = $('overlay'), ovTitle = $('overlay-title'), ovText = $('overlay-text');
  const ovBtn = $('overlay-btn'), ovAlt = $('overlay-alt');

  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const wait = ms => new Promise(res => setTimeout(res, ms));
  const rand = n => Math.floor(Math.random() * n);
  const inside = (r, c) => r >= 0 && r < N && c >= 0 && c < N;

  let level = Math.max(1, load(LEVEL_KEY, 1) | 0);
  let best = load(BEST_KEY, 0) | 0;
  let conf, score, moves, grid, nextId = 1;
  let busy = false, ended = false;
  let sel = null;                // 选中的格子 {r,c}
  let cursor = { r: 3, c: 3 }, cursorOn = false;
  let dialog = null, idleTimer = 0, toastTimer = 0;

  // ---------- 棋盘 DOM ----------
  boardEl.innerHTML = '<div class="grid-bg"></div><div class="tiles"></div>';
  const bgEl = boardEl.querySelector('.grid-bg'), tilesEl = boardEl.querySelector('.tiles');
  for (let i = 0; i < N * N; i++) {
    const d = document.createElement('div');
    if (((i / N | 0) + i % N) % 2) d.className = 'alt';
    bgEl.appendChild(d);
  }
  const cursorEl = document.createElement('div');
  cursorEl.className = 'cursor';
  cursorEl.hidden = true;
  tilesEl.appendChild(cursorEl);

  function paint(t) {
    t.el.className = 'tile' + (t.sp ? ' sp-' + t.sp : '');
    t.el.querySelector('.face').innerHTML = svgFor(t.t);
    t.el.setAttribute('aria-label', ['红圆', '蓝方', '绿三角', '黄菱形', '紫星', '青六边形'][t.t] +
      (t.sp === 'bomb' ? '炸弹' : t.sp ? '条纹' : ''));
  }
  function place(t, r, c, ms) {
    t.r = r; t.c = c;
    if (ms != null) t.el.style.setProperty('--ms', ms + 'ms');
    t.el.style.setProperty('--r', r);
    t.el.style.setProperty('--c', c);
  }
  function makeTile(type, sp, r, c, fromR) {
    const el = document.createElement('div');
    el.innerHTML = '<div class="face"></div>';
    const t = { id: nextId++, t: type, sp: sp || null, el, r, c };
    paint(t);
    place(t, fromR == null ? r : fromR, c);
    tilesEl.insertBefore(el, cursorEl);
    grid[r][c] = t;
    if (fromR != null && fromR !== r) {
      void el.offsetWidth;            // 先定在起点，再过渡到终点
      place(t, r, c);
    }
    return t;
  }

  // ---------- 判定 ----------
  const typeAt = (g, r, c) => (inside(r, c) && g[r][c] ? g[r][c].t : -1);
  // (r,c) 处是否构成三连（用于生成棋盘和找可走的步）
  function matchAt(g, r, c) {
    const t = typeAt(g, r, c);
    if (t < 0) return false;
    let h = 1, v = 1;
    for (let k = c - 1; typeAt(g, r, k) === t; k--) h++;
    for (let k = c + 1; typeAt(g, r, k) === t; k++) h++;
    for (let k = r - 1; typeAt(g, k, c) === t; k--) v++;
    for (let k = r + 1; typeAt(g, k, c) === t; k++) v++;
    return h >= 3 || v >= 3;
  }
  function swapIn(g, a, b) { const x = g[a.r][a.c]; g[a.r][a.c] = g[b.r][b.c]; g[b.r][b.c] = x; }
  function findMove(g = grid) {
    const moves = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const a = { r, c }, b = { r: r + dr, c: c + dc };
        if (!inside(b.r, b.c)) continue;
        swapIn(g, a, b);
        const ok = matchAt(g, a.r, a.c) || matchAt(g, b.r, b.c);
        swapIn(g, a, b);
        if (ok) moves.push([a, b]);
      }
    }
    return moves.length ? moves[rand(moves.length)] : null;
  }
  function hasMatch(g) {
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (matchAt(g, r, c)) return true;
    return false;
  }
  // 找出所有横/竖连续 3 个及以上
  function findRuns() {
    const runs = [];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N;) {
        let e = c + 1;
        while (e < N && grid[r][e].t === grid[r][c].t) e++;
        if (e - c >= 3) runs.push({ dir: 'h', cells: Array.from({ length: e - c }, (_, i) => ({ r, c: c + i })) });
        c = e;
      }
    }
    for (let c = 0; c < N; c++) {
      for (let r = 0; r < N;) {
        let e = r + 1;
        while (e < N && grid[e][c].t === grid[r][c].t) e++;
        if (e - r >= 3) runs.push({ dir: 'v', cells: Array.from({ length: e - r }, (_, i) => ({ r: r + i, c })) });
        r = e;
      }
    }
    return runs;
  }
  // 共用格子的连线合成一组（L/T 形）
  function groupRuns(runs) {
    const groups = [];
    for (const run of runs) {
      const keys = new Set(run.cells.map(p => p.r * N + p.c));
      const hit = groups.filter(g => g.runs.some(x => x.cells.some(p => keys.has(p.r * N + p.c))));
      const merged = { runs: [run] };
      for (const g of hit) { merged.runs.push(...g.runs); groups.splice(groups.indexOf(g), 1); }
      groups.push(merged);
    }
    return groups;
  }

  // ---------- 开局 / 洗牌 ----------
  function emptyGrid() { return Array.from({ length: N }, () => Array(N).fill(null)); }
  function genTypes() {
    for (let tries = 0; tries < 200; tries++) {
      const g = emptyGrid();
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        let t;
        do {
          t = rand(conf.kinds);
          g[r][c] = { t };
        } while (matchAt(g, r, c));
      }
      if (findMove(g)) return g;
    }
    return null;
  }
  function startLevel(n) {
    level = n;
    store(LEVEL_KEY, level);
    conf = levelConf(level);
    score = 0; moves = conf.moves; ended = false; busy = false; sel = null;
    tilesEl.querySelectorAll('.tile, .float, .beam').forEach(e => e.remove());
    grid = emptyGrid();
    const g = genTypes();
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) makeTile(g[r][c].t, null, r, c, r - N - 1);
    // 开局让所有图案从上方落下
    tilesEl.querySelectorAll('.tile').forEach((el, i) => el.style.setProperty('--ms', 300 + (i % N) * 25 + 'ms'));
    updateHud();
    resetIdle();
  }

  async function shuffle() {
    showToast('没有能消的了，洗牌！');
    await wait(500);
    const tiles = grid.flat();
    for (let tries = 0; tries < 300; tries++) {
      for (let i = tiles.length - 1; i > 0; i--) { const j = rand(i + 1); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; }
      const g = emptyGrid();
      tiles.forEach((t, i) => { g[i / N | 0][i % N] = t; });
      if (!hasMatch(g) && findMove(g)) {
        grid = g;
        tiles.forEach((t, i) => place(t, i / N | 0, i % N, 380));
        await wait(420);
        return;
      }
    }
    // 实在洗不出来就换一盘新的（保留分数和步数）
    const g = genTypes();
    tiles.forEach(t => t.el.remove());
    grid = emptyGrid();
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) makeTile(g[r][c].t, null, r, c, r - N - 1);
    await wait(500);
  }

  // ---------- 交换与消除 ----------
  const adjacent = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;

  async function trySwap(a, b) {
    if (busy || ended || !inside(b.r, b.c)) return;
    busy = true;
    setSel(null);
    clearHint();
    const ta = grid[a.r][a.c], tb = grid[b.r][b.c];
    ta.el.classList.add('swap'); tb.el.classList.add('swap');
    swapIn(grid, a, b);
    place(ta, b.r, b.c, 170); place(tb, a.r, a.c, 170);
    await wait(180);
    if (!findRuns().length) {
      // 换了也消不掉：换回去
      swapIn(grid, a, b);
      place(ta, a.r, a.c); place(tb, b.r, b.c);
      await wait(180);
      ta.el.classList.remove('swap'); tb.el.classList.remove('swap');
      busy = false;
      resetIdle();
      return;
    }
    ta.el.classList.remove('swap'); tb.el.classList.remove('swap');
    moves--;
    updateHud();
    await resolve([a, b]);
    await afterTurn();
  }

  function specialArea(t) {
    const cells = [];
    if (t.sp === 'h') for (let c = 0; c < N; c++) cells.push({ r: t.r, c });
    else if (t.sp === 'v') for (let r = 0; r < N; r++) cells.push({ r, c: t.c });
    else if (t.sp === 'bomb') {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (inside(t.r + dr, t.c + dc)) cells.push({ r: t.r + dr, c: t.c + dc });
      }
    }
    return cells;
  }

  async function resolve(swapped) {
    let cascade = 0;
    for (;;) {
      const runs = findRuns();
      if (!runs.length) break;
      cascade++;
      const clear = new Map();       // key -> tile
      const creations = [];
      for (const g of groupRuns(runs)) {
        const cells = new Map();
        g.runs.forEach(run => run.cells.forEach(p => cells.set(p.r * N + p.c, p)));
        const maxLen = Math.max(...g.runs.map(x => x.cells.length));
        const hasH = g.runs.some(x => x.dir === 'h'), hasV = g.runs.some(x => x.dir === 'v');
        let sp = null;
        if (maxLen >= 5 || (hasH && hasV)) sp = 'bomb';
        else if (maxLen === 4) sp = g.runs[0].dir;   // 横着连 4 个 → 清一行；竖着 → 清一列
        if (sp) {
          let at = cascade === 1 && swapped ? swapped.find(p => cells.has(p.r * N + p.c)) : null;
          if (!at && hasH && hasV) {     // L/T 形：放在交叉点
            const hk = new Set(g.runs.filter(x => x.dir === 'h').flatMap(x => x.cells.map(p => p.r * N + p.c)));
            at = g.runs.filter(x => x.dir === 'v').flatMap(x => x.cells).find(p => hk.has(p.r * N + p.c));
          }
          if (!at) { const longest = g.runs.find(x => x.cells.length === maxLen); at = longest.cells[longest.cells.length >> 1]; }
          creations.push({ r: at.r, c: at.c, t: grid[at.r][at.c].t, sp });
        }
        cells.forEach((p, k) => clear.set(k, grid[p.r][p.c]));
      }
      // 被消掉的特殊块会引爆（可连环引爆）
      const queue = [...clear.values()];
      const fired = new Set();
      while (queue.length) {
        const t = queue.shift();
        if (!t.sp || fired.has(t.id)) continue;
        fired.add(t.id);
        showBlast(t);
        for (const p of specialArea(t)) {
          const k = p.r * N + p.c;
          if (!clear.has(k)) { clear.set(k, grid[p.r][p.c]); queue.push(grid[p.r][p.c]); }
        }
      }
      const gain = clear.size * 10 * cascade + fired.size * 50;
      score += gain;
      let sr = 0, sc = 0;
      clear.forEach(t => { sr += t.r; sc += t.c; t.el.classList.add('gone'); });
      floatText('+' + gain + (cascade > 1 ? ` 连锁×${cascade}` : ''), sr / clear.size, sc / clear.size);
      updateHud();
      await wait(210);
      clear.forEach(t => { t.el.remove(); grid[t.r][t.c] = null; });
      for (const cr of creations) {
        const t = makeTile(cr.t, cr.sp, cr.r, cr.c);
        t.el.classList.add('born');
      }
      await wait(60);
      await gravity();
    }
    return cascade;
  }

  async function gravity() {
    let longest = 0;
    for (let c = 0; c < N; c++) {
      let w = N - 1;
      for (let r = N - 1; r >= 0; r--) {
        const t = grid[r][c];
        if (!t) continue;
        if (w !== r) {
          grid[w][c] = t; grid[r][c] = null;
          const ms = 90 + (w - r) * 45;
          longest = Math.max(longest, ms);
          place(t, w, c, ms);
        }
        w--;
      }
      const missing = w + 1;
      for (let r = w; r >= 0; r--) {
        const ms = 90 + missing * 45;
        longest = Math.max(longest, ms);
        const t = makeTile(rand(conf.kinds), null, r, c, r - missing);
        t.el.style.setProperty('--ms', ms + 'ms');
      }
    }
    await wait(longest + 30);
  }

  async function afterTurn() {
    if (score >= conf.target) {
      ended = true;
      const bonus = moves * 60;
      if (bonus) {
        showToast(`剩余 ${moves} 步 +${bonus}`);
        score += bonus;
        updateHud();
        await wait(900);
      }
      const nb = score > best;
      if (nb) { best = score; store(BEST_KEY, best); }
      store(LEVEL_KEY, level + 1);
      updateHud();
      openDialog(`第 ${level} 关 过关！`, `本关得分 ${score}${nb ? '，刷新最高分 🎉' : ''}。下一关目标更高，加油！`,
        '下一关', () => startLevel(level + 1), '再玩本关', () => startLevel(level));
      busy = false;
      return;
    }
    if (moves <= 0) {
      ended = true;
      if (score > best) { best = score; store(BEST_KEY, best); updateHud(); }
      openDialog('步数用完了', `本关得分 ${score}，离目标 ${conf.target} 还差 ${conf.target - score} 分。`,
        '再试一次', () => startLevel(level), level > 1 ? '回到第 1 关' : null, () => startLevel(1));
      busy = false;
      return;
    }
    if (!findMove()) await shuffle();
    busy = false;
    resetIdle();
  }

  // ---------- 特效 ----------
  function floatText(text, r, c) {
    const el = document.createElement('div');
    el.className = 'float';
    el.textContent = text;
    el.style.left = Math.min(80, Math.max(20, (c + 0.5) * 12.5)) + '%';
    el.style.top = Math.max(14, (r + 0.5) * 12.5) + '%';
    tilesEl.appendChild(el);
    setTimeout(() => el.remove(), 850);
  }
  function showBlast(t) {
    const el = document.createElement('div');
    el.className = 'beam';
    const u = 12.5;
    if (t.sp === 'h') Object.assign(el.style, { left: '0', width: '100%', top: (t.r + 0.3) * u + '%', height: u * 0.4 + '%' });
    else if (t.sp === 'v') Object.assign(el.style, { top: '0', height: '100%', left: (t.c + 0.3) * u + '%', width: u * 0.4 + '%' });
    else Object.assign(el.style, { left: (t.c - 1) * u + '%', top: (t.r - 1) * u + '%', width: u * 3 + '%', height: u * 3 + '%', borderRadius: '24%' });
    tilesEl.appendChild(el);
    setTimeout(() => el.remove(), 320);
  }
  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1300);
  }

  // ---------- 提示 ----------
  function clearHint() { tilesEl.querySelectorAll('.hinted').forEach(e => e.classList.remove('hinted')); }
  function showHint() {
    if (busy || ended) return;
    clearHint();
    const m = findMove();
    if (!m) return;
    m.forEach(p => { const el = grid[p.r][p.c].el; void el.offsetWidth; el.classList.add('hinted'); });
  }
  function resetIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(showHint, IDLE_HINT_MS);
  }

  // ---------- 界面 ----------
  function updateHud() {
    levelEl.textContent = level;
    movesEl.textContent = moves;
    movesEl.classList.toggle('low', moves <= 3);
    scoreEl.textContent = score;
    targetEl.textContent = conf.target;
    bestEl.textContent = Math.max(best, 0);
    barEl.style.width = Math.min(100, score / conf.target * 100) + '%';
    barEl.classList.toggle('done', score >= conf.target);
    hintBtn.disabled = ended;
  }
  function setSel(p) {
    if (sel && grid[sel.r][sel.c]) grid[sel.r][sel.c].el.classList.remove('sel');
    sel = p;
    if (sel) grid[sel.r][sel.c].el.classList.add('sel');
  }
  function showCursor() {
    cursorEl.hidden = !cursorOn;
    cursorEl.style.setProperty('--r', cursor.r);
    cursorEl.style.setProperty('--c', cursor.c);
  }

  function openDialog(title, text, okText, onOk, altText, onAlt) {
    ovTitle.textContent = title;
    ovText.textContent = text;
    ovBtn.textContent = okText;
    ovAlt.hidden = !altText;
    ovAlt.textContent = altText || '';
    dialog = { onOk, onAlt };
    overlay.hidden = false;
    clearTimeout(idleTimer);
  }
  function closeDialog() { dialog = null; overlay.hidden = true; }
  ovBtn.addEventListener('click', () => { const d = dialog; closeDialog(); if (d && d.onOk) d.onOk(); });
  ovAlt.addEventListener('click', () => { const d = dialog; closeDialog(); if (d && d.onAlt) d.onAlt(); else resetIdle(); });

  function askRestart() {
    if (dialog) return;
    if (busy) return;
    if (ended || moves === conf.moves) { startLevel(level); return; }
    openDialog('重来本关？', '当前这一关的分数和步数会重置。', '重来', () => startLevel(level), '继续玩', null);
  }
  restartBtn.addEventListener('click', () => { restartBtn.blur(); askRestart(); });
  hintBtn.addEventListener('click', () => { hintBtn.blur(); showHint(); resetIdle(); });

  // ---------- 鼠标 / 触屏：点击两次或拖动 ----------
  let drag = null;
  function cellAt(e) {
    const rect = tilesEl.getBoundingClientRect();
    const c = Math.floor((e.clientX - rect.left) / rect.width * N);
    const r = Math.floor((e.clientY - rect.top) / rect.height * N);
    return inside(r, c) ? { r, c, size: rect.width / N } : null;
  }
  boardEl.addEventListener('pointerdown', e => {
    if (dialog || busy || ended) return;
    const p = cellAt(e);
    if (!p) return;
    cursorOn = false; showCursor();
    drag = { r: p.r, c: p.c, x: e.clientX, y: e.clientY, size: p.size };
    try { boardEl.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  boardEl.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < drag.size * 0.35) return;
    const a = { r: drag.r, c: drag.c };
    const b = Math.abs(dx) > Math.abs(dy) ? { r: a.r, c: a.c + Math.sign(dx) } : { r: a.r + Math.sign(dy), c: a.c };
    drag = null;
    trySwap(a, b);
  });
  boardEl.addEventListener('pointerup', () => {
    if (!drag) return;
    const p = { r: drag.r, c: drag.c };
    drag = null;
    tap(p);
  });
  boardEl.addEventListener('pointercancel', () => { drag = null; });

  function tap(p) {
    if (busy || ended) return;
    resetIdle();
    if (!sel) setSel(p);
    else if (sel.r === p.r && sel.c === p.c) setSel(null);
    else if (adjacent(sel, p)) trySwap(sel, p);
    else setSel(p);
  }

  // ---------- 键盘 ----------
  const DIRS = {
    ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
    w: [-1, 0], s: [1, 0], a: [0, -1], d: [0, 1],
  };
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (dialog) {
      if (key === 'Enter' || key === ' ') { e.preventDefault(); ovBtn.click(); }
      else if (key === 'Escape') { e.preventDefault(); ovAlt.hidden ? closeDialog() : ovAlt.click(); }
      return;
    }
    if (DIRS[key]) {
      e.preventDefault();
      const [dr, dc] = DIRS[key];
      if (!cursorOn) { cursorOn = true; if (sel) cursor = { r: sel.r, c: sel.c }; showCursor(); return; }
      if (sel && sel.r === cursor.r && sel.c === cursor.c) {
        const b = { r: sel.r + dr, c: sel.c + dc };
        if (inside(b.r, b.c)) { cursor = b; showCursor(); trySwap(sel, b); }
        return;
      }
      cursor = { r: Math.min(N - 1, Math.max(0, cursor.r + dr)), c: Math.min(N - 1, Math.max(0, cursor.c + dc)) };
      showCursor();
      resetIdle();
    } else if (key === ' ' || key === 'Enter') {
      e.preventDefault();
      if (!cursorOn) { cursorOn = true; showCursor(); return; }
      tap({ r: cursor.r, c: cursor.c });
    } else if (key === 'h') {
      showHint(); resetIdle();
    } else if (key === 'r') {
      askRestart();
    } else if (key === 'Escape') {
      setSel(null);
    }
  });

  startLevel(level);
})();
