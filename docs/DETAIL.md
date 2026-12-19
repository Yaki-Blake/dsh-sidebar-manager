# DSH 侧边栏管理

把原来的「左侧栏管理」和「右侧栏入口管理」合并成一个插件。插件页只显示一张卡片，卡片内同时提供左右两侧入口的管理界面。

## 左侧栏
- 自动识别 DSH 与插件提供的左侧栏入口。
- 关闭的入口收进「更多」菜单，核心「插件」入口固定显示。
- 设置保存在 `~/.dsh/sidebar-manager.json`，兼容原有数据。

## 右侧栏
- 自动识别 DSH 与插件提供的右侧栏工具。
- 打开中的工具排最前，其余按名称排序；可在右侧栏引导页拖动排序。
- 关闭的工具收进「更多工具」。
- 设置保存在 `~/.dsh/rightbar-manager.json`，兼容原有数据。

## 生效方式
左右两侧的开关与排序都立即生效，无需重载页面。

![侧边栏管理](https://raw.githubusercontent.com/Yaki-Blake/dsh-sidebar-manager/main/assets/icon-180.png)
