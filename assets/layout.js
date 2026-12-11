/* 手机 / 电脑 布局切换（全站共用）
 * - 在 <head> 里尽早加载，避免页面先按手机布局闪一下。
 * - 选择存在 localStorage 'gaf-layout'：auto（默认，按屏幕宽度和鼠标判断）/ mobile / desktop。
 * - 结果写到 <html> 的 class：layout-mobile 或 layout-desktop，各页面 CSS 用它来切换样式。
 * - 切换后派发 resize 事件和 'layoutchange' 事件，游戏据此重新计算尺寸。
 */
(function () {
  var KEY = 'gaf-layout';
  var root = document.documentElement;
  var autoMq = window.matchMedia('(min-width: 900px) and (pointer: fine)');

  function getPref() {
    try {
      var v = localStorage.getItem(KEY);
      if (v === 'mobile' || v === 'desktop') return v;
    } catch (e) {}
    return 'auto';
  }
  function resolve(pref) {
    return pref === 'auto' ? (autoMq.matches ? 'desktop' : 'mobile') : pref;
  }
  function isDesktop() { return root.classList.contains('layout-desktop'); }

  function apply(notify) {
    var pref = getPref(), mode = resolve(pref);
    var changed = !root.classList.contains('layout-' + mode);
    root.classList.toggle('layout-desktop', mode === 'desktop');
    root.classList.toggle('layout-mobile', mode === 'mobile');
    root.setAttribute('data-layout-pref', pref);
    if (document.body) placeSwitch();
    syncButtons();
    if (notify && changed) {
      window.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new CustomEvent('layoutchange', { detail: { mode: mode, pref: pref } }));
    }
  }

  // ---------- 切换按钮 ----------
  var sw = null;
  var OPTIONS = [['auto', '自动'], ['mobile', '📱 手机'], ['desktop', '🖥 电脑']];

  function build() {
    sw = document.createElement('div');
    sw.className = 'layout-switch';
    sw.setAttribute('role', 'group');
    sw.setAttribute('aria-label', '布局模式');
    var label = document.createElement('span');
    label.className = 'ls-label';
    label.textContent = '布局';
    sw.appendChild(label);
    OPTIONS.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.layout = o[0];
      b.textContent = o[1];
      b.title = o[0] === 'auto' ? '按屏幕大小自动选择' : (o[0] === 'mobile' ? '手机布局（竖向、触屏按键）' : '电脑布局（横向、大棋盘、键盘提示）');
      b.addEventListener('click', function () {
        try {
          if (o[0] === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, o[0]);
        } catch (e) {}
        b.blur(); // 避免空格 / 回车再次触发按钮，影响游戏按键
        apply(true);
      });
      sw.appendChild(b);
    });
  }
  function syncButtons() {
    if (!sw) return;
    var pref = getPref();
    sw.querySelectorAll('button').forEach(function (b) {
      var on = b.dataset.layout === pref;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  // 电脑布局放在顶栏里；手机布局放在页面最下方，不挤占顶栏
  function placeSwitch() {
    if (!sw) build();
    var main = document.querySelector('main');
    if (!main) return;
    var top = main.querySelector('.topbar, header');
    var target = isDesktop() && top ? top : main;
    if (sw.parentNode !== target) target.appendChild(sw);
  }

  apply(false);
  document.addEventListener('DOMContentLoaded', function () { apply(false); });
  var onAuto = function () { if (getPref() === 'auto') apply(true); };
  if (autoMq.addEventListener) autoMq.addEventListener('change', onAuto); else autoMq.addListener(onAuto);
  // 其它标签页里改了设置，这里同步
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(true); });
})();
