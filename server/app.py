#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
溯落 · 影视聚合解析服务（suluo.top / server）
==============================================

一个 Flask 小服务，干三件事：

1. 托管整站静态文件（这样本地 `python app.py` 就能边改边看，且前端和后端同源，不用管 CORS）
2. 提供 /api/search 聚合搜索接口（调用 parsers.py 里的多引擎解析器）
3. 提供 /api/health、/api/engines 给前端做连通性探测

启动
----
    pip install -r requirements.txt
    python app.py                 # http://127.0.0.1:8848

线上（VPS / 自己的服务器）
--------------------------
    pip install gunicorn
    gunicorn -w 4 -b 0.0.0.0:8848 app:app

然后前端「影视」页的「本站解析」里填：
    http://你的域名:8848     或   https://movie-api.你的域名
"""

from __future__ import annotations

import time
import threading
from collections import defaultdict, deque
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

from parsers import PARSERS, ORDER, search_all

ROOT = Path(__file__).resolve().parent.parent          # 站点根目录（suluo/）
VERSION = "1.0.0"

app = Flask(__name__, static_folder=str(ROOT), static_url_path="")
app.config["JSON_AS_ASCII"] = False


# --------------------------------------------------------------------------- #
# CORS：让 GitHub Pages 上的静态页也能调这个后端
# --------------------------------------------------------------------------- #

@app.after_request
def add_cors(resp):
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
    resp.headers["X-Suluo-API"] = VERSION
    return resp


# --------------------------------------------------------------------------- #
# 简易限流：每 IP 每分钟 60 次，够用且不依赖 redis
# --------------------------------------------------------------------------- #

_HITS: dict[str, deque] = defaultdict(deque)
_HITS_LOCK = threading.Lock()
LIMIT, WINDOW = 60, 60.0


def rate_limited(ip: str) -> bool:
    now = time.time()
    with _HITS_LOCK:
        q = _HITS[ip]
        while q and now - q[0] > WINDOW:
            q.popleft()
        if len(q) >= LIMIT:
            return True
        q.append(now)
        return False


# --------------------------------------------------------------------------- #
# API
# --------------------------------------------------------------------------- #

@app.get("/api/health")
def health():
    return jsonify({
        "ok": True,
        "version": VERSION,
        "engines": list(PARSERS),
        "time": time.strftime("%Y-%m-%d %H:%M:%S"),
    })


@app.get("/api/engines")
def engines():
    return jsonify({"ok": True, "order": ORDER, "engines": list(PARSERS)})


@app.get("/api/search")
@app.post("/api/search")
def search():
    if request.method == "OPTIONS":
        return ("", 204)

    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "?").split(",")[0].strip()
    if rate_limited(ip):
        return jsonify({"ok": False, "error": "请求太频繁，歇一分钟", "results": []}), 429

    # GET 走 query，POST 兼容 JSON
    payload = {}
    if request.method == "POST":
        payload = request.get_json(silent=True) or {}
    q = (request.args.get("q") or payload.get("q") or "").strip()
    site = (request.args.get("site") or payload.get("site") or "all").strip().lower()
    try:
        limit = int(request.args.get("limit") or payload.get("limit") or 20)
    except (TypeError, ValueError):
        limit = 20
    limit = max(1, min(limit, 50))

    if not q:
        return jsonify({"ok": False, "error": "缺少参数 q", "results": []}), 400

    t0 = time.time()
    try:
        data = search_all(q, site=site, limit=limit)
    except Exception as exc:                                    # noqa: BLE001
        return jsonify({"ok": False, "error": f"解析异常：{exc}", "results": []}), 500

    data["took_ms"] = int((time.time() - t0) * 1000)
    return jsonify(data)


# --------------------------------------------------------------------------- #
# 静态站点（同源托管，方便本地预览）
# --------------------------------------------------------------------------- #

@app.get("/")
def index():
    return send_from_directory(ROOT, "index.html")


@app.before_request
def directory_index():
    """让 /blog/ 这种目录请求自动落到 index.html —— GitHub Pages 本来就这样，
    本地预览得自己补，否则两边行为不一致。
    """
    p = request.path
    if p.endswith("/") and p != "/":
        rel = p.lstrip("/") + "index.html"
        if (ROOT / rel).is_file():
            return send_from_directory(ROOT, rel)
    return None


@app.errorhandler(404)
def not_found(_e):
    page = ROOT / "404.html"
    if page.exists():
        return send_from_directory(ROOT, "404.html"), 404
    return jsonify({"ok": False, "error": "not found"}), 404


if __name__ == "__main__":
    port = 8848
    print("=" * 58)
    print("  溯落 · 影视聚合解析服务  v" + VERSION)
    print(f"  站点首页 : http://127.0.0.1:{port}/")
    print(f"  影视页   : http://127.0.0.1:{port}/movie/")
    print(f"  接口自检 : http://127.0.0.1:{port}/api/health")
    print(f"  解析示例 : http://127.0.0.1:{port}/api/search?q=流浪地球2&site=all")
    print("=" * 58)
    app.run(host="0.0.0.0", port=port, debug=False, threaded=True)
