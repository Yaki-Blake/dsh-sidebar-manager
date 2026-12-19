# DSH Sidebar Manager

Manage **both DSH sidebars** from one plugin:

- Keep the sidebar-left entries you actually use and move the rest into **More**.
- Show, hide, and reorder the tabs in the sidebar-right **Guide** panel.
- Changes apply immediately and persist locally.

## Install

> Requires DSH `>=0.2.1-0 <0.3.0` or `^0.3.0-rc.2`.

One command:

```bash
dsh plugin --profile desktop add github:Yaki-Blake/dsh-sidebar-manager
```

Or install a fixed release:

```bash
dsh plugin --profile desktop add https://github.com/Yaki-Blake/dsh-sidebar-manager/releases/download/v1.0.0/dsh-sidebar-manager-1.0.0.tgz
```

For another profile, replace `desktop` with that profile name.

## Use

Open **Plugins > DSH Sidebar Manager** in DSH.

- **Left sidebar**: toggle each entry on/off. Hidden entries move into **More**.
- **Right sidebar (Guide)**: toggle `Chat`, `Artifact`, `Terminal`, `Context`, `Favorites`, `History`, and `More tools` on/off; use ↑/↓ to reorder.
- **Reset**: restore the default settings for the current side.

Settings are stored in the profile data dir as `sidebar-manager.json` and `rightbar-manager.json`.

## Compatibility

Verified against DSH `0.2.3-alpha.4` on Windows. The plugin uses public DSH bundle/client slots and local Node `fs`; no extra npm dependency is needed.

## License

MIT
