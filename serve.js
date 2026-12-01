#!/usr/bin/env node
// PMO 手册 · 本地管理后台：node serve.js [端口]
// 阅读 + 编辑 + 章节管理 + 图片 + 一键发布（git push → GitHub Pages）
const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const ROOT = __dirname;
const PORT = +(process.argv[2] || 8900);
const BACKUP_DIR = path.join(ROOT, ".backups");
const IMG_DIR = path.join(ROOT, "assets", "images");

const EDITABLE = /^(ch[\w-]+|guide|glossary)\.html$/;
const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".pdf": "application/pdf",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp",
};

const json = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(obj)); };
const readBody = (req, limit = 20 * 1024 * 1024) => new Promise((resolve, reject) => {
  let size = 0; const chunks = [];
  req.on("data", c => { size += c.length; if (size > limit) { reject(new Error("内容过大")); req.destroy(); return; } chunks.push(c); });
  req.on("end", () => resolve(Buffer.concat(chunks)));
  req.on("error", reject);
});

function backup(file) {
  const fp = path.join(ROOT, file);
  if (!fs.existsSync(fp)) return null;
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const name = `${file}.${stamp}.bak`;
  fs.writeFileSync(path.join(BACKUP_DIR, name), fs.readFileSync(fp));
  const baks = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith(file + ".")).sort();
  while (baks.length > 20) fs.unlinkSync(path.join(BACKUP_DIR, baks.shift()));
  return name;
}

/* ---------- 章节数据读写 ---------- */
function readChapters() {
  const src = fs.readFileSync(path.join(ROOT, "assets/chapters.js"), "utf8");
  const groups = [];
  const gRe = /\{ part: "([^"]+)", items: \[([\s\S]*?)\]\}/g;
  let g;
  while ((g = gRe.exec(src))) {
    const items = [];
    const iRe = /\{ id: "([^"]+)", num: "([^"]+)", title: "([^"]+)", desc: "([^"]*)" \}/g;
    let m;
    while ((m = iRe.exec(g[2]))) items.push({ id: m[1], num: m[2], title: m[3], desc: m[4] });
    groups.push({ part: g[1], items });
  }
  return groups;
}
function writeChapters(groups) {
  // 重排章号：按顺序重新编号为 第 1..N 章
  let n = 0;
  const body = groups.map(g => {
    const items = g.items.map(it => {
      n += 1;
      return `    { id: "${it.id}", num: "第 ${n} 章", title: "${it.title}", desc: "${(it.desc || "").replace(/"/g, "”")}" },`;
    }).join("\n");
    return `  { part: "${g.part}", items: [\n${items}\n  ]},`;
  }).join("\n");
  const out = `// 章节目录数据 —— 全站导航与翻页共用\nconst CHAPTERS = [\n${body}\n];\n`;
  backup("assets/chapters.js".replace("/", "_"));
  fs.writeFileSync(path.join(ROOT, "assets/chapters.js"), out);
  // 同步各章 chapter-no / title 编号
  let idx = 0;
  groups.forEach(g => g.items.forEach(it => {
    idx += 1;
    const fp = path.join(ROOT, it.id + ".html");
    if (!fs.existsSync(fp)) return;
    let s = fs.readFileSync(fp, "utf8");
    s = s.replace(/<title>第 \d+ 章/, `<title>第 ${idx} 章`);
    s = s.replace(/CHAPTER \d+/, `CHAPTER ${String(idx).padStart(2, "0")}`);
    fs.writeFileSync(fp, s);
  }));
  // 同步 build.js 的 chaptersMeta
  const flat = groups.flatMap(g => g.items.map((it, i) => ({ id: it.id, part: i === 0 ? g.part : null })));
  const meta = flat.map(f => `  { id: "${f.id}", part: ${f.part ? `"${f.part}"` : "null"} },`).join("\n");
  let b = fs.readFileSync(path.join(ROOT, "build.js"), "utf8");
  b = b.replace(/const chaptersMeta = \[[\s\S]*?\];/, `const chaptersMeta = [\n${meta}\n];`);
  fs.writeFileSync(path.join(ROOT, "build.js"), b);
}

/* ---------- 新章模板 ---------- */
function chapterTemplate(id, title, intro) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<script>try{if(localStorage.getItem("pmo_theme")==="dark")document.documentElement.dataset.theme="dark";}catch(e){}</script>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>第 99 章 ${title} · PMO 工作手册</title>
<meta name="description" content="${(intro || title).slice(0, 100)}">
<meta name="author" content="天迟同学">
<meta property="og:type" content="article">
<meta property="og:title" content="${title} · PMO 工作手册">
<meta property="og:site_name" content="PMO 工作手册">
<link rel="stylesheet" href="assets/style.css">
</head>
<body data-page="${id}">
<button class="menu-toggle" id="menu-toggle">☰</button>
<div class="sidebar-mask" id="sidebar-mask"></div>

