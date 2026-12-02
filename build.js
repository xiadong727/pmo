#!/usr/bin/env node
// 构建脚本：从各章抽取正文，产出 ① 全书 PDF 导出页 print.html  ② 单文件版
// 构建前先跑一致性校验（lint.js），失败即中止
require("child_process").execSync("node " + __dirname + "/lint.js", { stdio: "inherit" });
const fs = require("fs");
const path = require("path");
const ROOT = __dirname;

const chaptersMeta = [
  { id: "ch01", part: "第一篇 · 认知篇" },
  { id: "ch02", part: null },
  { id: "ch03", part: "第二篇 · 实战篇" },
  { id: "ch04", part: null },
  { id: "ch05", part: null },
  { id: "ch06", part: null },
  { id: "ch07", part: null },
  { id: "ch08", part: null },
  { id: "ch09b", part: null },
  { id: "ch09", part: "第三篇 · 进阶篇" },
  { id: "ch10", part: null },
  { id: "ch11", part: "第四篇 · 锦囊篇" },
  { id: "ch12", part: null },
  { id: "ch13", part: "第五篇 · 战役篇" },
  { id: "ch14", part: null },
  { id: "ch15", part: "第六篇 · 未来篇" },
];

const css = fs.readFileSync(path.join(ROOT, "assets/style.css"), "utf8");
const chaptersJs = fs.readFileSync(path.join(ROOT, "assets/chapters.js"), "utf8");

// 从章节 HTML 的 <body> 中抽取 <div class="content"> ... 到 footer 之前的正文
function extractBody(html) {
  const start = html.indexOf('<div class="content">');
  const endMarker = '<footer class="site-footer">';
  const end = html.indexOf(endMarker);
  if (start < 0 || end < 0) throw new Error("结构解析失败");
  let inner = html.slice(start + '<div class="content">'.length, end);
  // 去掉翻页导航
  inner = inner.replace(/<nav class="pager" id="pager"><\/nav>\s*/g, "");
  // 闭合 content 的 </div> 属于容器本身，已在上方切片内包含在末尾，裁掉最后一个 </div>
  inner = inner.replace(/<\/div>\s*$/, "");
  return inner.trim();
}

const bodies = chaptersMeta.map((c, i) => {
  const html = fs.readFileSync(path.join(ROOT, c.id + ".html"), "utf8");
  let body = extractBody(html);
  let partBanner = "";
  if (c.part) {
    partBanner = `<div class="print-part">${c.part}</div>`;
  }
  return `${partBanner}<section class="print-chapter" id="${c.id}">${body}</section>`;
});

const totalBody = bodies.join("\n");

// ---------- 公共打印样式 ----------
const printCSS = `
/* ===== 全书导出 / 打印专用 ===== */
.print-toolbar {
  position: sticky; top: 0; z-index: 100;
  background: #16324a; color: #fff;
  padding: 12px 24px;
  display: flex; align-items: center; gap: 16px; flex-wrap: wrap;
  font-size: 14px;
}
.print-toolbar .pt-title { font-family: var(--serif); font-size: 16px; font-weight: 700; letter-spacing: 1px; }
.print-toolbar .pt-spacer { flex: 1; }
.print-toolbar .pt-btn {
  background: var(--gold); color: #fff; border: none; cursor: pointer;
  padding: 8px 20px; border-radius: 100px; font-size: 14px; letter-spacing: 1px;
  text-decoration: none;
}
.print-toolbar .pt-btn:hover { background: #a9772f; }
.print-toolbar .pt-hint { color: #9fb4c8; font-size: 12px; }

.print-page {
  max-width: 820px; margin: 0 auto; padding: 40px 48px 80px;
  background: #fff;
}
.print-cover {
  text-align: center; padding: 90px 20px 70px;
  border-bottom: 3px double var(--border); margin-bottom: 40px;
}
.print-cover .pc-kicker { letter-spacing: 6px; font-size: 13px; color: var(--gold); margin-bottom: 18px; }
.print-cover h1 { font-family: var(--serif); font-size: 40px; color: var(--accent-deep); letter-spacing: 4px; margin-bottom: 14px; }
.print-cover .pc-sub { color: var(--ink-soft); font-size: 15px; line-height: 2; }

.print-part {
  font-family: var(--serif); font-size: 22px; color: var(--gold);
  text-align: center; letter-spacing: 4px;
  margin: 40px 0 8px; padding: 18px 0;
  border-top: 1px solid var(--border); border-bottom: 1px solid var(--border);
}
.print-chapter { padding-top: 8px; }
.print-chapter + .print-chapter { }

/* 打印时每个一级标题前分页 */
@media print {
  @page { size: A4; margin: 18mm 16mm; }
  .print-toolbar { display: none !important; }
  .print-page { max-width: 100%; padding: 0; }
  .print-cover { padding: 60px 0 40px; page-break-after: always; }
  .print-part { page-break-before: always; page-break-after: avoid; }
  .print-chapter { page-break-before: always; }
  .print-chapter:first-of-type, .print-part + .print-chapter { page-break-before: auto; }
  .chapter-head { page-break-after: avoid; }
  .content h2 { page-break-after: avoid; }
  .callout, .step, table, .qa, .quote { page-break-inside: avoid; }
  .sidebar, .menu-toggle, .site-footer, .pager { display: none !important; }
  body { background: #fff; font-size: 12.5px; line-height: 1.75; }
  .content h1 { font-size: 26px; }
  .content h2 { font-size: 20px; margin-top: 28px; }
  .content h3 { font-size: 16px; }
  a { color: var(--ink); text-decoration: none; border: none; }
  .chapter-summary { background: #f4f7f9 !important; color: var(--ink) !important; border: 1px solid #d8e2ea; }
  .chapter-summary h2 { color: var(--accent-deep) !important; }
  .chapter-summary ul { color: var(--ink-soft) !important; }
}
`;

