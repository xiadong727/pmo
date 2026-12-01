// 全站交互：导航、翻页、章内目录、进度、深色模式、响应式表格
(function () {
  const flat = [];
  CHAPTERS.forEach(g => g.items.forEach(it => flat.push(it)));
  const page = document.body.dataset.page || "";
  const content = document.querySelector(".content") || document.querySelector(".doc-page");

  /* ---------- 主题（尽早应用，配合 head 内联脚本防闪烁） ---------- */
  const root = document.documentElement;
  try {
    if (localStorage.getItem("pmo_theme") === "dark") root.dataset.theme = "dark";
  } catch (e) {}

  /* ---------- 章内 h2 编号化 ---------- */
  const headings = content ? Array.from(content.querySelectorAll("h2")) : [];
  // 「本章要点」这类总结不作为目录项
  const tocHeads = headings.filter(h => !h.closest(".chapter-summary"));
  tocHeads.forEach((h, i) => {
    if (!h.id) h.id = "sec-" + (i + 1);
  });

  /* ---------- 侧边栏 ---------- */
  const nav = document.getElementById("site-nav");
  if (nav) {
    let html = '<a class="brand" href="index.html">' +
      '<div class="brand-title">PMO 工作手册</div>' +
      '<div class="brand-sub">项目管理办公室实战指南</div></a>';
    CHAPTERS.forEach((g, gi) => {
      html += `<div class="nav-group-label collapsible" data-group="${gi}">${g.part}</div>`;
      html += '<div class="nav-group-items">';
      g.items.forEach(it => {
        const active = it.id === page;
        html += `<a class="nav-item${active ? " active" : ""}" href="${it.id}.html">` +
          `<span class="nav-num">${it.num.replace("第 ", "").replace(" 章", "")}</span>` +
          `<span>${it.title}</span></a>`;
        if (active && tocHeads.length) {
          html += '<ul class="sub-nav">';
          tocHeads.forEach(h => {
            const label = (h.textContent || "").replace(/^\s*[\d.]+\s*/, "").trim();
            html += `<li><a class="sub-nav-item" href="#${h.id}" data-target="${h.id}">${label}</a></li>`;
          });
          html += '</ul>';
        }
      });
      html += '</div>';
    });
    html += '<div class="nav-foot">' +
      '<a href="guide.html">如何使用本书</a>' +
      '<a href="glossary.html">术语表</a>' +
      '<a href="print.html">全书 PDF 导出</a>' +
      '<a href="index.html#changelog">更新日志</a>' +
      '</div>';
    nav.innerHTML = html;

    // 分组折叠
    nav.querySelectorAll(".nav-group-label.collapsible").forEach(label => {
      label.addEventListener("click", () => {
        const items = label.nextElementSibling;
        if (!items) return;
        const collapsed = label.classList.toggle("collapsed");
        items.style.display = collapsed ? "none" : "";
      });
    });

    const activeEl = nav.querySelector(".nav-item.active");
    if (activeEl) activeEl.scrollIntoView({ block: "center" });
  }

  /* ---------- 章内目录（正文顶部，移动端主力） ---------- */
  const head = content ? content.querySelector(".chapter-head") : null;
  if (head && tocHeads.length > 4) {
    const details = document.createElement("details");
    details.className = "chapter-toc";
    details.open = window.innerWidth > 900;
    let list = '<summary>本章目录（' + tocHeads.length + ' 节）</summary><ol>';
    tocHeads.forEach(h => {
      const label = (h.textContent || "").replace(/^\s*[\d.]+\s*/, "").trim();
      list += `<li><a href="#${h.id}">${label}</a></li>`;
    });
    list += "</ol>";
    details.innerHTML = list;
    head.insertAdjacentElement("afterend", details);
  }

  /* ---------- 阅读时长 ---------- */
  if (head && content) {
    const intro = head.querySelector(".chapter-intro");
    const chars = (content.textContent || "").replace(/\s/g, "").length;
    const mins = Math.max(1, Math.round(chars / 380));
    const rt = document.createElement("span");
    rt.className = "read-time";
    rt.textContent = "约 " + mins + " 分钟读完 · 全文约 " + chars + " 字";
    (intro || head).insertAdjacentElement("afterend", rt);
  }

  /* ---------- 翻页 ---------- */
  const pager = document.getElementById("pager");
  if (pager && page) {
    const idx = flat.findIndex(it => it.id === page);
    let html = "";
    if (idx > 0) {
      const p = flat[idx - 1];
      html += `<a class="prev" href="${p.id}.html"><span class="pager-label">← 上一章</span><span class="pager-title">${p.num} ${p.title}</span></a>`;
    }
    if (idx >= 0 && idx < flat.length - 1) {
      const n = flat[idx + 1];
      html += `<a class="next" href="${n.id}.html"><span class="pager-label">下一章 →</span><span class="pager-title">${n.num} ${n.title}</span></a>`;
    }
    pager.innerHTML = html;
  }

  /* ---------- 移动端菜单 ---------- */
  const toggle = document.getElementById("menu-toggle");
  const mask = document.getElementById("sidebar-mask");
  if (toggle) toggle.addEventListener("click", () => document.body.classList.toggle("nav-open"));
  if (mask) mask.addEventListener("click", () => document.body.classList.remove("nav-open"));

  /* ---------- 进度条 + 回顶 + 主题按钮 ---------- */
  const bar = document.createElement("div");
  bar.className = "read-progress";
  document.body.appendChild(bar);

  const tools = document.createElement("div");
  tools.className = "float-tools";
  tools.innerHTML =
    '<button class="float-btn" id="theme-btn" title="切换深色/浅色" aria-label="切换主题">◐</button>' +
    '<button class="float-btn to-top" id="to-top-btn" title="回到顶部" aria-label="回到顶部">↑</button>';
  document.body.appendChild(tools);

  const themeBtn = document.getElementById("theme-btn");
  themeBtn.addEventListener("click", () => {
    const dark = root.dataset.theme === "dark";
    if (dark) { delete root.dataset.theme; localStorage.setItem("pmo_theme", "light"); }
    else { root.dataset.theme = "dark"; localStorage.setItem("pmo_theme", "dark"); }
  });

  const toTop = document.getElementById("to-top-btn");
  toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const h = document.documentElement;
      const total = h.scrollHeight - h.clientHeight;
      const y = h.scrollTop || window.scrollY;
      bar.style.width = total > 0 ? (y / total * 100) + "%" : "0%";
      toTop.classList.toggle("show", y > 600);
      spy();
      ticking = false;
    });
  }

  /* ---------- 滚动高亮 ---------- */
  const subs = nav ? Array.from(nav.querySelectorAll(".sub-nav-item")) : [];
  function spy() {
    if (!subs.length) return;
    let cur = null;
    for (const h of tocHeads) {
      if (h.getBoundingClientRect().top <= 140) cur = h.id; else break;
    }
    subs.forEach(a => a.classList.toggle("is-active", a.dataset.target === cur));
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- 表格：响应式卡片 + 横滑提示 ---------- */
  document.querySelectorAll(".table-wrap > table").forEach(table => {
    const rows = table.querySelectorAll("tr");
    if (!rows.length) return;
    const firstRow = rows[0];
    const isHeader = firstRow.querySelector("th");
    const complex = table.querySelector("td[rowspan], td[colspan]");
    if (isHeader && !complex) {
      firstRow.classList.add("header-row");
      const labels = Array.from(firstRow.children).map(th => (th.textContent || "").trim());
      rows.forEach(tr => {
        if (tr === firstRow) return;
        Array.from(tr.children).forEach((td, i) => {
          if (td.tagName === "TD" && labels[i]) td.setAttribute("data-label", labels[i]);
        });
      });
      table.closest(".table-wrap").classList.add("responsive");
    }
    const wrap = table.closest(".table-wrap");
    if (wrap && table.scrollWidth > wrap.clientWidth + 4) wrap.classList.add("scrollable");
  });
})();
