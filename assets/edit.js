// 编辑模式：本地 serve.js 运行时可直接改正文并写回源文件；
// 无服务时降级为"草稿模式"（存 localStorage，可导出 HTML）。
(function () {
  const page = document.body.dataset.page || "";
  const file = page === "index" || page === "print" || !page ? null : page + ".html";
  const content = document.querySelector(".content") || document.querySelector(".doc-page");
  if (!file || !content) return;

  let serverOk = false;
  let editing = false;
  let originalHtml = "";
  const DRAFT_KEY = "pmo_draft_" + file;

  /* ---------- UI ---------- */
  const tools = document.querySelector(".float-tools");
  if (!tools) return;

  const editBtn = document.createElement("button");
  editBtn.className = "float-btn edit-btn";
  editBtn.title = "编辑本章（E）";
  editBtn.setAttribute("aria-label", "编辑本章");
  editBtn.textContent = "✎";
  tools.insertBefore(editBtn, tools.firstChild);

  const bar = document.createElement("div");
  bar.className = "edit-bar";
  bar.innerHTML =
    '<span class="eb-status">编辑模式</span>' +
    '<span class="eb-hint">直接点击正文修改 · ⌘/Ctrl+S 保存 · Esc 取消</span>' +
    '<span class="eb-spacer"></span>' +
    '<button class="eb-btn eb-cancel">取消</button>' +
    '<button class="eb-btn eb-save">保存</button>';
  document.body.appendChild(bar);
  const statusEl = bar.querySelector(".eb-status");
  const saveBtn = bar.querySelector(".eb-save");
  const cancelBtn = bar.querySelector(".eb-cancel");

  function toast(msg, ok) {
    let t = document.querySelector(".edit-toast");
    if (!t) { t = document.createElement("div"); t.className = "edit-toast"; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.toggle("err", ok === false);
    t.classList.add("show");
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* ---------- 探测本地服务 ---------- */
  fetch("/api/status").then(r => r.json()).then(j => { serverOk = !!(j && j.ok); })
    .catch(() => { serverOk = false; });

  /* ---------- 进入 / 退出编辑 ---------- */
  function enterEdit() {
    if (editing) return;
    editing = true;
    originalHtml = content.innerHTML;
    // 不把动态生成的部件带进编辑：目录/翻页在保存时剥离
    content.contentEditable = "true";
    content.classList.add("is-editing");
    document.body.classList.add("edit-mode");
    statusEl.textContent = serverOk ? "编辑模式 · 保存将写回源文件（自动备份）" : "草稿模式 · 本地服务未启动，保存仅存浏览器";
    // 有未恢复的草稿则提示
    try {
      const draft = localStorage.getItem(DRAFT_KEY);
      if (draft && draft !== content.innerHTML) {
        if (confirm("检测到本页有未写回的草稿，要恢复它继续编辑吗？")) content.innerHTML = draft;
        else localStorage.removeItem(DRAFT_KEY);
      }
    } catch (e) {}
    content.focus();
  }

  function exitEdit(restore) {
    editing = false;
    content.contentEditable = "false";
    content.classList.remove("is-editing");
    document.body.classList.remove("edit-mode");
    if (restore) content.innerHTML = originalHtml;
  }

  /* ---------- 保存 ---------- */
  function cleanedHtml() {
    const clone = content.cloneNode(true);
    // 剥离 app.js 动态注入的部件，避免写回源文件
    clone.querySelectorAll(".chapter-toc, .read-time").forEach(n => n.remove());
    const pager = clone.querySelector("#pager");
    if (pager) pager.innerHTML = "";
    // 剥离 contenteditable 痕迹
    clone.querySelectorAll("[contenteditable]").forEach(n => n.removeAttribute("contenteditable"));
    return clone.innerHTML;
  }

  async function save() {
    const html = cleanedHtml();
    if (!serverOk) {
      try { localStorage.setItem(DRAFT_KEY, content.innerHTML); } catch (e) {}
      toast("已存为浏览器草稿。启动本地服务（node serve.js）后可写回文件。", true);
      exitEdit(false);
      return;
    }
    saveBtn.disabled = true; saveBtn.textContent = "保存中…";
    try {
      const r = await fetch("/api/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file, html }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "保存失败");
      try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
      toast("已写回 " + file + "（备份：" + j.backup + "）。正在同步全书版本…", true);
      exitEdit(false);
      fetch("/api/rebuild", { method: "POST" }).then(r => r.json()).then(b => {
        toast(b.ok ? "全书版本（print/单文件）已同步更新 ✓" : "写回成功，但重建失败：" + b.error, b.ok);
      }).catch(() => toast("写回成功，但重建请求失败", false));
    } catch (e) {
      toast("保存失败：" + e.message, false);
      try { localStorage.setItem(DRAFT_KEY, content.innerHTML); toast("已自动存为浏览器草稿，内容不会丢失", true); } catch (_) {}
    } finally {
      saveBtn.disabled = false; saveBtn.textContent = "保存";
    }
  }

  /* ---------- 事件 ---------- */
  editBtn.addEventListener("click", () => editing ? exitEdit(true) : enterEdit());
  cancelBtn.addEventListener("click", () => {
    if (confirm("放弃本次修改？")) { exitEdit(true); toast("已放弃修改", true); }
  });
  saveBtn.addEventListener("click", save);

  document.addEventListener("keydown", e => {
    if (!editing) {
      if (e.key === "e" && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)
          && document.activeElement.getAttribute("contenteditable") !== "true") {
        // 轻量入口：按 E 进入编辑
        enterEdit(); e.preventDefault();
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); save(); }
    if (e.key === "Escape") { e.preventDefault(); if (confirm("放弃本次修改？")) exitEdit(true); }
  });

  // 编辑中每 30 秒自动暂存草稿，防手滑
  setInterval(() => {
    if (editing) { try { localStorage.setItem(DRAFT_KEY, content.innerHTML); } catch (e) {} }
  }, 30000);

  // 离开页面提醒
  window.addEventListener("beforeunload", e => {
    if (editing && content.innerHTML !== originalHtml) { e.preventDefault(); e.returnValue = ""; }
  });
})();
