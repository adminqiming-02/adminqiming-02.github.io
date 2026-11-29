/* ============================================================
   溯落 · 影视聚合检索
   两种模式：① 多引擎一键多开 ② 调自建 Python 解析后端
   ============================================================ */
(function () {
  'use strict';

  /* ---------- 引擎表：分组 → 条目 ---------- */
  var GROUPS = [
    {
      name: '综合搜索（百度优先）',
      engines: [
        { id: 'baidu',   name: '百度',      icon: '🐾', def: true,
          url: 'https://www.baidu.com/s?wd={q}', note: '影视聚合最全' },
        { id: 'sogou',   name: '搜狗',      icon: '🔎', def: true,
          url: 'https://www.sogou.com/web?query={q}', note: '微信/知乎内容多' },
        { id: 'so360',   name: '360搜索',   icon: '🟢', def: true,
          url: 'https://www.so.com/s?q={q}', note: '老资源站收录好' },
        { id: 'bing',    name: 'Bing',      icon: '🅱️', def: true,
          url: 'https://www.bing.com/search?q={q}', note: '少广告' },
        { id: 'google',  name: 'Google',    icon: '🌐', def: false,
          url: 'https://www.google.com/search?q={q}', note: '需网络条件' }
      ]
    },
    {
      name: '影视站',
      engines: [
        { id: 'cupfox',  name: '茶杯狐',    icon: '🦊', def: true,
          url: 'https://www.cupfox.com/search?key={q}', note: '在线资源聚合' },
        { id: 'iqiyi',   name: '爱奇艺',    icon: '🟩', def: false,
          url: 'https://so.iqiyi.com/so/q_{q}', note: '正版片源' },
        { id: 'vqq',     name: '腾讯视频',  icon: '🟦', def: false,
          url: 'https://v.qq.com/x/search/?q={q}', note: '正版片源' },
        { id: 'youku',   name: '优酷',      icon: '🟧', def: false,
          url: 'https://so.youku.com/search_video/q_{q}', note: '正版片源' },
        { id: 'bilibili',name: '哔哩哔哩',  icon: '📺', def: true,
          url: 'https://search.bilibili.com/all?keyword={q}', note: '解说/二创' },
        { id: 'youtube', name: 'YouTube',   icon: '▶️', def: false,
          url: 'https://www.youtube.com/results?search_query={q}', note: '需网络条件' }
      ]
    },
    {
      name: '磁力 / BT',
      engines: [
        { id: 'btdig',   name: 'BTDig',     icon: '🧲', def: true,
          url: 'https://btdig.com/search?q={q}', note: '老牌 DHT 索引' },
        { id: 'nyaa',    name: 'Nyaa',      icon: '🐈', def: true,
          url: 'https://nyaa.si/?f=0&c=0_0&q={q}', note: '番剧/日影强' },
        { id: 'bt4g',    name: 'BT4G',      icon: '📦', def: true,
          url: 'https://bt4gprx.com/search?q={q}', note: '中文资源多' },
        { id: 'cilimao', name: '磁力猫',    icon: '🐱', def: false,
          url: 'https://www.cilimao.cc/search?word={q}', note: '域名常换' },
        { id: 'pansou',  name: '网盘搜索',  icon: '☁️', def: false,
          url: 'https://alipansou.com/search?k={q}', note: '阿里/夸克盘' }
      ]
    },
    {
      name: '评分 / 资料',
      engines: [
        { id: 'douban',  name: '豆瓣',      icon: '🟩', def: true,
          url: 'https://search.douban.com/movie/subject_search?search_text={q}', note: '评分与短评' },
        { id: 'tmdb',    name: 'TMDB',      icon: '🎞️', def: false,
          url: 'https://www.themoviedb.org/search?query={q}', note: '海报/元数据' },
        { id: 'imdb',    name: 'IMDb',      icon: '🎬', def: false,
          url: 'https://www.imdb.com/find/?q={q}', note: '英文资料' }
      ]
    }
  ];

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var selected = {};

  /* ---------- 渲染引擎勾选 ---------- */
  function renderEngines() {
    var grid = $('#engine-grid');
    if (!grid) return;
    var html = '';
    GROUPS.forEach(function (g) {
      html += '<div style="grid-column:1/-1;font-size:.8rem;letter-spacing:.1em;color:var(--fg-faint);' +
              'font-family:var(--mono);margin:.6rem 0 -.1rem">' + g.name + '</div>';
      g.engines.forEach(function (e) {
        selected[e.id] = !!e.def;
        html += '<label class="engine' + (e.def ? ' on' : '') + '" data-id="' + e.id + '">' +
                '<input type="checkbox"' + (e.def ? ' checked' : '') + '>' +
                '<span>' + e.icon + '</span>' +
                '<span style="line-height:1.3">' + e.name +
                '<br><small style="color:var(--fg-faint);font-size:.72rem">' + e.note + '</small></span>' +
                '</label>';
      });
    });
    grid.innerHTML = html;

    grid.querySelectorAll('.engine').forEach(function (lab) {
      var cb = lab.querySelector('input');
      lab.addEventListener('click', function (ev) {
        if (ev.target !== cb) { cb.checked = !cb.checked; }
        selected[lab.dataset.id] = cb.checked;
        lab.classList.toggle('on', cb.checked);
        updateCount();
        ev.preventDefault();
      });
    });
    updateCount();
  }

  function updateCount() {
    var n = Object.keys(selected).filter(function (k) { return selected[k]; }).length;
    var el = $('#engine-count');
    if (el) el.textContent = '已选 ' + n + ' 个';
  }

  function engineById(id) {
    for (var i = 0; i < GROUPS.length; i++) {
      for (var j = 0; j < GROUPS[i].engines.length; j++) {
        if (GROUPS[i].engines[j].id === id) return GROUPS[i].engines[j];
      }
    }
    return null;
  }

  /* ---------- 打开 ---------- */
  function buildUrl(engine, keyword) {
    return engine.url.replace('{q}', encodeURIComponent(keyword));
  }

  function currentKeyword() {
    var q = $('#q').value.trim();
    if (!q) { window.Suluo && window.Suluo.toast('先输入片名'); return ''; }
    var tpl = $('#kw-template').value;
    return tpl.replace('{q}', q);
  }

  function openEngines(ids) {
    var kw = currentKeyword();
    if (!kw) return;
    var opened = 0;
    ids.forEach(function (id, i) {
      var e = engineById(id);
      if (!e) return;
      setTimeout(function () {
        window.open(buildUrl(e, kw), '_blank', 'noopener');
      }, i * 120);
      opened++;
    });
    if (opened > 3) window.Suluo && window.Suluo.toast('已打开 ' + opened + ' 个搜索页，若没反应请允许弹窗');
    return opened;
  }

  /* ---------- 本站解析 ---------- */
  var API_KEY = 'suluo-api-base';
  function apiBase() {
    var v = ($('#api-base').value || '').trim().replace(/\/+$/, '');
    try { localStorage.setItem(API_KEY, v); } catch (e) {}
    return v || 'https://api.xn--69wu37b.top';
  }

  function status(text, kind) {
    var el = $('#api-status');
    if (!el) return;
    var cls = kind === 'ok' ? 'badge-ok' : kind === 'warn' ? 'badge-warn' : kind === 'err' ? 'badge-off' : '';
    el.innerHTML = '<span class="badge ' + cls + '">' + text + '</span>';
  }

  function renderResults(list) {
    var box = $('#api-results');
    if (!box) return;
    if (!list || !list.length) {
      box.innerHTML = '<div class="empty">没有解析到结果，换个关键词或换站点试试。</div>';
      return;
    }
    box.innerHTML = list.map(function (r) {
      var desc = r.desc ? '<div class="d">' + esc(r.desc) + '</div>' : '';
      return '<div class="result">' +
        '<h4><span class="src">' + esc(r.source || 'web') + '</span>' +
        '<a href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">' + esc(r.title) + '</a></h4>' +
        '<div class="u">' + esc(r.url) + '</div>' + desc +
        '</div>';
    }).join('');
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function callApi(testOnly) {
    var base = apiBase();
    if (!base) { window.Suluo && window.Suluo.toast('请先填后端地址'); return; }
    var kw = currentKeyword();
    if (!kw && !testOnly) return;
    status('请求中…', 'warn');

    var url = base + '/api/search?q=' + encodeURIComponent(kw || 'test') +
              '&site=' + encodeURIComponent($('#api-site').value);
    var t0 = Date.now();

    fetch(url, { method: 'GET', headers: { 'Accept': 'application/json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var ms = Date.now() - t0;
        if (testOnly) {
          status('连接正常 · ' + ms + 'ms · ' + (data.engines || []).join('/'), 'ok');
          renderResults([]);
          return;
        }
        status('成功 · ' + (data.results || []).length + ' 条 · ' + ms + 'ms', 'ok');
        renderResults(data.results);
      })
      .catch(function (err) {
        status('失败：' + err.message + '（检查后端是否启动 / 是否允许跨域）', 'err');
        renderResults([]);
      });
  }

  /* ---------- 初始化 ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    renderEngines();

    // 标签切换
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        document.querySelectorAll('.tab').forEach(function (t) { t.classList.remove('active'); });
        document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
        tab.classList.add('active');
        var p = $('#panel-' + tab.dataset.tab);
        if (p) p.classList.add('active');
      });
    });

    // 勾选快捷操作
    function setSelected(fn) {
      document.querySelectorAll('.engine').forEach(function (lab) {
        var on = fn(lab.dataset.id);
        lab.querySelector('input').checked = on;
        lab.classList.toggle('on', on);
        selected[lab.dataset.id] = on;
        updateCount();
      });
    }
    $('#sel-baidu').addEventListener('click', function () { setSelected(function (id) { return id === 'baidu'; }); });
    $('#sel-all').addEventListener('click', function () { setSelected(function () { return true; }); });
    $('#sel-none').addEventListener('click', function () { setSelected(function () { return false; }); });

    // 只搜百度
    function searchBaiduOnly() {
      var kw = currentKeyword(); if (!kw) return;
      window.open('https://www.baidu.com/s?wd=' + encodeURIComponent(kw), '_blank', 'noopener');
    }
    $('#btn-baidu').addEventListener('click', searchBaiduOnly);

    // 全部打开
    $('#btn-all').addEventListener('click', function () {
      var ids = Object.keys(selected).filter(function (k) { return selected[k]; });
      if (!ids.length) { window.Suluo && window.Suluo.toast('至少勾一个引擎'); return; }
      openEngines(ids);
    });

    // 回车：只搜百度（避免弹窗风暴），Shift+回车：全部打开
    var q = $('#q');
    q.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      if (e.shiftKey) { $('#btn-all').click(); } else { searchBaiduOnly(); }
    });

    // API
    var savedBase = '';
    try { savedBase = localStorage.getItem(API_KEY) || ''; } catch (e) {}
    $('#api-base').value = savedBase || 'https://api.xn--69wu37b.top';
    $('#btn-api').addEventListener('click', function () { callApi(false); });
    $('#btn-api-test').addEventListener('click', function () { callApi(true); });

    // URL 参数：?q=关键词&api=后端地址&auto=1 可直接出结果（方便分享与自测）
    var qs = window.Suluo ? window.Suluo.qs : function () { return ''; };
    var init = qs('q');
    var initApi = qs('api');
    if (initApi) {
      $('#api-base').value = initApi;
      try { localStorage.setItem(API_KEY, initApi); } catch (e) {}
    }
    if (init) { q.value = init; }
    if (init) {
      window.Suluo && window.Suluo.toast('已带入关键词：' + init + '（回车只搜百度，Shift+回车全部打开）');
    }
    if (init && qs('auto') === '1') {
      document.querySelectorAll('.tab').forEach(function (t) { t.classList.remove('active'); });
      document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
      var tabApi = document.querySelector('.tab[data-tab="api"]');
      if (tabApi) tabApi.classList.add('active');
      var pApi = $('#panel-api');
      if (pApi) pApi.classList.add('active');
      callApi(false);
    }
    q.focus();
  });
})();
