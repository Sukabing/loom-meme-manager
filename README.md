# Loom 表情包管理器

`dsh-meme-manager` 是 [Loom Project](https://github.com/Sukabing/loom-project) 的可选 DSH 插件。它用独立终端界面管理图库，支持 AI 选图、Loom 会话绑定、自动收集和 WebDAV 快照。

[English](./README.en.md)

## 移植来源

本项目将 **anka-afk 的 AstrBot 表情包管理器**的图库导入和管理能力移植到 DeepSeek Harness。AstrBot 版是图库 ZIP 协议与功能设计的来源；DSH 运行代码在 **yyh-001 的 dsh-meme** 基础上开发，保留上游 MIT 署名。

- AstrBot 源仓库：[anka-afk/astrbot_plugin_meme_manager](https://github.com/anka-afk/astrbot_plugin_meme_manager)
- DSH 代码基础：[yyh-001/dsh-meme](https://github.com/yyh-001/dsh-meme/tree/b80b6e6381306ec004304e823c860861460f145a)
- DSH 图库市场：[yyh-001/dsh-meme-packs](https://github.com/yyh-001/dsh-meme-packs)

## 安装

需要 Node.js ≥ 22.13 和 DeepSeek Harness。下载 [GitHub Release](https://github.com/Sukabing/loom-meme-manager/releases/latest) 的插件包，或在源码目录运行 `npm pack` 后用同样的命令安装。

```sh
dsh plugin --profile web add ./dsh-meme-manager-0.3.1.tgz
dsh web --no-open
```

如目标 profile 已安装 `dsh-meme` 或 `dsh-expression`，先移除旧包。两个版本共用 Cordis 插件 ID 和本地数据目录。DSH 宿主运行后，在另一终端打开管理器：

```sh
"${DSH_HOME:-$HOME/.dsh}/profiles/web/node_modules/.bin/loom-meme-tui"
```

默认连接本机 `http://127.0.0.1:3080`。端口不同时，将实际地址作为 TUI 第一个参数，或设置 `DSH_MEME_URL`。客户端无需浏览器，仍通过 DSH Web 宿主访问图库服务。

默认提供终端管理。需要浏览器菜单时，在 profile 的 `cordis.patch.yml` 中为 `dsh-expression` 设置 `webManagement: true`。

## 图库管理

- 用 Tab 切换「图库／表情／发现」，方向键选择，Enter 打开图库或安装市场包。用 `/` 搜索，PgUp / PgDn 翻页。
- 用 `?` 查看命令，再用 `:` 输入命令。支持导入导出、上传、编辑、扫描、Loom 绑定和 WebDAV 快照。
- 从 AstrBot 导出表情包 ZIP 时勾选「语义元数据」，在 TUI 用 `:import` 导入。原图、分类、描述和标签可保留，供 DSH 文本检索。链接 AstrBot 资源广场、复用向量索引和人工审核队列暂未实现。
- 图库默认位于 `~/.dsh/meme-packs`，设置保存在 `~/.dsh/dsh-expression.json`。内置原创文字示例图，其他图库可按需从市场下载。

## Loom 绑定、自动收集和 WebDAV

用 `:loom` 读取当前 profile 的 Loom 会话列表并绑定图库。Loom 侧重绑 DSH 会话后，重新保存一次图库绑定即可更新。也可以在 profile 的 `cordis.patch.yml` 里为普通 DSH 会话设置图库。

```yaml
- id: dsh-expression
  config:
    sessionPacks:
      dsh-session-id: [my-pack]
    autoCollectSessions: [dsh-session-id]
    webDavUrl: https://dav.example.com/meme-backups/
```

自动收集默认关闭。只有列入 `autoCollectSessions` 的会话会把新图片附件发送给配置的识图模型。通过筛选的图片按内容去重后存入「我的收藏」。

WebDAV 目录需预先创建。也可用 `DSH_MEME_WEBDAV_URL` 指定目录，用 `DSH_MEME_WEBDAV_USER` 和 `DSH_MEME_WEBDAV_PASSWORD` 提供认证。`:backup` 上传当前图库快照，`:restore` 恢复到新的本地图库 ID。快照上限 64 MiB，采用 DSH ZIP 格式。

## 许可

代码和随包原创示例图采用 [MIT](./LICENSE)。市场和第三方图库的使用范围以各图库说明为准。
