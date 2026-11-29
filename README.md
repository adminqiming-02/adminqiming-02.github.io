# 溯落 · suluo.top

个人博客 + 小工具站。纯静态前端（GitHub Pages），外加一个可选的 Python 解析后端。

- 站点首页：`index.html`
- 影视聚合检索：`/movie/`
- Steam302 跳转：`/steam302/`
- 工具箱（EasyRC / PE）：`/tools/`
- 爱心.py：`/love/`
- 解析后端：`server/`（Flask，可选）

---

## 一、目录结构

```
suluo/
├── CNAME                    # 自定义域名（punycode：xn--69wu37b.top）
├── .nojekyll                # 关掉 Jekyll，避免下划线目录被忽略
├── index.html               # 首页
├── 404.html                 # 404
├── robots.txt
├── sitemap.xml
├── assets/
│   ├── css/style.css        # 全站样式（暗色默认 + 亮色切换）
│   ├── js/site.js           # 主题、导航、代码高亮/复制
│   ├── js/movie.js          # 影视页：多引擎 + 调后端
│   ├── js/steam302.js       # Steam302 链接生成
│   ├── js/love.js           # 爱心 canvas 复刻
│   ├── img/favicon.svg
│   └── python/爱心.py        # 可下载的原版脚本
├── blog/                    # 文章（index.html + 每篇一个 html）
├── movie/index.html
├── steam302/index.html
├── tools/index.html
├── love/index.html
├── love/demo.html           # 全屏爱心演示
├── about/index.html
├── server/
│   ├── app.py               # Flask：静态托管 + /api/search
│   ├── parsers.py           # 百度/搜狗/360/Bing/豆瓣/磁力 解析器
│   └── requirements.txt
└── .github/workflows/pages.yml
```

---

## 二、本地预览

### 只看静态页（不需要后端）

```bash
cd suluo
python -m http.server 8000
# 打开 http://127.0.0.1:8000/
```

### 带解析接口（推荐）

```bash
cd suluo/server
pip install -r requirements.txt
python app.py
# 站点    http://127.0.0.1:8848/
# 自检    http://127.0.0.1:8848/api/health
# 解析    http://127.0.0.1:8848/api/search?q=流浪地球2&site=all
```

`app.py` 会同时托管整站静态文件，所以前后端同源，不用管 CORS。

### 直接看解析结果（分享/自测用）

```
http://127.0.0.1:8848/movie/?q=灌篮高手&api=http://127.0.0.1:8848&auto=1
```

`q` 关键词、`api` 后端地址、`auto=1` 打开就自动解析。线上把 `api` 换成你的后端域名即可。

---

## 三、发布到 GitHub Pages

### 1. 建仓库

- 用户站：仓库名 `adminqiming-02.github.io`
- 项目站：任意名字（注意站点会挂在 `/仓库名/` 子路径下）

### 2. 推代码

```bash
cd suluo
git init
git add -A
git commit -m "init: 溯落 blog"
git branch -M main
git remote add origin git@github.com:adminqiming-02/adminqiming-02.github.io.git
git push -u origin main
```

### 3. 仓库设置

Settings → Pages：

- Source：`Deploy from a branch`
- Branch：`main` / `/ (root)`
- Custom domain：`xn--69wu37b.top`（中文域名会被自动转 punycode）
- 证书签发后勾上 **Enforce HTTPS**

### 4. DNS 记录

| 类型 | 主机记录 | 值 |
|---|---|---|
| A | @ | 185.199.108.153 |
| A | @ | 185.199.109.153 |
| A | @ | 185.199.110.153 |
| A | @ | 185.199.111.153 |
| CNAME | www | adminqiming-02.github.io |

可选 IPv6（AAAA）：

```
2606:50c0:8000::153
2606:50c0:8001::153
2606:50c0:8002::153
2606:50c0:8003::153
```

验证：

```bash
nslookup xn--69wu37b.top 8.8.8.8
```

> `溯落.top` 的 punycode 是 `xn--69wu37b.top`，自己算：
> `python -c "print('溯落.top'.encode('idna').decode())"`

### 5. 用 Actions 部署（可选）

仓库里已经放了 `.github/workflows/pages.yml`。用它就把 Pages 的 Source 改成
`GitHub Actions`，别和分支部署同时开。

---

## 四、后端部署（影视解析）

静态站跑不了 Python，所以后端留在本机跑，用 **Cloudflare Tunnel** 把两个子域穿出去 ——
不用公网 IP、不用开端口、不用自己申证书。

