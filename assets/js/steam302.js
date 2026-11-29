/* ============================================================
   溯落 · Steam302 链接生成器
   ============================================================ */
(function () {
  'use strict';

  var HKEY = 'suluo-s302-history';
  var $ = function (s) { return document.querySelector(s); };
  var toast = function (m) { window.Suluo && window.Suluo.toast(m); };

  /* ---------- 解析输入 ---------- */
  function parseInput(raw) {
    var v = (raw || '').trim();
    if (!v) return null;

    // 纯 AppID
    if (/^\d{1,10}$/.test(v)) {
      return { kind: 'store', appid: v, path: '/app/' + v + '/', note: '识别为 AppID' };
    }

    // 带协议的 URL
    var m, u = null;
    try { u = new URL(/^https?:\/\//i.test(v) ? v : 'https://' + v); } catch (e) { u = null; }

    if (u) {
      var p = u.pathname || '/';
      var appM = p.match(/\/app\/(\d+)/);
      var subM = p.match(/\/sub\/(\d+)/);
      var bundleM = p.match(/\/bundle\/(\d+)/);
      var profM = p.match(/\/profiles\/(\d{17})/);
      var idM = p.match(/\/id\/([A-Za-z0-9_-]+)/);

      if (/workshop/i.test(p) && appM) return { kind: 'workshop', appid: appM[1], path: p, note: '创意工坊' };
      if (/market/i.test(p)) return { kind: 'market', path: '/market/', note: '市场' };
      if (profM) return { kind: 'profile', path: '/profiles/' + profM[1] + '/', note: '个人资料（SteamID64）' };
      if (idM) return { kind: 'profile', path: '/id/' + idM[1] + '/', note: '个人资料（自定义名）' };
      if (appM) return { kind: 'store', appid: appM[1], path: '/app/' + appM[1] + '/', note: '商店页，AppID ' + appM[1] };
      if (subM) return { kind: 'store', path: '/sub/' + subM[1] + '/', note: '订阅包 ' + subM[1] };
      if (bundleM) return { kind: 'store', path: '/bundle/' + bundleM[1] + '/', note: '捆绑包 ' + bundleM[1] };
      if (/wishlist/i.test(p)) return { kind: 'wishlist', path: '/wishlist/', note: '愿望单' };
      if (/steamcommunity\.com$/i.test(u.hostname) && (p === '/' || p === '')) {
        return { kind: 'community', path: '/', note: '社区首页' };
      }
      return { kind: 'raw', path: p, note: '未识别，按原样处理', host: u.hostname };
    }

    // 形如 profiles/7656... 或 id/xxx 的裸路径
    if (/^profiles\/\d{17}/.test(v)) return { kind: 'profile', path: '/' + v.replace(/\/?$/, '/'), note: '个人资料' };
    if (/^id\/[A-Za-z0-9_-]+/.test(v)) return { kind: 'profile', path: '/' + v.replace(/\/?$/, '/'), note: '个人资料' };
    if (/^app\/\d+/.test(v)) return { kind: 'store', appid: v.match(/\d+/)[0], path: '/' + v.replace(/\/?$/, '/'), note: '商店页' };

    return { kind: 'raw', path: '/', note: '无法识别，按商店首页处理' };
  }

  var STORE_HOST = 'https://store.steampowered.com';
  var COMM_HOST = 'https://steamcommunity.com';

  function targetOf(info, cc, lang) {
    var q = '?l=' + lang + '&cc=' + cc;
    switch (info.kind) {
      case 'store':
        return STORE_HOST + (info.path || '/') + q;
      case 'community':
      case 'market':
      case 'profile':
      case 'wishlist':
      case 'workshop':
        // 创意工坊在 community 域下：/app/ID/workshop/
        if (info.kind === 'workshop') return COMM_HOST + info.path;
        return COMM_HOST + (info.path || '/');
      default:
        return (info.host ? 'https://' + info.host : STORE_HOST) + (info.path || '/');
    }
  }

  function buildLinks(target, proxy, appid) {
    var out = [];
    out.push({ label: '原始 Steam 地址', url: target, desc: '不走任何反代，网络正常时可直接用' });

    if (proxy) {
      var base = proxy.replace(/\/+$/, '');
      out.push({
        label: '302 跳转地址',
        url: base + '/?url=' + encodeURIComponent(target),
        desc: '你的反代域名收到请求后回 302，浏览器跳到原始地址'
      });
      if (appid) {
        out.push({
          label: '短链形式',
          url: base + '/app/' + appid + '/' + target.slice(target.indexOf('?')),
          desc: '反代服务把 /app/ID/ 直接映射到商店页（方案二代码支持）'
        });
      }
      out.push({
        label: '社区镜像形式',
        url: target.replace(/^https:\/\/steamcommunity\.com/, base),
        desc: '仅当你的反代是真·反向代理（方案三）时有效'
      });
    }
    return out;
  }

  /* ---------- 渲染 ---------- */
  function render(links, info) {
    var box = $('#s-out');
    if (!box) return;
    if (!links) { box.innerHTML = ''; return; }

    var html = '<div class="notice"><span>🧩</span><div><b>' + (info.note || '解析结果') +
      '</b> · 类型 <code>' + info.kind + '</code>' +
      (info.appid ? ' · AppID <code>' + info.appid + '</code>' : '') + '</div></div>';

    html += '<div class="result-list">';
    links.forEach(function (l) {
      html += '<div class="result">' +
        '<h4><a href="' + l.url.replace(/"/g, '&quot;') + '" target="_blank" rel="noopener noreferrer">' + l.label + '</a></h4>' +
        '<div class="u">' + l.url.replace(/</g, '&lt;') + '</div>' +
        '<div class="d">' + l.desc + '</div>' +
        '<div style="margin-top:.5rem"><button class="btn btn-sm" data-copy="' +
          l.url.replace(/"/g, '&quot;') + '" type="button">复制</button></div>' +
        '</div>';
    });
    html += '</div>';
    box.innerHTML = html;

    box.querySelectorAll('[data-copy]').forEach(function (b) {
      b.addEventListener('click', function () { window.Suluo.copy(b.dataset.copy); });
    });
  }

  /* ---------- 历史 ---------- */
  function loadHistory() {
    var list = [];
    try { list = JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch (e) { list = []; }
    return Array.isArray(list) ? list : [];
  }
  function saveHistory(item) {
    var list = loadHistory().filter(function (x) { return x.url !== item.url; });
    list.unshift(item);
    list = list.slice(0, 8);
    try { localStorage.setItem(HKEY, JSON.stringify(list)); } catch (e) {}
    renderHistory();
  }
  function renderHistory() {
    var box = $('#s-history');
    if (!box) return;
    var list = loadHistory();
    if (!list.length) { box.innerHTML = '<div class="empty">还没有生成记录</div>'; return; }
    box.innerHTML = list.map(function (x) {
      return '<div class="result"><h4><a href="' + x.url.replace(/"/g, '&quot;') +
        '" target="_blank" rel="noopener noreferrer">' + (x.label || x.url) + '</a></h4>' +
        '<div class="u">' + x.url.replace(/</g, '&lt;') + '</div>' +
        '<div class="d" style="font-size:.78rem">' + (x.time || '') + '</div></div>';
    }).join('');
  }

  /* ---------- 主流程 ---------- */
  function generate() {
    var raw = $('#s-input').value;
    if (!raw.trim()) { toast('先粘贴链接或填 AppID'); return; }
    var info = parseInput(raw);

    // 用户手动指定类型时以手动为准（raw 除外）
    var kindSel = $('#s-kind').value;
    if (kindSel !== 'raw' && kindSel !== info.kind) {
      if (kindSel === 'store' && info.appid) info = { kind: 'store', appid: info.appid, path: '/app/' + info.appid + '/', note: '按手动类型：商店页' };
      else if (kindSel === 'workshop' && info.appid) info = { kind: 'workshop', appid: info.appid, path: '/app/' + info.appid + '/workshop/', note: '按手动类型：创意工坊' };
      else if (kindSel === 'profile' && info.path) info = { kind: 'profile', path: info.path, note: '按手动类型：个人资料' };
      else if (kindSel === 'market') info = { kind: 'market', path: '/market/', note: '按手动类型：市场' };
      else if (kindSel === 'wishlist') info = { kind: 'wishlist', path: '/wishlist/', note: '按手动类型：愿望单' };
      else if (kindSel === 'community') info = { kind: 'community', path: '/', note: '按手动类型：社区首页' };
    }

    var cc = $('#s-cc').value;
    var lang = $('#s-lang').value;
    var proxy = $('#s-proxy').value.trim();

    var target = targetOf(info, cc, lang);
    var links = buildLinks(target, proxy, info.appid);
    render(links, info);
    saveHistory({ url: links[0].url, label: (info.note || '链接') + ' · ' + cc + '/' + lang, time: new Date().toLocaleString('zh-CN') });
    window.__lastLinks = links;
  }

  document.addEventListener('DOMContentLoaded', function () {
    // tabs
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        document.querySelectorAll('.tab').forEach(function (t) { t.classList.remove('active'); });
        document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
        tab.classList.add('active');
        var p = document.getElementById('panel-' + tab.dataset.tab);
        if (p) p.classList.add('active');
      });
    });

    // 记住反代域名
    try {
      var saved = localStorage.getItem('suluo-proxy') || '';
      if (saved) $('#s-proxy').value = saved;
    } catch (e) {}
    $('#s-proxy').addEventListener('change', function () {
      try { localStorage.setItem('suluo-proxy', this.value.trim()); } catch (e) {}
    });

    $('#btn-gen').addEventListener('click', generate);
    $('#s-input').addEventListener('keydown', function (e) { if (e.key === 'Enter') generate(); });

    $('#btn-open').addEventListener('click', function () {
      if (!window.__lastLinks) generate();
      if (window.__lastLinks && window.__lastLinks[0]) {
        window.open(window.__lastLinks[0].url, '_blank', 'noopener');
      }
    });

    $('#btn-demo').addEventListener('click', function () {
      $('#s-input').value = 'https://store.steampowered.com/app/730/CS2/';
      $('#s-proxy').value = 'https://s302.xn--69wu37b.top';
      $('#s-kind').value = 'store';
      try { localStorage.setItem('suluo-proxy', 'https://s302.xn--69wu37b.top'); } catch (e) {}
      generate();
      toast('示例已填入，把反代域名换成你自己的');
    });

    $('#btn-clear-history').addEventListener('click', function () {
      try { localStorage.removeItem(HKEY); } catch (e) {}
      renderHistory();
      toast('历史已清空');
    });

    renderHistory();
  });
})();
