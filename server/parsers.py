#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
溯落 · 影视聚合解析器（suluo.top）
=====================================

把「搜索引擎结果页」抓回来，统一成 [{title, url, desc, source}]。

设计要点
--------
1. 每个站点一个 parse_xxx(q, limit) 函数，签名统一，失败抛异常或返回 []。
2. PARSERS 注册表 + search_all() 并发聚合，单站失败不影响整体。
3. 全部走 requests + 移动端 / 桌面 UA，超时 8s，失败重试 1 次。
4. 只在内存里做 60s TTL 缓存，不落盘，不存任何影视文件。

用法
----
    from parsers import search_all
    data = search_all("流浪地球 2", site="all", limit=20)
    for r in data["results"]:
        print(r["source"], r["title"], r["url"])
"""

from __future__ import annotations

import re
import time
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed, TimeoutError as FuturesTimeout
from typing import Callable, Dict, List, Optional
from urllib.parse import quote, urljoin

import requests
from bs4 import BeautifulSoup

# --------------------------------------------------------------------------- #
# 基础配置
# --------------------------------------------------------------------------- #

DESKTOP_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)
MOBILE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
)

TIMEOUT = 6
RETRY = 1
DEADLINE = 9           # 聚合总预算（秒）：到点就返已有结果，不等慢站

BASE_HEADERS = {
    "User-Agent": DESKTOP_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.6",
    "Accept-Encoding": "gzip, deflate",
    "Connection": "keep-alive",
    "Upgrade-Insecure-Requests": "1",
}


class ParseError(RuntimeError):
    """解析失败（网络 / 结构变化 / 触发验证码）。"""


def fetch(url: str, *, ua: str = DESKTOP_UA, referer: Optional[str] = None,
          headers: Optional[Dict[str, str]] = None, as_json: bool = False,
          timeout: int = TIMEOUT, retry: int = RETRY):
    """带重试的 GET。返回 str 或 dict（as_json=True）。失败抛 ParseError。"""
    h = dict(BASE_HEADERS)
    h["User-Agent"] = ua
    if referer:
        h["Referer"] = referer
    if headers:
        h.update(headers)

    last = None
    for attempt in range(retry + 1):
        try:
            r = requests.get(url, headers=h, timeout=timeout, allow_redirects=True)
            if r.status_code >= 400:
                raise ParseError(f"HTTP {r.status_code}")
            if as_json:
                return r.json()
            # 百度/搜狗偶尔给 GBK
            r.encoding = r.apparent_encoding or r.encoding
            return r.text
        except Exception as exc:                      # noqa: BLE001
            last = exc
            if attempt < retry:
                time.sleep(0.5)
    raise ParseError(str(last))


def fetch_first(urls: List[str], *, ua: str = DESKTOP_UA, referer: Optional[str] = None,
                timeout: int = 4, as_json: bool = False, retry: int = 0):
    """镜像域名依次尝试，第一个成功就返回。失败抛最后一个异常。

    磁力站 / 镜像站经常三天两头换域名，所以每个站都配一组候选。
    镜像逐个试，单个超时压到 4s、不重试，避免整条聚合被一个死站拖死。
    """
    last: Optional[Exception] = None
    for u in urls:
        try:
            return fetch(u, ua=ua, referer=referer, as_json=as_json, timeout=timeout, retry=retry)
        except Exception as exc:                      # noqa: BLE001
            last = exc
    raise ParseError(str(last))


def _clean(text: Optional[str]) -> str:
    if not text:
        return ""
    return re.sub(r"\s+", " ", text).strip()


def _pack(title: str, url: str, desc: str, source: str) -> Dict[str, str]:
    return {"title": _clean(title), "url": url.strip(), "desc": _clean(desc)[:220], "source": source}


# --------------------------------------------------------------------------- #
# 1. 百度
# --------------------------------------------------------------------------- #

def parse_baidu(q: str, limit: int = 20) -> List[Dict[str, str]]:
    """百度网页搜索。优先 m.baidu.com（结构简单、验证码少），失败回落 www。"""
    out: List[Dict[str, str]] = []

    # ---- 移动端 ----
    try:
        html = fetch("https://m.baidu.com/s?word=" + quote(q) + "&rn=20",
                     ua=MOBILE_UA, referer="https://m.baidu.com/")
        soup = BeautifulSoup(html, "lxml")
        for card in soup.select("div.result, div.c-result, div[class*=result]"):
            a = card.select_one("h3 a, a.c-title, .c-title a")
            if not a:
                continue
            title = a.get_text(" ", strip=True)
            href = a.get("href", "")
            if not href or not title:
                continue
            # 移动版有不少站内相对链接（/sf/vsearch?...），补全主机名
            if href.startswith("/"):
                href = "https://m.baidu.com" + href
            desc = ""
            for sel in (".c-abstract", ".c-span-last", ".c-color-text", "span[class*=abstract]"):
                node = card.select_one(sel)
                if node:
                    desc = node.get_text(" ", strip=True)
                    break
            out.append(_pack(title, href, desc, "baidu"))
            if len(out) >= limit:
                break
    except ParseError:
        pass

    # ---- 桌面端兜底 ----
    if len(out) < max(3, limit // 3):
        try:
            html = fetch("https://www.baidu.com/s?wd=" + quote(q) + "&rn=20&ie=utf-8",
                         referer="https://www.baidu.com/")
            if "安全验证" in html or "wappass" in html:
                raise ParseError("百度触发安全验证")
            soup = BeautifulSoup(html, "lxml")
            for card in soup.select("div.result, div.result-op"):
                a = card.select_one("h3 a")
                if not a:
                    continue
                title = a.get_text(" ", strip=True)
                href = a.get("href", "")
                if href.startswith("/"):
                    href = "https://www.baidu.com" + href
                desc = ""
                node = card.select_one(".c-abstract, .content-right_8Zs40, [class*=abstract]")
                if node:
                    desc = node.get_text(" ", strip=True)
                if title and href:
                    out.append(_pack(title, href, desc, "baidu"))
                if len(out) >= limit:
                    break
        except ParseError:
            pass

    # 去重
    seen, uniq = set(), []
    for it in out:
        if it["url"] in seen:
            continue
        seen.add(it["url"])
        uniq.append(it)
    return uniq[:limit]


# --------------------------------------------------------------------------- #
# 2. 搜狗
# --------------------------------------------------------------------------- #

def parse_sogou(q: str, limit: int = 20) -> List[Dict[str, str]]:
    url = "https://www.sogou.com/web?query=" + quote(q)
    html = fetch(url, referer="https://www.sogou.com/")
    soup = BeautifulSoup(html, "lxml")
    out: List[Dict[str, str]] = []
    for card in soup.select("div.vrwrap, div.rb, div.result"):
        a = card.select_one("h3 a")
        if not a:
            continue
        title = a.get_text(" ", strip=True)
        href = a.get("href", "")
        if href.startswith("/link"):
            href = "https://www.sogou.com" + href
        desc = ""
        node = card.select_one(".text-layout, .space-txt, .fz-mid, .str_info")
        if node:
            desc = node.get_text(" ", strip=True)
        if title and href:
            out.append(_pack(title, href, desc, "sogou"))
        if len(out) >= limit:
            break
    return out


# --------------------------------------------------------------------------- #
# 3. 360 搜索
# --------------------------------------------------------------------------- #

def parse_so360(q: str, limit: int = 20) -> List[Dict[str, str]]:
    url = "https://www.so.com/s?q=" + quote(q)
    html = fetch(url, referer="https://www.so.com/")
    soup = BeautifulSoup(html, "lxml")
    out: List[Dict[str, str]] = []
    for card in soup.select("li.res-list, div.res-list"):
        a = card.select_one("h3 a")
        if not a:
            continue
        title = a.get_text(" ", strip=True)
        href = a.get("href", "")
        desc = ""
        node = card.select_one(".res-desc, .res-comm-con, p.res-desc")
        if node:
            desc = node.get_text(" ", strip=True)
        if title and href:
            out.append(_pack(title, href, desc, "so360"))
        if len(out) >= limit:
            break
    return out


# --------------------------------------------------------------------------- #
# 4. Bing
# --------------------------------------------------------------------------- #

def parse_bing(q: str, limit: int = 20) -> List[Dict[str, str]]:
    url = "https://cn.bing.com/search?q=" + quote(q) + "&count=20&setlang=zh-CN"
    html = fetch(url, referer="https://cn.bing.com/")
    soup = BeautifulSoup(html, "lxml")
    out: List[Dict[str, str]] = []
    for card in soup.select("li.b_algo"):
        a = card.select_one("h2 a")
        if not a:
            continue
        title = a.get_text(" ", strip=True)
        href = a.get("href", "")
        desc = ""
        node = card.select_one(".b_caption p, .b_algoSlug, .b_snippet")
        if node:
            desc = node.get_text(" ", strip=True)
        if title and href:
            out.append(_pack(title, href, desc, "bing"))
        if len(out) >= limit:
            break
    return out


# --------------------------------------------------------------------------- #
# 5. 豆瓣（影视资料 / 评分）
# --------------------------------------------------------------------------- #

def parse_douban(q: str, limit: int = 20) -> List[Dict[str, str]]:
    """豆瓣。主用移动版搜索页（带评分、结构稳定），失败回落到 subject_suggest JSON。"""
    out: List[Dict[str, str]] = []
    try:
        html = fetch(
            "https://m.douban.com/search/?query=" + quote(q),
            ua=MOBILE_UA,
            referer="https://m.douban.com/",
        )
        soup = BeautifulSoup(html, "lxml")
        for mod in soup.select("li.search-module"):
            kind = mod.select_one(".search-results-modules-name")
            kind_txt = _clean(kind.get_text()) if kind else ""
            for li in mod.select("ul.search_results_subjects > li, ul > li"):
                a = li.select_one("a[href]")
                title_el = li.select_one(".subject-title")
                if not a or not title_el:
                    continue
                title = _clean(title_el.get_text())
                href = a.get("href", "")
                if href.startswith("/"):
                    href = "https://m.douban.com" + href
                # m.douban 的 /movie/subject/ID/ 要映射回桌面版的正式条目地址
                m = re.search(r"^https://m\.douban\.com/(\w+)/subject/(\d+)/", href)
                if m:
                    kind_key, sid = m.group(1), m.group(2)
                    host = {
                        "movie": "https://movie.douban.com/subject/",
                        "book": "https://book.douban.com/subject/",
                        "music": "https://music.douban.com/subject/",
                    }.get(kind_key)
                    href = (host + sid + "/") if host else f"https://www.douban.com/{kind_key}/{sid}/"
                rating = li.select_one(".rating span:last-child, .rating")
                bits = [b for b in [kind_txt, ("评分 " + _clean(rating.get_text())) if rating and re.search(r"\d", _clean(rating.get_text())) else ""] if b]
                out.append(_pack(title, href, " · ".join(bits) or "豆瓣条目", "douban"))
                if len(out) >= limit:
                    return out
    except ParseError:
        pass

    if out:
        return out

    # 兜底：联想接口
    data = fetch("https://movie.douban.com/j/subject_suggest?q=" + quote(q),
                 referer="https://movie.douban.com/", as_json=True)
    for item in (data or [])[:limit]:
        sid = item.get("id")
        title = item.get("title") or item.get("name") or ""
        year = item.get("year") or ""
        if not sid or not title:
            continue
        link = f"https://movie.douban.com/subject/{sid}/"
        out.append(_pack(f"{title} ({year})" if year else title, link, (year + " · 豆瓣条目").strip(" ·"), "douban"))
    return out


# --------------------------------------------------------------------------- #
# 6. Nyaa（磁力 / BT，RSS 最好解析）
# --------------------------------------------------------------------------- #

def parse_nyaa(q: str, limit: int = 20) -> List[Dict[str, str]]:
    """Nyaa（磁力 / BT）。走 RSS，XML 比 HTML 稳，镜像站轮流试。"""
    mirrors = [
        "https://nyaa.si/?page=rss&q={q}&c=0_0&f=0",
        "https://nyaa.iss.one/?page=rss&q={q}&c=0_0&f=0",
        "https://nyaa.land/?page=rss&q={q}&c=0_0&f=0",
    ]
    xml = fetch_first([m.format(q=quote(q)) for m in mirrors], referer="https://nyaa.si/")
    out: List[Dict[str, str]] = []
    # 不用 feedparser，正则抓 item 足够
    for block in re.findall(r"<item>(.*?)</item>", xml, re.S)[:limit]:
        title = re.search(r"<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</title>", block, re.S)
        link = re.search(r"<link>(.*?)</link>", block, re.S)
        guid = re.search(r"<guid[^>]*>(.*?)</guid>", block, re.S)
        seeders = re.search(r"<nyaa:seeders>(\d+)</nyaa:seeders>", block)
        size = re.search(r"<nyaa:size>(.*?)</nyaa:size>", block)
        if not title:
            continue
        t = _clean(title.group(1))
        page = _clean(link.group(1)) if link else ""
        hash_ = ""
        if guid and re.match(r"^[0-9a-fA-F]{40}$", _clean(guid.group(1))):
            hash_ = _clean(guid.group(1))
        cand = page
        if hash_:
            cand = f"magnet:?xt=urn:btih:{hash_}&dn={quote(t)}"
        desc_bits = []
        if size:
            desc_bits.append("大小 " + _clean(size.group(1)))
        if seeders:
            desc_bits.append("做种 " + seeders.group(1))
        out.append(_pack(t, cand, " · ".join(desc_bits) or "Nyaa 条目", "nyaa"))
    return out


# --------------------------------------------------------------------------- #
# 7. BT4G（磁力聚合）
# --------------------------------------------------------------------------- #

def parse_bt4g(q: str, limit: int = 20) -> List[Dict[str, str]]:
    mirrors = [
        "https://bt4g.org/search?q={q}&orderby=seeders",
        "https://bt4gprx.com/search?q={q}&orderby=seeders",
        "https://bt4g.com/search?q={q}&orderby=seeders",
    ]
    html = fetch_first([m.format(q=quote(q)) for m in mirrors], referer="https://bt4g.org/")
    soup = BeautifulSoup(html, "lxml")
    out: List[Dict[str, str]] = []
    for card in soup.select("div.list-group-item, div.card-body, div.result"):
        a = card.select_one("h5 a, a[href*='/magnet/']")
        mag = card.select_one("a[href^='magnet:']")
        if not a:
            continue
        title = a.get_text(" ", strip=True)
        link = (mag.get("href") if mag else "") or urljoin("https://bt4g.org", a.get("href", ""))
        size = card.select_one("p span, small")
        out.append(_pack(title, link, size.get_text(" ", strip=True) if size else "BT4G 条目", "bt4g"))
        if len(out) >= limit:
            break
    return out


# --------------------------------------------------------------------------- #
# 7.5 BTDig（DHT 索引，磁力直链）
# --------------------------------------------------------------------------- #

def parse_btdig(q: str, limit: int = 20) -> List[Dict[str, str]]:
    mirrors = [
        "https://btdig.com/search?q={q}&order=0",
        "https://btdig.me/search?q={q}",
    ]
    html = fetch_first([m.format(q=quote(q)) for m in mirrors], referer="https://btdig.com/")
    soup = BeautifulSoup(html, "lxml")
    out: List[Dict[str, str]] = []
    for card in soup.select("div.one_result, div.search-result"):
        a = card.select_one("div.torrent_name a, a.torrent_name, h3 a")
        mag = card.select_one("a[href^='magnet:']")
        if not a:
            continue
        title = a.get_text(" ", strip=True)
        link = (mag.get("href") if mag else "") or urljoin("https://btdig.com", a.get("href", ""))
        size = card.select_one("span.torrent_size, .torrent_size")
        out.append(_pack(title, link, size.get_text(" ", strip=True) if size else "BTDig 条目", "btdig"))
        if len(out) >= limit:
            break
    return out


# --------------------------------------------------------------------------- #
# 8. 注册表 + 聚合
# --------------------------------------------------------------------------- #

PARSERS: Dict[str, Callable[[str, int], List[Dict[str, str]]]] = {
    "baidu": parse_baidu,
    "sogou": parse_sogou,
    "so360": parse_so360,
    "bing": parse_bing,
    "douban": parse_douban,
    "nyaa": parse_nyaa,
    "bt4g": parse_bt4g,
    "btdig": parse_btdig,
}

# 聚合顺序：百度和资料站优先，磁力站靠后
ORDER = ["baidu", "sogou", "so360", "bing", "douban", "btdig", "bt4g", "nyaa"]


_cache: Dict[str, tuple] = {}
_cache_lock = threading.Lock()
CACHE_TTL = 60  # 秒


def _cache_get(key: str):
    with _cache_lock:
        hit = _cache.get(key)
        if hit and time.time() - hit[0] < CACHE_TTL:
            return hit[1]
        return None


def _cache_put(key: str, value):
    with _cache_lock:
        if len(_cache) > 256:
            _cache.clear()
        _cache[key] = (time.time(), value)


def search_all(q: str, site: str = "all", limit: int = 20) -> Dict[str, object]:
    """聚合搜索入口。

    :param q: 关键词
    :param site: all / baidu / sogou / so360 / bing / douban / nyaa / bt4g
    :param limit: 单站最多条数
    """
    q = (q or "").strip()
    if not q:
        return {"ok": False, "error": "关键词为空", "results": [], "engines": []}

    site = (site or "all").lower()
    if site != "all" and site not in PARSERS:
        return {"ok": False, "error": f"不支持的站点 {site}", "results": [],
                "engines": list(PARSERS)}

    cached = _cache_get(f"{site}:{q}:{limit}")
    if cached is not None:
        return cached

    targets = ORDER if site == "all" else [site]
    results: List[Dict[str, str]] = []
    errors: Dict[str, str] = {}
    used: List[str] = []

    pool = ThreadPoolExecutor(max_workers=min(8, len(targets)))
    futs = {pool.submit(PARSERS[s], q, limit): s for s in targets}
    try:
        for fut in as_completed(futs, timeout=DEADLINE):
            s = futs[fut]
            try:
                got = fut.result() or []
                if got:
                    used.append(s)
                    results.extend(got)
            except Exception as exc:                  # noqa: BLE001
                errors[s] = str(exc)[:120]
    except FuturesTimeout:
        for fut, s in futs.items():
            if not fut.done():
                errors.setdefault(s, "超时，未在本轮返回")
    finally:
        # 不等慢站：先把已经拿到的结果返回，剩下的线程自己跑完丢弃
        for fut in futs:
            fut.cancel()
        pool.shutdown(wait=False, cancel_futures=True)

    # 打散：按站点轮流取，避免前三页全是百度
    grouped: Dict[str, List[Dict[str, str]]] = {}
    for item in results:
        grouped.setdefault(item["source"], []).append(item)
    ordered: List[Dict[str, str]] = []
    idx = 0
    while len(ordered) < len(results) and idx < 2000:
        for s in used:
            bucket = grouped.get(s, [])
            if idx < len(bucket):
                ordered.append(bucket[idx])
        idx += 1

    payload = {
        "ok": bool(ordered),
        "q": q,
        "site": site,
        "engines": used,
        "errors": errors,
        "count": len(ordered),
        "results": ordered[: limit * max(1, len(used))],
    }
    _cache_put(f"{site}:{q}:{limit}", payload)
    return payload


# --------------------------------------------------------------------------- #
# 自测：python parsers.py 流浪地球2
# --------------------------------------------------------------------------- #

if __name__ == "__main__":
    import sys
    import json

    kw = sys.argv[1] if len(sys.argv) > 1 else "流浪地球2"
    t = time.time()
    data = search_all(kw, site="all", limit=8)
    print(json.dumps(data, ensure_ascii=False, indent=2)[:4000])
    print(f"\n耗时 {time.time() - t:.2f}s，命中引擎：{data['engines']}，错误：{data.get('errors')}")
