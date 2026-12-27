<p align="center">
  <a href="README.md" lang="en">English</a> · <strong>简体中文</strong>
</p>

<h1 align="center"><img src="https://hiash02.github.io/nestmark/favicon.svg" width="34" height="34" alt=""> Nestmark</h1>

<p align="center">
  <strong>凭几个词，找回收藏过的 X 帖子。</strong><br>
  在浏览器里保存、整理和导出 X 书签。无需注册新账号或搭建服务器。
</p>

<p align="center">
  <a href="https://hiash02.github.io/nestmark/#sample"><strong>在线体验</strong></a> ·
  <a href="#安装扩展">安装扩展</a> ·
  <a href="https://hiash02.github.io/nestmark/app/">网页工作台</a> ·
  <a href="#隐私">隐私</a>
</p>

[![Nestmark 书签工作台](https://hiash02.github.io/nestmark/readme/workspace.jpg)](apps/web/public/readme/workspace.jpg)

<p align="center"><a href="https://hiash02.github.io/nestmark/readme/workspace.jpg">查看工作台原图</a></p>

**无需登录就能试用。** 在[首页](https://hiash02.github.io/nestmark/#sample)封面插画下方找到 **Sample library**，搜一下「书签」或 `privacy`，点开一条结果看看。试用不会改动你自己的书签。

## 用 Nestmark 做什么

- **凭印象找回帖子。** 搜正文片段、作者或标签，支持中文分词和英文搜索。还能限定文件夹，或只看带图片和视频的帖子。
- **边翻边读。** 在电脑上，左边保留搜索结果，右边阅读帖子。图片可以放大、切换，需要上下文时点开 X 原帖。
- **整理收藏。** 手动把帖子放进文件夹，也可以接入自己的 AI 服务，让它建议分类。哪些建议生效，由你确认。
- **导出一个专题。** 只导出当前搜索结果，或一次导出整个书签库。写笔记用 Markdown，做表格用 CSV，备份和恢复用 JSON。

## 安装扩展

桌面版 **Chrome 和 Edge** 用户需从源码构建扩展。请先安装 **Node.js 22+** 和 **npm 10+**。

```bash
git clone https://github.com/HiAsh02/nestmark.git
cd nestmark
npm ci
npm run build:extension
```

1. 打开 `chrome://extensions` 或 `edge://extensions`，开启「开发者模式」，选择「加载已解压的扩展程序」，然后选中仓库里的 `apps/extension/.output/chrome-mv3` 目录。
2. 登录 X，打开[书签页](https://x.com/i/bookmarks)。如果跳到了历史记录页，切换到「书签」标签。在 Nestmark 中点击 **Sync X bookmarks**，同步期间让该标签页停留在书签页。
3. 在扩展里点击 **Open workspace**。内置工作台直接读取已同步的书签，每次同步后自动刷新，无需手动导入导出。

<details>
<summary><strong>查看扩展弹窗和导出菜单</strong></summary>

<p align="center">
  <a href="apps/web/public/readme/extension.png"><img src="https://hiash02.github.io/nestmark/readme/extension.png" width="380" alt="扩展弹窗"></a><br>
  <a href="https://hiash02.github.io/nestmark/readme/extension.png">扩展弹窗 · 查看原图</a>
</p>

<p align="center">
  <a href="apps/web/public/readme/export.png"><img src="https://hiash02.github.io/nestmark/readme/export.png" width="560" alt="导出菜单"></a><br>
  <a href="https://hiash02.github.io/nestmark/readme/export.png">导出菜单 · 查看原图</a>
</p>

</details>

## 书签库里保存了什么？

**帖子和长文。** Nestmark 会自动滚动书签页，保存 X 实际展示的内容。较早或已不可见的帖子可能遗漏。X 长文保存的是页面可见的标题和摘要，阅读全文仍需打开原文。

**图片、视频和 GIF。** 备份里保存的是媒体链接。想保留文件，请打开 **Media library**，勾选帖子后点击 **Download selected**。X 上的 GIF 会保存为无声 MP4。下载失败时，可以先在 X 打开原帖，再回来点击 **Retry**。

**换浏览器或设备时怎么办？** 在清理数据、卸载扩展或换设备之前，点击 **Export JSON** 备份。之后可以在扩展工作台选择 **Restore** 恢复，或在[网页版工作台](https://hiash02.github.io/nestmark/app/)中选择 **Import** 导入。网页版在每个浏览器中独立保存一份副本。

## 隐私

书签库和搜索索引都保存在本地浏览器里。Nestmark 不做行为统计，也不会修改你在 X 上的书签。

- 扩展默认向 X 请求图片。关闭工作台设置里的 **Show X images** 即可停止加载。网页版默认关闭远程图片。
- **Organize with AI** 可选。每次最多处理 30 条帖子，将帖子 ID、作者账号、正文片段和文件夹信息直接发送给你配置的服务商。是否保存 API 密钥由你决定。

详见[隐私政策（英文）](PRIVACY.md)和[扩展权限说明](docs/development.zh-CN.md#扩展权限)。

## 仓库结构

| 模块 | 实现方式 |
| --- | --- |
| [浏览器扩展](apps/extension) | 基于 WXT、TypeScript 和 Manifest V3，负责采集书签、管理媒体下载。 |
| [阅读与搜索](apps/web/src/workspace) | 扩展和网页版共用 React 阅读界面。搜索在独立的 Web Worker 中运行，使用 MiniSearch 和中文分词。 |
| [归档格式](packages/core/src) | 共用数据结构和合并规则，导入时保留帖子 ID、本地分类和媒体链接。 |

[开发指南](docs/development.zh-CN.md) · [设计说明（英文）](DESIGN.md) · [反馈问题](https://github.com/HiAsh02/nestmark/issues) · [MIT 许可证](LICENSE)

Nestmark 与 X Corp. 无隶属关系。请只下载你有权保存的媒体。