// ---------- ① 全书 PDF 导出页 print.html ----------
const printHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<script>try{if(localStorage.getItem("pmo_theme")==="dark")document.documentElement.dataset.theme="dark";}catch(e){}</script>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>PMO 工作手册 · 全书阅读与导出</title>
<meta name="description" content="PMO 工作手册全书连续排版，支持一键导出 A4 PDF。">
<link rel="stylesheet" href="assets/style.css">
<style>${printCSS}</style>
</head>
<body data-page="print">
<div class="print-toolbar">
  <span class="pt-title">PMO 工作手册 · 全书</span>
  <span class="pt-hint">可直接下载成品 PDF（含页码书签），或用浏览器打印自定义导出</span>
  <span class="pt-spacer"></span>
  <a class="pt-btn" href="index.html">返回首页</a>
  <a class="pt-btn" href="PMO工作手册.pdf" download>下载 PDF</a>
  <button class="pt-btn" onclick="window.print()">打印 / 另存 PDF</button>
</div>
<div class="print-page">
  <div class="print-cover">
    <div class="pc-kicker">PMO HANDBOOK</div>
    <h1>PMO 工作手册</h1>
    <div class="pc-sub">项目管理办公室实战指南<br>做什么 · 怎么做 · 为什么这么做 · 踩坑了怎么办</div>
  </div>
  <div class="content">
${totalBody}
  </div>
</div>
</body>
</html>
`;

fs.writeFileSync(path.join(ROOT, "print.html"), printHtml, "utf8");

// ---------- ② 单文件版：内联 CSS + 全部章节 + 导航导航折叠 ----------
// 简化：单文件版把全书拼进一个页面，顶部放目录，正文连续；内联样式
const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
// 提取首页目录渲染数据（用 chapters.js 的数据）
const navList = chaptersMeta.map((c) => {
  const m = fs.readFileSync(path.join(ROOT, c.id + ".html"), "utf8");
  const title = (m.match(/<h1>(.*?)<\/h1>/) || [])[1] || c.id;
  const num = (m.match(/<div class="chapter-no">(.*?)<\/div>/) || [])[1] || "";
  return { id: c.id, title, num };
});
const navItemsHtml = navList.map((n) =>
  `<a class="sf-nav-item" href="#${n.id}">${n.num.replace(/ · .*/, "")} · ${n.title}</a>`
).join("\n");

const singleHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>PMO 工作手册（单文件版）</title>
<style>${css}
${printCSS}
/* 单文件版额外 */
.sf-toc { max-width: 820px; margin: 0 auto; padding: 40px 48px 10px; }
.sf-toc h2 { font-family: var(--serif); color: var(--accent-deep); font-size: 24px; margin-bottom: 16px; }
.sf-nav { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px,1fr)); gap: 8px; }
.sf-nav-item { display: block; padding: 8px 12px; background: #fbfaf6; border: 1px solid var(--border); border-radius: 8px; text-decoration: none; color: var(--ink-soft); font-size: 14px; }
.sf-nav-item:hover { background: var(--accent-soft); color: var(--accent-deep); border-color: var(--accent); }
@media (max-width: 640px){ .sf-toc, .print-page { padding: 24px 20px; } }
</style>
</head>
<body>
<div class="sf-toc">
  <h2>PMO 工作手册 · 全书目录</h2>
  <div class="sf-nav">
${navItemsHtml}
  </div>
</div>
<div class="print-page">
  <div class="content">
${totalBody}
  </div>
</div>
</body>
</html>
`;

fs.writeFileSync(path.join(ROOT, "PMO工作手册-单文件版.html"), singleHtml, "utf8");

console.log("构建完成：");
console.log("  print.html  ", fs.statSync(path.join(ROOT,"print.html")).size, "bytes");
console.log("  PMO工作手册-单文件版.html ", fs.statSync(path.join(ROOT,"PMO工作手册-单文件版.html")).size, "bytes");
console.log("  章节数:", chaptersMeta.length);
