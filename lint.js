#!/usr/bin/env node
// 全书一致性校验：编号 / 交叉引用 / 链接 / 统计数字
const fs = require("fs");
const path = require("path");
const ROOT = __dirname;

let errors = [], warns = [];

// 导航数据
const chaptersJs = fs.readFileSync(path.join(ROOT, "assets/chapters.js"), "utf8");
const navIds = [...chaptersJs.matchAll(/id: "([^"]+)"/g)].map(m => m[1]);
const navNums = [...chaptersJs.matchAll(/num: "第 (\d+) 章"/g)].map(m => +m[1]);

// 1. 导航章号连续
navNums.forEach((n, i) => {
  if (n !== i + 1) errors.push(`导航章号不连续: 第 ${i + 1} 位是 "第 ${n} 章"`);
});

// 2. 每章文件存在 + 章内编号检查
const numById = {};
[...chaptersJs.matchAll(/id: "([^"]+)", num: "第 (\d+) 章"/g)].forEach(m => numById[m[1]] = +m[2]);

let totalCases = 0, totalPrinciples = 0, totalChars = 0;
for (const id of navIds) {
  const fn = path.join(ROOT, id + ".html");
  if (!fs.existsSync(fn)) { errors.push(`章节文件缺失: ${id}.html`); continue; }
  const s = fs.readFileSync(fn, "utf8");
  const num = numById[id];

  // chapter-no 与导航一致
  const cn = s.match(/<div class="chapter-no">CHAPTER (\d+)/);
  if (cn && +cn[1] !== num) errors.push(`${id}.html chapter-no=CHAPTER ${cn[1]}，导航是第 ${num} 章`);

  // title 与导航一致
  const ti = s.match(/<title>第 (\d+) 章/);
  if (ti && +ti[1] !== num) errors.push(`${id}.html <title> 是第 ${ti[1]} 章，导航是第 ${num} 章`);

  // sec-num 前缀一致且连续
  const secs = [...s.matchAll(/<span class="sec-num">(\d+)\.(\d+)<\/span>/g)];
  secs.forEach((m, i) => {
    if (+m[1] !== num) errors.push(`${id}.html 小节 ${m[1]}.${m[2]} 前缀应为 ${num}`);
    if (+m[2] !== i + 1) errors.push(`${id}.html 小节序号不连续: 第 ${i + 1} 个是 ${m[1]}.${m[2]}`);
  });

  totalCases += (s.match(/cp cp-bg/g) || []).length;
  totalPrinciples += (s.match(/principle-label/g) || []).length;
  totalChars += s.replace(/<[^>]+>/g, "").replace(/\s/g, "").length;

  // 交叉引用的"第 X 章"必须存在
  const body = s.replace(/<title>[\s\S]*?<\/title>/, "");
  for (const m of body.matchAll(/第 (\d+) 章/g)) {
    const n = +m[1];
    if (n < 1 || n > navIds.length) errors.push(`${id}.html 引用了不存在的第 ${n} 章`);
  }

  // 内链文件存在
  for (const m of s.matchAll(/href="((?:ch[\w]+|guide|glossary|print|index)\.html)/g)) {
    if (!fs.existsSync(path.join(ROOT, m[1]))) errors.push(`${id}.html 链接目标不存在: ${m[1]}`);
  }
}

// 3. 首页统计数字一致性（案例口径 = 四段式 + 困境场景 + 主线站点）
const idx = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
let totalScenes = 0, totalMainline = 0;
for (const id of navIds) {
  const s = fs.readFileSync(path.join(ROOT, id + ".html"), "utf8");
  totalScenes += (s.match(/callout-title">场景/g) || []).length;
  totalMainline += (s.match(/ml-badge/g) || []).length;
}
const caseTotal = totalCases + totalScenes + totalMainline;
const statCh = idx.match(/<div class="stat-num">(\d+)<\/div><div class="stat-label">章节/);
if (statCh && +statCh[1] !== navIds.length)
  errors.push(`首页统计"章节=${statCh[1]}"，实际 ${navIds.length} 章`);
const statCase = idx.match(/<div class="stat-num">(\d+)\+<\/div><div class="stat-label">实战案例/);
if (statCase && caseTotal < +statCase[1])
  errors.push(`首页统计"案例 ${statCase[1]}+"，实际案例总数 ${caseTotal}（四段式${totalCases}+场景${totalScenes}+主线${totalMainline}）`);

// 4. 首页内链（排除 JS 模板字符串）
for (const m of idx.matchAll(/href="([^"#$]+\.html)/g)) {
  if (!fs.existsSync(path.join(ROOT, decodeURIComponent(m[1]))))
    errors.push(`index.html 链接目标不存在: ${m[1]}`);
}

console.log(`校验: ${navIds.length} 章 · 四段式案例 ${totalCases} · 原理注 ${totalPrinciples} · 全书约 ${Math.round(totalChars/1000)}k 字`);
warns.forEach(w => console.log("  ⚠ " + w));
if (errors.length) {
  errors.forEach(e => console.error("  ✘ " + e));
  console.error(`✘ 校验失败：${errors.length} 个问题`);
  process.exit(1);
}
console.log("✔ 全书一致性校验通过");
