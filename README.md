# PMO 工作手册

一本通俗易懂的项目管理办公室（PMO）实战手册。六篇十六章：PMO 是什么、做什么、怎么做、为什么这么做、踩坑了怎么办。

**在线阅读**：https://pmo.cogrow.top

## 本地使用

```bash
node serve.js          # 启动阅读 + 管理后台，默认 8900 端口
```

- 阅读站：http://127.0.0.1:8900/
- 管理后台：http://127.0.0.1:8900/admin.html —— 章节增删改、图片上传、一键发布
- 章节页右下角 ✎（或按 E）：所见即所得编辑正文，⌘S 保存写回源文件（自动备份到 `.backups/`）

## 常用命令

```bash
node lint.js           # 全书一致性校验（编号/引用/链接/统计）
node build.js          # lint + 重建 print.html 与单文件版
node make-pdf.js       # 生成带页码书签的成品 PDF
```

## 发布

后台「发布到线上」按钮 = `build → git commit → git push`，GitHub Pages 自动部署，约 1 分钟生效。

## 结构

```
index.html         首页（封面 + 目录 + 更新日志）
ch01..ch15.html    章节页（ch09b 为第 9 章，ch15 为第 16 章）
guide.html         如何使用本书 · glossary.html 术语表
print.html         全书连续版 · PMO工作手册-单文件版.html 离线版 · PMO工作手册.pdf 成品
admin.html         管理后台 · serve.js 本地服务
assets/            样式 / 导航数据 / 交互脚本 / 图片
```

—— 作者：天迟同学（公众号「天迟同学」）
