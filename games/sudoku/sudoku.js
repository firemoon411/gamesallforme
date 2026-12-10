(() => {
  'use strict';

  // ---------- 配置 ----------
  const DIFFICULTIES = {
    easy:   { name: '简单', clues: 40 },
    medium: { name: '中等', clues: 32 },
    hard:   { name: '困难', clues: 27 },
    expert: { name: '专家', clues: 23 },
  };
  const MAX_HINTS = 3;
  const SAVE_KEY = 'gamesallforme.sudoku.save';
  const BEST_KEY = 'gamesallforme.sudoku.best';

  // ---------- 数独生成 / 求解 ----------
  const ROW = (i) => Math.floor(i / 9);
  const COL = (i) => i % 9;
  const BOX = (i) => Math.floor(ROW(i) / 3) * 3 + Math.floor(COL(i) / 3);

  const PEERS = Array.from({ length: 81 }, (_, i) => {
    const set = new Set();
    for (let j = 0; j < 81; j++) {
      if (j !== i && (ROW(j) === ROW(i) || COL(j) === COL(i) || BOX(j) === BOX(i))) set.add(j);
    }
    return [...set];
  });

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function candidatesMask(grid, i) {
    let used = 0;
    for (const p of PEERS[i]) if (grid[p]) used |= 1 << grid[p];
    return ~used & 0x3fe; // 位 1..9
  }

  // 统计解的个数（最多到 limit）；randomize=true 时用于生成完整盘面
  function solve(grid, limit, randomize) {
    let count = 0;
    let solution = null;
    function rec() {
      let best = -1, bestMask = 0, bestCount = 10;
      for (let i = 0; i < 81; i++) {
        if (grid[i]) continue;
        const m = candidatesMask(grid, i);
        let c = 0;
        for (let v = 1; v <= 9; v++) if (m & (1 << v)) c++;
        if (c < bestCount) { best = i; bestMask = m; bestCount = c; if (c <= 1) break; }
      }
      if (best === -1) {
        count++;
        if (!solution) solution = grid.slice();
        return count >= limit;
      }
      if (bestCount === 0) return false;
      const vals = [];
      for (let v = 1; v <= 9; v++) if (bestMask & (1 << v)) vals.push(v);
      if (randomize) shuffle(vals);
      for (const v of vals) {
        grid[best] = v;
        if (rec()) { grid[best] = 0; return true; }
      }
      grid[best] = 0;
      return false;
    }
    rec();
    return { count, solution };
  }

  function generate(difficulty) {
    const target = DIFFICULTIES[difficulty].clues;
    const empty = new Array(81).fill(0);
    const solution = solve(empty, 1, true).solution;
    const puzzle = solution.slice();
    let clues = 81;
    for (const i of shuffle([...Array(81).keys()])) {
      if (clues <= target) break;
      const backup = puzzle[i];
      puzzle[i] = 0;
      if (solve(puzzle.slice(), 2, false).count !== 1) puzzle[i] = backup;
      else clues--;
    }
    return { puzzle, solution };
  }

  // ---------- 状态 ----------
  let state = null;   // { difficulty, puzzle, solution, values, notes, hintsLeft, elapsed, mistakes, done }
  let selected = -1;
  let noteMode = false;
  let paused = false;
  let history = [];
  let timerId = null;
  let lastTick = 0;

  // ---------- DOM ----------
  const $ = (s) => document.querySelector(s);
  const boardEl = $('#board');
  const padEl = $('#pad');
  const timerEl = $('#timer');
  const hintBtn = $('#hint');
  const hintCountEl = $('#hint-count');
  const noteBtn = $('#notes');
  const pauseBtn = $('#pause');
  const mistakesEl = $('#mistakes');
  const diffSel = $('#difficulty');
  const overlay = $('#overlay');
  const overlayTitle = $('#overlay-title');
  const overlayText = $('#overlay-text');
  const overlayBtn = $('#overlay-btn');
  const cancelBtn = $('#overlay-cancel');
  const bestEl = $('#best');

  const cells = [];
  for (let i = 0; i < 81; i++) {
    const c = document.createElement('button');
    c.className = 'cell';
    c.type = 'button';
    c.dataset.i = i;
    if (COL(i) % 3 === 2 && COL(i) !== 8) c.classList.add('br');
    if (ROW(i) % 3 === 2 && ROW(i) !== 8) c.classList.add('bb');
    c.addEventListener('click', () => select(i));
    boardEl.appendChild(c);
    cells.push(c);
  }

  for (let v = 1; v <= 9; v++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pad-num';
    b.dataset.v = v;
    b.innerHTML = `<span class="num">${v}</span><span class="left"></span>`;
    b.addEventListener('click', () => input(v));
    padEl.appendChild(b);
  }

  // ---------- 游戏流程 ----------
  function newGame(difficulty) {
    const { puzzle, solution } = generate(difficulty);
    state = {
      difficulty,
      puzzle,
      solution,
      values: puzzle.slice(),
      notes: new Array(81).fill(0),
      hintsLeft: MAX_HINTS,
      hinted: [],
      elapsed: 0,
      mistakes: 0,
      done: false,
    };
    history = [];
    selected = -1;
    paused = false;
    hideOverlay();
    startTimer();
    render();
    save();
  }

  function select(i) {
    if (paused || !state) return;
    selected = i;
    render();
  }

  function pushHistory() {
    history.push({ values: state.values.slice(), notes: state.notes.slice() });
    if (history.length > 200) history.shift();
  }

  function input(v) {
    if (!canEdit()) return;
    const i = selected;
    if (noteMode) {
      if (state.values[i]) return;
      pushHistory();
      state.notes[i] ^= 1 << v;
    } else {
      if (state.values[i] === v) return;
      pushHistory();
      state.values[i] = v;
      state.notes[i] = 0;
      if (v !== state.solution[i]) {
        state.mistakes++;
      } else {
        clearPeerNotes(i, v);
      }
      checkWin();
    }
    render();
    save();
  }

  function clearPeerNotes(i, v) {
    for (const p of PEERS[i]) state.notes[p] &= ~(1 << v);
  }

  function erase() {
    if (!canEdit()) return;
    const i = selected;
    if (!state.values[i] && !state.notes[i]) return;
    pushHistory();
    state.values[i] = 0;
    state.notes[i] = 0;
    render();
    save();
  }

  function undo() {
    if (!state || state.done || paused || !history.length) return;
    const h = history.pop();
    // 提示填的格子不回退
    for (const i of state.hinted) h.values[i] = state.solution[i];
    state.values = h.values;
    state.notes = h.notes;
    render();
    save();
  }

  function canEdit() {
    return state && overlay.hidden && !state.done && !paused && selected >= 0 &&
      !state.puzzle[selected] && !state.hinted.includes(selected);
  }

  function hint() {
    if (!state || state.done || paused || state.hintsLeft <= 0) return;
    let i = selected;
    const needs = (k) => !state.puzzle[k] && state.values[k] !== state.solution[k];
    if (i < 0 || !needs(i)) {
      const pool = [];
      for (let k = 0; k < 81; k++) if (needs(k)) pool.push(k);
      if (!pool.length) return;
      // 优先提示候选最少的格子
      pool.sort((a, b) => popcount(candidatesMask(maskedGrid(), a)) - popcount(candidatesMask(maskedGrid(), b)));
      i = pool[0];
    }
    pushHistory();
    state.values[i] = state.solution[i];
    state.notes[i] = 0;
    state.hinted.push(i);
    clearPeerNotes(i, state.solution[i]);
    state.hintsLeft--;
    selected = i;
    cells[i].classList.remove('flash');
    void cells[i].offsetWidth;
    cells[i].classList.add('flash');
    checkWin();
    render();
    save();
  }

  function maskedGrid() {
    return state.values.map((v, k) => (v === state.solution[k] ? v : 0));
  }

  function popcount(m) { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; }

  function checkWin() {
    for (let i = 0; i < 81; i++) if (state.values[i] !== state.solution[i]) return;
    state.done = true;
    stopTimer();
    const best = loadBest();
    const prev = best[state.difficulty];
    const isRecord = !prev || state.elapsed < prev;
    if (isRecord) { best[state.difficulty] = state.elapsed; localStorage.setItem(BEST_KEY, JSON.stringify(best)); }
    const used = MAX_HINTS - state.hintsLeft;
    showOverlay('🎉 完成！',
      `难度：${DIFFICULTIES[state.difficulty].name}　用时：${fmt(state.elapsed)}<br>` +
      `错误 ${state.mistakes} 次，使用提示 ${used} 次` +
      (isRecord ? '<br><strong>新纪录！</strong>' : `<br>最佳纪录：${fmt(prev)}`),
      '再来一局');
  }

  // ---------- 计时 ----------
  function startTimer() {
    stopTimer();
    lastTick = Date.now();
    timerId = setInterval(tick, 250);
    renderTimer();
  }
  function stopTimer() {
    if (timerId) { tick(); clearInterval(timerId); timerId = null; }
  }
  function tick() {
    const now = Date.now();
    if (state && !state.done && !paused) state.elapsed += (now - lastTick) / 1000;
    lastTick = now;
    renderTimer();
  }
  function fmt(sec) {
    sec = Math.floor(sec);
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }
  function renderTimer() { if (state) timerEl.textContent = fmt(state.elapsed); }

  function togglePause(force) {
    if (!state || state.done) return;
    paused = typeof force === 'boolean' ? force : !paused;
    tick();
    if (paused) showOverlay('已暂停', `用时 ${fmt(state.elapsed)}`, '继续');
    else hideOverlay();
    pauseBtn.textContent = paused ? '▶ 继续' : '⏸ 暂停';
    boardEl.classList.toggle('hidden', paused);
    save();
  }

  // ---------- 弹层 ----------
  let overlayOk = null;
  let overlayCancel = null;
  function showOverlay(title, text, btn, onOk, cancelText, onCancel) {
    overlayTitle.textContent = title;
    overlayText.innerHTML = text;
    overlayBtn.textContent = btn;
    overlayOk = onOk || null;
    overlayCancel = onCancel || null;
    cancelBtn.hidden = !cancelText;
    cancelBtn.textContent = cancelText || '';
    overlay.hidden = false;
  }
  function hideOverlay() { overlay.hidden = true; overlayOk = overlayCancel = null; }
  overlayBtn.addEventListener('click', () => {
    const ok = overlayOk;
    if (ok) { hideOverlay(); ok(); }
    else if (paused) togglePause(false);
    else if (state && state.done) newGame(diffSel.value);
    else hideOverlay();
  });
  cancelBtn.addEventListener('click', () => {
    const c = overlayCancel;
    hideOverlay();
    if (c) c();
  });

  // 有进行中的对局时，先在页面内确认
  function confirmNewGame(message, onYes, onNo) {
    const inProgress = state && !state.done && state.values.some((v, i) => v && !state.puzzle[i]);
    if (!inProgress) { onYes(); return; }
    if (paused) togglePause(false);
    showOverlay('开始新游戏？', message, '确定', onYes, '取消', onNo);
  }

  // ---------- 渲染 ----------
  function render() {
    if (!state) return;
    const selVal = selected >= 0 ? state.values[selected] : 0;
    const counts = new Array(10).fill(0);
    for (let i = 0; i < 81; i++) if (state.values[i] && state.values[i] === state.solution[i]) counts[state.values[i]]++;

    for (let i = 0; i < 81; i++) {
      const c = cells[i];
      const v = state.values[i];
      const given = !!state.puzzle[i];
      c.classList.toggle('given', given);
      c.classList.toggle('hinted', state.hinted.includes(i));
      c.classList.toggle('wrong', !!v && !given && v !== state.solution[i]);
      c.classList.toggle('selected', i === selected);
      c.classList.toggle('peer', selected >= 0 && i !== selected && PEERS[selected].includes(i));
      c.classList.toggle('same', !!selVal && v === selVal && i !== selected);
      if (v) {
        c.textContent = v;
      } else if (state.notes[i]) {
        let html = '<div class="notes">';
        for (let n = 1; n <= 9; n++) {
          const on = state.notes[i] & (1 << n);
          html += `<span class="${on && n === selVal ? 'hl' : ''}">${on ? n : ''}</span>`;
        }
        c.innerHTML = html + '</div>';
      } else {
        c.textContent = '';
      }
      c.setAttribute('aria-label', `第${ROW(i) + 1}行第${COL(i) + 1}列${v ? '，' + v : '，空'}`);
    }

    padEl.querySelectorAll('.pad-num').forEach((b) => {
      const v = +b.dataset.v;
      const left = 9 - counts[v];
      b.querySelector('.left').textContent = left > 0 ? left : '';
      b.classList.toggle('complete', left <= 0);
    });

    hintCountEl.textContent = state.hintsLeft;
    hintBtn.disabled = state.hintsLeft <= 0 || state.done;
    noteBtn.classList.toggle('active', noteMode);
    noteBtn.setAttribute('aria-pressed', noteMode);
    mistakesEl.textContent = state.mistakes;
    diffSel.value = state.difficulty;
    const best = loadBest()[state.difficulty];
    bestEl.textContent = best ? fmt(best) : '--:--';
    renderTimer();
  }

  // ---------- 存档 ----------
  function save() {
    if (!state) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* 忽略 */ }
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && s.puzzle && s.puzzle.length === 81 && !s.done) return s;
    } catch (e) { /* 忽略 */ }
    return null;
  }
  function loadBest() {
    try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (e) { return {}; }
  }

  // ---------- 事件 ----------
  $('#new-game').addEventListener('click', () => {
    confirmNewGame('当前对局还没完成，确定开始新的一局吗？', () => newGame(diffSel.value));
  });
  diffSel.addEventListener('change', () => {
    confirmNewGame(`切换到「${DIFFICULTIES[diffSel.value].name}」将开始新的一局，确定吗？`,
      () => newGame(diffSel.value),
      () => { diffSel.value = state.difficulty; });
  });
  hintBtn.addEventListener('click', hint);
  noteBtn.addEventListener('click', () => { noteMode = !noteMode; render(); });
  $('#erase').addEventListener('click', erase);
  $('#undo').addEventListener('click', undo);
  pauseBtn.addEventListener('click', () => togglePause());

  document.addEventListener('keydown', (e) => {
    if (!overlay.hidden && !paused) return;
    if (e.target.tagName === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (/^[1-9]$/.test(k)) { input(+k); e.preventDefault(); return; }
    if (k === 'Backspace' || k === 'Delete' || k === '0') { erase(); e.preventDefault(); return; }
    if (k === 'n' || k === 'N') { noteMode = !noteMode; render(); return; }
    if (k === 'h' || k === 'H') { hint(); return; }
    if (k === 'z' || k === 'Z' || k === 'u' || k === 'U') { undo(); return; }
    if (k === ' ' ) { togglePause(); e.preventDefault(); return; }
    const moves = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
    if (k in moves && !paused) {
      e.preventDefault();
      if (selected < 0) { select(0); return; }
      let r = ROW(selected), c = COL(selected);
      if (k === 'ArrowUp') r = (r + 8) % 9;
      if (k === 'ArrowDown') r = (r + 1) % 9;
      if (k === 'ArrowLeft') c = (c + 8) % 9;
      if (k === 'ArrowRight') c = (c + 1) % 9;
      select(r * 9 + c);
      cells[selected].focus();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state && !state.done && !paused) togglePause(true);
  });

  // ---------- 启动 ----------
  const saved = load();
  if (saved) {
    state = saved;
    if (!state.hinted) state.hinted = [];
    paused = false;
    startTimer();
    render();
  } else {
    newGame('easy');
  }

  // 供测试使用
  window.__sudoku = { generate, solve, get state() { return state; } };
})();