<div class="layout">
<aside class="sidebar" id="site-nav"></aside>
<main class="main">
<div class="content">

<header class="chapter-head">
  <div class="chapter-no">CHAPTER 99</div>
  <h1>${title}</h1>
  <p class="chapter-intro">${intro || "（本章导语，点击编辑按钮开始写作）"}</p>
</header>

<h2><span class="sec-num"></span>第一节</h2>
<p>正文从这里开始。打开本页后点右下角 ✎ 进入编辑模式。</p>

<div class="chapter-summary">
  <h2>本章要点</h2>
  <ul>
    <li>要点一</li>
  </ul>
</div>

<nav class="pager" id="pager"></nav>
</div>
<footer class="site-footer">PMO 工作手册 · 用通俗的语言，讲专业的项目管理</footer>
</main>
</div>

<script src="assets/chapters.js"></script>
<script src="assets/app.js"></script>
<script src="assets/edit.js"></script>
</body>
</html>
`;
}

/* ---------- 正文保存 ---------- */
function saveContent(file, innerHtml) {
  const fp = path.join(ROOT, file);
  const src = fs.readFileSync(fp, "utf8");
  const OPEN = '<div class="content">';
  const CLOSE_MARK = '<footer class="site-footer">';
  const start = src.indexOf(OPEN);
  const end = src.indexOf(CLOSE_MARK);
  if (start < 0 || end < 0) throw new Error("页面结构不符合预期");
  const bak = backup(file);
  let body = innerHtml.trim();
  if (!body.includes('id="pager"')) body += '\n\n<nav class="pager" id="pager"></nav>';
  fs.writeFileSync(fp, src.slice(0, start + OPEN.length) + "\n\n" + body + "\n" + src.slice(end));
  return { backup: bak };
}

const run = (cmd, args, opts = {}) => new Promise((resolve) => {
  execFile(cmd, args, { cwd: ROOT, timeout: 120000, env: { ...process.env, ...opts.env } },
    (err, stdout, stderr) => resolve({ ok: !err, stdout, stderr: stderr || (err ? err.message : "") }));
});

/* ---------- HTTP ---------- */
const server = http.createServer(async (req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  try {
    /* ===== API ===== */
    if (urlPath === "/api/status") return json(res, 200, { ok: true, editable: true });

    if (urlPath === "/api/chapters") return json(res, 200, { ok: true, groups: readChapters() });

    if (urlPath === "/api/save" && req.method === "POST") {
      const { file, html } = JSON.parse(await readBody(req));
      if (!EDITABLE.test(file || "")) return json(res, 400, { ok: false, error: "该文件不允许编辑" });
      if (typeof html !== "string" || html.length < 50) return json(res, 400, { ok: false, error: "内容为空或过短" });
      return json(res, 200, { ok: true, ...saveContent(file, html) });
    }

    // 新建章节 {title, intro, part, afterId}
    if (urlPath === "/api/chapter/create" && req.method === "POST") {
      const { title, intro, part, afterId } = JSON.parse(await readBody(req));
      if (!title) return json(res, 400, { ok: false, error: "标题必填" });
      const groups = readChapters();
      // 生成不冲突的 id
      let seq = 1, id;
      const used = new Set(groups.flatMap(g => g.items.map(i => i.id)));
      do { id = "chx" + String(seq++).padStart(2, "0"); } while (used.has(id));
      fs.writeFileSync(path.join(ROOT, id + ".html"), chapterTemplate(id, title, intro));
      const item = { id, num: "第 99 章", title, desc: intro || "" };
      const g = groups.find(x => x.part === part) || groups[groups.length - 1];
      const at = afterId ? g.items.findIndex(i => i.id === afterId) : -1;
      if (at >= 0) g.items.splice(at + 1, 0, item); else g.items.push(item);
      writeChapters(groups);
      return json(res, 200, { ok: true, id });
    }

    // 修改章节元信息 {id, title, desc} / 移动 {id, dir} / 删除 {id}
    if (urlPath === "/api/chapter/update" && req.method === "POST") {
      const { id, title, desc } = JSON.parse(await readBody(req));
      const groups = readChapters();
      for (const g of groups) for (const it of g.items) if (it.id === id) {
        if (title) {
          it.title = title;
          const fp = path.join(ROOT, id + ".html");
          let s = fs.readFileSync(fp, "utf8");
          s = s.replace(/(<title>第 \d+ 章 ).*?( · PMO 工作手册<\/title>)/, `$1${title}$2`);
          s = s.replace(/(<header class="chapter-head">[\s\S]*?<h1>).*?(<\/h1>)/, `$1${title}$2`);
          fs.writeFileSync(fp, s);
        }
        if (desc !== undefined) it.desc = desc;
      }
      writeChapters(groups);
      return json(res, 200, { ok: true });
    }

    if (urlPath === "/api/chapter/move" && req.method === "POST") {
      const { id, dir } = JSON.parse(await readBody(req)); // dir: -1 上移 / 1 下移
      const groups = readChapters();
      outer: for (const g of groups) {
        const i = g.items.findIndex(it => it.id === id);
        if (i < 0) continue;
        const j = i + (dir < 0 ? -1 : 1);
        if (j >= 0 && j < g.items.length) { [g.items[i], g.items[j]] = [g.items[j], g.items[i]]; }
        break outer;
      }
      writeChapters(groups);
      return json(res, 200, { ok: true });
    }

    if (urlPath === "/api/chapter/delete" && req.method === "POST") {
      const { id } = JSON.parse(await readBody(req));
      const groups = readChapters();
      let found = false;
      for (const g of groups) {
        const i = g.items.findIndex(it => it.id === id);
        if (i >= 0) { g.items.splice(i, 1); found = true; }
      }
      if (!found) return json(res, 404, { ok: false, error: "章节不存在" });
      const fn = id + ".html";
      backup(fn);
      // 软删除：移入 .backups 而不是物理删除
      fs.renameSync(path.join(ROOT, fn), path.join(BACKUP_DIR, fn + ".deleted"));
      writeChapters(groups);
      return json(res, 200, { ok: true, note: "文件已移入 .backups/" + fn + ".deleted，可手动恢复" });
    }

    // 图片上传：POST /api/upload  body=二进制，query: name=xx.png
    if (urlPath === "/api/upload" && req.method === "POST") {
      const q = new URLSearchParams(req.url.split("?")[1] || "");
      const raw = (q.get("name") || "image.png");
      const ext = path.extname(raw).toLowerCase();
      if (![".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"].includes(ext))
        return json(res, 400, { ok: false, error: "仅支持 png/jpg/gif/webp/svg" });
      const buf = await readBody(req);
      if (!buf.length) return json(res, 400, { ok: false, error: "空文件" });
      if (!fs.existsSync(IMG_DIR)) fs.mkdirSync(IMG_DIR, { recursive: true });
      const safe = Date.now() + "-" + raw.replace(/[^\w.\-]/g, "_");
      fs.writeFileSync(path.join(IMG_DIR, safe), buf);
      return json(res, 200, { ok: true, url: "assets/images/" + safe });
    }

    if (urlPath === "/api/images") {
      const list = fs.existsSync(IMG_DIR)
        ? fs.readdirSync(IMG_DIR).filter(f => !f.startsWith(".")).map(f => "assets/images/" + f) : [];
      return json(res, 200, { ok: true, images: list });
    }

    if (urlPath === "/api/rebuild" && req.method === "POST") {
      const r = await run("node", [path.join(ROOT, "build.js")]);
      return json(res, r.ok ? 200 : 500, { ok: r.ok, log: (r.stdout + r.stderr).slice(-1200) });
    }

    // 一键发布：lint+build → git add/commit/push
    if (urlPath === "/api/publish" && req.method === "POST") {
      const { message } = JSON.parse(await readBody(req).then(b => b.toString() || "{}"));
      const b = await run("node", [path.join(ROOT, "build.js")]);
      if (!b.ok) return json(res, 500, { ok: false, step: "build", error: (b.stdout + b.stderr).slice(-1200) });
      await run("git", ["add", "-A"]);
      const st = await run("git", ["status", "--porcelain"]);
      if (!st.stdout.trim()) return json(res, 200, { ok: true, note: "没有变更，无需发布" });
      const msg = message || ("内容更新 " + new Date().toLocaleString("zh-CN"));
      const c = await run("git", ["commit", "-m", msg]);
      if (!c.ok) return json(res, 500, { ok: false, step: "commit", error: c.stderr.slice(-800) });
      const p = await run("git", ["push", "origin", "main"]);
      if (!p.ok) return json(res, 500, { ok: false, step: "push", error: p.stderr.slice(-800) });
      return json(res, 200, { ok: true, note: "已推送，GitHub Pages 正在部署（约 1 分钟生效）", commit: msg });
    }

    if (urlPath === "/api/publish-status") {
      const st = await run("git", ["status", "--porcelain"]);
      const log = await run("git", ["log", "-1", "--format=%h %s (%cr)"]);
      return json(res, 200, { ok: true, dirty: !!st.stdout.trim(), changes: st.stdout.trim().split("\n").filter(Boolean), last: log.stdout.trim() });
    }

    /* ===== 静态 ===== */
    let fp = path.join(ROOT, urlPath === "/" ? "index.html" : urlPath.slice(1));
    if (!fp.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end("404"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(fp)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(fs.readFileSync(fp));
  } catch (e) {
    return json(res, 500, { ok: false, error: e.message });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`PMO 手册后台已启动: http://127.0.0.1:${PORT}/admin.html`);
  console.log(`阅读入口:            http://127.0.0.1:${PORT}/`);
});
