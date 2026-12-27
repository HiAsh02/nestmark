[← Nestmark](../README.zh-CN.md) · [English](development.md) · **简体中文**

# 开发指南

Nestmark 包含桌面浏览器扩展和静态网站，两者共用 [React 工作台](../apps/web/src/workspace)和[归档格式](../packages/core/src)。扩展和网站的浏览器存储按来源隔离。网页、另一个浏览器配置文件或另一个扩展实例无法直接读取当前扩展的书签库。

[本地运行](#本地运行) · [架构](#架构) · [扩展权限](#扩展权限) · [归档格式](#归档格式) · [测试](#测试) · [部署](#部署)

## 本地运行

使用 Node.js 22+ 和 npm 10+，在仓库根目录执行以下命令。

```bash
npm ci
npm run build:extension
npm run dev:web
```

按[安装步骤](../README.zh-CN.md#安装扩展)加载 `apps/extension/.output/chrome-mv3`。本地网站位于 [127.0.0.1:5173](http://127.0.0.1:5173/)，[网页版工作台](http://127.0.0.1:5173/app)可以使用示例数据。更换扩展目录可能会改变扩展 ID，替换现有安装前请先用 **Export JSON** 备份。

| 命令 | 用途 |
| --- | --- |
| `npm run dev:extension` | 以开发模式启动 WXT。 |
| `npm run build:web` | 将静态网站构建到 `apps/web/dist`。 |
| `npm run build:extension` | 准备 WXT 并构建 Chromium Manifest V3 扩展。 |
| `npm run build:extension:firefox` | 构建实验性的 Firefox MV2 版本，实际运行情况仍待验证。 |
| `npm run build` | 构建网站和 Chromium 扩展。 |

## 架构

```mermaid
flowchart TD
  X["X 书签页"] --> Sync["扩展同步"]
  Sync --> DB[("扩展 IndexedDB")]
  DB <--> Reader["内置工作台"]
  DB --> Media["媒体库"]
  Media --> Download["浏览器从 X 下载"]
  Reader --> File["JSON 备份"]
  File --> Web["网页版工作台"]
  Web <--> Site[("网站 IndexedDB")]
```

### 书签采集与媒体

- 用户点击同步后，[内容脚本](../apps/extension/entrypoints/content.ts)开始扫描。[路由检查](../apps/extension/lib/x-routes.ts)支持书签页和历史记录中的书签标签。[页面解析器](../apps/extension/lib/x-parser.ts)提取可见正文、文章预览、作者、链接、媒体和互动数据。离开书签页会中断扫描。列表不再加载新内容也不能保证已覆盖全部书签。
- [媒体脚本](../apps/extension/entrypoints/x-hook.content.ts)会在书签页和帖子详情页读取 X 已经加载的部分响应，即使当前没有同步任务也可能运行。[后台脚本](../apps/extension/entrypoints/background.ts)只为已保存的帖子持久化媒体元数据。下载时如果缺少有效链接，可以用帖子 ID 尝试查询 X 的公开嵌入服务。
- [媒体选择逻辑](../apps/extension/lib/x-media.ts)优先选择原图和码率最高的 MP4。X 的 GIF 按无声 MP4 保存。[下载队列](../apps/extension/entrypoints/media/main.ts)同时处理两条帖子，把链接交给浏览器下载。默认路径为 `Downloads/nestmark/<账号名>/`。仅有 HLS 的视频、直播、Spaces 及部分嵌入卡片暂不支持下载。
- 缺少链接时，用同一浏览器在 X 打开原帖，再回到 **Media library** 重试。关闭 X 标签页会丢弃页面临时缓存，已保存的媒体元数据仍在扩展中。

### 存储、搜索与阅读

- [内置工作台](../apps/extension/entrypoints/workspace/main.tsx)直接在[扩展数据库](../apps/extension/lib/db.ts)中读取、检索、恢复和编辑书签。扩展弹窗里的清空操作会删除书签、同步历史和媒体缓存。同步完成后，扩展向已打开的工作台发送不含书签内容的本地刷新通知。
- [网页版](../apps/web/src/workspace/db.ts)单独使用一份 IndexedDB。导入真实书签时，示例数据会在同一事务中被替换。**Clear web workspace** 只清空网页端书签。两种清空操作都不会删除已下载的文件，也不会修改 X 上的书签。
- [Web Worker](../apps/web/src/workspace/search.worker.ts)用 MiniSearch 索引正文、作者账号、显示名和标签，配合 Unicode 规范化及 `Intl.Segmenter` 中文分词。[阅读界面](../apps/web/src/workspace/BookmarkFeed.tsx)按 ID 请求数据，列表只渲染当前视口及相邻结果。导出时可以包含尚未显示的全部匹配项。
- [可选 AI 分类](../apps/web/src/workspace/ai.ts)支持允许浏览器请求的 OpenAI 兼容服务，分类范围独立于当前搜索条件。每次最多处理 30 条帖子，每条最多发送 700 个字符。应用分类前可先审阅建议。点击 **Forget AI settings & key** 可清除已保存的服务设置。

## 扩展权限

[扩展配置](../apps/extension/wxt.config.ts)列出了构建时申请的权限。完整的数据流向见[隐私政策](../PRIVACY.md)（英文）。

| 权限或域名 | 用途 |
| --- | --- |
| `storage`、`unlimitedStorage` | 保存偏好设置，为本地书签库和媒体缓存提供存储空间。 |
| `downloads` | 将选中的媒体交给浏览器下载。 |
| `x.com` | 在 X 页面运行书签采集和媒体脚本。 |
| `pbs.twimg.com`、`video.twimg.com` | 加载 X 图片、视频及下载媒体文件。 |
| `cdn.syndication.twimg.com` | 缺少媒体链接时尝试查询公开嵌入服务。 |

## 归档格式

`.nestmark.json` 备份使用[第一版数据结构](../packages/core/src/types.ts)，帖子 ID 使用字符串。文章预览可能附带 `articleTitle`，对应标题也会出现在 `text` 中。备份包含媒体链接和元数据，媒体文件需要单独下载。

<details>
<summary>包含多种 MP4 码率的归档示例</summary>

```json
{
  "schemaVersion": 1,
  "generator": "nestmark-extension/0.2.0",
  "exportedAt": "2026-12-23T03:56:20.000Z",
  "source": "extension",
  "items": [
    {
      "id": "9100000000000000005",
      "url": "https://x.com/fake_tom/status/9100000000000000005",
      "author": { "handle": "fake_tom", "name": "Fake Tom" },
      "text": "A saved post about open-source tools…",
      "createdAt": "2026-12-14T09:20:00.000Z",
      "capturedAt": "2026-12-23T03:56:15.000Z",
      "media": [
        {
          "type": "video",
          "url": "https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/1280x720/high.mp4",
          "thumbnailUrl": "https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/poster.jpg",
          "downloadUrl": "https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/1280x720/high.mp4",
          "variants": [
            { "url": "https://video.twimg.com/ext_tw_video/1/pu/pl/master.m3u8", "contentType": "application/x-mpegurl" },
            { "url": "https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/640x360/low.mp4", "contentType": "video/mp4", "bitrate": 500000 },
            { "url": "https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/1280x720/high.mp4", "contentType": "video/mp4", "bitrate": 2200000 }
          ],
          "width": 1280,
          "height": 720,
          "durationMs": 9000
        }
      ],
      "metrics": { "replies": 3, "likes": 12, "bookmarks": 4 },
      "source": "bookmarks"
    }
  ],
  "meta": { "syncedAt": "2026-12-23T03:56:20.000Z" }
}
```

</details>

[导入和合并逻辑](../packages/core/src/archive.ts)还支持条目数组和每行一条记录的 NDJSON。链接只允许 HTTP(S)，无效条目会触发提示。重复导入时会合并标签、保留更完整的媒体信息，也会保留本地的文件夹选择，包括手动移回「未分类」的记录。

## 测试

```bash
npm test
npm run typecheck
npm run build
npm run smoke:web
npm run smoke:extension
```

- [网页端测试](../scripts/smoke-web.mjs)覆盖搜索、移动端导航、文件夹、文件导入和按筛选结果导出。用 `npx playwright-core install chromium` 安装浏览器，或通过 `BROWSER_PATH` 指定可执行文件。将 `ENGINE` 设为 `chromium`（默认）、`firefox` 或 `webkit`，并使用对应的浏览器。
- [扩展测试](../scripts/smoke-extension.mjs)默认使用 Windows 下的 Edge 安装路径，也可以通过 `BROWSER_PATH` 指向支持加载未打包扩展的浏览器。测试用模拟数据验证同步、内置工作台、中文搜索、媒体采集与下载、JSON 导出和清空书签库。真实账号的采集效果仍需在 X 页面验证。

## 部署

[Pages 工作流](../.github/workflows/deploy-pages.yml)在相关源码推送到 `main` 或手动触发时构建网站。只改文档不会触发部署。在仓库 Pages 设置里选择 GitHub Actions 作为发布来源。

[Vite](../apps/web/vite.config.ts)使用 `/nestmark/` 作为生产路径。[构建后脚本](../scripts/prepare-pages.mjs)生成工作台入口 `app/index.html`、回退页、站点地图和 `.nojekyll`。执行 `npm run build:web` 后，运行 `npm run preview -w @nestmark/web` 即可打开[本地预览](http://127.0.0.1:4173/nestmark/)。

更换域名或仓库路径时，请同步更新 Vite、构建后脚本、[网页元数据](../apps/web/index.html)、[robots.txt](../apps/web/public/robots.txt)、[首页链接](../apps/web/src/landing/Landing.tsx)和[扩展中的可选网站地址](../apps/extension/entrypoints/popup/main.ts)。

## 路线图

以下为待评估的方向，尚未安排发布时间。

- 验证较长书签列表的同步覆盖范围，随 X 页面变化更新测试样例，评估支持点赞记录和自己的帖子。
- 改进文章预览和离线媒体访问。画质选择、卡片媒体、Spaces 和本地格式转换还需要分别验证。
- 验证 Firefox 版本，准备浏览器扩展商店上架材料，补充导出文件的使用指南。
- 评估可选的跨设备加密同步，同时保留本地书签库独立使用的能力。

### 为什么让浏览器直接下载

最初的设计调研比较了 cobalt、Twivido、Media Harvest、yt-dlp 和 gallery-dl。Nestmark 把媒体链接直接交给浏览器，避免大文件占用扩展内存。如果在服务器上转换格式，服务端就需要处理用户的媒体。把转换器打包到扩展中则会增大安装包，并增加本地处理步骤。

## 参与贡献

欢迎[提交问题](https://github.com/HiAsh02/nestmark/issues)，请附复现步骤和最小化的虚构样例。避免上传个人备份、账号信息或 API 密钥。保持本地存储与明确的网络访问选择。修改采集、搜索、媒体或归档功能时，请补充回归测试并运行上面的相关检查。

请使用原创代码和素材，参考[设计说明](../DESIGN.md)及 [MIT 许可证](../LICENSE)。用户操作流程变化时，请同步更新中英文 README。
