# Loom Meme Manager

`dsh-meme-manager` is an optional DeepSeek Harness plugin in the [Loom Project](https://github.com/Sukabing/loom-project). It provides a terminal interface for meme libraries, AI-assisted selection and collection, Loom conversation bindings, and WebDAV snapshots.

It ports library management and archive compatibility from [anka-afk/astrbot_plugin_meme_manager](https://github.com/anka-afk/astrbot_plugin_meme_manager). The DSH implementation builds on [yyh-001/dsh-meme](https://github.com/yyh-001/dsh-meme/tree/b80b6e6381306ec004304e823c860861460f145a) and retains the upstream MIT attribution.

Download the archive from [GitHub Releases](https://github.com/Sukabing/loom-meme-manager/releases/latest), or run `npm pack` in the repository. Install with `dsh plugin --profile web add ./dsh-meme-manager-0.3.1.tgz`, then start DSH with `dsh web --no-open`. Run `loom-meme-tui` from the web profile's `node_modules/.bin`. Export an AstrBot library with semantic metadata enabled and use `:import` in the TUI.

See the [Chinese README](./README.md) for installation, configuration, and supported features. Code and bundled original starter images are distributed under the [MIT license](./LICENSE).
