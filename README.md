# dsh-sidebar-manager

DeepSeek Harness (DSH) 左侧栏入口管理插件：在「插件」页里一键开关左侧栏入口，不常用的入口收进「更多」菜单，设置持久化在本机。

DeepSeek Harness plugin for managing left-sidebar entries: toggle entries on or off from the plugin page, move unused entries into **More**, and persist the choice locally.

## 功能

- 在 DSH「插件」页的 `dsh-sidebar-manager` 配置页列出所有 `sidebar.panellist` 入口，逐个开关。
- 关闭的入口不会被删除，而是收进左侧栏底部的「更多」菜单；在「更多」里也可以点「显示」把它移回侧栏。
- 「全部显示」可一键恢复默认侧栏。
- 设置写入 `~/.dsh/sidebar-manager.json`（若设置了 `DSH_HOME`，则为 `$DSH_HOME/sidebar-manager.json`），重启 DSH 后仍然有效；浏览器 `localStorage` 作为本地缓存和首次迁移来源。
- 修改立即生效，无需刷新页面或重启。
- 「插件」入口固定显示，避免把插件页自己隐藏掉。
- 中 / 英文界面自动跟随浏览器语言。
- 无第三方依赖，无网络请求，无遥测。

## 安装

### 从 GitHub 源码安装

```sh
dsh plugin add github:Yaki-Blake/dsh-sidebar-manager
```

指定 profile（例如桌面端）：

```sh
dsh plugin --profile desktop add github:Yaki-Blake/dsh-sidebar-manager
```

### 从 GitHub Release 安装

```sh
dsh plugin --profile desktop add https://github.com/Yaki-Blake/dsh-sidebar-manager/releases/download/v0.1.0/dsh-sidebar-manager-0.1.0.tgz
```

安装后在 DSH 的「插件」页启用 `dsh-sidebar-manager`，然后重启 DSH（首次加载 Host 插件需要重启）。

## 使用

1. 打开 DSH 左侧栏的「插件」页，找到已安装的 `dsh-sidebar-manager`，点配置（Configure）进入「侧边栏入口管理」。
2. 每个入口右侧有开关：开启时显示在左侧栏；关闭时收进「更多」菜单。
3. 点「全部显示」可恢复所有入口。
4. 被收起的入口仍可在左侧栏的「更多」菜单里看到，点「显示」即可移回侧栏。

> 说明：插件页的配置入口由 DSH 插件管理器提供。如果配置入口没有出现，请确认插件已启用并重启 DSH。

## 兼容性

- DSH：`>=0.2.1-0 <0.3.0 || ^0.3.0-rc.2`（已在 DSH 0.3.0-rc.2 桌面端验证）
- Node.js：`>=18`
- Profile：`desktop`、`web`（客户端 UI 以 `platform: "web"` 注册）

## 工作原理与权限

- **Host 端**（`lib/index.js`）在 DSH 的 `webServer` 上注册精确路由 `/api/dsh-sidebar-manager/settings`。请求必须通过 DSH 的 `connection` 认证，并通过 loopback / 同源检查；只接受 `POST`，请求体上限 64 KB，最多保存 500 个入口 id。
- **客户端**（`lib/client.js`）向 DSH 的 `slots` 注册：
  - `sidebar.panellist.actions`：在「更多」菜单中渲染被收起的入口；
  - `plugins.row.config`（key `dsh-sidebar-manager#sidebar-manager`）与 `plugins.bundle.config`（key `dsh-sidebar-manager`）：渲染配置页与摘要。
- 客户端通过 `sidebar.panellist` slot 发现入口，并用 `data-dsm-hidden="true"` 隐藏对应按钮；同时隐藏侧栏原生的「取消固定」按钮，避免出现两套冲突的开关。
- 只读写 `$DSH_HOME/sidebar-manager.json`，不访问网络。

## 文件结构

```text
dsh-sidebar-manager/
├─ lib/
│  ├─ index.js          # Host 插件：设置桥接路由与文件持久化
│  └─ client.js         # 客户端插件：侧栏隐藏、更多菜单、配置页
├─ cordis.patch.yml     # dsh.bundle 清单补丁
├─ package.json
├─ README.md
└─ LICENSE
```

## 本地开发

无需构建步骤，修改 `lib/` 后重启 DSH 即可。可先以 link 方式挂载到 profile：

```sh
dsh plugin --profile desktop add link:E:/skils/dsh-sidebar-manager
```

语法检查：

```sh
node --check lib/index.js
node --check lib/client.js
```

## License

MIT