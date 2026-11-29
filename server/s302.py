#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
溯落 · Steam 302 跳转服务（s302.溯落.top）
============================================

一个只做重定向的小服务，配合 Cloudflare Tunnel 使用：

    s302.xn--69wu37b.top/?url=https%3A%2F%2Fstore.steampowered.com%2Fapp%2F730%2F
        → 302 Location: https://store.steampowered.com/app/730/

路由
----
  /                         落地页（表单 + 常用入口）
  /?url=...                 302 到目标地址（只允许 Steam 域名）
  /app/<appid>/             302 到商店页，支持 ?l= ?cc=
  /workshop/<appid>/        302 到创意工坊
  /community/               302 到社区首页
  /market/                  302 到市场
  /profile/<id or vanity>/  302 到个人资料
  /wishlist/                302 到愿望单
  /health                   健康检查 JSON

启动
----
    python s302.py            # 0.0.0.0:8849
"""

from __future__ import annotations

import time
from urllib.parse import unquote, urlparse

from flask import Flask, abort, jsonify, redirect, request

PORT = 8849
VERSION = "1.0.0"

STORE = "https://store.steampowered.com"
COMM = "https://steamcommunity.com"

# 白名单：只允许跳转到 Steam 自家域名，避免变成开放跳转
ALLOW = (
    "steampowered.com",
    "steamcommunity.com",
    "steamstatic.com",
    "steamcontent.com",
    "steam-chat.com",
    "steam.tv",
    "s.team",
)

app = Flask(__name__)


def host_ok(host: str) -> bool:
    host = (host or "").lower().strip(".")
    return any(host == d or host.endswith("." + d) for d in ALLOW)


def lang_cc() -> str:
    lang = request.args.get("l", "schinese")
    cc = request.args.get("cc", "cn")
    return f"?l={lang}&cc={cc}"


# --------------------------------------------------------------------------- #
# 302 主逻辑
# --------------------------------------------------------------------------- #

@app.get("/")
def root():
    raw = (request.args.get("url") or request.args.get("goto") or "").strip()
    if not raw:
        return landing()

    # 纯数字 → 当 AppID 处理
    if raw.isdigit():
        return redirect(f"{STORE}/app/{raw}/{lang_cc()}", code=302)

    target = unquote(raw)
    if not target.startswith(("http://", "https://")):
        target = "https://" + target
    u = urlparse(target)
    if not host_ok(u.hostname or ""):
        abort(403)
    return redirect(target, code=302)


@app.get("/app/<appid>/")
def app_page(appid: str):
    if not appid.isdigit():
        abort(404)
    return redirect(f"{STORE}/app/{appid}/{lang_cc()}", code=302)


@app.get("/workshop/<appid>/")
def workshop(appid: str):
    if not appid.isdigit():
        abort(404)
    return redirect(f"{COMM}/app/{appid}/workshop/", code=302)


@app.get("/community/")
def community():
    return redirect(f"{COMM}/", code=302)


@app.get("/market/")
def market():
    return redirect(f"{COMM}/market/", code=302)


@app.get("/wishlist/")
def wishlist():
    return redirect(f"{STORE}/wishlist/{lang_cc()}", code=302)


@app.get("/profile/<path:ident>/")
def profile(ident: str):
    ident = ident.strip("/")
    if ident.isdigit() and len(ident) == 17:
        return redirect(f"{COMM}/profiles/{ident}/", code=302)
    return redirect(f"{COMM}/id/{ident}/", code=302)


@app.get("/health")
def health():
    return jsonify({"ok": True, "service": "suluo-s302", "version": VERSION,
                    "time": time.strftime("%Y-%m-%d %H:%M:%S")})


@app.errorhandler(403)
def forbidden(_e):
    return ("<h1>403</h1><p>只允许跳转到 Steam 域名。</p>", 403, {"Content-Type": "text/html; charset=utf-8"})


# --------------------------------------------------------------------------- #
# 落地页
# --------------------------------------------------------------------------- #

LANDING = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>s302 · 溯落 Steam 跳转</title>
<style>
  :root{--bg:#0b0d12;--card:#151925;--line:#232a3b;--fg:#e8ecf4;--dim:#9aa4b8;--brand:#ff7a59}
  *{box-sizing:border-box}
  body{margin:0;background:radial-gradient(60vw 60vw at 20% 0%,rgba(255,122,89,.14),transparent 60%),var(--bg);
       color:var(--fg);font:16px/1.7 "PingFang SC","Microsoft YaHei",system-ui,sans-serif;
       min-height:100vh;display:flex;align-items:center;justify-content:center;padding:2rem}
  .box{width:min(680px,100%)}
  h1{font-size:clamp(1.6rem,4vw,2.4rem);margin:0 0 .3rem;letter-spacing:-.02em}
  h1 span{background:linear-gradient(96deg,#ff7a59,#ffb86b 45%,#7aa2ff);-webkit-background-clip:text;
          background-clip:text;color:transparent}
  p.sub{color:var(--dim);margin:0 0 1.6rem;font-size:.95rem}
  form{display:flex;gap:.6rem;margin-bottom:1.6rem;flex-wrap:wrap}
  input{flex:1 1 280px;padding:.75rem .9rem;border-radius:11px;border:1px solid var(--line);
        background:var(--card);color:var(--fg);font-size:.95rem;outline:none}
  input:focus{border-color:var(--brand);box-shadow:0 0 0 3px rgba(255,122,89,.16)}
  button{padding:.75rem 1.2rem;border-radius:11px;border:0;cursor:pointer;font-size:.95rem;font-weight:700;
         background:linear-gradient(120deg,#ff7a59,#ffb86b);color:#1a0f08}
  .grid{display:grid;gap:.6rem;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
  a.tile{display:block;padding:.8rem 1rem;border-radius:12px;border:1px solid var(--line);
         background:var(--card);color:var(--fg);text-decoration:none;font-size:.92rem;transition:.18s}
  a.tile:hover{border-color:rgba(255,122,89,.45);transform:translateY(-2px)}
  a.tile small{display:block;color:var(--dim);font-size:.75rem;margin-top:.15rem}
  .foot{margin-top:1.8rem;font-size:.8rem;color:#66718a}
  .foot a{color:var(--dim)}
  code{background:#11141c;border:1px solid var(--line);border-radius:5px;padding:.08rem .35rem;font-size:.85em}
</style>
</head>
<body>
<div class="box">
  <h1>Steam <span>302</span> 跳转</h1>
  <p class="sub">把打不开的 Steam 链接交给这个域名，它回一个 302，浏览器自己跳过去。</p>

  <form method="get" action="/">
    <input name="url" placeholder="粘贴 Steam 链接，或直接填 AppID（如 730）" autocomplete="off" autofocus>
    <button type="submit">跳转</button>
  </form>

  <div class="grid">
    <a class="tile" href="/app/730/?l=schinese&cc=cn">CS2 商店页<small>/app/730/</small></a>
    <a class="tile" href="/community/">社区首页<small>/community/</small></a>
    <a class="tile" href="/market/">市场<small>/market/</small></a>
    <a class="tile" href="/wishlist/">愿望单<small>/wishlist/</small></a>
    <a class="tile" href="/app/570/workshop/">创意工坊<small>/app/570/workshop/</small></a>
    <a class="tile" href="https://溯落.top/steam302/">链接生成器<small>溯落.top</small></a>
  </div>

  <p class="foot">
    只放行 Steam 域名；随手一用：
    <code>/app/ID/?l=schinese&amp;cc=cn</code> ·
    <code>/?url=https%3A%2F%2Fsteamcommunity.com%2F</code>
  </p>
</div>
</body>
</html>
"""


def landing():
    return LANDING, 200, {"Content-Type": "text/html; charset=utf-8"}


if __name__ == "__main__":
    print("=" * 54)
    print(f"  溯落 Steam302 跳转服务 v{VERSION}")
    print(f"  落地页   http://127.0.0.1:{PORT}/")
    print(f"  自检     http://127.0.0.1:{PORT}/health")
    print(f"  示例     http://127.0.0.1:{PORT}/app/730/?l=schinese&cc=cn")
    print("=" * 54)
    app.run(host="0.0.0.0", port=PORT, debug=False, threaded=True)
