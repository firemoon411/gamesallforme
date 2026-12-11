/* 可安装应用（PWA）支持，全站每个页面都引入。
 * - 注册根目录的 sw.js（离线缓存）。路径从本脚本自己的地址推算，所以在任何子目录、
 *   GitHub Pages 的 /gamesallforme/ 子路径下都正确。
 * - 页面里如果有 #install-btn（首页），就处理“安装到桌面”：
 *   安卓/电脑 Chrome、Edge：用浏览器的安装弹窗（beforeinstallprompt）；
 *   iPhone/iPad：显示页面内的步骤说明（分享 → 添加到主屏幕）。
 *   已经是从桌面图标打开（standalone）时不显示按钮。
 */
(function () {
  var me = document.currentScript;
  var root = new URL('../', me ? me.src : location.href);

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(new URL('sw.js', root).href, { scope: root.pathname }).catch(function () {});
    });
  }

  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  var ua = navigator.userAgent;
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var deferred = null;

  function btn() { return document.getElementById('install-btn'); }
  function show(on) { var b = btn(); if (b) b.hidden = !on; }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    show(true);
  });
  window.addEventListener('appinstalled', function () { deferred = null; show(false); closeTip(); });

  // ---------- iOS 页面内提示 ----------
  var tip = null;
  function closeTip() { if (tip) { tip.remove(); tip = null; } }
  function openTip() {
    closeTip();
    tip = document.createElement('div');
    tip.className = 'install-tip';
    tip.setAttribute('role', 'dialog');
    tip.setAttribute('aria-label', '添加到主屏幕');
    var safari = !/CriOS|FxiOS|EdgiOS|MicroMessenger|QQ\//.test(ua);
    tip.innerHTML =
      '<div class="it-box">' +
        '<strong>添加到主屏幕</strong>' +
        (safari ? '' : '<p class="it-warn">建议先在 Safari 里打开本页再操作。</p>') +
        '<ol>' +
          '<li>点浏览器的 <b>分享</b> 按钮 <svg class="it-share" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M8 11H6v10h12V11h-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>（Safari 在屏幕底部或地址栏旁）</li>' +
          '<li>往下翻，点 <b>添加到主屏幕</b></li>' +
          '<li>点右上角 <b>添加</b>，桌面上就会出现图标</li>' +
        '</ol>' +
        '<button type="button" class="it-close">知道了</button>' +
      '</div>';
    tip.addEventListener('click', function (e) {
      if (e.target === tip || e.target.classList.contains('it-close')) closeTip();
    });
    document.body.appendChild(tip);
  }

  // 微信、QQ 内置浏览器不能安装，提示用浏览器打开
  var inApp = /MicroMessenger|QQ\//.test(ua);

  document.addEventListener('DOMContentLoaded', function () {
    var b = btn();
    if (!b || standalone) return;
    if (isIOS || inApp) show(true);
    b.addEventListener('click', function () {
      if (deferred) {
        deferred.prompt();
        deferred.userChoice.then(function (r) {
          if (r && r.outcome === 'accepted') show(false);
          deferred = null;
        });
      } else if (inApp && !isIOS) {
        openTip();
        tip.querySelector('ol').innerHTML = '<li>点右上角 <b>···</b>，选 <b>在浏览器打开</b></li><li>在浏览器里再点一次“安装到桌面”</li>';
        tip.querySelector('.it-warn') && tip.querySelector('.it-warn').remove();
        tip.querySelector('strong').textContent = '请用浏览器打开';
      } else {
        openTip();
      }
    });
  });
})();
