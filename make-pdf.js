#!/usr/bin/env node
// 生成带页码的全书 PDF：node make-pdf.js
// 依赖：macOS 上的 Chrome；先构建 print.html，再经 CDP printToPDF 输出。
// outline 书签依赖 Chrome 的 generateDocumentOutline（基于 h1/h2 标签自动生成）。
const { spawn, execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const http = require("http");

const ROOT = __dirname;
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = path.join(ROOT, "PMO工作手册.pdf");
const PORT = 9341;
const SRV = 8942;

execSync("node " + path.join(ROOT, "build.js"), { stdio: "inherit" });

// 静态服务（file:// 下部分资源策略受限，走 http 更稳）
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  const fp = path.join(ROOT, urlPath === "/" ? "index.html" : urlPath.slice(1));
  if (!fp.startsWith(ROOT) || !fs.existsSync(fp)) { res.writeHead(404); return res.end(); }
  const ext = path.extname(fp);
  const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript" }[ext] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": mime });
  res.end(fs.readFileSync(fp));
}).listen(SRV, "127.0.0.1");

const chrome = spawn(CHROME, [
  "--headless=new", "--disable-gpu", "--no-first-run",
  `--remote-debugging-port=${PORT}`,
  "--user-data-dir=/tmp/pmo-pdf-" + Date.now(),
  "about:blank",
], { stdio: "ignore" });

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  let target;
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find(t => t.type === "page");
      if (target) break;
    } catch (e) {}
    await sleep(150);
  }
  if (!target) throw new Error("Chrome CDP 未就绪");

  const sock = new WebSocket(target.webSocketDebuggerUrl); // Node 22+ 原生 WebSocket
  let id = 0; const pending = new Map();
  sock.addEventListener("message", ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  await new Promise(r => sock.addEventListener("open", r));
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id; pending.set(i, m => m.error ? rej(new Error(m.error.message)) : res(m.result));
    sock.send(JSON.stringify({ id: i, method, params }));
  });

  await send("Page.enable");
  await send("Page.navigate", { url: `http://127.0.0.1:${SRV}/print.html` });
  await sleep(3000);

  const headerTemplate = `
    <div style="width:100%;font-size:8px;color:#8a90a0;padding:0 16mm;display:flex;justify-content:space-between;font-family:'PingFang SC',sans-serif;">
      <span>PMO 工作手册</span><span>项目管理办公室实战指南</span>
    </div>`;
  const footerTemplate = `
    <div style="width:100%;font-size:8px;color:#8a90a0;text-align:center;font-family:'PingFang SC',sans-serif;">
      第 <span class="pageNumber"></span> 页 / 共 <span class="totalPages"></span> 页
    </div>`;

  const r = await send("Page.printToPDF", {
    printBackground: true,
    paperWidth: 8.27, paperHeight: 11.69,           // A4 inch
    marginTop: 0.71, marginBottom: 0.67,            // 18mm/17mm
    marginLeft: 0.63, marginRight: 0.63,            // 16mm
    displayHeaderFooter: true,
    headerTemplate, footerTemplate,
    generateDocumentOutline: true,                  // PDF 书签（按标题层级）
    transferMode: "ReturnAsBase64",
  });
  fs.writeFileSync(OUT, Buffer.from(r.data, "base64"));
  const kb = Math.round(fs.statSync(OUT).size / 1024);
  const pages = (fs.readFileSync(OUT).toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
  console.log(`✔ 已生成 ${path.basename(OUT)} · ${pages} 页 · ${kb} KB（含页码与书签）`);

  sock.close(); chrome.kill(); server.close();
  process.exit(0);
})().catch(e => { console.error("✘", e.message); chrome.kill(); server.close(); process.exit(1); });
