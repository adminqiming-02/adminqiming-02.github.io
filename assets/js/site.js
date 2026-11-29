/* ============================================================
   溯落 · 全站脚本
   1) 主题切换（localStorage） 2) 导航高亮 3) 代码复制 + 极简高亮
   4) 搜索框回车 5) 返回顶部 6) Steam302 / 影视页用到的公共函数
   ============================================================ */
(function () {
  'use strict';

  /* ---------- 1. 主题 ---------- */
  var THEME_KEY = 'suluo-theme';
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
    var b = document.querySelector('.theme-btn');
    if (b) b.textContent = t === 'light' ? '🌙' : '☀️';
  }
  (function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) {}
    // 站点主色调是暗色：首次进来先给暗色，用户手动切过就听用户的
    applyTheme(saved || 'dark');
  })();

  /* ---------- 2. 导航高亮 ---------- */
  function markNav() {
    var path = location.pathname.replace(/index\.html$/, '');
    document.querySelectorAll('.nav-links a').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      if (!href || href.charAt(0) === '#' || /^https?:/.test(href)) return;
      var norm = href.replace(/index\.html$/, '');
      if (norm === '/' || norm === '') return;
      if (path.indexOf(norm) === 0) a.classList.add('active');
    });
  }

  /* ---------- 3. 极简代码高亮（单遍扫描，避免 URL 里的 // 被当成注释） ---------- */
  var KW = ('def class return if elif else for while in not and or import from as with try except finally ' +
    'raise pass lambda yield global nonlocal del assert break continue None True False self print ' +
    'const let var function new this typeof async await export default require ' +
    'echo cd ls sudo pip npm git curl server location proxy_pass proxy_set_header listen').split(' ');

  function escapeHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function tok(cls, text) {
    return '<span class="' + cls + '">' + escapeHtml(text) + '</span>';
  }

  function highlight(code) {
    var out = '';
    var n = code.length;
    var i = 0;

    while (i < n) {
      var ch = code.charAt(i);

      // 行注释：# 与 //
      if (ch === '#') {
        var e1 = code.indexOf('\n', i);
        if (e1 < 0) e1 = n;
        out += tok('tok-com', code.slice(i, e1));
        i = e1;
        continue;
      }
      if (ch === '/' && code.charAt(i + 1) === '/') {
        var e2 = code.indexOf('\n', i);
        if (e2 < 0) e2 = n;
        out += tok('tok-com', code.slice(i, e2));
        i = e2;
        continue;
      }
      // 块注释 /* ... */
      if (ch === '/' && code.charAt(i + 1) === '*') {
        var e3 = code.indexOf('*/', i + 2);
        e3 = e3 < 0 ? n : e3 + 2;
        out += tok('tok-com', code.slice(i, e3));
        i = e3;
        continue;
      }
      // 字符串
      if (ch === '"' || ch === "'" || ch === '`') {
        var q = ch, j = i + 1;
        while (j < n) {
          var c = code.charAt(j);
          if (c === '\\') { j += 2; continue; }
          if (c === q) { j++; break; }
          if (c === '\n' && q !== '`') break;
          j++;
        }
        out += tok('tok-str', code.slice(i, j));
        i = j;
        continue;
      }
      // 数字
      if (ch >= '0' && ch <= '9') {
        var m = /^[0-9]+(\.[0-9]+)?/.exec(code.slice(i));
        out += tok('tok-num', m[0]);
        i += m[0].length;
        continue;
      }
      // 标识符 / 关键字
      if (/[A-Za-z_$]/.test(ch)) {
        var mm = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(code.slice(i));
        var word = mm[0];
        out += KW.indexOf(word) >= 0 ? tok('tok-kw', word) : escapeHtml(word);
        i += word.length;
        continue;
      }
      // 其他字符
      out += escapeHtml(ch);
      i++;
    }
    return out;
  }
  function enhancePre() {
    document.querySelectorAll('pre').forEach(function (pre) {
      var codeEl = pre.querySelector('code');
      if (!codeEl || pre.dataset.enhanced) return;
      pre.dataset.enhanced = '1';
      if (pre.dataset.noHighlight === undefined) {
        codeEl.innerHTML = highlight(codeEl.textContent);
      }
      var btn = document.createElement('button');
      btn.className = 'copy-btn';
      btn.type = 'button';
      btn.textContent = '复制';
      btn.addEventListener('click', function () {
        var text = codeEl.textContent;
        var done = function () { btn.textContent = '已复制'; setTimeout(function () { btn.textContent = '复制'; }, 1400); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, fallback);
        } else { fallback(); }
        function fallback() {
          var ta = document.createElement('textarea');
          ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); done(); } catch (e) { btn.textContent = '复制失败'; }
          document.body.removeChild(ta);
        }
      });
      pre.appendChild(btn);
    });
  }

  /* ---------- 4. 全站搜索框（回车跳转影视页） ---------- */
  function bindQuickSearch() {
    document.querySelectorAll('[data-quick-search]').forEach(function (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && input.value.trim()) {
          location.href = (input.dataset.base || '/movie/') + '?q=' + encodeURIComponent(input.value.trim());
        }
      });
    });
  }

  /* ---------- 5. 返回顶部 ---------- */
  function backTop() {
    var b = document.createElement('button');
    b.className = 'btn btn-sm';
    b.textContent = '↑';
    b.title = '回到顶部';
    b.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:99;width:40px;height:40px;padding:0;border-radius:12px;opacity:0;pointer-events:none;transition:opacity .2s';
    document.body.appendChild(b);
    window.addEventListener('scroll', function () {
      var on = window.scrollY > 480;
      b.style.opacity = on ? '1' : '0';
      b.style.pointerEvents = on ? 'auto' : 'none';
    }, { passive: true });
    b.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  }

  /* ---------- 6. 公共小工具 ---------- */
  window.Suluo = {
    toast: function (msg) {
      var d = document.createElement('div');
      d.textContent = msg;
      d.style.cssText = 'position:fixed;left:50%;bottom:34px;transform:translateX(-50%);background:#151925;' +
        'color:#e8ecf4;border:1px solid #232a3b;padding:.55rem 1rem;border-radius:10px;font-size:.86rem;' +
        'z-index:999;box-shadow:0 12px 30px -12px rgba(0,0,0,.8);opacity:0;transition:opacity .2s';
      document.body.appendChild(d);
      requestAnimationFrame(function () { d.style.opacity = '1'; });
      setTimeout(function () {
        d.style.opacity = '0';
        setTimeout(function () { d.remove(); }, 250);
      }, 1800);
    },
    copy: function (text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { window.Suluo.toast('已复制'); });
      } else {
        var ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); ta.remove(); window.Suluo.toast('已复制');
      }
    },
    qs: function (k) {
      return new URLSearchParams(location.search).get(k) || '';
    }
  };

  document.addEventListener('DOMContentLoaded', function () {
    markNav();
    enhancePre();
    bindQuickSearch();
    backTop();
    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('.theme-btn');
      if (t) {
        var now = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        applyTheme(now);
      }
    });
  });
})();