| 子域 | 指向 | 服务 |
|---|---|---|
| `api.xn--69wu37b.top`（api.溯落.top） | `127.0.0.1:8848` | `server/app.py` 影视聚合解析 |
| `s302.xn--69wu37b.top`（s302.溯落.top） | `127.0.0.1:8849` | `server/s302.py` Steam 302 跳转 |

### 前提：域名必须托管在 Cloudflare

`溯落.top` 现在的 NS 是 `dns17/dns18.hichina.com`（阿里云万网），**Cloudflare 账号里没有这个域**，
所以 `cloudflared tunnel login` 授权页里选不到 zone，`route dns` 也会失败。

迁过去的步骤（一次性，约 10 分钟 + 等 NS 生效）：

1. Cloudflare 控制台 → Add a site → 输入 `溯落.top` → Free 计划。
2. CF 会扫一遍现有记录，然后给你两个 NS，形如：
   ```
   xxxx.ns.cloudflare.com
   yyyy.ns.cloudflare.com
   ```
3. 阿里云域名控制台 → 我的域名 → `溯落.top` → 管理 → **DNS 修改**（DNS 服务器 / 域名服务器）
   → 改成上面那两个 CF 的 NS → 确认。
4. 等生效（通常 10 分钟 – 2 小时，最长 24 小时），验证：
   ```bash
   nslookup -type=ns xn--69wu37b.top 8.8.8.8
   # 看到 *.ns.cloudflare.com 就是生效了
   ```
5. 生效后回到本机，重跑一次登录与建隧道：
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\tunnel-setup.ps1
   ```

> 迁 NS 只影响 DNS 托管，不影响域名所有权、不影响国内访问。
> 迁完之后，根域那 4 条指向 GitHub Pages 的 A 记录要在 Cloudflare 面板里重建（**务必设为「仅 DNS」灰云**）。

### 过渡方案：Quick Tunnel（不需要账号、域名随机）

NS 还没生效时，可以先用匿名隧道验证链路：

```powershell
deploy\cloudflared.exe tunnel --url http://127.0.0.1:8848   # 影视 API
deploy\cloudflared.exe tunnel --url http://127.0.0.1:8849   # Steam302
```

会给一个 `https://xxxx-yyyy.trycloudflare.com`，临时可用，但没有固定域名、没有可用性保证，
只适合自己试。

### 一次性配置（本仓库已脚本化）

```powershell
# 0) 装 cloudflared（winget 最省事；源走 CDN，不受 GitHub 直连影响）
winget install --id Cloudflare.cloudflared -e --source winget

# 1) 备选：从 GitHub 下载（多镜像轮换，直连不稳时自动换源）
powershell -ExecutionPolicy Bypass -File suluo\scripts\get-cloudflared.ps1

# 2) 登录 + 建 tunnel + 绑两个子域 + 重写 config.yml（会开浏览器授权一次）
powershell -ExecutionPolicy Bypass -File suluo\scripts\tunnel-setup.ps1

# 3) 起两个本地服务
powershell -ExecutionPolicy Bypass -File suluo\scripts\run-services.ps1

# 4) 前台跑 tunnel 验证（或加 -InstallService 装成 Windows 服务）
cloudflared tunnel --config deploy\config.yml run
```

装好后 `cloudflared` 在 `C:\Program Files (x86)\cloudflared\cloudflared.exe`（已在 PATH），
`tunnel-setup.ps1` 会自动优先用它，找不到再退回 `deploy\cloudflared.exe`。

`tunnel-setup.ps1` 内部等价于手工这三条：

```bash
cloudflared tunnel login
cloudflared tunnel create suluo
cloudflared tunnel route dns suluo api.xn--69wu37b.top
cloudflared tunnel route dns suluo s302.xn--69wu37b.top
```

`route dns` 会在 Cloudflare 里自动建 CNAME（指向 `<UUID>.cfargotunnel.com`），
**这两个子域不用手填 DNS**。前提是域名 NS 已经在 Cloudflare 托管。

### DNS 全貌（Cloudflare 面板）

| 记录 | 名称 | 值 | 代理 |
|---|---|---|---|
| A | `@` | `185.199.108.153` / `.109.153` / `.110.153` / `.111.153` | 仅 DNS（灰云） |
| CNAME | `www` | `adminqiming-02.github.io` | 仅 DNS |
| CNAME | `api` | `<UUID>.cfargotunnel.com` | 橙云（Tunnel 自动建） |
| CNAME | `s302` | `<UUID>.cfargotunnel.com` | 橙云（Tunnel 自动建） |

> 根域那 4 条 A 必须关掉 Cloudflare 代理（灰云），否则 Pages 的自签证书校验会失败。

### 备用：VPS + Nginx 反代

