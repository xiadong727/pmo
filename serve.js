#!/usr/bin/env node
// 本地阅读 + 编辑服务：node serve.js [端口]
// - 静态托管全站
// - POST /api/save    {file, html}  把编辑后的正文写回章节源文件（先备份到 .backups/）
// - POST /api/rebuild 重跑 lint + build（print.html / 单文件版同步更新）
// - GET  /api/status  探活（前端用它判断编辑模式是否可用）
const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const ROOT = __dirname;
const PORT = +(process.argv[2] || 8900);
const BACKUP_DIR = path.join(ROOT, ".backups");

// 允许被编辑的文件白名单：章节页 + 导读 + 术语表
const EDITABLE = /^(ch[0-9]+b?|guide|glossary)\.html$/;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".pdf": "application/pdf",
  ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
};

function json(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", c => {
      size += c.length;
      if (size > 5 * 1024 * 1024) { reject(new Error("body too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

// 把编辑后的内层 HTML 写回源文件的 .content 容器
function saveContent(file, innerHtml) {
  const fp = path.join(ROOT, file);
  const src = fs.readFileSync(fp, "utf8");

  const OPEN = '<div class="content">';
  const CLOSE_MARK = '<footer class="site-footer">';
  const start = src.indexOf(OPEN);
  const end = src.indexOf(CLOSE_MARK);
  if (start < 0 || end < 0) throw new Error("页面结构不符合预期（缺少 content 容器）");

  // 备份
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  fs.writeFileSync(path.join(BACKUP_DIR, `${file}.${stamp}.bak`), src);
  // 只保留每个文件最近 20 份备份
  const baks = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith(file + ".")).sort();
  while (baks.length > 20) fs.unlinkSync(path.join(BACKUP_DIR, baks.shift()));

  // 编辑态会移除 pager 内容，这里确保保留空的 pager 容器结构
  let body = innerHtml.trim();
  if (!body.includes('id="pager"')) {
    body += '\n\n<nav class="pager" id="pager"></nav>';
  }
  const next = src.slice(0, start + OPEN.length) + "\n\n" + body + "\n" + src.slice(end);
  fs.writeFileSync(fp, next);
  return { backup: `${file}.${stamp}.bak` };
}

const server = http.createServer(async (req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);

  // ---- API ----
  if (urlPath === "/api/status") return json(res, 200, { ok: true, editable: true });

  if (urlPath === "/api/save" && req.method === "POST") {
    try {
      const { file, html } = JSON.parse(await readBody(req));
      if (!EDITABLE.test(file || "")) return json(res, 400, { ok: false, error: "该文件不允许编辑" });
      if (typeof html !== "string" || html.length < 50) return json(res, 400, { ok: false, error: "内容为空或过短，已拒绝保存" });
      const r = saveContent(file, html);
      return json(res, 200, { ok: true, ...r });
    } catch (e) { return json(res, 500, { ok: false, error: e.message }); }
  }

  if (urlPath === "/api/rebuild" && req.method === "POST") {
    execFile("node", [path.join(ROOT, "build.js")], { cwd: ROOT }, (err, stdout, stderr) => {
      if (err) return json(res, 500, { ok: false, error: (stderr || err.message).slice(-800) });
      return json(res, 200, { ok: true, log: stdout.slice(-800) });
    });
    return;
  }

  // ---- 静态文件 ----
  let fp = path.join(ROOT, urlPath === "/" ? "index.html" : urlPath.slice(1));
  if (!fp.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end("404"); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(fp)] || "application/octet-stream", "Cache-Control": "no-store" });
  res.end(fs.readFileSync(fp));
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`PMO 手册阅读/编辑服务已启动: http://127.0.0.1:${PORT}`);
  console.log(`编辑模式：打开任一章节，点右下角 ✎ 按钮；保存自动备份到 .backups/`);
});