如果不跑 Tunnel，把 `server/` 丢到 VPS 上，用下面这套。


```bash
cd server
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
gunicorn -w 4 -b 127.0.0.1:8848 app:app
```

Nginx 反代 + HTTPS：

```nginx
server {
    listen 443 ssl http2;
    server_name api.溯落.top;

    location /api/ {
        proxy_pass http://127.0.0.1:8848;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 30s;
    }
}
```

部署完打开站点的 `/movie/` → 「本站解析（需后端）」→ 填 `https://api.溯落.top` → 点「测试连接」。

后端默认给所有响应加 `Access-Control-Allow-Origin: *`，并做每 IP 每分钟 60 次限流。

### 解析器现状

| 站点 | 状态 | 说明 |
|---|---|---|
| baidu | 可用 | 移动版优先，桌面版兜底 |
| bing | 可用 | 最稳 |
| sogou | 可用 | 结果偏百科/问答 |
| so360 | 可用 | 老站收录好 |
| douban | 可用 | 移动版搜索页，带评分 |
| nyaa / bt4g / btdig | 看网络 | 域名常换，部分网络不可达；超时会被 9s 总预算掐掉 |

聚合请求实测：全站约 8–9 秒、20–30 条；单站 2–4 秒。

---

## 六、GitHub 访问修复（hosts）

本机原来的 hosts 里有一批 `github*` 域名被指向 `127.0.0.1`（另一个工具写的 `#S302` 标记），
结果 `git`、下载 release、`winget` 拉 GitHub 来源全部失败。修复脚本：

```powershell
# 只看结果不写入
powershell -ExecutionPolicy Bypass -File scripts\fix-github-hosts.ps1 -DryRun

# 真写（会弹 UAC，自动备份 hosts）
powershell -ExecutionPolicy Bypass -File scripts\fix-github-hosts.ps1
```

它做的事：

1. 扫描 hosts 里所有 `github*` 行；
2. 用 DoH（doh.pub / 阿里 / Google）查真实 A 记录 —— **绕开被污染的本地 UDP DNS**；
3. 每个候选 IP 做一次带 SNI 的 TLS 握手（两次里成功一次才算可用）；
4. 把能通的 IP 写回 hosts，并 `ipconfig /flushdns`。

实测结论（2026-11，本机线路）：

| 域名 | 可用 IP | 说明 |
|---|---|---|
| github.com | 20.205.243.166 | `140.82.112-114.*` 与 `57.155.223.240` 当前全超时 |
| api.github.com | 20.205.243.168 | 200 正常 |
| codeload.github.com | 20.205.243.165 | clone 走这个 |
| raw.githubusercontent.com | 185.199.10x.133 | TLS 握手被重置，需镜像 |
| objects/release-assets | 185.199.10x.133 | release 下载可用 |

`git` 能连上但成功率大约 1/3（TLS 重置是概率性的），所以推送用重试脚本：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\push-retry.ps1 -Message "init: 溯落 blog"
```

`raw.githubusercontent.com` 被针对时，用镜像取文件：

```
https://cdn.jsdelivr.net/gh/用户/仓库@分支/路径
https://gh-proxy.com/https://raw.githubusercontent.com/用户/仓库/分支/路径
```

---

## 七、推代码

```bash
cd suluo
git commit -m "init: 溯落 blog"      # 文件已经 git add 好了
git push -u origin main              # 失败就上 scripts\push-retry.ps1
```

第一次 push 会要认证：用 GitHub 的 Personal Access Token 当密码（`repo` 权限），
或者装 `gh` 走 `gh auth login`。SSH 走 443 的写法：

```
# ~/.ssh/config
Host github.com
  HostName ssh.github.com
  Port 443
  User git
```

---

## 八、日常维护

### 加一篇新文章

1. 复制任意 `blog/xxx.html`，改标题、日期和正文。
2. 在 `blog/index.html` 和首页 `index.html` 的文章列表里各加一条 `<article class="post-item">`。
3. 顺手把 `sitemap.xml` 里加一行 `<url>`。
4. push。

### 改主题色

`assets/css/style.css` 顶部 `:root` 里的 `--brand` / `--brand-2` / `--brand-3` 三行。

### 换域名

1. 改 `CNAME` 文件为新域名的 punycode。
2. 改 `sitemap.xml`、`robots.txt` 里的域名。
3. 重新配置 DNS 与仓库 Pages 设置。

---

## 九、说明

- 站内工具页只做检索入口与官方链接导航，不转存安装包、不托管影视文件。
- 全站无统计脚本、无第三方追踪、无 CDN 依赖（离线也能开）。
- `assets/python/爱心.py` 为本地收藏脚本，仅供学习。
